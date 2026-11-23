import test from 'node:test';
import assert from 'node:assert/strict';
import { auditNoahContainerArgs, auditNoahVmArgs } from '../lib/noah-screenless-audit.mjs';
import { containerArgs, engineArgs, runIsolatedProtocol } from '../scripts/noah-isolated-runtime.mjs';
import { checkNoahScreenless } from '../scripts/check-noah-screenless.mjs';

void test('all shipped recipe, source, desktop and VM launch configurations protect the host', () => {
  const results = checkNoahScreenless(); assert.equal(results.length, 19);
  for (const result of results) assert.deepEqual(result.violations, [], result.name);
});
void test('regressions cannot expose host display, input, sound, files, network or privileges', () => {
  const base = containerArgs('noah-test', 'image');
  const add = (...flags) => [...base.slice(0, -1), ...flags, 'image'];
  const remove = (flag, count = 2) => { const args = [...base]; args.splice(args.indexOf(flag), count); return args; };
  const replace = (flag, value) => { const args = [...base]; args[args.indexOf(flag) + 1] = value; return args; };
  const bad = [add('--env', 'DISPLAY=:0'), add('-v', '/Users:/host'), add('--mount', 'type=bind,src=/Users,dst=/host'),
    replace('--network', 'host'), remove('--network'), add('--privileged'), add('--device', '/dev/input'),
    add('--cap-add', 'SYS_ADMIN'), replace('--user', '0:0'), remove('--read-only', 1),
    add('--mount', 'type=volume,src=socket,dst=/var/run/docker.sock'), add('--mount', 'type=volume,src=x,dst=/tmp/.X11-unix'),
    add('-p', '5900:5900'), remove('--memory'), add('--env', 'PULSE_SERVER=host'), add('--env-file', '/host/env'),
    add('-v/Users:/host'), add('--read-only=false'), add('--security-opt', 'seccomp=unconfined'), add('--env', 'SSH_AUTH_SOCK'),
    add('--net', 'host'), add('--publish-all'), add('--mount', 'type=volume,src=x,dst=/host,volume-opt=device=/Users')];
  for (const args of bad) assert.ok(auditNoahContainerArgs(args).length, JSON.stringify(args));
});
void test('unsafe runtime arguments fail before spawning', () => {
  let spawned = false;
  assert.throws(() => runIsolatedProtocol({ root: '/unused', args: [...containerArgs('noah-test', 'image'), '--env', 'DISPLAY=:0'],
    request: {}, signal: new AbortController().signal, spawnProcess: () => { spawned = true; } }), /保護/);
  assert.equal(spawned, false);
});
void test('VM cannot gain host mounts, agent forwarding or host network addresses', () => {
  assert.deepEqual(auditNoahVmArgs(engineArgs()), []);
  for (const tail of [['--mount', '/Users'], ['--mount=/Users'], ['--ssh-agent'], ['--network-address=true'], ['--network-host-addresses']])
    assert.ok(auditNoahVmArgs([...engineArgs(), ...tail]).length);
});
