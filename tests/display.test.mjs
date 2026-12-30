import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setImmediate} from 'node:timers/promises';
import {component, fixture, input, loadHook, manifest, ready} from './fixtures.mjs';

const watch = await component('composerPrediction');
const validate = await component('predictionText');
const provider = {providerType:'plugin', providerId:manifest.id};
function view(state) {
  const offers = [], reads = [], listeners = new Set();
  let text, reader, settingsReads = 0;
  function mount() {
    reader = watch({
      sessionId:'s1', validate,
      events:{subscribe(filter, listener) {
        if (Array.isArray(filter)) assert.deepEqual(filter,['run.created','run.deleted']);
        else assert.deepEqual(filter,{provider,events:['prediction.ready']});
        listeners.add(listener);
        return () => listeners.delete(listener);
      }},
      runs:{async getData(query, {signal}) {
        assert.equal(listeners.size,2);
        reads.push({query,signal});
        return state.row;
      }},
      readSettings:async () => { settingsReads++; return structuredClone(state.settings); },
      offer(candidate) {
        offers.push(candidate);
        text = candidate;
        return () => { text = undefined; };
      },
    });
    reader.update('r1','idle');
    return reader.close;
  }
  function emit(data = {}, origin = provider, event = 'prediction.ready') {
    for (const listener of listeners) listener({provider:origin, event, data:{
      sessionId:'s1',threadId:'main',runId:'r1',payload:{version:1,text:'候选'},...data,
    }});
  }
  return {mount, emit, offers, reads, listeners,
    update:(runId,status)=>reader.update(runId,status),
    get settingsReads(){return settingsReads;}, get text(){return text;}};
}

test('restores ready rows independent of old model information and withdraws on cleanup', async () => {
  const {state} = fixture();
  state.row = ready();
  Object.assign(state.row.value,{apiModelConfigId:'old',agentId:'old',thinkingLevel:'high'});
  const page = view(state);
  const close = page.mount();
  await setImmediate();
  assert.equal(page.text,ready().value.text);
  assert.deepEqual(page.reads[0].query,{threadId:'main',runId:'r1',key:'composerPrediction'});
  close();
  assert.equal(page.text,undefined);
  assert.equal(page.listeners.size,0);
});

test('disabled, malformed, in-flight, mismatched and incompatible values stay hidden', async () => {
  for (const override of [{status:'failed'}, {status:'generating'}, {schemaVersion:2}, {settingsVersion:1},
    {settingsId:'other'}, {text:{}}, {text:'a\nb'}, {text:''}, null]) {
    const {state} = fixture();
    state.row = ready();
    if (override) Object.assign(state.row.value, override);
    else state.settings.value.enabled = false;
    const page = view(state);
    const close = page.mount();
    await setImmediate();
    assert.deepEqual(page.offers,[]);
    if (!override) assert.equal(page.reads.length,0);
    close();
  }
});

test('ignores unrelated notices, coalesces versions and prevents stale reads from replacing a candidate', async () => {
  const {state} = fixture();
  const page = view(state);
  const pending = Promise.withResolvers();
  state.row = pending.promise;
  const close = page.mount();
  await setImmediate();
  page.emit({}, {...provider,providerId:'demo/other'});
  page.emit({}, {...provider,providerType:'world'});
  page.emit({},provider,'other');
  for (const data of [{threadId:'b'},{runId:'r2'},{sessionId:'s2'},{payload:{version:0}},{payload:{version:1.5}}]) page.emit(data);
  await setImmediate();
  assert.equal(page.reads.length,1);
  assert.deepEqual(page.offers,[]);
  page.emit({payload:{version:2, text:'新候选'}});
  assert.equal(page.text,'新候选');
  page.emit({payload:{version:2, text:'重复'}});
  page.emit();
  await setImmediate();
  pending.resolve(ready('过期'));
  await setImmediate();
  assert.equal(page.reads.length,1);
  assert.equal(page.settingsReads,1);
  assert.deepEqual(page.offers,['新候选']);
  close();
});

test('unmount aborts an outstanding read and a subsequent mount recovers without an event', async () => {
  const {state} = fixture();
  const pending = Promise.withResolvers();
  state.row = pending.promise;
  const page = view(state);
  const close = page.mount();
  await setImmediate();
  close();
  assert.equal(page.reads[0].signal.aborted,true);
  state.row = ready('已保存');
  const leave = page.mount();
  pending.resolve(ready('已删除'));
  await setImmediate();
  assert.deepEqual(page.offers,['已保存']);
  leave();
});

test('zero, one or two mounted consumers share a single committed row and late subscribers restore it', async () => {
  const hook = await loadHook();
  for (const count of [0,1,2]) {
    const {state,ctx} = fixture();
    const pages = [view(state),view(state)];
    const close = pages.slice(0,count).map(page=>page.mount());
    await setImmediate();
    const record = ctx.events.emit;
    ctx.events.emit = async notice => {
      await record(notice);
      for (const page of pages) page.emit({payload:notice.data},provider,notice.event);
    };
    await hook(input,ctx);
    await setImmediate();
    for (const page of pages.slice(count)) {
      assert.equal(page.text,undefined);
      close.push(page.mount());
    }
    await setImmediate();
    for (const page of pages) {
      assert.deepEqual(page.offers,[ready().value.text]);
      assert.equal(page.reads.length,1);
    }
    assert.equal(state.calls.length,1);
    assert.equal(state.writes.length,1);
    close.forEach(off=>off());
  }
});

test('settings replaced during a read invalidate the pending candidate', async () => {
  const {state} = fixture();
  const pending = Promise.withResolvers();
  state.row = pending.promise;
  const page = view(state);
  const close = page.mount();
  await setImmediate();
  assert.equal(page.reads.length,1);
  state.settings.id = 'new';
  pending.resolve(ready());
  await setImmediate();
  assert.deepEqual(page.offers,[]);
  close();
});

test('a failed read or a missed notification recovers on reconnect without another model call', async () => {
  const hook = await loadHook();
  const {ctx,state} = fixture();
  const page = view(state);
  const pending = Promise.withResolvers();
  state.row = pending.promise;
  const close = page.mount();
  await setImmediate();
  pending.reject(Error('DISCONNECTED'));
  await setImmediate();
  state.row = null;
  state.notifyError = true;
  await assert.rejects(hook(input,ctx), /PREDICTION_NOTIFY_FAILED/);
  assert.equal(page.text,undefined);
  close();
  const leave = page.mount();
  await setImmediate();
  assert.equal(page.text,ready().value.text);
  assert.equal(state.calls.length,1);
  assert.equal(page.reads.length,2);
  leave();
});

test('uses live text without querying on ordinary turns, including a result before idle', async () => {
  const {state} = fixture();
  state.row = ready('开局');
  const page = view(state);
  const close = page.mount();
  await setImmediate();
  const settingsReads = page.settingsReads;
  page.update('r1','generating');
  assert.equal(page.text,undefined);
  page.emit({runId:'r2'},null,'run.created');
  page.emit({runId:'r2',payload:{version:1,text:'下一步'}});
  page.update('r2','generating');
  assert.equal(page.text,undefined);
  page.update('r2','idle');
  assert.equal(page.text,'下一步');
  page.update('r3','generating');
  page.update('r3','idle');
  page.emit({runId:'r2',payload:{version:2,text:'迟到'}});
  for (const payload of [{version:2}, {version:1,text:'x\ny'}, {version:-1,text:'x'}, {version:3,text:42}]) {
    page.emit({runId:'r3',payload});
  }
  assert.equal(page.text,undefined);
  page.emit({runId:'r3',payload:{version:1,text:'第三轮'}});
  assert.equal(page.text,'第三轮');
  await setImmediate();
  assert.deepEqual(page.offers,['开局','下一步','第三轮']);
  assert.equal(page.reads.length,1);
  assert.equal(page.settingsReads,settingsReads);
  close();
});

test('restores the retained run once after tail deletion regardless of event order', async () => {
  for (const eventFirst of [true,false]) {
    const {state} = fixture();
    const page = view(state);
    const close = page.mount();
    await setImmediate();
    page.update('r2','generating');
    page.update('r2','idle');
    page.emit({runId:'r2'});
    state.row = ready('恢复的第一轮');
    if (!eventFirst) page.update('r1','idle');
    page.emit({deletedRunId:'r2',latestRunId:'r1'},null,'run.deleted');
    page.emit({deletedRunId:'r2',latestRunId:'r1'},null,'run.deleted');
    page.update('r1','idle');
    await setImmediate();
    assert.equal(page.text,'恢复的第一轮');
    assert.equal(page.reads.length,2);
    close();
  }
});
