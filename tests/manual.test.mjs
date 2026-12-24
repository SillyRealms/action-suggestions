import {test} from 'node:test';
import assert from 'node:assert/strict';
import {component, defaults} from './fixtures.mjs';

const generation = (await component('generation'))();
const manual = await component('manualSuggestions');
const promptParts = await component('promptParts.tsx');
const config = {agentId:'a', apiModelConfigId:'m', thinkingLevel:null};

test('manual suggestions retain the player prompt, empty tools and 512 token limit', async () => {
  const input = promptParts(defaults.promptTemplate, '慢慢来').map(part=>part.text).join('');
  assert.equal(input,defaults.promptTemplate.replace('{{args}}', '慢慢来'));
  const signal = new AbortController().signal;
  const agent = {async execute(request, options) {
    assert.deepEqual(request, {agentId:'a', threadId:'main', input, tools:[], options:{maxOutputTokens:512}});
    assert.equal(options.signal, signal);
    return {finishReason:'stop', text:'[" 回家 ","问路","回家"]'};
  }};
  const result = await generation.generate(agent, 'a', input, 512, signal);
  assert.deepEqual(generation.suggestions(result, 'invalid'), ['回家','问路']);
  assert.throws(() => generation.suggestions('["a\\nb"]', 'invalid'), /invalid/);
});

test('cancelling a manual command discards a late result', async () => {
  const controller = new AbortController();
  const pending = Promise.withResolvers();
  const result = generation.generate({execute:() => pending.promise}, 'a', '去厨房', 512, controller.signal);
  controller.abort();
  pending.resolve({finishReason:'stop', text:'["已过期"]'});
  await assert.rejects(result, {name:'AbortError'});
});

test('manual suggestions restore the winning version without retrying the write', async () => {
  const address = {threadId:'main', runId:'r1', key:'actionSuggestions'};
  let row = null, writes = 0;
  const data = {
    async get(key) { assert.deepEqual(key, address); return row; },
    async set(query) {
      writes++;
      assert.deepEqual(query, {...address, version:0, value:{schemaVersion:1,...config,items:['A']}});
      row = {version:1, value:{...query.value, items:['B']}};
      throw Object.assign(Error(), {code:'VERSION_CONFLICT'});
    },
  };
  const signal = new AbortController().signal;
  const open = () => manual(data, 'r1', config, generation.suggestionItems);
  const current = open();
  assert.deepEqual(await current.read(signal), {version:0, items:[]});
  assert.deepEqual(await current.save(['A'], 0, signal), {version:1, items:['B'], error:'suggestionsConflict'});
  assert.equal(writes, 1);
  assert.deepEqual(await open().read(signal), {version:1, items:['B']});
});
