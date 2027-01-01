import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {runInThisContext} from 'node:vm';

export const root = new URL('../', import.meta.url);
export const read = file => readFile(new URL(file, root), 'utf8');
export const defaults = JSON.parse(await read('defaults.json'));
export const manifest = JSON.parse(await read('manifest.json'));

export async function component(name) {
  const typed = name.endsWith('.tsx');
  const file = await read('components/' + name + (typed ? '' : '.js'));
  const source = typed ? stripTypeScriptTypes(file) : file;
  // These standalone helpers have one default function and no imports.
  const body = source.replace(/^export default function /m, 'return function ');
  return runInThisContext('(() => { "use strict";\n' + body + '\n})()', {filename:name});
}

const watch = await component('composerPrediction');
const validate = await component('predictionText');

export function ready(text = '我端起茶杯。') {
  return {version:2, value:{schemaVersion:2, status:'ready', text, settingsId:'pref', settingsVersion:3}};
}

export function fixture() {
  return {
    settings:{id:'pref', version:3, value:{enabled:true}},
    rows:new Map(), calls:[], writes:[], reads:[], offers:[],
  };
}

export function view(state, runId = 'r1') {
  const listeners = new Set();
  let text;
  const controller = watch({
    sessionId:'s1', validate, defaultPrompt:defaults.predictionPrompt,
    events:{subscribe(filter, fn) {
      assert.deepEqual(filter,['run.created','run.settled','run.deleted']);
      listeners.add(fn);
      return () => listeners.delete(fn);
    }},
    readSettings:async () => structuredClone(state.settings),
    runs:{
      async getData(query, {signal}) {
        state.reads.push({query,signal});
        signal.throwIfAborted();
        return state.rows.get(query.runId) ?? null;
      },
      async setData(query, {signal}) {
        signal.throwIfAborted();
        const {threadId,runId,key,version,value} = query;
        assert.equal(threadId,'main');
        assert.equal(key,'composerPrediction');
        assert.ok(runId);
        if ((state.rows.get(runId)?.version ?? 0) !== version) throw Error('VERSION_CONFLICT');
        if (state.writeError === version) throw Error('RUN_NOT_FOUND');
        state.writes.push(structuredClone(query));
        const row = {version:version+1, value:structuredClone(value)};
        state.rows.set(runId, row);
        if (state.lostReceipt === version) throw Error('DISCONNECTED');
        return row;
      },
    },
    agent:{async execute(request, {signal}) {
      state.calls.push({request,signal});
      if (state.modelError) throw Error(state.modelError);
      return {finishReason:state.finishReason ?? 'stop', text:await (state.reply ?? ready().value.text)};
    }},
    offer(candidate) {
      state.offers.push(candidate);
      text = candidate;
      return () => { text = undefined; };
    },
  });
  controller.update(runId,'idle');
  return {...controller,listeners,get text(){return text;},
    emit(event='run.settled', data={}, provider=null) {
      for (const fn of listeners) fn({event,provider,data:{sessionId:'s1',threadId:'main',runId,
        ...event==='run.settled'&&{status:'completed',stopReason:null},...data}});
    }};
}
