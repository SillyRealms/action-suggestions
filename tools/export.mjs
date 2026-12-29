import {execFileSync} from 'node:child_process';
import {copyFile, lstat, mkdir, readdir} from 'node:fs/promises';
import {constants} from 'node:fs';
import {dirname, join, relative, resolve} from 'node:path';

// Keep the same paths as the GitHub archive and the plugin manifest.
const root = resolve(import.meta.dirname, '..');
if (process.argv.length !== 3) throw Error('Usage: node tools/export.mjs <new-directory>');
const dest = resolve(process.argv[2]);
execFileSync(process.execPath, [join(root, 'tools/prepare.mjs'), '--check'], {stdio:'inherit'});

const files = ['LICENSE', 'manifest.json', 'defaults.json', 'messages.json'];
for (const folder of ['agents', 'components', 'runtime', 'locales', 'licenses']) {
  const dir = join(root, folder);
  if (!(await lstat(dir)).isDirectory()) throw Error('Invalid plugin directory: ' + folder);
  for (const entry of await readdir(dir, {recursive:true, withFileTypes:true})) {
    if (entry.isDirectory()) continue;
    if (!entry.isFile()) throw Error('Invalid plugin file: ' + entry.name);
    files.push(relative(root, join(entry.parentPath, entry.name)));
  }
}
await mkdir(dest);
for (const name of files.sort()) {
  const from = join(root, name);
  if (!(await lstat(from)).isFile()) throw Error('Invalid plugin file: ' + name);
  const to = join(dest, name);
  await mkdir(dirname(to), {recursive:true});
  await copyFile(from, to, constants.COPYFILE_EXCL);
}
console.log('Exported', files.length, 'files to', dest);
