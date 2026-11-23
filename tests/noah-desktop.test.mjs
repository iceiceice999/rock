import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { parseNoahRuntime, noahRuntimeWorkspace } from '../lib/noah-runtime-contract.mjs';
import { parseTerminalRuntime } from '../lib/noah-terminal-contract.mjs';
import { parseNoahAgentManifest } from '../lib/noah-agent-upload.ts';
import { noahTerminalTemplate } from '../lib/noah-terminal-template.ts';
import { terminalSource, terminalContainerArgs } from '../scripts/noah-terminal-runtime.mjs';
import { createTerminalInstallations } from '../scripts/noah-terminal-installations.mjs';
import { sha256 } from '../scripts/noah-source-fetch.mjs';

const runtime = { schema: 'noah-desktop/1', language: 'python', entrypoint: 'main.py', model: 'none' };
void test('desktop is explicit and does not silently extend terminal declarations', async () => {
  assert.deepEqual(parseNoahRuntime(runtime), runtime);
  assert.throws(() => parseTerminalRuntime(runtime));
  const template = noahTerminalTemplate('python'); template.manifest.runtime = runtime;
  assert.deepEqual(parseNoahAgentManifest(template.manifest).runtime, runtime);
  const source = await terminalSource(template.name, template.bytes, sha256(template.bytes), runtime);
  assert.equal(source.runtime.schema, 'noah-desktop/1');
  const workspace = noahRuntimeWorkspace(runtime);
  assert.equal(workspace.surface, 'screen'); assert.equal(workspace.hostInput, false);
  assert.equal(workspace.hostClipboard, false); assert.equal(workspace.isolation.hostDesktop, false);
  for (const patch of [{ language: 'node' }, { display: ':0' }, { image: 'arbitrary' }, { entrypoint: '../host.py' }, { model: 'remote' }, { schema: 'noah-desktop/2' }])
    assert.throws(() => parseNoahRuntime({ ...runtime, ...patch }));
  assert.throws(() => parseNoahRuntime(Object.assign([], runtime)));
  assert.throws(() => parseNoahAgentManifest({ ...template.manifest, permissions: ['network'] }));
});
void test('guest display launches without host display sockets or viewer ports', () => {
  const volume = `noah-terminal-${randomUUID()}`;
  const args = terminalContainerArgs('run', 'image', volume, { root: '' }, 'main.py', 'python', false, true);
  assert.ok(args.includes('/opt/noah/desktop_runner.py')); assert.equal(args.at(-1), '/input/main.py');
  assert.equal(args[args.indexOf('--network') + 1], 'none');
  assert.equal(args[args.indexOf('--user') + 1], '10001:10001');
  assert.ok(args.includes('DISPLAY=')); assert.equal(args.includes('DISPLAY=:99'), false);
  assert.equal(args.includes('--publish'), false); assert.equal(args.includes('--device'), false);
  const stage = terminalContainerArgs('stage', 'image', volume, { root: '' }, 'main.py', 'python', true, true);
  assert.equal(stage.includes('/opt/noah/desktop_runner.py'), false);
});
void test('fixed desktop connection preserves revocation and owner-scoped stop', async () => {
  const template = noahTerminalTemplate('python'); template.manifest.runtime = runtime;
  const id = randomUUID(), scope = 'owner'; let revoked = false, stopped = 0, definition;
  const agent = { id, uploadState: 'ready', manifest: template.manifest, manifestSha256: 'a'.repeat(64), source: { name: template.name, sha256: sha256(template.bytes) } };
  const installations = createTerminalInstallations({ root: '/unused', prepare: async input => {
    definition = input.definition; return { execution: { image: 'sha256:' + 'b'.repeat(64), workspace: noahRuntimeWorkspace(runtime) }, stop: async () => { stopped++; } };
  } });
  const load = async () => { if (revoked) throw new Error('revoked'); return { agent, bytes: template.bytes }; };
  await installations.connect(scope, id, load);
  for (let i = 0; i < 100 && (await installations.get(scope, id)).busy; i++) await new Promise(r => setTimeout(r, 1));
  const connected = await installations.get(scope, id);
  assert.equal(connected.state, 'connected'); assert.match(connected.message, /仮想画面/); assert.deepEqual(definition, runtime);
  await assert.rejects(installations.execution('other', id));
  revoked = true; await assert.rejects(installations.execution(scope, id), /revoked/);
  await installations.disconnect(scope, id); assert.equal(stopped, 1); await installations.close();
});
void test('guest startup failure, display loss and cancellation are fail-closed', () => {
  execFileSync('python3', ['-B', 'tests/noah-desktop-guest.py'], { cwd: new URL('..', import.meta.url), encoding: 'utf8', timeout: 15000, stdio: 'pipe' });
});
