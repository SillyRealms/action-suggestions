import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setImmediate} from 'node:timers/promises';
import {defaults, fixture, input, loadHook, manifest, ready, read} from './fixtures.mjs';

test('published script declares only the completion hook', async () => {
  assert.equal(manifest.specVersion, "0.1");
  assert.deepEqual(manifest.runtime, {entry:'quickjs', path:'runtime/main.js', hooks:['run.completed']});
  assert.equal(typeof await loadHook(), 'function');
});

test('uses only the instruction, commits the original run before publishing its version', async () => {
  const hook = await loadHook();
  assert.match(defaults.predictionPrompt, /one short.*line/);
  for (const prompt of [undefined, '给出一句简短的下一步。']) {
    const {state, ctx} = fixture();
    if (prompt) state.settings.value.prompt = prompt;
    state.reply = '  我端起茶杯。  ';
    await hook(input, ctx);
    assert.deepEqual(state.calls, [{instruction:prompt ?? defaults.predictionPrompt}]);
    assert.deepEqual(state.lookups, [defaults.predictionAddress, {key:'composerPrediction'}, defaults.predictionAddress]);
    assert.deepEqual(state.writes, [{key:'composerPrediction', version:0, value:ready().value}]);
    assert.deepEqual(state.order, ['commit','notify']);
    assert.deepEqual(state.events, [{event:'prediction.ready', data:{version:1, text:ready().value.text}}]);
    await hook(input, ctx);
    assert.equal(state.calls.length, 1);
    assert.equal(state.writes.length, 1);
    assert.equal(state.events.length, 1);
  }
});

test('skips non-main, empty replies, absent or disabled settings and existing rows', async () => {
  const hook = await loadHook();
  for (const [change, setup] of [
    [{threadId:'branch'}, {}], [{assistantText:'  '}, {}], [{}, {settings:null}],
    [{}, {settings:{value:{enabled:false}}}], [{}, {settings:{value:{enabled:'true'}}}],
    [{}, {row:{version:2,value:{status:'generating'}}}],
  ]) {
    const {state, ctx} = fixture();
    Object.assign(state, setup);
    await hook({...input,...change},ctx);
    assert.deepEqual([state.calls,state.writes,state.events],[[],[],[]]);
  }
});

test('discards output after a settings edit, disable, recreation, deletion or cancellation', async () => {
  const hook = await loadHook();
  for (const change of ['edit','disable','recreate','delete','cancel']) {
    const {state, ctx, controller} = fixture();
    const pending = Promise.withResolvers();
    state.reply = pending.promise;
    const task = hook(input, ctx);
    await setImmediate();
    assert.equal(state.calls.length, 1);
    if (change === 'edit') state.settings.version++;
    if (change === 'disable') state.settings.value.enabled = false;
    if (change === 'recreate') state.settings.id = 'new';
    if (change === 'delete') state.settings = null;
    if (change === 'cancel') controller.abort();
    pending.resolve('我抿了一口茶。');
    if (change === 'cancel') await assert.rejects(task, {name:'AbortError'});
    else await task;
    assert.deepEqual([state.writes,state.events], [[],[]]);
  }
});

test('invalid results and rejected operations never retry or publish', async () => {
  const hook = await loadHook();
  for (const setup of [
    ...['','a\nb','多行\u2028文本','1. 问路','- 回家','["回答"]','{"text":"秘密"}','"引号"','~~~code'].map(reply=>({reply})),
    ...['MODEL_OUTPUT_INVALID','MODEL_OUTPUT_TRUNCATED','CONTEXT_WINDOW_EXCEEDED'].map(modelError=>({modelError})),
    {writeError:true},
  ]) {
    const {state, ctx} = fixture();
    Object.assign(state, setup);
    await assert.rejects(hook(input,ctx), error => /^[A-Z_]+$/.test(error.message));
    assert.equal(state.calls.length, 1);
    assert.equal(state.writes.length, setup.writeError ? 1 : 0);
    assert.equal(state.row, null);
    assert.deepEqual(state.events, []);
  }
});

test('notification failure leaves the saved candidate intact', async () => {
  const hook = await loadHook();
  const {state,ctx} = fixture();
  state.notifyError = true;
  await assert.rejects(hook(input,ctx), /PREDICTION_NOTIFY_FAILED/);
  assert.deepEqual(state.row, ready());
  assert.deepEqual(state.order, ['commit','notify']);
  assert.equal(state.calls.length, 1);
});

test('an invalid custom prompt never starts inference', async () => {
  const hook = await loadHook();
  for (const prompt of [' ', 42, 'x'.repeat(100001)]) {
    const {ctx,state} = fixture();
    state.settings.value.prompt = prompt;
    await assert.rejects(hook(input,ctx), /INVALID_PREDICTION_PROMPT/);
    assert.deepEqual([state.calls,state.writes,state.events],[[],[],[]]);
  }
});

test('deleting the target while the model runs cannot recreate it or notify another run', async () => {
  const hook = await loadHook();
  const {ctx,state} = fixture();
  const pending = Promise.withResolvers();
  state.reply = pending.promise;
  const task = hook(input,ctx);
  await setImmediate();
  assert.equal(state.calls.length,1);
  let attempts = 0;
  ctx.runData.set = async query => {
    attempts++;
    assert.equal(query.version,0);
    assert.equal(Object.hasOwn(query,'runId'),false);
    throw Error('RUN_NOT_FOUND');
  };
  pending.resolve('我去结账。');
  await assert.rejects(task,/RUN_NOT_FOUND/);
  assert.equal(attempts,1);
  assert.equal(state.row,null);
  assert.deepEqual(state.events,[]);
});

test('all settings locales explain the extra request and how to stop future predictions', async () => {
  const messages = JSON.parse(await read('messages.json'));
  for (const [locale, cost, stop] of [
    ['zh-CN', /最多额外调用一次模型/, /关闭此开关/],
    ['en', /one additional model request/, /setting off/],
    ['ja', /最大1回/, /設定をオフ/],
  ]) {
    const {autoUsage} = messages[locale];
    assert.match(autoUsage, cost);
    assert.match(autoUsage, stop);
    assert.doesNotMatch(autoUsage, /基础能力|base capabilit|基本能力/i);
  }
});
