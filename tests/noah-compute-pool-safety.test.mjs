import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { POOL_DEFAULTS } from '../lib/noah-compute-pool-config.ts';
import { poolInputHoldsSecret } from '../lib/noah-compute-pool-secrets.ts';
import { poolHash, poolWorkload } from '../lib/noah-compute-pool-workloads.ts';
import { sampleSignatureInput } from '../public/noah-shared-compute/pool-programs.mjs';
import { ALL_WORKLOADS, jobConsent, poolApp } from './fixtures/noah/compute-pool.mjs';

// R-noah-compute-pool-06 and the conditions of the ruling's chapter 7 (千人が使っても壊れない条件).
// Every key below is made up and put together here, so no scanner mistakes it for a real one.
const MIN = 60_000;
const x = (n, c = 'x') => c.repeat(n);
const SECRETS = [
  'sk-' + x(24),
  'sk-proj-' + x(8, 'a1'),
  'sk_' + 'live_' + x(12, 'a1'),
  'gh' + 'p_' + x(18, 'a1'),
  'github' + '_pat_' + x(12, 'a1'),
  'xox' + 'b-' + x(8, '12') + '-' + x(8, 'ab'),
  'AK' + 'IA' + x(16, 'A'),
  'AI' + 'za' + x(35, 'b'),
  'ey' + 'J' + x(20, 'a') + '.' + x(20, 'b') + '.' + x(20, 'c'),
  '-----BEGIN ' + 'RSA PRIVATE KEY-----',
  'Authorization: Bearer ' + x(12, 'a1'),
  'Cookie: sid=' + x(6, 'a1'),
  'Set-Cookie: theme=dark; Path=/',
  'sessionid=' + x(8, 'a1'),
  'PHPSESSID=' + x(8, 'a1'),
  'password: ' + 'fake1234',
  'password=' + x(12, 'z'),
  '"password":"' + 'fake1234"',
  'DB_PASSWORD=' + 'fake1234',
  'api_key=' + x(16, 'k'),
  'access token: ' + x(8, 'a1'),
  'token=' + x(8, 'a1'),
  'PIN: ' + '0000',
  'OTP=' + '000000',
  '暗証番号は' + '0000',
  '暗証番号：' + '００００',
  'パスワードは「' + 'fake1234」です',
  '認証コード: ' + '000000',
  'ｐａｓｓｗｏｒｄ：' + 'ｆａｋｅ１２３４',
  'APIキー: ' + x(8, 'a1'),
  'postgres://' + 'user:' + 'fake@db.example.com/app',
  'redis://' + ':' + 'fake1234@cache.example.com:6379',
  'Authorization: ' + 'Basic ' + x(6, 'aB') + '==',
  'aws_secret' + '_access_key=' + x(20, 'a/'),
  'SecretAccess' + 'Key: ' + x(20, 'a1'),
  'np' + 'm_' + x(36, 'a'),
  'ya' + '29.' + x(12, 'a1'),
  'https://hooks.slack' + '.com/services/' + x(9, 'T') + '/' + x(9, 'B') + '/' + x(24),
  'pwd=' + 'fake1234',
  'pass\u200bword: ' + 'fake\u20601234',
  'パス\u200dワードは' + 'fake1234',
];
const ORDINARY = [
  'パスワードの決め方と、暗証番号を忘れた時の手続き',
  'パスワードは8文字以上にしてください。', 'パスワードは12-16文字です。', 'パスワードは2024年に変更しました。',
  '暗証番号は4桁です。', '暗証番号は同じ数字の並びを避けてください。',
  'トークンはJSON形式です。', 'トークンは4096個まで使えます。', 'APIキーはGoogle Cloudで発行します。', '合言葉は「やま」と「かわ」',
  'Password: required', 'Password: 8-16 characters', 'password reset guide', 'How to choose a strong password',
  'Session: Introduction to databases', 'Session: 2025-2026', 'Secret: ingredients of the soup', 'Authorization: necessary',
  'PWD=/home/user/project1', 'pwd: C:\\work\\2024', 'pwd: print the current folder', 'npm_config_registry', 'npm_lifecycle_event',
  'Authorization: Basic Information', 'Authorization: Basic plan', 'https://example.com:8080/@user', 'mail to: info@example.com',
  'https://example.com/a:b@c', 'https://hooks.slack.com/services/ の作り方', '家族 👨\u200d👩\u200d👧 の予定',
  'max token: 4096', 'token: https://example.com/docs/2024', 'Tokens: 128000', 'seed: 12345678',
  'the ring bearer responsibilities', 'Bearer transportation', 'sk-learning-resources-guide', 'hf_transformers_cache',
  'Chocolate cookie: butter, sugar, 200g flour', 'cookie policy', 'Pin: GPIO17', 'pin 4 of the connector', 'PIN: 3.1415',
  '注文番号: 20261225-0001、電話 03-0000-0000', 'https://example.com/?page=2&sort=asc', 'sha256 ' + x(32, 'a1'),
];
const jobs = (app) => app.f.sql.prepare('SELECT count(*) n FROM noah_compute_pool_jobs WHERE canary=0').get().n;
const csv = (cell) => ({ agents: ['market:tool:rockstar-csv-cleanup'], source: 'name,note\nitem , ' + cell });
const balanced = async (app) => {
  const audit = await app.store.ledger.audit();
  assert.equal(audit.balanced, true, JSON.stringify(audit));
  assert.deepEqual(app.errors, []);
};
const proven = async (app, names) => {
  const devices = [];
  for (const who of names) {
    const device = await app.join(who);
    await device.prove();
    devices.push(device);
  }
  return devices;
};

void test('key-like text is seen; ordinary public text about keys is not', () => {
  for (const text of SECRETS) {
    assert.equal(poolInputHoldsSecret({ docs: ['ok', '前の文。 ' + text + ' 後の文'] }), true, text);
  }
  for (const text of ORDINARY) assert.equal(poolInputHoldsSecret({ docs: [text] }), false, text);
  // What the pool's own programs produce passes.
  for (const id of ALL_WORKLOADS)
    for (let seed = 0; seed < 300; seed++) assert.equal(poolInputHoldsSecret(poolWorkload(id).sample(seed)), false);
  assert.equal(poolInputHoldsSecret(sampleSignatureInput(1, 200, 60)), false);
  // So does every string of the published tool descriptions.
  const strings = [];
  const walk = (value) => typeof value === 'string' ? strings.push(value) : value && typeof value === 'object' && Object.values(value).forEach(walk);
  walk(JSON.parse(readFileSync(new URL('../data/noah-tool-plain-ja.json', import.meta.url), 'utf8')));
  assert.ok(strings.length > 1000);
  assert.deepEqual(strings.filter((text) => poolInputHoldsSecret(text)), []);
});

void test('the check stays fast on long inputs made of repeated labels', () => {
  const started = performance.now();
  for (const part of ['token=', 'password:', 'cookie:', 'cookie:a', 'eyJ', 'eyJaaaaaaaa-', 'eyJaaaaaaaa.', 'sk-', 'Bearer ', '-----BEGIN ', 'パスワードは', 'a', 'a://', 'a://:', 'a://a:a', 'pwd=', 'npm_', 'ya29.', 'authorization: basic ', 'hooks.slack.com/services/a/', 'secret_access_key', '\u200b'])
    poolInputHoldsSecret({ docs: [part.repeat(Math.ceil(256 * 1024 / part.length))] });
  assert.ok(performance.now() - started < 5_000, 'took ' + Math.round(performance.now() - started) + ' ms');
});

void test('a person\'s request holding key-like text is refused, takes no points and reaches no device', async (t) => {
  const app = poolApp(t, { canaryReward: 0, expressEnabled: true }, { expressEntitled: async () => true });
  await app.grant('ann', 1000);
  const [bob] = await proven(app, ['bob']);
  for (const text of SECRETS)
    for (const [workload, lot] of [['public-text-signature-v1', { docs: ['公開の文', text] }], ['eve-agent-chain-v1', csv(text)]]) {
      // One bad lot refuses the whole request, wherever it is.
      const good = workload === 'eve-agent-chain-v1' ? app.eveLot(1) : { docs: ['公開の文'] };
      const sent = await app.send('ann', { action: 'submit', requestId: crypto.randomUUID(), workload, lots: [good, lot], ...jobConsent });
      assert.equal(sent.status, 403, text);
      assert.match(sent.data.error, /鍵/);
      assert.equal(sent.data.error.includes(text), false);
    }
  const fast = await app.send('ann', { action: 'submit', requestId: crypto.randomUUID(), workload: 'eve-agent-chain-v1', lots: [csv(SECRETS[0])], speed: 'express', ...jobConsent });
  assert.equal(fast.status, 403);
  assert.equal(jobs(app), 0);
  assert.equal(await app.points('ann'), 1000);
  assert.deepEqual((await bob.claim()).leases, []);
  // Ordinary text is still accepted.
  await app.request('ann', [{ docs: ORDINARY }], 'public-text-signature-v1');
  assert.equal(jobs(app), 1);
  await balanced(app);
});

void test('company work holding key-like text is refused even when it is declared public', async (t) => {
  const app = poolApp(t, { canaryReward: 0, companyEnabled: true, companyMintDaily: 1000, companyBacklogMax: 10 });
  const [bob] = await proven(app, ['bob']);
  await app.store.mintCompany(200, 'mint-1', app.f.time());
  const send = (docs, requestId = crypto.randomUUID()) => app.store.submitCompany({
    requestId, workloadId: 'public-text-signature-v1', lots: [{ docs }],
    placement: { placement: 'grid_allowed' }, dataScope: 'public', deadlineClass: 'now', now: app.f.time(),
  });
  for (const text of SECRETS) await assert.rejects(() => send(['公開の文', text]), (error) => error.status === 403, text);
  assert.equal(jobs(app), 0);
  assert.deepEqual((await bob.claim()).leases, []);
  assert.equal((await send(ORDINARY)).already, false);
  await balanced(app);
});

void test('a retry of a request accepted before the check existed returns that job; a new one is refused', async (t) => {
  const app = poolApp(t, { canaryReward: 0, companyEnabled: true, companyMintDaily: 1000, companyBacklogMax: 10 });
  await app.grant('ann', 1000);
  await app.store.mintCompany(200, 'mint-1', app.f.time());
  const workload = 'public-text-signature-v1';
  const lots = [{ docs: [SECRETS[0]] }];
  const company = (requestId) => app.store.submitCompany({
    requestId, workloadId: workload, lots, placement: { placement: 'grid_allowed' }, dataScope: 'public', deadlineClass: 'now', now: app.f.time(),
  });
  // Make accepted jobs of an earlier version: submit plain text, then store the hash of the other input.
  const old = await app.request('ann', [{ docs: ['公開の文'] }], workload);
  const oldCompany = await app.store.submitCompany({
    requestId: 'old', workloadId: workload, lots: [{ docs: ['公開の文'] }], placement: { placement: 'grid_allowed' }, dataScope: 'public', deadlineClass: 'now', now: app.f.time(),
  });
  const inputHash = await poolHash({ workload, lots });
  for (const id of [old.jobId, oldCompany.jobId]) app.f.sql.prepare('UPDATE noah_compute_pool_jobs SET input_hash=? WHERE id=?').run(inputHash, id);
  const points = await app.points('ann');
  assert.equal((await app.request('ann', lots, workload, old.requestId)).jobId, old.jobId);
  const again = await company('old');
  assert.deepEqual([again.jobId, again.already], [oldCompany.jobId, true]);
  // The same input under a new number is refused before anything is written or charged.
  const fresh = await app.send('ann', { action: 'submit', requestId: crypto.randomUUID(), workload, lots, ...jobConsent });
  assert.equal(fresh.status, 403);
  await assert.rejects(() => company('new'), (error) => error.status === 403);
  assert.equal(jobs(app), 2);
  assert.equal(await app.points('ann'), points);
  await balanced(app);
});

void test('the same request sent twenty times at once makes one job and takes the points once', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  await app.grant('ann', 1000);
  const requestId = crypto.randomUUID();
  const sent = await Promise.all(Array.from({ length: 20 }, () => app.request('ann', [app.eveLot(1)], 'eve-agent-chain-v1', requestId)));
  assert.equal(new Set(sent.map((job) => job.jobId)).size, 1);
  assert.equal(jobs(app), 1);
  assert.equal(await app.points('ann'), 990);
  await balanced(app);
});

void test('the same result sent again, at once or later, adds points once', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  await app.grant('ann', 1000);
  const [bob, cy] = await proven(app, ['bob', 'cy']);
  await app.request('ann', [app.eveLot(1)]);
  const [a] = (await bob.claim()).leases;
  const [b] = (await cy.claim()).leases;
  await Promise.all([bob.finish(a), bob.finish(a), bob.finish(a)]);
  const replies = await Promise.all([cy.finish(b), cy.finish(b), cy.finish(b)]);
  for (const reply of replies) assert.equal(reply.status, 200, JSON.stringify(reply.data));
  app.f.advance(MIN);
  for (const again of [await bob.finish(a), await cy.finish(b)])
    assert.deepEqual([again.status, again.data.state], [200, 'accepted']);
  assert.deepEqual([await app.points('bob'), await app.points('cy'), await app.points('ann')], [5, 5, 990]);
  assert.equal(app.f.sql.prepare("SELECT count(*) n FROM noah_compute_point_ops WHERE kind='earn'").get().n, 2);
  await balanced(app);
});

void test('a normal lot that waited over ten minutes has the rank of express, still before company work', async (t) => {
  assert.equal(POOL_DEFAULTS.normalAgingMs, 10 * MIN); // 候補
  const firstOwner = async (waitMs) => {
    const app = poolApp(t, { canaryReward: 0, expressEnabled: true, companyEnabled: true, companyMintDaily: 1000, companyBacklogMax: 10 }, { expressEntitled: async () => true });
    const [device] = await proven(app, ['dee']);
    await app.grant('ann', 1000);
    await app.grant('bob', 1000);
    await app.store.mintCompany(200, 'mint-1', app.f.time());
    // The company's deadline is the earliest, and it is the oldest: it still goes last.
    await app.store.submitCompany({
      requestId: 'company-1', workloadId: 'public-text-signature-v1', lots: [{ docs: ['a'] }],
      placement: { placement: 'grid_allowed' }, dataScope: 'public', deadlineClass: 'now', now: app.f.time(),
    });
    app.f.advance(1000);
    const normal = await app.request('bob', [app.eveLot(1)]);
    app.f.advance(waitMs);
    const express = await app.ok('ann', { action: 'submit', requestId: crypto.randomUUID(), workload: 'eve-agent-chain-v1', lots: [app.eveLot(2)], speed: 'express', ...jobConsent });
    const order = [];
    for (let i = 0; i < 3; i++) {
      const [lease] = (await device.claim(1)).leases;
      const { jobId } = app.f.sql.prepare('SELECT job_id AS jobId FROM noah_compute_pool_runs WHERE id=?').get(lease.runId);
      order.push(jobId === normal.jobId ? 'normal' : jobId === express.jobId ? 'express' : 'company');
      await device.finish(lease);
    }
    return order;
  };
  assert.deepEqual(await firstOwner(10 * MIN - 1), ['express', 'normal', 'company']);
  // Same rank: the one that came first goes first.
  assert.deepEqual(await firstOwner(10 * MIN), ['normal', 'express', 'company']);
});

void test('a lot five devices walked away from is offered no more, and its points come back', async (t) => {
  assert.equal(POOL_DEFAULTS.maxRunsPerLot, 5);
  const app = poolApp(t, { canaryReward: 0 });
  await app.grant('ann', 1000);
  const devices = await proven(app, ['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
  const job = await app.request('ann', [app.eveLot(1)]);
  for (const device of devices.slice(0, 5)) {
    // Each time the lease runs out, the same lot goes to the next device.
    const { leases } = await device.claim();
    assert.equal(leases.length, 1);
    app.f.advance(POOL_DEFAULTS.leaseMs + 1);
    await app.store.sweep(app.f.time());
  }
  assert.deepEqual((await devices[5].claim()).leases, []);
  app.f.advance(POOL_DEFAULTS.jobTtlMs);
  const view = await app.board('ann', job.requestId);
  assert.deepEqual([view.jobs[0].status, view.jobs[0].paid, view.jobs[0].refunded, view.points.total], ['expired', 0, 10, 1000]);
  await balanced(app);
});

void test('waiting devices are told different times, at most a fifth shorter than the base', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  const devices = await proven(app, Array.from({ length: 12 }, (_, i) => 'p' + i));
  const waits = async () => {
    const out = [];
    for (const device of devices) out.push((await device.claim()).retryAfterMs);
    return out;
  };
  const check = (list, base) => {
    for (const ms of list) assert.ok(Number.isInteger(ms) && ms >= base * 0.8 && ms <= base, base + ': ' + ms);
    assert.ok(new Set(list).size >= 6, list.join());
  };
  const quiet = await waits();
  check(quiet, 15_000);
  assert.deepEqual(await waits(), quiet); // fixed per device
  // Work exists, but every owner already holds or finished it.
  await app.grant('ann', 1000);
  await app.request('ann', [app.eveLot(1)]);
  for (const device of devices.slice(0, 2)) assert.equal((await device.claim()).leases.length, 1);
  const busy = [];
  for (const device of devices.slice(2)) busy.push((await device.claim()).retryAfterMs);
  check(busy, 3_000);
});

void test('a device owner is never told who asked, while the pool keeps the record', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  await app.grant('ann-requester', 1000);
  const scope = await ownerScopeFor('ann-requester');
  const [bob, cy] = await proven(app, ['bob', 'cy']);
  const job = await app.request('ann-requester', [app.eveLot(1)]);
  const seen = [];
  const claims = [];
  for (const device of [bob, cy]) {
    const reply = await device.claim();
    assert.equal(reply.leases.length, 1);
    claims.push([device, reply.leases[0]]);
    seen.push(reply);
    assert.deepEqual(Object.keys(reply.leases[0]).sort(), ['artifactSha256', 'expiresAt', 'input', 'leaseId', 'lotMs', 'runId', 'workload']);
    seen.push((await device.call('heartbeat', { runId: reply.leases[0].runId, leaseId: reply.leases[0].leaseId })).data);
  }
  for (const [device, lease] of claims) seen.push((await device.finish(lease)).data);
  for (const who of ['bob', 'cy']) seen.push(await app.board(who));
  const text = JSON.stringify(seen);
  for (const hidden of ['ann-requester', scope, job.jobId, job.requestId]) assert.equal(text.includes(hidden), false, hidden);
  assert.deepEqual(
    { ...app.f.sql.prepare("SELECT count(*) AS n,min(j.owner_scope) AS owner FROM noah_compute_pool_runs r JOIN noah_compute_pool_jobs j ON j.id=r.job_id WHERE j.id=? AND r.status='accepted'").get(job.jobId) },
    { n: 2, owner: scope },
  );
});
