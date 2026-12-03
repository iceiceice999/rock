import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { EVE_AGENT_SHA256 } from '../lib/noah-eve-participant.ts';
import { POOL_PROGRAMS_SHA256 } from '../lib/noah-compute-pool-digest.ts';
import { poolWorkload } from '../lib/noah-compute-pool-workloads.ts';
import { sampleSignatureInput } from '../public/noah-shared-compute/pool-programs.mjs';
import {
  PROGRAMS,
  eligible,
  explain,
  loadPrograms,
  makePoolApi,
  options,
  probe,
  processPoolLease,
  runLot,
  workLoop,
} from '../public/noah-shared-compute/pool-runner.mjs';
import { POOL_PATH, poolApp } from './fixtures/noah/compute-pool.mjs';

const runner = fileURLToPath(new URL('../public/noah-shared-compute/pool-runner.mjs', import.meta.url));
const never = new AbortController().signal;
const eveLot = { agents: ['market:tool:rockstar-csv-cleanup'], source: 'name,qty\nitem , 1\nitem , 1\nother,2' };

void test('the runner pins the same program versions as the server', () => {
  assert.equal(PROGRAMS['eve-agent-chain-v1'].sha256, EVE_AGENT_SHA256);
  assert.equal(PROGRAMS['public-text-signature-v1'].sha256, POOL_PROGRAMS_SHA256);
  execFileSync(process.execPath, ['scripts/build-noah-compute-pool.mjs', '--check'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
  });
});

void test('a device computes exactly what the server computes', async () => {
  const programs = await loadPrograms();
  assert.deepEqual(Object.keys(programs).sort(), ['eve-agent-chain-v1', 'public-text-signature-v1']);
  const eve = await runLot(programs['eve-agent-chain-v1'], eveLot, { signal: never, lotMs: 2000 });
  assert.deepEqual(eve, poolWorkload('eve-agent-chain-v1').reference(eveLot));
  const texts = sampleSignatureInput(11, 40, 50);
  const signed = await runLot(programs['public-text-signature-v1'], texts, { signal: never, lotMs: 10_000 });
  assert.deepEqual(signed, poolWorkload('public-text-signature-v1').reference(texts));
  // Japanese text, mixed case and odd spacing give the same signature on every side.
  const mixed = { docs: ['Ｎｏａｈの計算　を みんなで\n共有 する', 'noah  NOAH\tNoah', '短'] };
  assert.deepEqual(
    await runLot(programs['public-text-signature-v1'], mixed, { signal: never, lotMs: 10_000 }),
    poolWorkload('public-text-signature-v1').reference(mixed),
  );
});

void test('a lot runs isolated: no process, no network, no files, and a hard time limit', async () => {
  const fake = (body) => {
    const source = `export function run(input) { ${body} }`;
    return { source, entry: 'run', sha256: createHashHex(source) };
  };
  const probeGlobals = fake(`return {
    process: typeof process, require: typeof require, fetch: typeof fetch, Buffer: typeof Buffer,
    setTimeout: typeof setTimeout, importMeta: typeof globalThis.import, evalBlocked: (() => { try { return eval('1+1'); } catch { return 'blocked'; } })(),
    echo: input.x };`);
  assert.deepEqual(await runLot(probeGlobals, { x: 7 }, { signal: never, lotMs: 1000 }), {
    process: 'undefined', require: 'undefined', fetch: 'undefined', Buffer: 'undefined',
    setTimeout: 'undefined', importMeta: 'undefined', evalBlocked: 'blocked', echo: 7,
  });
  await assert.rejects(runLot(fake('for(;;){}'), {}, { signal: never, lotMs: 300 }));
  await assert.rejects(runLot(fake('const a=[]; for(;;) a.push(new Array(1e6).fill(1));'), {}, { signal: never, lotMs: 5000 }));
  // A program that was edited after download does not run.
  const edited = { ...probeGlobals, sha256: '0'.repeat(64) };
  await assert.rejects(runLot(edited, {}, { signal: never, lotMs: 1000 }));
  // An import inside a program is refused.
  const importing = { source: `import fs from 'node:fs'; export function run() { return 1; }`, entry: 'run' };
  importing.sha256 = createHashHex(importing.source);
  await assert.rejects(runLot(importing, {}, { signal: never, lotMs: 1000 }));
  // Stopping the runner stops the lot.
  const stop = new AbortController();
  const running = runLot(fake('for(;;){}'), {}, { signal: stop.signal, lotMs: 10_000 });
  stop.abort();
  await assert.rejects(running);
});
function createHashHex(text) {
  return execFileSync(process.execPath, ['-e', `process.stdout.write(require('crypto').createHash('sha256').update(${JSON.stringify(text)}).digest('hex'))`], { encoding: 'utf8' });
}

void test('power, heat and network are measured; a measured "no" cannot be declared away', async () => {
  const linux = (files, nmcli = { metered: 'no', type: 'wifi' }) => probe({
    platform: 'linux',
    list: async (dir) => Object.keys(files).filter((p) => p.startsWith(dir + '/')).map((p) => p.slice(dir.length + 1).split('/')[0]).filter((v, i, a) => a.indexOf(v) === i),
    read: async (path) => { if (!(path in files)) throw new Error('missing'); return files[path]; },
    execute: async (file, args) => {
      if (!nmcli) throw new Error('no NetworkManager');
      if (args.includes('status')) return `wlan0:${nmcli.type}:connected\nlo:loopback:connected (externally)`;
      return nmcli.metered;
    },
  });
  const ac = { '/sys/class/power_supply/AC/type': 'Mains', '/sys/class/power_supply/AC/online': '1', '/sys/class/power_supply/BAT0/type': 'Battery' };
  const cool = { '/sys/class/thermal/thermal_zone0/type': 'x86_pkg_temp', '/sys/class/thermal/thermal_zone0/temp': '48000' };
  assert.deepEqual(await linux({ ...ac, ...cool }), { power: 'ok', thermal: 'ok', network: 'ok' });
  const onBattery = await linux({ ...ac, '/sys/class/power_supply/AC/online': '0', ...cool });
  assert.equal(onBattery.power, 'no');
  assert.equal(eligible(onBattery, { power: true, thermal: true, network: true }), false);
  assert.equal((await linux({ ...ac, '/sys/class/thermal/thermal_zone0/type': 'x86_pkg_temp', '/sys/class/thermal/thermal_zone0/temp': '83000' })).thermal, 'no');
  assert.equal((await linux({ ...ac, ...cool }, { metered: 'yes', type: 'wifi' })).network, 'no');
  assert.equal((await linux({ ...ac, ...cool }, { metered: 'unknown', type: 'wifi' })).network, 'no');
  assert.equal((await linux({ ...ac, ...cool }, { metered: 'no', type: 'gsm' })).network, 'no');
  // A desktop or server has nothing to measure: the owner declares it, flag by flag.
  const desktop = await linux({}, null);
  assert.deepEqual(desktop, { power: 'unknown', thermal: 'unknown', network: 'unknown' });
  assert.equal(eligible(desktop), false);
  assert.equal(explain(desktop).length, 3);
  assert.equal(eligible(desktop, { power: true, thermal: true }), false);
  assert.equal(eligible(desktop, { power: true, thermal: true, network: true }), true);
  assert.deepEqual(explain(desktop, { power: true, thermal: true, network: true }), []);

  const mac = (batt, therm) => probe({ platform: 'darwin', execute: async (file, args) => (args[1] === 'batt' ? batt : therm) });
  assert.deepEqual(
    await mac("Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t100%; charged", 'CPU_Scheduler_Limit \t= 100\nCPU_Available_CPUs \t= 8\nCPU_Speed_Limit \t= 100'),
    { power: 'ok', thermal: 'ok', network: 'unknown' },
  );
  assert.equal((await mac("Now drawing from 'Battery Power'", 'CPU_Speed_Limit \t= 100')).power, 'no');
  assert.equal((await mac("Now drawing from 'AC Power'", 'CPU_Speed_Limit \t= 62')).thermal, 'no');
  assert.equal((await mac("Now drawing from 'AC Power'", 'Note: No thermal warning level has been recorded')).thermal, 'ok');
  assert.deepEqual(await probe({ platform: 'win32' }), { power: 'unknown', thermal: 'unknown', network: 'unknown' });
});

void test('command line: limits are bounded and other servers are refused', () => {
  const id = '6f1c9b1e-8a7d-4c55-9c3e-2d1f0a9b8c7d';
  const parsed = options(['--device', id.toUpperCase(), '--hours', '8', '--parallel', '2', '--max-mib', '128', '--on-ac', '--unmetered']);
  assert.deepEqual([parsed.deviceId, parsed.hours, parsed.parallel, parsed.maxMiB, parsed.declared], [id, 8, 2, 128, { power: true, network: true }]);
  assert.equal(options(['--device', id, '--api', 'http://127.0.0.1:8787/api/noah/shared-compute/pool']).api, 'http://127.0.0.1:8787/api/noah/shared-compute/pool');
  for (const bad of [[], ['--device', 'x'], ['--device', id, '--hours', '25'], ['--device', id, '--parallel', '0'], ['--device', id, '--api', 'http://example.com/x'], ['--device', id, '--api', 'ftp://127.0.0.1/'], ['--device', id, '--nope', '1']])
    assert.throws(() => options(bad), undefined, bad.join(' '));
});

void test('waiting for work does not count toward giving up on work it cannot run', async () => {
  const now = Date.now();
  const lease = (runId, workload) => ({ runId, leaseId: runId, workload, artifactSha256: 'x', input: {}, expiresAt: now + 60_000, lotMs: 100 });
  // Two polls with nothing offered, then a lot of another program, then a lot it can run.
  const replies = [
    { leases: [], retryAfterMs: 1000, now },
    { leases: [], retryAfterMs: 1000, now },
    { leases: [lease('a', 'other-v1')], retryAfterMs: 0, now },
    { leases: [lease('b', 'known-v1')], retryAfterMs: 0, now },
  ];
  const calls = [];
  const api = async (action) => {
    calls.push(action);
    if (action === 'claim') return replies.shift() ?? { leases: [], retryAfterMs: 1000, now };
    return action === 'complete' ? { state: 'accepted' } : { ok: true };
  };
  const totals = await workLoop({ api, programs: { 'known-v1': { sha256: 'x' } }, signal: never, maxLots: 2, compute: async () => ({}), pause: async () => {} });
  assert.deepEqual([totals.lots, totals.skipped, totals.accepted], [2, 1, 1]);
  assert.deepEqual(calls, ['claim', 'claim', 'claim', 'release', 'claim', 'complete']);
});

/** A runner talking to the in-process pool API. */
function runnerFor(app, device, overrides = {}) {
  return makePoolApi({
    deviceId: device.deviceId, token: device.deviceToken, maxBytes: 64 * 1024 * 1024,
    request: (url, init) => app.api(new Request(POOL_PATH, { method: init.method, headers: init.headers, body: init.body })),
    ...overrides,
  });
}
async function drain(app, device, programs, extra = {}) {
  const stop = new AbortController();
  let idle = 0;
  return workLoop({
    api: runnerFor(app, device), programs, signal: stop.signal, parallel: 3,
    pause: async () => { if (++idle >= 2) stop.abort(); },
    ...extra,
  }).catch((error) => { if (error.name !== 'AbortError') throw error; });
}

void test('two runners finish a request together, and the points move', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  await app.grant('ann', 500);
  const programs = await loadPrograms();
  const bob = await app.join('bob'), cy = await app.join('cy');
  const job = await app.request('ann', [app.eveLot(1), app.eveLot(2), app.eveLot(3), app.eveLot(4), app.eveLot(5)]);
  const texts = await app.request('ann', [sampleSignatureInput(3, 30, 40)], 'public-text-signature-v1');
  // Each runner first passes its known-answer lots, then takes real work.
  await drain(app, bob, programs);
  await drain(app, cy, programs);
  const view = await app.board('ann', job.requestId);
  assert.deepEqual([view.jobs[0].status, view.results.every((lot) => lot.verifiedBy === 'quorum')], ['done', true]);
  assert.equal((await app.board('ann', texts.requestId)).jobs[0].status, 'done');
  assert.deepEqual([await app.points('ann'), await app.points('bob'), await app.points('cy')], [440, 30, 30]);
  assert.equal((await app.store.ledger.audit()).balanced, true);
  assert.deepEqual(app.errors, []);
});

void test('a runner returns lots it cannot run, respects its lot limit, and stops when set aside', async (t) => {
  const app = poolApp(t, { canaryReward: 0, newHostCanaries: 0 });
  await app.grant('ann', 500);
  const programs = await loadPrograms();
  const bob = await app.join('bob');
  await app.request('ann', [app.eveLot(1), app.eveLot(2), app.eveLot(3)]);
  // A runner whose program file is another version gives the lot back untouched.
  const [lease] = (await bob.claim(1)).leases;
  const stale = { 'eve-agent-chain-v1': { ...programs['eve-agent-chain-v1'], sha256: 'f'.repeat(64) } };
  assert.equal(await processPoolLease({ lease, programs: stale, api: runnerFor(app, bob), signal: never }), 'skipped');
  assert.equal(app.f.sql.prepare('SELECT status FROM noah_compute_pool_runs WHERE id=?').get(lease.runId).status, 'released');
  // --max-lots 2
  const totals = await drain(app, bob, programs, { maxLots: 2, parallel: 1 });
  assert.equal(totals.lots, 2);
  // A device that returns wrong results is told so and stops asking.
  const eve = await app.join('eve');
  const lines = [];
  const liar = await drain(app, eve, programs, { log: (line) => lines.push(line), compute: async () => ({ text: 'wrong', steps: ['market:tool:rockstar-csv-cleanup'] }) });
  assert.ok(liar.lots >= 1);
  assert.ok(lines.some((line) => line.includes('参加できません')), lines.join('|'));
  // The data limit set by the owner stops the runner before it sends more.
  const tight = runnerFor(app, bob, { maxBytes: 1000 });
  await assert.rejects(tight('claim', { max: 1, workloads: ['eve-agent-chain-v1'] }, never), /通信枠/);
});

void test('end to end: real runner processes over HTTP finish other people\'s work', async (t) => {
  const app = poolApp(t, { canaryReward: 10 });
  // The clock moves in this test: runners are separate processes with real time.
  const start = Date.now() - app.f.time();
  const realNow = () => Date.now() - start;
  app.f.advance(0);
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    // Keep the fixture clock in step with real time.
    app.f.advance(realNow() - app.f.time());
    const response = await app.api(new Request(POOL_PATH, { method: req.method, headers: { 'content-type': req.headers['content-type'] ?? '' }, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined }));
    res.writeHead(response.status, { 'content-type': 'application/json' });
    res.end(await response.text());
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const api = `http://127.0.0.1:${server.address().port}/api/noah/shared-compute/pool`;

  await app.grant('ann', 1000);
  const lots = Array.from({ length: 12 }, (_, i) => app.eveLot(i));
  const job = await app.request('ann', lots);
  const texts = await app.request('ann', [sampleSignatureInput(5, 60, 40), sampleSignatureInput(6, 60, 40)], 'public-text-signature-v1');
  const children = [];
  for (const who of ['bob', 'cy', 'dee']) {
    const device = await app.join(who);
    const child = spawn(process.execPath, [runner, '--device', device.deviceId, '--api', api, '--on-ac', '--cool', '--unmetered', '--parallel', '3', '--max-lots', '40'], {
      env: { PATH: process.env.PATH, NOAH_POOL_DEVICE_TOKEN: device.deviceToken }, stdio: ['ignore', 'ignore', 'pipe'],
    });
    let log = '';
    child.stderr.on('data', (chunk) => { log += chunk; });
    children.push({ who, child, log: () => log });
  }
  t.after(() => children.forEach(({ child }) => child.kill('SIGTERM')));
  const done = async () => {
    app.f.advance(realNow() - app.f.time());
    const [a, b] = [await app.board('ann', job.requestId), await app.board('ann', texts.requestId)];
    return a.jobs[0].status === 'done' && b.jobs[0].status === 'done' ? [a, b] : null;
  };
  let views = null;
  for (let i = 0; i < 300 && !(views = await done()); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(views, 'requests did not finish in 30 s:\n' + children.map((c) => c.who + ': ' + c.log()).join('\n'));
  for (const [i, lot] of views[0].results.entries())
    assert.deepEqual(lot.result, poolWorkload('eve-agent-chain-v1').reference(lots[i]));
  assert.ok(views[0].results.every((lot) => lot.verifiedBy === 'quorum'));
  // 12 lots x 10 + 2 text lots: all of it left Ann and reached the three providers.
  const spent = job.cost + texts.cost;
  assert.equal(await app.points('ann'), 1000 - spent);
  const earned = (await Promise.all(['bob', 'cy', 'dee'].map(app.points))).reduce((a, b) => a + b, 0);
  const tests = app.f.sql.prepare("SELECT COALESCE(SUM(amount),0) n FROM noah_compute_point_ops WHERE kind='mint'").get().n;
  const fees = app.f.sql.prepare("SELECT COALESCE(SUM(amount),0) n FROM noah_compute_point_ops WHERE kind='fee'").get().n;
  assert.equal(earned + fees, spent + tests);
  assert.equal((await app.store.ledger.audit()).balanced, true);
  assert.deepEqual(app.errors, []);
  // Stopping a runner: Ctrl-C ends the process cleanly.
  for (const { child } of children) child.kill('SIGINT');
  await Promise.all(children.filter(({ child }) => child.exitCode === null).map(({ child }) => once(child, 'exit')));
});
