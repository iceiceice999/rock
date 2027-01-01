import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { checkRuntimeManifest } from '../scripts/stage-eve-local-runtime.mjs';
import { WLLAMA, WLLAMA_COMPAT } from '../toolkits/noah-llm-trial/build.mjs';

const fixtureRoot = resolve('work/eve-runtime-tests');
function fixture(t) {
  mkdirSync(fixtureRoot, {recursive: true});
  const dir = mkdtempSync(join(fixtureRoot, 'verify-'));
  t.after(() => {
    const target = resolve(dir);
    assert.ok(target.startsWith(fixtureRoot + sep));
    rmSync(target, {recursive: true, force: true});
  });
  const assets = {
    'engine.js': Buffer.from('export const fixture = true;\n'),
    'LICENSE.txt': Buffer.from('Fixture license notice.\n'),
    'wllama.wasm': Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]),
    'wllama-compat.wasm': Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]),
  };
  for (const [name, bytes] of Object.entries(assets)) writeFileSync(join(dir, name), bytes);
  const manifest = {
    schema: 'eve-local-runtime/1',
    packages: [WLLAMA, WLLAMA_COMPAT].map(p => ({name: p.name, version: p.version, integrity: p.integrity, url: `https://registry.npmjs.org/${p.name}/-/${p.name.split('/').at(-1)}-${p.version}.tgz`})),
    files: Object.entries(assets).map(([name, bytes]) => ({path: name, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex')})),
  };
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
  return {dir, manifest};
}

void test('runtime verification accepts matching pinned sources and file contents', t => {
  const {dir, manifest} = fixture(t);
  assert.deepEqual(checkRuntimeManifest(dir), manifest);
});

void test('runtime verification rejects a changed engine even when its size is unchanged', t => {
  const {dir} = fixture(t);
  const engine = readFileSync(join(dir, 'engine.js'));
  engine[engine.length - 2] ^= 1;
  writeFileSync(join(dir, 'engine.js'), engine);
  assert.throws(() => checkRuntimeManifest(dir), /integrity mismatch: engine\.js/);
});

void test('runtime verification rejects missing compatibility WASM', t => {
  const {dir} = fixture(t);
  rmSync(join(dir, 'wllama-compat.wasm'));
  assert.throws(() => checkRuntimeManifest(dir), /ENOENT/);
});

void test('runtime verification rejects a source version change or a manifest path escape', t => {
  const {dir, manifest} = fixture(t);
  manifest.packages[0].version = '0.0.0';
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
  assert.throws(() => checkRuntimeManifest(dir), /does not match the pinned packages/);
  manifest.packages[0].version = WLLAMA.version;
  manifest.files[0].path = '../engine.js';
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
  assert.throws(() => checkRuntimeManifest(dir), /does not match the pinned packages/);
});

void test('a fresh release retains only approved adapters and never replaces an existing file',async t=>{
  const {stageEveRelease} = await import('../scripts/stage-eve-release.mjs');
  const {dir} = fixture(t);
  const output = join(dir,'output');
  const pins = ['a.gguf','b.gguf','old.gguf'].map(name=>{
    const bytes = Buffer.from(name);
    writeFileSync(join(dir,name),bytes);
    return {name, bytes:bytes.length, sha:createHash('sha256').update(bytes).digest('hex')};
  });
  writeFileSync(join(dir,'B-D.gguf'),'not approved');
  assert.equal(stageEveRelease(output,undefined,pins),0);
  assert.equal(stageEveRelease(output,dir,pins),3);
  assert.throws(()=>readFileSync(join(output,'B-D.gguf')),/ENOENT/);
  for(const {name} of pins) assert.equal(readFileSync(join(output,name),'utf8'),name);
  assert.equal(stageEveRelease(output,undefined,pins),3);
  writeFileSync(join(output,'a.gguf'),'X.gguf');
  assert.throws(()=>stageEveRelease(output,dir,pins),/digest mismatch/);
  assert.equal(readFileSync(join(output,'a.gguf'),'utf8'),'X.gguf');
  writeFileSync(join(output,'B-D.gguf'),'not approved');
  assert.throws(()=>stageEveRelease(output,dir,pins),/Unapproved/);
});

void test('a missing or altered release file stops the entire copy before the first write', async t=>{
  const {stageEveRelease} = await import('../scripts/stage-eve-release.mjs');
  const {dir} = fixture(t);
  const output = join(dir,'output');
  const pins = ['a.gguf','b.gguf'].map(name=>({name,bytes:1,sha:createHash('sha256').update('a').digest('hex')}));
  writeFileSync(join(dir,'a.gguf'),'a');
  assert.throws(()=>stageEveRelease(output,dir,pins),/ENOENT/);
  writeFileSync(join(dir,'b.gguf'),'b');
  assert.throws(()=>stageEveRelease(output,dir,pins),/digest mismatch/);
  assert.throws(()=>readFileSync(join(output,'a.gguf')),/ENOENT/);
  mkdirSync(output);
  writeFileSync(join(output,'a.gguf'),'a');
  assert.throws(()=>stageEveRelease(output,undefined,pins),/Incomplete/);
});

void test('a release adapter cannot be substituted with a symbolic link on macOS or Linux',
  {skip:process.platform==='win32'}, async t=>{
    const {stageEveRelease} = await import('../scripts/stage-eve-release.mjs');
    const {dir} = fixture(t);
    writeFileSync(join(dir,'original'),'x');
    symlinkSync('original', join(dir,'linked.gguf'));
    const pin={name:'linked.gguf',bytes:1,sha:createHash('sha256').update('x').digest('hex')};
    assert.throws(()=>stageEveRelease(join(dir,'output'),dir,[pin]),{code:'ELOOP'});
  });
