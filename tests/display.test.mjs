import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setImmediate} from 'node:timers/promises';
import {fixture,ready,view} from './fixtures.mjs';

test('restores only validated ready rows for the current settings, and withdraws on unmount',async()=>{
  const state=fixture();
  state.rows.set('r1',ready());
  const page=view(state);
  await setImmediate();
  assert.equal(page.text,ready().value.text);
  assert.deepEqual(state.reads[0].query,{threadId:'main',runId:'r1',key:'composerPrediction'});
  assert.equal(state.calls.length,0);
  page.close();
  assert.equal(page.text,undefined);
  assert.equal(page.listeners.size,0);
  for(const override of [{status:'failed'},{status:'requested'},{schemaVersion:1},{settingsVersion:1},
    {settingsId:'other'},{text:{}},{text:'a\nb'},{text:''},null]){
    const data=fixture();
    const row=ready();
    if(override) Object.assign(row.value,override);
    else data.settings.value.enabled=false;
    data.rows.set('r1',row);
    const mounted=view(data);
    await setImmediate();
    assert.deepEqual(data.offers,[]);
    if(!override) assert.equal(data.reads.length,0);
    mounted.close();
  }
});

test('unmount, config changes and new runs invalidate a slow read; reconnect only restores',async()=>{
  for(const action of ['unmount','settings','next','failure']){
    const state=fixture(),pending=Promise.withResolvers();
    state.rows.set('r1',pending.promise);
    const page=view(state);
    await setImmediate();
    if(action==='unmount') page.close();
    if(action==='settings') state.settings.id='changed';
    if(action==='next') page.update('r2','generating');
    if(action==='failure') pending.reject(Error('DISCONNECTED'));
    else pending.resolve(ready('stale'));
    await setImmediate();
    assert.equal(page.text,undefined);
    page.close();
    assert.equal(state.reads[0].signal.aborted,true);
    state.settings.id='pref';
    state.rows.set('r1',ready('已保存'));
    const next=view(state);
    await setImmediate();
    assert.equal(next.text,'已保存');
    assert.equal(state.calls.length,0);
    next.close();
  }
});

test('a completion arriving before idle stays hidden until idle and a new run revokes it',async()=>{
  const state=fixture(),page=view(state);
  page.emit('run.created',{runId:'r2'});
  page.emit('run.completed',{runId:'r2'});
  await setImmediate();
  assert.equal(page.text,undefined);
  page.update('r2','idle');
  assert.equal(page.text,ready().value.text);
  page.update('r3','generating');
  page.emit('run.completed',{runId:'r2'});
  page.update('r3','idle');
  await setImmediate();
  assert.equal(page.text,undefined);
  assert.equal(state.calls.length,1);
  page.close();
});

test('restores a retained turn once after tail deletion in either event order',async()=>{
  for(const eventFirst of [true,false]){
    const state=fixture(),page=view(state,'r2');
    state.rows.set('r1',ready('重新显示'));
    await setImmediate();
    if(!eventFirst)page.update('r1','idle');
    page.emit('run.deleted',{deletedRunId:'r2',latestRunId:'r1'});
    page.emit('run.deleted',{deletedRunId:'r2',latestRunId:'r1'});
    page.update('r1','idle');
    await setImmediate();
    assert.equal(page.text,'重新显示');
    assert.equal(state.reads.length,2);
    assert.equal(state.calls.length,0);
    page.close();
  }
});
