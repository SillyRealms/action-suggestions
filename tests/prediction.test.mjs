import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setImmediate, setTimeout} from 'node:timers/promises';
import {defaults, fixture, ready, read, view} from './fixtures.mjs';

test('executes the single-line preset only after a real main-thread completion and saves against its claim', async () => {
  for (const prompt of [undefined,'给出一句简短的下一步。']) {
    const state = fixture();
    if (prompt) state.settings.value.prompt = prompt;
    const page = view(state);
    await setImmediate();
    for (const data of [{threadId:'other'},{runId:'r2'},{sessionId:'elsewhere'}]) page.emit('run.settled',data);
    page.emit('run.settled',{}, {providerType:'plugin',providerId:'other/test'});
    for (const stopReason of ['cancelled','length','MODEL_FAILED']) {
      page.emit('run.settled',{status:'stopped',stopReason});
    }
    page.emit('agent.finished',{mode:'execute',status:'completed'});
    await setImmediate();
    assert.equal(state.calls.length,0);
    page.emit();
    page.emit();
    await setImmediate();
    assert.equal(state.calls.length,1);
    assert.deepEqual(state.calls[0].request, {agentId:'sillyrealms/action-suggestions#prediction',threadId:'main',
      input:prompt ?? defaults.predictionPrompt, tag:'composer-prediction'});
    assert.match(defaults.predictionPrompt,/one short.*line/);
    assert.deepEqual(state.writes.map(q=>[q.runId,q.version,q.value.status]),[['r1',0,'requested'],['r1',1,'ready']]);
    assert.deepEqual(state.rows.get('r1'),ready());
    assert.deepEqual(state.offers,[ready().value.text]);
    page.close();
  }
});

test('two active pages issue one request and restore a shared result, closed sessions never run inference',async()=>{
  const state = fixture();
  const a=view(state), b=view(state);
  await setImmediate();
  a.emit(); b.emit();
  await setTimeout(350);
  assert.equal(state.calls.length,1);
  assert.equal(state.writes.length,2);
  assert.equal(a.text,ready().value.text);
  assert.equal(b.text,a.text);
  a.close(); b.close();
  a.emit(); b.emit();
  const later=view(state);
  await setImmediate();
  assert.equal(later.text,ready().value.text);
  assert.equal(state.calls.length,1);
  later.close();
});

test('disabled settings, bad prompts, existing data and rejected claims never trigger inference',async()=>{
  for(const settings of [null,{enabled:false},{enabled:'yes'},...[' ',42,'x'.repeat(100001)].map(prompt=>({enabled:true,prompt}))]){
    const state=fixture();
    if(settings) state.settings.value=settings;
    else state.settings=null;
    const page=view(state);
    page.emit();
    await setImmediate();
    assert.equal(state.calls.length,0);
    assert.equal(state.writes.length,0);
    page.close();
  }
  for(const setup of [{rows:new Map([['r1',ready()]])},{writeError:0},{lostReceipt:0}]){
    const state=Object.assign(fixture(),setup),page=view(state);
    page.emit();
    await setImmediate();
    assert.equal(state.calls.length,0);
    page.close();
  }
});

test('discards unfinished or malformed predictions and never retries failed writes or requests',async()=>{
  for(const setup of [
    ...['','a\nb','多行\u2028文本','1. 问路','- 回家','["回答"]','{"text":"秘密"}','"引号"','~~~code'].map(reply=>({reply})),
    {modelError:'MODEL_OUTPUT_INVALID'},{modelError:'CONTEXT_WINDOW_EXCEEDED'},{finishReason:'length'},{writeError:1}
  ]){
    const state=Object.assign(fixture(),setup),page=view(state);
    page.emit();
    await setImmediate();
    page.emit();
    await setImmediate();
    assert.equal(state.calls.length,1);
    assert.equal(state.rows.get('r1').value.status,'requested');
    assert.equal(page.text,undefined);
    page.close();
  }
});

test('edits, disable, settings recreation and cancellation do not save a stale result',async()=>{
  for(const change of ['disable','edit','recreate','delete','cancel','next','remove']){
    const state=fixture(),page=view(state);
    const gate=Promise.withResolvers();
    state.reply=gate.promise;
    page.emit();
    await setImmediate();
    assert.equal(state.calls.length,1);
    if(change==='disable') state.settings.value.enabled=false;
    if(change==='edit') state.settings.version++;
    if(change==='recreate') state.settings.id='new';
    if(change==='delete') state.settings=null;
    if(change==='cancel') page.close();
    if(change==='next') page.emit('run.created',{runId:'r2'});
    if(change==='remove') {
      state.rows.delete('r1');
      page.emit('run.deleted',{deletedRunId:'r1',latestRunId:null});
    }
    if(['cancel','next','remove'].includes(change)) assert.equal(state.calls[0].signal.aborted,true);
    gate.resolve('已经失效');
    await setImmediate();
    assert.equal(state.writes.length,1);
    assert.equal(page.text,undefined);
    page.close();
  }
});

test('settings explain potential charges and how to stop predictions in each locale',async()=>{
  const messages=JSON.parse(await read('messages.json'));
  for(const [locale,cost,stop] of [['zh-CN',/费用/,/关闭此开关/],['en',/charges/,/setting off/],['ja',/料金/,/設定をオフ/]]){
    assert.match(messages[locale].autoUsage,cost);
    assert.match(messages[locale].autoUsage,stop);
  }
});
