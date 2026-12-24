import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {runInNewContext,runInThisContext} from 'node:vm';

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

export async function loadHook() {
  const source = await read(manifest.runtime.path);
  const entry = runInNewContext('"use strict";(\n' + source + '\n)');
  return entry.hooks['run.completed'];
}

export const input = {mode:'run', threadId:'main', sessionId:'s1', runId:'r1', agentId:'story',
  executionId:'e1', timestamp:100, userText:'坐下', assistantText:'茶已沏好。'};
export function ready(text = '我端起茶杯。') {
  return {version:1, value:{schemaVersion:1, status:'ready', text, settingsId:'pref', settingsVersion:3}};
}

export function fixture() {
  const state = {
    settings:{id:'pref', version:3, value:{enabled:true}},
    row:null, calls:[], writes:[], events:[], order:[], lookups:[],
  };
  const controller = new AbortController();
  const ctx = {
    sessionId:input.sessionId, signal:controller.signal,
    pluginData:{async get(address) {
      state.lookups.push(structuredClone(address));
      return structuredClone(state.settings);
    }},
    runData:{
      async get(address) {
        state.lookups.push(structuredClone(address));
        return structuredClone(state.row);
      },
      async set(query) {
        state.writes.push(structuredClone(query));
        if (state.writeError) throw Error('VERSION_CONFLICT');
        state.row = {version:1, value:structuredClone(query.value)};
        state.order.push('commit');
        return state.row;
      },
    },
    agent:{async complete(request) {
      state.calls.push(structuredClone(request));
      if (state.modelError) throw Error(state.modelError);
      return {finishReason:'stop', text:await (state.reply ?? '我端起茶杯。')};
    }},
    events:{async emit(event) {
      state.order.push('notify');
      state.events.push(structuredClone(event));
      if (state.notifyError) throw Error('DELIVERY_FAILED');
    }},
  };
  return {state, ctx, controller};
}
