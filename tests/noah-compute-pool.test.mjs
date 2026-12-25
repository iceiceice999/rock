import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computePoolAccess } from '../lib/noah-compute-pool-access.ts';
import { requestUser } from '../lib/request-auth.ts';
import { NOAH_COMPUTE_SHARE_MESSAGES } from '../lib/noah-i18n-compute-share.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { jstMonthEnd, POOL_SYSTEM } from '../lib/noah-compute-pool-config.ts';
import { poolWorkload } from '../lib/noah-compute-pool-workloads.ts';
import {
  sampleSignatureInput,
  signatureUnits,
} from '../public/noah-shared-compute/pool-programs.mjs';
import {
  ALL_WORKLOADS,
  hostConsent,
  jobConsent,
  poolApp,
} from './fixtures/noah/compute-pool.mjs';

const MIN = 60_000;
const count = (f, sql, ...args) => f.sql.prepare(sql).get(...args).n;
const balanced = async (app) => {
  const audit = await app.store.ledger.audit();
  assert.equal(audit.balanced, true, JSON.stringify(audit));
  assert.deepEqual(app.errors, []);
  return audit;
};
/** Requester "ann" with points, and proven devices of the named providers. */
async function pool(t, providers = ['bob', 'cy'], overrides = {}) {
  const app = poolApp(t, { canaryReward: 0, ...overrides });
  await app.grant('ann', 1000);
  const devices = {};
  for (const who of providers) {
    devices[who] = await app.join(who);
    await devices[who].prove();
  }
  return { app, ...devices };
}

void test('closed by default; an allowlist limits a staged trial', async (t) => {
  const shut = poolApp(t, {}, { closed: true });
  assert.deepEqual((await shut.view('ann')).data.open, false);
  assert.equal((await shut.send('ann', { action: 'giftRedeem', code: 'x' })).status, 503);

  const staged = poolApp(t, { owners: [await ownerScopeFor('ann')] });
  assert.equal((await staged.view('ann')).status, 200);
  assert.equal((await staged.view('zed')).status, 403);
  assert.equal(
    (await staged.send('zed', { action: 'enroll', deviceId: crypto.randomUUID(), kind: 'node', ...hostConsent })).status,
    403,
  );
  assert.equal((await staged.view(null)).status, 401);
});

void test('starter points and the monthly base are each granted once', async (t) => {
  let month = 'sub-1:2026-11';
  const app = poolApp(t, { starterPoints: 100 }, {
    monthlyBase: async (owner, now) => ({ ref: 'base:' + month, amount: 3000, expiresAt: jstMonthEnd(now, 1) }),
  });
  const first = await app.board('ann');
  await app.board('ann');
  assert.equal(first.points.total, 3100);
  // Starter points are for trying the pool, not for passing on.
  assert.equal(first.points.giftable, 3000);
  assert.deepEqual(first.points.sources, { starter: 100, base: 3000 });
  assert.equal((await app.board('ann')).points.total, 3100);
  // The next period brings the next base. The starter does not repeat.
  month = 'sub-1:2026-12';
  assert.equal((await app.board('ann')).points.total, 6100);
  await balanced(app);
});

void test('a request is split into lots, computed by two different people, and paid for', async (t) => {
  const { app, bob, cy } = await pool(t);
  const job = await app.request('ann', [app.eveLot(1), app.eveLot(2), app.eveLot(3)]);
  assert.deepEqual([job.cost, job.lots], [30, 3]);
  assert.equal(await app.points('ann'), 970);

  // Bob alone cannot finish a lot: a second person's device must agree.
  assert.equal(await bob.work(), 3);
  let view = await app.board('ann', job.requestId);
  assert.deepEqual([view.jobs[0].status, view.jobs[0].verifiedLots], ['open', 0]);
  assert.equal(await app.points('bob'), 0);
  assert.equal(await cy.work(), 3);

  view = await app.board('ann', job.requestId);
  assert.deepEqual(
    [view.jobs[0].status, view.jobs[0].verifiedLots, view.jobs[0].paid, view.jobs[0].refunded],
    ['done', 3, 30, 0],
  );
  assert.equal(new Set(view.results.map((lot) => lot.receiptId)).size, 3);
  for (const [i, lot] of view.results.entries()) {
    assert.deepEqual([lot.status, lot.verifiedBy], ['verified', 'quorum']);
    assert.deepEqual(lot.result, poolWorkload('eve-agent-chain-v1').reference(app.eveLot(i + 1)));
  }
  // Each lot's 10 points went to the two devices that computed it.
  assert.deepEqual([await app.points('bob'), await app.points('cy'), await app.points('ann')], [15, 15, 970]);
  assert.equal((await app.board('bob')).earnedThisMonth, 15);
  // The server computed nothing for these lots, and keeps no input.
  assert.equal(count(app.f, 'SELECT count(*) n FROM noah_compute_pool_lots WHERE input_json IS NOT NULL'), 0);
  assert.equal(count(app.f, 'SELECT count(*) n FROM noah_compute_pool_runs WHERE result_json IS NOT NULL'), 0);
  // Other people never see the results or the request.
  assert.equal((await app.board('bob', job.requestId)).results, null);
  assert.equal((await app.board('bob')).jobs.length, 0);
  await balanced(app);
});

void test('enroll requires the current sharing terms and reclaims slots from older versions', async (t) => {
  const app = poolApp(t, { maxDevices: 1 });
  const original = await app.join('host', 'browser');
  app.f.sql.prepare('UPDATE noah_compute_devices SET consent_version=? WHERE id=?')
    .run('pool-participant-v1', original.deviceId);

  assert.equal((await app.board('host')).devices[0].active, false);
  assert.equal((await original.call('claim', { max: 1, workloads: ['eve-agent-chain-v1'] })).status, 403);
  const enroll = { action: 'enroll', deviceId: original.deviceId, kind: 'browser', ...hostConsent };
  assert.equal((await app.send('host', { ...enroll, consentVersion: 'pool-participant-v1' })).status, 403);
  assert.equal((await app.send('host', { ...enroll, acceptThirdParty: false })).status, 403);
  assert.equal((await app.send('host', enroll)).status, 200);
  const board = await app.board('host');
  assert.equal(board.hostConsentVersion, 'pool-participant-v2');
  assert.equal(board.devices.find(device => device.id === original.deviceId)?.active, true);
});

void test('the same request number repeats nothing; changed content is refused', async (t) => {
  const { app } = await pool(t, []);
  const requestId = crypto.randomUUID();
  const first = await app.request('ann', [app.eveLot(1)], 'eve-agent-chain-v1', requestId);
  const again = await app.request('ann', [app.eveLot(1)], 'eve-agent-chain-v1', requestId);
  assert.equal(again.jobId, first.jobId);
  assert.equal(await app.points('ann'), 990);
  const changed = await app.send('ann', { action: 'submit', requestId, workload: 'eve-agent-chain-v1', lots: [app.eveLot(2)], ...jobConsent });
  assert.equal(changed.status, 409);
  // Not enough points: nothing is queued and nothing is taken.
  await app.grant('dee', 15);
  const poor = await app.send('dee', { action: 'submit', requestId: crypto.randomUUID(), workload: 'eve-agent-chain-v1', lots: [app.eveLot(1), app.eveLot(2)], ...jobConsent });
  assert.equal(poor.status, 409);
  assert.match(poor.data.error, /必要 20、残り 15/);
  assert.equal(await app.points('dee'), 15);
  assert.equal(count(app.f, 'SELECT count(*) n FROM noah_compute_pool_jobs WHERE canary=0'), 1);
  for (const bad of [
    { lots: [] },
    { lots: [{ agents: ['unknown'], source: 'x' }] },
    { lots: [app.eveLot(1)], workload: 'no-such-workload' },
    { lots: [app.eveLot(1)], consentVersion: 'old' },
    { lots: [app.eveLot(1)], acceptThirdParty: false },
    { lots: Array.from({ length: 101 }, (_, i) => app.eveLot(i)) },
  ]) {
    const { status } = await app.send('ann', { action: 'submit', requestId: crypto.randomUUID(), workload: 'eve-agent-chain-v1', ...jobConsent, ...bad });
    assert.ok([400, 403].includes(status), JSON.stringify(bad).slice(0, 80));
  }
  assert.equal(await app.points('ann'), 990);
  await balanced(app);
});

void test('nobody computes their own request, and one person counts once per lot', async (t) => {
  const { app, bob } = await pool(t, ['bob', 'ann']);
  const annDevice = (await app.join('ann'));
  await annDevice.prove();
  const bobSecond = await app.join('bob');
  await bobSecond.prove();
  const job = await app.request('ann', [app.eveLot(1)]);
  assert.equal((await annDevice.claim()).leases.length, 0);
  assert.equal(await bob.work(), 1);
  // Bob's second device is the same person: it cannot be the agreeing second result.
  assert.equal((await bobSecond.claim()).leases.length, 0);
  assert.equal((await app.board('ann', job.requestId)).jobs[0].status, 'open');
  await balanced(app);
});

void test('a wrong result loses to the fixed program, and the device is set aside', async (t) => {
  const { app, bob, cy } = await pool(t);
  const job = await app.request('ann', [app.eveLot(1)]);
  const [bad] = (await bob.claim()).leases;
  const forged = { ...bob.solve(bad), text: 'name,qty\nitem1,999' };
  assert.equal((await bob.finish(bad, forged)).data.state, 'returned');
  const [good] = (await cy.claim()).leases;
  const done = await cy.finish(good);
  assert.equal(done.data.state, 'accepted');
  assert.match(done.data.receiptId, /^[0-9a-f-]{36}$/);

  const view = await app.board('ann', job.requestId);
  assert.deepEqual([view.jobs[0].status, view.results[0].verifiedBy], ['done', 'referee']);
  assert.deepEqual(view.results[0].result, cy.solve(good));
  // The honest device gets the whole lot. The forger gets nothing and a time-out.
  assert.deepEqual([await app.points('cy'), await app.points('bob')], [10, 0]);
  const bobView = (await app.board('bob')).devices[0];
  assert.equal(bobView.invalidTotal, 1);
  assert.ok(bobView.quarantinedUntil > app.f.time());
  const refused = await bob.claim();
  assert.deepEqual([refused.leases.length, refused.quarantinedUntil], [0, bobView.quarantinedUntil]);
  // A late repeat of the forged answer changes nothing.
  assert.equal((await bob.finish(bad, forged)).data.state, 'rejected');
  // After the time-out the device may work again, from a clean streak.
  app.f.advance(25 * 60 * MIN);
  assert.equal((await bob.claim()).quarantinedUntil, undefined);
  await balanced(app);
});

void test('a result of the wrong shape is a wrong result', async (t) => {
  const { app, bob, cy } = await pool(t);
  await app.request('ann', [app.eveLot(1)]);
  const [lease] = (await bob.claim()).leases;
  assert.equal((await bob.finish(lease, { text: 5 })).data.state, 'rejected');
  assert.equal((await app.board('bob')).devices[0].invalidTotal, 1);
  assert.equal(await cy.work(), 1);
  await balanced(app);
});

void test('two devices that agree on a wrong answer are caught by a spot check', async (t) => {
  const { app, bob, cy } = await pool(t);
  const job = await app.request('ann', [app.eveLot(1)]);
  const [first] = (await bob.claim()).leases;
  const forged = { ...bob.solve(first), text: 'colluded' };
  await bob.finish(first, forged);
  const [second] = (await cy.claim()).leases;
  app.dice.push(0.001); // this judgement draws a spot check
  assert.equal((await cy.finish(second, forged)).data.state, 'rejected');
  const view = await app.board('ann', job.requestId);
  assert.deepEqual([view.jobs[0].status, view.results[0].status], ['open', 'open']);
  assert.deepEqual([await app.points('bob'), await app.points('cy')], [0, 0]);
  await balanced(app);
});

void test('with one device online, the server referees the single result after a wait', async (t) => {
  const { app, bob } = await pool(t, ['bob']);
  const job = await app.request('ann', [app.eveLot(1), app.eveLot(2)]);
  assert.equal(await bob.work(), 2);
  await app.store.sweep(app.f.time());
  assert.equal((await app.board('ann', job.requestId)).jobs[0].verifiedLots, 0);
  app.f.advance(46_000);
  const view = await app.board('ann', job.requestId);
  assert.deepEqual([view.jobs[0].status, view.results.map((lot) => lot.verifiedBy)], ['done', ['referee', 'referee']]);
  assert.equal(await app.points('bob'), 20);
  await balanced(app);
});

void test('with no device at all, the request waits, expires, and is refunded in full', async (t) => {
  const { app } = await pool(t, []);
  const job = await app.request('ann', [app.eveLot(1), app.eveLot(2)]);
  app.f.advance(29 * MIN);
  assert.equal((await app.board('ann', job.requestId)).jobs[0].status, 'open');
  app.f.advance(2 * MIN);
  const view = await app.board('ann', job.requestId);
  assert.deepEqual([view.jobs[0].status, view.jobs[0].refunded, view.points.total], ['expired', 20, 1000]);
  // The server never became the main computer: there is no result at all.
  assert.deepEqual(view.results.map((lot) => [lot.status, lot.result]), [['failed', null], ['failed', null]]);
  assert.equal(view.points.sources.refund, 20);
  assert.equal(count(app.f, 'SELECT count(*) n FROM noah_compute_pool_lots WHERE input_json IS NOT NULL'), 0);
  await balanced(app);
});

void test('cancelling pays for finished lots and returns the rest', async (t) => {
  const { app, bob, cy } = await pool(t);
  const job = await app.request('ann', [app.eveLot(1), app.eveLot(2), app.eveLot(3)]);
  const [one] = (await bob.claim(1)).leases;
  await bob.finish(one);
  const leases = (await cy.claim(4)).leases;
  await cy.finish(leases.find((lease) => JSON.stringify(lease.input) === JSON.stringify(one.input)));
  assert.equal((await app.ok('ann', { action: 'cancel', jobId: job.jobId })).ok, true);
  assert.equal((await app.ok('ann', { action: 'cancel', jobId: job.jobId })).ok, true);
  assert.equal((await app.send('bob', { action: 'cancel', jobId: job.jobId })).status, 404);
  const view = await app.board('ann', job.requestId);
  assert.deepEqual([view.jobs[0].status, view.jobs[0].paid, view.jobs[0].refunded], ['cancelled', 10, 20]);
  assert.equal(view.points.total, 990);
  // Work in flight on a cancelled request is not accepted any more.
  const late = leases.find((lease) => lease.runId !== one.runId && JSON.stringify(lease.input) !== JSON.stringify(one.input));
  assert.equal((await cy.finish(late)).status, 409);
  assert.deepEqual([await app.points('bob'), await app.points('cy')], [5, 5]);
  await balanced(app);
});

void test('a lapsed lease frees the lot; the late result is refused', async (t) => {
  const { app, bob, cy, dee } = await pool(t, ['bob', 'cy', 'dee']);
  const job = await app.request('ann', [app.eveLot(1)]);
  const [stalled] = (await bob.claim()).leases;
  const beat = await bob.call('heartbeat', { runId: stalled.runId, leaseId: stalled.leaseId });
  assert.equal(beat.status, 200);
  app.f.advance(61_000);
  assert.equal((await bob.call('heartbeat', { runId: stalled.runId, leaseId: stalled.leaseId })).status, 409);
  assert.equal(await cy.work(), 1);
  assert.equal(await dee.work(), 1);
  assert.equal((await app.board('ann', job.requestId)).jobs[0].status, 'done');
  assert.equal((await bob.finish(stalled)).status, 409);
  assert.equal(count(app.f, 'SELECT lapsed_total n FROM noah_compute_pool_hosts WHERE device_id=?', bob.deviceId), 1);
  assert.deepEqual([await app.points('bob'), await app.points('cy'), await app.points('dee')], [0, 5, 5]);
  await balanced(app);
});

void test('a new device is tested on known-answer lots before it touches real work', async (t) => {
  const app = poolApp(t, { canaryReward: 10 });
  await app.grant('ann', 100);
  await app.request('ann', [app.eveLot(1)]);
  const bob = await app.join('bob');
  const canary = (await bob.claim(4)).leases;
  assert.equal(canary.length, 1);
  assert.equal(count(app.f, 'SELECT j.canary n FROM noah_compute_pool_runs r JOIN noah_compute_pool_jobs j ON j.id=r.job_id WHERE r.id=?', canary[0].runId), 1);
  // A wrong answer to a test: no entry, a time-out, and the test count stays at zero.
  assert.equal((await bob.finish(canary[0], { signatures: ['0'.repeat(512)], pairs: [] })).data.state, 'rejected');
  assert.equal((await app.board('bob')).devices[0].proven, false);
  assert.ok((await bob.claim()).quarantinedUntil);
  app.f.advance(25 * 60 * MIN);
  await bob.prove();
  const view = await app.board('bob');
  assert.deepEqual([view.devices[0].proven, view.devices[0].validTotal], [true, 2]);
  // Passed tests are paid from newly issued points.
  assert.equal(view.points.total, 20);
  const audit = await balanced(app);
  assert.equal(audit.issued, 120);
  // Later, a random draw slips another test in among real work. A device cannot tell which is which.
  await app.request('ann', [app.eveLot(9)]);
  app.dice.push(0.99, 0.01); // no upkeep on this call; add a test lot
  const again = (await bob.claim(4)).leases;
  assert.equal(again.length, 2);
  assert.deepEqual(Object.keys(again[0]).sort(), Object.keys(again[1]).sort());
  const kinds = again.map((lease) => count(app.f, 'SELECT j.canary n FROM noah_compute_pool_runs r JOIN noah_compute_pool_jobs j ON j.id=r.job_id WHERE r.id=?', lease.runId));
  assert.deepEqual(kinds.toSorted(), [0, 1]);
  // With no real work to hide among, no test is made.
  for (const lease of again) await bob.finish(lease);
  app.dice.push(0.99, 0.01);
  assert.equal((await bob.claim(4)).leases.length, 0);
});

void test('a device with a record works alone, except for random audits', async (t) => {
  const { app, bob, cy } = await pool(t, ['bob', 'cy'], { trustAfter: 4 });
  // Build Bob's record: 2 tests + 2 verified lots.
  await app.request('ann', [app.eveLot(1), app.eveLot(2)]);
  await bob.work();
  await cy.work();
  assert.equal((await app.board('bob')).devices[0].trusted, true);
  assert.equal((await app.board('cy')).devices[0].trusted, true);
  const before = await app.points('bob');
  const solo = await app.request('ann', [app.eveLot(3)]);
  const [lease] = (await bob.claim()).leases;
  const done = await bob.finish(lease);
  assert.equal(done.data.state, 'accepted');
  assert.equal((await app.board('ann', solo.requestId)).results[0].verifiedBy, 'quorum');
  assert.equal(await app.points('bob'), before + 10);
  assert.equal((await cy.claim()).leases.length, 0);
  // An audit draw keeps the second device in the loop.
  const audited = await app.request('ann', [app.eveLot(4)]);
  app.dice.push(0.99, 0.01); // no upkeep on this call; audit this claim
  const [checked] = (await bob.claim()).leases;
  assert.equal((await bob.finish(checked)).data.state, 'returned');
  assert.equal(await cy.work(), 1);
  assert.equal((await app.board('ann', audited.requestId)).jobs[0].status, 'done');
  await balanced(app);
});

void test('leaving: a revoked device gets nothing more and its lease is freed', async (t) => {
  const { app, bob, cy, dee } = await pool(t, ['bob', 'cy', 'dee']);
  await app.request('ann', [app.eveLot(1)]);
  const [held] = (await bob.claim()).leases;
  assert.equal((await app.send('cy', { action: 'revoke', deviceId: bob.deviceId })).status, 404);
  await app.ok('bob', { action: 'revoke', deviceId: bob.deviceId });
  assert.equal((await bob.call('claim', { max: 1, workloads: ALL_WORKLOADS })).status, 403);
  assert.equal((await bob.finish(held)).status, 403);
  assert.equal((await app.board('bob')).devices[0].active, false);
  assert.equal(await cy.work(), 1);
  assert.equal(await dee.work(), 1);
  // A person holds at most 8 devices; ones that stopped asking for work make room.
  const many = [];
  for (let i = 0; i < 8; i++) many.push(await app.join('eve'));
  assert.equal((await app.send('eve', { action: 'enroll', deviceId: crypto.randomUUID(), kind: 'browser', ...hostConsent })).status, 409);
  app.f.advance(8 * 24 * 60 * MIN);
  await app.join('eve', 'browser');
  assert.equal(count(app.f, "SELECT count(*) n FROM noah_compute_devices WHERE owner_scope=? AND revoked_at IS NULL", await ownerScopeFor('eve')), 1);
  await balanced(app);
});

void test('stopping the delegation stops devices and open requests', async (t) => {
  const { app, bob, cy } = await pool(t);
  const job = await app.request('ann', [app.eveLot(1)]);
  await (await bob.claim()).leases;
  // Ann stops delegating: her open request is cancelled and refunded, new ones are refused.
  await app.profiles.change('ann', 0, (profile) => ({ ...profile, paused: true }));
  assert.equal((await app.send('ann', { action: 'submit', requestId: crypto.randomUUID(), workload: 'eve-agent-chain-v1', lots: [app.eveLot(2)], ...jobConsent })).status, 403);
  const view = await app.board('ann', job.requestId);
  assert.deepEqual([view.jobs[0].status, view.points.total], ['cancelled', 1000]);
  // Cy stops delegating: the device is revoked at once.
  await app.profiles.change('cy', 0, (profile) => ({ ...profile, paused: true }));
  assert.equal((await cy.call('claim', { max: 1, workloads: ALL_WORKLOADS })).status, 403);
  assert.equal((await app.send('cy', { action: 'enroll', deviceId: crypto.randomUUID(), kind: 'node', ...hostConsent })).status, 403);
  await balanced(app);
});

void test('a batch of public texts: charged by size, verified lot by lot', async (t) => {
  const { app, bob, cy } = await pool(t);
  const small = sampleSignatureInput(1, 12, 30);
  const large = sampleSignatureInput(2, 200, 40); // about 48,000 characters
  // 10 points for every started 16,384 characters of input.
  assert.deepEqual([signatureUnits(small), signatureUnits(large)], [1, 3]);
  const job = await app.request('ann', [small, large], 'public-text-signature-v1');
  assert.deepEqual([job.lots, job.cost], [2, 10 + 30]);
  await bob.work();
  await cy.work();
  const view = await app.board('ann', job.requestId);
  assert.equal(view.jobs[0].status, 'done');
  assert.equal(view.results[1].result.signatures.length, 200);
  assert.ok(view.results[1].result.pairs.length > 0);
  assert.deepEqual(view.results[0].result, poolWorkload('public-text-signature-v1').reference(small));
  assert.deepEqual([await app.points('bob'), await app.points('cy')], [20, 20]);
  // A device that only knows one program is offered only that kind of lot.
  await app.request('ann', [small], 'public-text-signature-v1');
  assert.equal((await bob.claim(4, ['eve-agent-chain-v1'])).leases.length, 0);
  assert.equal((await bob.claim(4, ['unknown'])).leases.length, 0);
  await balanced(app);
});

void test('points that do not divide evenly stay in the pool account', async (t) => {
  const { app, bob, cy, dee } = await pool(t, ['bob', 'cy', 'dee']);
  await app.request('ann', [app.eveLot(1)]);
  // Three people return the same lot before it is judged: raise the needed count by hand.
  app.f.sql.prepare('UPDATE noah_compute_pool_lots SET replication=3 WHERE replication=2').run();
  await bob.work();
  await cy.work();
  await dee.work();
  assert.deepEqual([await app.points('bob'), await app.points('cy'), await app.points('dee')], [3, 3, 3]);
  assert.equal((await app.store.ledger.balance(POOL_SYSTEM.treasury, app.f.time())).total, 1);
  await balanced(app);
});

void test('two judgements of the same lot at once pay once', async (t) => {
  const { app, bob, cy } = await pool(t);
  const job = await app.request('ann', [app.eveLot(1)]);
  const [a] = (await bob.claim()).leases;
  const [b] = (await cy.claim()).leases;
  await Promise.all([bob.finish(a), cy.finish(b), app.store.judge(job.jobId, 0, app.f.time()), app.store.judge(job.jobId, 0, app.f.time())]);
  await app.store.judge(job.jobId, 0, app.f.time(), true);
  assert.deepEqual([await app.points('bob'), await app.points('cy')], [5, 5]);
  assert.equal(count(app.f, "SELECT count(*) n FROM noah_compute_point_ops WHERE kind='earn'"), 2);
  await balanced(app);
});

void test('gifts and the tank through the API', async (t) => {
  const { app } = await pool(t, []);
  const gift = await app.ok('ann', { action: 'giftCreate', requestId: crypto.randomUUID(), amount: 200 });
  assert.equal((await app.board('ann')).gifts[0].status, 'open');
  const got = await app.ok('bob', { action: 'giftRedeem', code: gift.code });
  assert.equal(got.amount, 200);
  assert.equal((await app.send('ann', { action: 'giftCancel', giftId: gift.giftId })).status, 409);
  await app.ok('ann', { action: 'tankDeposit', requestId: crypto.randomUUID(), amount: 300 });
  const taken = await app.ok('cy', { action: 'tankWithdraw', requestId: crypto.randomUUID(), amount: 50 });
  assert.equal(taken.amount, 50);
  const view = await app.board('cy');
  assert.deepEqual([view.points.total, view.tank.stock, view.tank.withdrawnThisMonth], [50, 250, 50]);
  assert.deepEqual(view.history.map((op) => op.kind), ['tank_out']);
  // Bob can spend the gift on work, though he cannot pass it on.
  await app.request('bob', [app.eveLot(1)]);
  assert.equal(await app.points('bob'), 190);
  assert.equal((await app.send('bob', { action: 'giftCreate', requestId: crypto.randomUUID(), amount: 50 })).status, 409);
  // An unused code returns on its own after its time.
  const second = await app.ok('ann', { action: 'giftCreate', requestId: crypto.randomUUID(), amount: 100 });
  app.f.advance(3 * 24 * 60 * MIN + 1);
  const later = await app.board('ann');
  assert.deepEqual([later.gifts[0].status, later.points.total], ['returned', 500]);
  assert.equal((await app.send('bob', { action: 'giftRedeem', code: second.code })).status, 410);
  await balanced(app);
});

void test('the API refuses malformed, anonymous and cross-site requests', async (t) => {
  const { app, bob } = await pool(t, ['bob']);
  const id = crypto.randomUUID();
  assert.equal((await app.send(null, { action: 'giftRedeem', code: 'x' })).status, 401);
  assert.equal((await app.send('ann', { action: 'tankDeposit', requestId: id, amount: 10 }, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await app.send('ann', { action: 'tankDeposit', requestId: id, amount: 10 }, { 'X-Rock-Owner-Scope': await ownerScopeFor('bob') })).status, 409);
  assert.equal((await app.send('ann', '{', {})).status, 400);
  assert.equal((await app.send('ann', { action: 'nope' })).status, 400);
  assert.equal((await app.send('ann', { action: 'tankDeposit', requestId: id, amount: 10, extra: 1 })).status, 400);
  assert.equal((await app.send('ann', { action: 'giftCreate', requestId: 'not-a-uuid', amount: 10 })).status, 400);
  assert.equal((await app.send('ann', { action: 'enroll', deviceId: id, kind: 'toaster', ...hostConsent })).status, 400);
  assert.equal((await app.send('ann', { action: 'enroll', deviceId: id, kind: 'node' })).status, 403);
  assert.equal((await app.send('ann', 'x'.repeat(1_200_000))).status, 413);
  // A device token is not an account, and an account is not a device.
  assert.equal((await app.wire({ action: 'tankDeposit', requestId: id, amount: 10 })).status, 403);
  assert.equal((await app.wire({ action: 'claim', deviceId: bob.deviceId, deviceToken: crypto.randomUUID(), max: 1, workloads: ALL_WORKLOADS })).status, 403);
  assert.equal((await bob.call('claim', { max: 99, workloads: ALL_WORKLOADS })).status, 400);
  assert.equal((await bob.call('complete', { runId: 'x', leaseId: 'y', result: {}, elapsedMs: 1 })).status, 400);
  assert.equal((await bob.call('complete', { runId: 'a'.repeat(32), leaseId: 'b'.repeat(32), result: {}, elapsedMs: 1 })).status, 409);
  assert.deepEqual(app.errors, []);
});

void test('upkeep: results are kept for a limited time and old test lots are removed', async (t) => {
  const { app, bob, cy } = await pool(t);
  const job = await app.request('ann', [app.eveLot(1)]);
  await bob.work();
  await cy.work();
  assert.equal(count(app.f, 'SELECT count(*) n FROM noah_compute_pool_jobs WHERE canary=1'), 4);
  app.f.advance(8 * 24 * 60 * MIN);
  await app.store.sweep(app.f.time());
  assert.equal(count(app.f, 'SELECT count(*) n FROM noah_compute_pool_jobs WHERE canary=1'), 0);
  assert.ok((await app.board('ann', job.requestId)).results[0].result);
  app.f.advance(23 * 24 * 60 * MIN);
  const view = await app.board('ann', job.requestId);
  assert.deepEqual([view.results[0].result, view.results[0].status], [null, 'verified']);
  assert.match(view.results[0].receiptId, /^[0-9a-f-]{36}$/);
  await balanced(app);
});

void test('draining: no new requests, devices or leases; open work ends and is refunded', async (t) => {
  const { app, bob, cy } = await pool(t);
  const job = await app.request('ann', [app.eveLot(1), app.eveLot(2)]);
  const [held] = (await bob.claim(1)).leases;
  // The operator sets NOAH_COMPUTE_POOL=drain.
  app.config.accepting = false;
  const refused = await app.send('ann', { action: 'submit', requestId: crypto.randomUUID(), workload: 'eve-agent-chain-v1', lots: [app.eveLot(3)], ...jobConsent });
  assert.equal(refused.status, 503);
  assert.match(refused.data.error, /新しい依頼の受付を止めています/);
  assert.equal((await app.send('dee', { action: 'enroll', deviceId: crypto.randomUUID(), kind: 'node', ...hostConsent })).status, 503);
  const quiet = await cy.claim();
  assert.deepEqual([quiet.leases.length, quiet.closing], [0, true]);
  // Work already handed out may still finish.
  assert.equal((await bob.finish(held)).data.state, 'returned');
  // The books stay open: the board, gifts and cancelling a gift still work.
  const view = await app.board('ann', job.requestId);
  assert.deepEqual([view.accepting, view.jobs[0].status], [false, 'open']);
  const gift = await app.ok('ann', { action: 'giftCreate', requestId: crypto.randomUUID(), amount: 100 });
  await app.ok('ann', { action: 'giftCancel', giftId: gift.giftId });
  // After the deadline the upkeep decides the single result and refunds the lot nobody took.
  app.f.advance(31 * MIN);
  const after = await app.board('ann', job.requestId);
  assert.deepEqual([after.jobs[0].status, after.jobs[0].paid, after.jobs[0].refunded], ['expired', 10, 10]);
  assert.deepEqual([after.results[0].verifiedBy, after.results[1].status], ['referee', 'failed']);
  assert.deepEqual([await app.points('ann'), await app.points('bob'), await app.points('cy')], [990, 10, 0]);
  await balanced(app);
});

void test('device status reads six device fields without an account or database writes', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  const device = await app.join('ann');
  function rows() {
    return app.f.sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all().map(({ name }) => [name, app.f.sql.prepare('SELECT * FROM "' + name + '"').all()]);
  }
  const before = rows();
  app.dice.push(0);
  const first = await device.call('status');
  assert.equal(first.status, 200);
  assert.deepEqual(Object.keys(first.data).sort(), [
    'accepting', 'invalidTotal', 'lastClaimAt', 'now', 'quarantinedUntil', 'validTotal',
  ]);
  assert.equal(first.data.accepting, true);
  assert.equal(first.data.validTotal, 0);
  assert.deepEqual(rows(), before);
  assert.deepEqual(app.dice, [0], 'status should not enter the sweep path');
  assert.equal((await device.call('status', { deviceToken: crypto.randomUUID() })).status, 403);
  assert.equal((await device.call('status', { deviceId: crypto.randomUUID() })).status, 403);

  const { leases: [canary] } = await device.claim(1);
  assert.equal((await device.finish(canary)).data.state, 'accepted');
  assert.equal((await device.call('status')).data.validTotal, 1);
  const rest = app.f.time() + MIN;
  app.f.sql.prepare('UPDATE noah_compute_pool_hosts SET quarantined_until=? WHERE device_id=?').run(rest, device.deviceId);
  assert.equal((await device.call('status')).data.quarantinedUntil, rest);
  app.f.sql.prepare('UPDATE noah_compute_devices SET consent_version=? WHERE id=?').run('older', device.deviceId);
  assert.equal((await device.call('status')).status, 403);
  app.f.sql.prepare('UPDATE noah_compute_devices SET consent_version=? WHERE id=?').run(hostConsent.consentVersion, device.deviceId);
  await app.ok('ann', { action: 'revoke', deviceId: device.deviceId });
  assert.equal((await device.call('status')).status, 403);
});

void test('device status preserves the closed response and reports draining without assigning work', async (t) => {
  const app = poolApp(t);
  const device = await app.join('ann');
  app.config.accepting = false;
  assert.equal((await device.call('status')).data.accepting, false);
  assert.equal((await device.claim()).closing, true);

  const disabled = poolApp(t, {}, { closed: true });
  const credentials = { deviceId: device.deviceId, deviceToken: device.deviceToken };
  assert.deepEqual(await disabled.wire({ ...credentials, action: 'status' }),
    await disabled.wire({ ...credentials, action: 'claim', workloads: ALL_WORKLOADS }));
});

// ---- W-noah-compute-pool-10: 参加と依頼には、有効な eSIM の利用権が要る ----
/** The access used in production. `keys` is who holds a live eSIM key; a passed time is an expired one. */
function gated(t, { keys = {}, trialOpen = false, real = false } = {}) {
  let access;
  const user = (request) => requestUser(request, { allowEsimCloudIdentity: false, allowDeviceSession: false });
  const app = poolApp(t, { canaryReward: 0, expressEnabled: true }, {
    authenticate: (request) => access.authenticate(request, app.f.time()),
    expressEntitled: (who, now) => access.entitled(who, now),
  });
  const live = (who, now) => (keys[who] ?? 0) > now;
  access = computePoolAccess({
    db: app.f.db, config: {}, trialOpen, signedIn: user,
    ...(real ? {} : { esim: {
      active: async (who, now) => live(who, now),
      authenticate: async (request) => {
        const who = await user(request);
        if (!who || !live(who, app.f.time())) throw Error('UNAUTHORIZED');
        return who;
      },
    } }),
  });
  const rows = () => ['noah_compute_devices', 'noah_compute_pool_jobs', 'noah_compute_point_ops'].map((table) => count(app.f, `SELECT count(*) n FROM ${table}`));
  const tries = async (who) => [
    await app.send(who, { action: 'enroll', deviceId: crypto.randomUUID(), kind: 'node', ...hostConsent }),
    await app.send(who, { action: 'submit', requestId: crypto.randomUUID(), workload: 'eve-agent-chain-v1', lots: [app.eveLot()], ...jobConsent }),
    await app.view(who),
  ];
  return { app, rows, tries };
}
const refused = (answers) => {
  for (const { status, data } of answers) {
    assert.equal(status, 401);
    assert.equal(data.error, 'Noah用eSIMの接続を確認してください。');
  }
};

void test('without a live eSIM entitlement nobody joins or requests; with one they do', async (t) => {
  const keys = {};
  const { app, rows, tries } = gated(t, { keys });
  refused(await tries('ann')); // never had one
  keys.ann = app.f.time() + MIN;
  keys.old = app.f.time() - 1;
  refused(await tries('old')); // expired
  assert.deepEqual(rows(), [0, 0, 0], 'nothing is registered, requested or granted');

  await app.grant('ann', 100);
  const device = await app.join('ann');
  await app.request('ann', [app.eveLot()]);
  const before = rows();
  assert.deepEqual(before.slice(0, 2), [1, 1]);
  // The entitlement runs out: no new device or request, but the joined device goes on with its token.
  app.f.advance(2 * MIN);
  refused(await tries('ann'));
  assert.deepEqual(rows().slice(0, 2), before.slice(0, 2));
  assert.equal((await device.call('status')).status, 200);
});

void test('the real key check refuses a missing, unknown and expired key', async (t) => {
  const { app, rows } = gated(t, { real: true });
  app.f.sql.exec('CREATE TABLE IF NOT EXISTS esim_cloud_access_keys (id, sky_order_id, owner_user_id, device_ref, entitlement_receipt_sha256, token_sha256, scopes_json, created_at, expires_at, revoked_at, active_slot, replaced_by_id)');
  const { createHash } = await import('node:crypto');
  const secret = 'rock_esim_' + 'e'.repeat(43);
  app.f.sql.prepare('INSERT INTO esim_cloud_access_keys VALUES (?,?,?,?,?,?,?,?,?,NULL,?,NULL)')
    .run('k1', 'o1', 'ann', 'd1', 'r1', createHash('sha256').update(secret).digest('hex'), '["noah"]', 1, 2, 'o1');
  for (const headers of [{}, { authorization: 'Bearer rock_esim_' + 'u'.repeat(43) }, { authorization: 'Bearer ' + secret }])
    refused([
      await app.send('ann', { action: 'enroll', deviceId: crypto.randomUUID(), kind: 'node', ...hostConsent }, headers),
      await app.send('ann', { action: 'submit', requestId: crypto.randomUUID(), workload: 'eve-agent-chain-v1', lots: [app.eveLot()], ...jobConsent }, headers),
    ]);
  assert.deepEqual(rows(), [0, 0, 0]);
});

void test('a person on the trial before the first income is treated like an eSIM person, only while the trial is open', async (t) => {
  for (const [trialOpen, stage, allowed] of [[true, 'preparing', true], [true, 'bank_confirmed', false], [true, 'cancelled', false], [true, null, false], [false, 'preparing', false]]) {
    const { app, tries } = gated(t, { trialOpen });
    app.f.sql.exec(readFileSync(new URL('../drizzle/0060_noah_first_earning.sql', import.meta.url), 'utf8'));
    if (stage) app.f.sql.prepare(`INSERT INTO noah_first_earnings (owner_scope, stage, updated_at, reviewed_by, order_digest, payout_digest, amount_yen, bank_date)
      VALUES (?,?,1,'op',?,?,?,?)`).run(await ownerScopeFor('ann'), stage, ...(stage === 'bank_confirmed' ? ['a'.repeat(64), 'b'.repeat(64), 100, '2026-11-01'] : [null, null, null, null]));
    if (!allowed) { refused(await tries('ann')); continue; }
    await app.grant('ann', 100);
    await app.join('ann');
    await app.request('ann', [app.eveLot()]);
    assert.equal((await app.board('ann')).express.entitled, true);
    refused(await tries('bob'));
  }
});

void test('the sign-in guide says why the eSIM is needed and what works without it, one line each', () => {
  const screen = readFileSync(new URL('../components/noah-shared-compute.tsx', import.meta.url), 'utf8');
  for (const line of ['参加と依頼に Noah用eSIM が要るのは、計算枠と端末を、本人の物として確かめるためです。', '相談する・作る・つなぐ・自分の用事を動かす事は、eSIM が無くても無料で使えます。']) {
    assert.equal(screen.split(`<p>{t('${line}')}</p>`).length, 2, line);
    assert.equal(NOAH_COMPUTE_SHARE_MESSAGES[line].length, 5);
  }
});
