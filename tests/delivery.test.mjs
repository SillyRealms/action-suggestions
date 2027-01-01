import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp, readFile, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {test} from 'node:test';
import {manifest, root} from './fixtures.mjs';

test('the release manifest points at runnable entries and translated resources', async () => {
  assert.equal(manifest.id, 'sillyrealms/action-suggestions');
  assert.equal(manifest.specVersion, '0.4');
  assert.deepEqual(manifest.pages, {settings:'components/Setting.tsx'});
  assert.equal(Object.hasOwn(manifest,'settings'), false);
  assert.equal(manifest.pinned, undefined);
  assert.equal(manifest.license, 'Apache-2.0');
  assert.equal(manifest.minHostVersion, '0.1.0');
  assert.equal(Object.hasOwn(manifest, 'source'), false);
  assert.equal(manifest.version,'0.0.10');
  assert.equal(Object.hasOwn(manifest,'runtime'),false);
  assert.deepEqual(manifest.agents,['suggestions','prediction'].map(id=>({id,path:'agents/'+id+'.json',install:false})));
  for(const {id,path} of manifest.agents){
    const definition = JSON.parse(await readFile(new URL(path, root),'utf8'));
    assert.equal(definition.id,id);
    assert.equal(definition.specVersion,'1.1');
    assert.equal(definition.useWorld,false);
    assert.deepEqual(definition.plugins,[]);
    assert.deepEqual(definition.context,{maxContextTokens:32768,maxOutputTokens:512});
  }
  for (const slot of manifest.ui.slots) {
    assert.deepEqual(Object.keys(slot).sort(), ['component', 'id', 'name', 'slot']);
  }
  for (const name of [...manifest.agents.map(a=>a.path), manifest.pages.settings, ...manifest.ui.components.map(c=>c.path),
    ...Object.values(manifest.locales)]) {
    assert.ok((await readFile(new URL(name, root))).length, name);
  }
});

test('export keeps only package inputs, preserves bytes and refuses to overwrite an existing directory', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'sr-actions-'));
  t.after(() => rm(temp, {recursive:true, force:true}));
  const target = join(temp, 'snapshot');
  const run = () => spawnSync(process.execPath, [resolve(import.meta.dirname, '../tools/export.mjs'), target],
    {cwd:temp, encoding:'utf8'});
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const entries = (await readdir(target)).sort();
  assert.deepEqual(entries, ['LICENSE','agents','components','defaults.json','licenses','locales','manifest.json','messages.json']);
  for (const item of await readdir(target, {recursive:true, withFileTypes:true})) {
    if (!item.isFile()) continue;
    const dest = join(item.parentPath, item.name);
    const name = dest.slice(target.length+1);
    assert.deepEqual(await readFile(dest), await readFile(new URL(name, root)));
  }
  for (const path of [...manifest.agents.map(a=>a.path), manifest.pages.settings, ...manifest.ui.components.map(c=>c.path)]) {
    assert.deepEqual(await readFile(join(target, path)), await readFile(new URL(path, root)));
  }
  assert.notEqual(run().status, 0);
});
