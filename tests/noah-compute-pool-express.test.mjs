import test from 'node:test';
import assert from 'node:assert/strict';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { POOL_DEFAULTS, POOL_SYSTEM, readPoolConfig } from '../lib/noah-compute-pool-config.ts';
import { createComputePoolStore } from '../lib/noah-compute-pool-store.ts';
import { decideExecutionPlacement } from '../lib/sky-company-order.ts';
import { jobConsent, poolApp } from './fixtures/noah/compute-pool.mjs';

// 速い便（2026-12-14、作業票 300。docs/noah/memo-20261214-design.md の 9 章）。
// Every acceptance condition of design 9.4 has a test here that fails when the condition breaks.

const EXPRESS = { canaryReward: 0, expressEnabled: true };
const entitled = { expressEntitled: async () => true };
const count = (app, sql, ...args) => app.f.sql.prepare(sql).get(...args).n;
const rows = (app, sql, ...args) => app.f.sql.prepare(sql).all(...args);
const balanced = async (app) => {
  const audit = await app.store.ledger.audit();
  assert.equal(audit.balanced, true, JSON.stringify(audit));
  assert.deepEqual(app.errors, []);
  return audit;
};
const lots = (app, n, tag = 'x') => Array.from({ length: n }, (_, i) => app.eveLot(tag + i));
const submit = (app, who, n, speed, extra = {}) =>
  app.send(who, {
    action: 'submit', requestId: crypto.randomUUID(), workload: 'eve-agent-chain-v1',
    lots: lots(app, n, who + (speed ?? 'normal')), ...jobConsent,
    ...(speed ? { speed } : {}), ...extra,
  });
const submitted = async (app, who, n, speed) => {
  const sent = await submit(app, who, n, speed);
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  return sent.data;
};
/** Which lot a lease is for, and that lot's job. */
const lotOf = (app, runId) => app.f.sql.prepare(
  `SELECT r.job_id AS jobId,r.seq,j.owner_scope AS owner,j.speed,j.canary FROM noah_compute_pool_runs r
  JOIN noah_compute_pool_jobs j ON j.id=r.job_id WHERE r.id=?`,
).get(runId);
async function proven(app, names) {
  const devices = {};
  for (const who of names) {
    devices[who] = await app.join(who);
    await devices[who].prove();
  }
  return devices;
}
/** The most lots of one requester that hold more live leases than the quorum (hedged lots). */
const hedgedLots = (app, owner) => count(app, `SELECT count(*) n FROM noah_compute_pool_lots l JOIN noah_compute_pool_jobs j ON j.id=l.job_id
  WHERE j.owner_scope=? AND l.status='open' AND (SELECT count(*) FROM noah_compute_pool_runs r WHERE r.job_id=l.job_id AND r.seq=l.seq
    AND (r.status='returned' OR (r.status='leased' AND r.lease_until>?)))>l.replication`, owner, app.f.time());
/** Points that left one job's escrow, and what the escrow received. */
const escrowFlow = (app, jobId) => ({ ...app.f.sql.prepare(
  `SELECT COALESCE(SUM(CASE WHEN delta>0 THEN delta END),0) AS held,COALESCE(-SUM(CASE WHEN delta<0 THEN delta END),0) AS out,
    (SELECT remaining FROM noah_compute_point_lots WHERE id=?) AS remaining
  FROM noah_compute_point_entries WHERE lot_id=?`,
).get("job:" + jobId, "job:" + jobId) });

void test('express is closed by default, opens only with the pool open, and keeps the candidate numbers', () => {
  assert.equal(POOL_DEFAULTS.expressEnabled, false);
  assert.deepEqual(
    [POOL_DEFAULTS.expressSurchargeBps, POOL_DEFAULTS.expressWideSurchargeBps, POOL_DEFAULTS.expressWidth, POOL_DEFAULTS.expressWideWidth, POOL_DEFAULTS.expressHedge],
    [5000, 10000, 5, 30, 1],
  );
  assert.equal(readPoolConfig({ NOAH_COMPUTE_EXPRESS: 'on' }), null);
  assert.equal(readPoolConfig({ NOAH_COMPUTE_POOL: 'on' }).expressEnabled, false);
  assert.equal(readPoolConfig({ NOAH_COMPUTE_POOL: 'on', NOAH_COMPUTE_EXPRESS: 'yes' }).expressEnabled, false);
  assert.equal(readPoolConfig({ NOAH_COMPUTE_POOL: 'drain', NOAH_COMPUTE_EXPRESS: 'on' }).expressEnabled, false);
  assert.equal(readPoolConfig({ NOAH_COMPUTE_POOL: 'on', NOAH_COMPUTE_EXPRESS: 'on' }).expressEnabled, true);
});

void test('switch closed: express is refused, normal requests and the screen data are unchanged', async (t) => {
  const app = poolApp(t, { canaryReward: 0 }, entitled);
  await app.grant('ann', 1000);
  const refused = await submit(app, 'ann', 1, 'express');
  assert.equal(refused.status, 503, JSON.stringify(refused.data));
  assert.equal((await submit(app, 'ann', 1, 'express-wide')).status, 503);
  assert.equal((await submit(app, 'ann', 1, 'turbo')).status, 400);
  assert.equal(count(app, 'SELECT count(*) n FROM noah_compute_pool_jobs'), 0);
  assert.equal(await app.points('ann'), 1000);
  const normal = await submitted(app, 'ann', 2, 'normal');
  assert.deepEqual(Object.keys(normal).sort(), ['cost', 'jobId', 'lots']);
  assert.equal(normal.cost, 20);
  const board = await app.board('ann');
  assert.equal('express' in board, false);
  assert.equal('speed' in board.jobs[0], false);
  const estimate = await app.ok('ann', { action: 'estimate', workload: 'eve-agent-chain-v1', lots: lots(app, 3) });
  assert.deepEqual(estimate, { lots: 3, normal: { cost: 30, surcharge: 0, total: 30 } });
  await balanced(app);
});

void test('only people with the Noah eSIM entitlement can choose express', async (t) => {
  let answer = false;
  const app = poolApp(t, EXPRESS, { expressEntitled: async () => answer });
  await app.grant('ann', 1000);
  const no = await submit(app, 'ann', 1, 'express');
  assert.equal(no.status, 403, JSON.stringify(no.data));
  assert.match(no.data.error, /eSIM/);
  assert.equal((await app.board('ann')).express.entitled, false);
  answer = true;
  assert.equal((await app.board('ann')).express.entitled, true);
  assert.equal((await submit(app, 'ann', 1, 'express')).status, 200);
  // A failing entitlement read is a "no", and a missing reader is a "no".
  const failing = poolApp(t, EXPRESS, { expressEntitled: async () => { throw new Error('down'); } });
  await failing.grant('ann', 1000);
  assert.equal((await failing.board('ann')).express.entitled, false);
  assert.equal((await submit(failing, 'ann', 1, 'express-wide')).status, 403);
  const missing = poolApp(t, EXPRESS);
  await missing.grant('ann', 1000);
  assert.equal((await submit(missing, 'ann', 1, 'express')).status, 403);
  // Without the entitlement nothing is held and no job exists; normal still works.
  for (const other of [failing, missing]) {
    assert.equal(count(other, 'SELECT count(*) n FROM noah_compute_pool_jobs'), 0);
    assert.equal(await other.points('ann'), 1000);
    assert.equal((await submit(other, 'ann', 1)).status, 200);
  }
  assert.equal(count(app, "SELECT count(*) n FROM noah_compute_pool_jobs WHERE speed<>'normal'"), 1);
});

void test('a request whose scope is not public or whose placement is not grid_allowed is refused at every speed', async (t) => {
  const app = poolApp(t, EXPRESS, entitled);
  await app.grant('ann', 1000);
  const companyOnly = decideExecutionPlacement({ aiUse: 'allowed', dataMayLeaveCompany: false, containsPersonalOrSecretData: false, humanReviewRequired: false });
  for (const speed of [undefined, 'normal', 'express', 'express-wide'])
    for (const extra of [{ dataScope: 'own' }, { dataScope: 'client-secret' }, { dataScope: 'client-consented' }, { placement: companyOnly.placement }, { placement: 'blocked' }, { dataScope: 'public', placement: 'company_only' }]) {
      const sent = await submit(app, 'ann', 1, speed, extra);
      assert.equal(sent.status, 403, JSON.stringify({ speed, extra, data: sent.data }));
      const estimate = await app.send('ann', { action: 'estimate', workload: 'eve-agent-chain-v1', lots: lots(app, 1), ...extra });
      assert.equal(estimate.status, 403);
    }
  assert.equal(count(app, 'SELECT count(*) n FROM noah_compute_pool_jobs'), 0);
  assert.equal(await app.points('ann'), 1000);
  // Public input with grid placement is accepted.
  assert.equal((await submit(app, 'ann', 1, 'express', { dataScope: 'public', placement: 'grid_allowed' })).status, 200);
});

void test('estimate: normal n points, express at most m points, before committing', async (t) => {
  const app = poolApp(t, EXPRESS, entitled);
  await app.grant('ann', 1000);
  const estimate = await app.ok('ann', { action: 'estimate', workload: 'eve-agent-chain-v1', lots: lots(app, 3) });
  assert.deepEqual(estimate, {
    lots: 3,
    normal: { cost: 30, surcharge: 0, total: 30 },
    express: { cost: 30, surcharge: 15, total: 45, surchargeBps: 5000, width: 5 },
    expressWide: { cost: 30, surcharge: 30, total: 60, surchargeBps: 10000, width: 30 },
    hedge: 1,
  });
  // Estimating holds nothing.
  assert.equal(await app.points('ann'), 1000);
  const job = await submitted(app, 'ann', 3, 'express');
  assert.deepEqual({ cost: job.cost, surcharge: job.surcharge, speed: job.speed }, { cost: 30, surcharge: 15, speed: 'express' });
  assert.equal(await app.points('ann'), 1000 - 45);
  // The same request number with another speed is a change and is refused.
  const board = await app.board('ann');
  assert.deepEqual(board.express, { surchargeBps: 5000, wideSurchargeBps: 10000, width: 5, wideWidth: 30, hedge: 1, entitled: true });
  assert.equal(board.jobs[0].speed, 'express');
  assert.equal(board.jobs[0].surcharge, 15);
  // Not enough points for the surcharge: refused, nothing held.
  const poor = poolApp(t, EXPRESS, entitled);
  await poor.grant('ann', 25);
  const short = await submit(poor, 'ann', 2, 'express');
  assert.equal(short.status, 409, JSON.stringify(short.data));
  assert.match(short.data.error, /必要 30/);
  assert.equal(await poor.points('ann'), 25);
});

void test('a replayed request number keeps its speed and cannot change it', async (t) => {
  const app = poolApp(t, EXPRESS, entitled);
  await app.grant('ann', 1000);
  const requestId = crypto.randomUUID();
  const body = { action: 'submit', requestId, workload: 'eve-agent-chain-v1', lots: lots(app, 2), ...jobConsent };
  const first = await app.ok('ann', { ...body, speed: 'express' });
  assert.deepEqual(await app.ok('ann', { ...body, speed: 'express' }), first);
  assert.equal((await app.send('ann', { ...body, speed: 'normal' })).status, 409);
  assert.equal((await app.send('ann', body)).status, 409);
  assert.equal(await app.points('ann'), 1000 - 30);
  await balanced(app);
});

void test('order: canary lots first, then express, then normal user lots, and company work last', async (t) => {
  const app = poolApp(t, { ...EXPRESS, companyEnabled: true, companyMintDaily: 1000, companyBacklogMax: 10 }, entitled);
  const companyOwner = POOL_SYSTEM.company;
  const devices = await proven(app, ['cy', 'dee', 'eve', 'gus']);
  await app.store.mintCompany(200, 'mint-1', app.f.time());
  await app.store.submitCompany({
    requestId: 'company-1', workloadId: 'public-text-signature-v1', lots: [{ docs: ['a'] }, { docs: ['b'] }],
    placement: { placement: 'grid_allowed' }, dataScope: 'public', deadlineClass: 'now', now: app.f.time(),
  });
  app.f.advance(1000);
  await app.grant('bob', 1000);
  await app.grant('ann', 1000);
  const normal = await submitted(app, 'bob', 2);
  app.f.advance(1000);
  const express = await submitted(app, 'ann', 2, 'express');
  const kinds = (leases) => leases.map((lease) => {
    const lot = lotOf(app, lease.runId);
    return lot.canary ? 'canary' : lot.owner === companyOwner ? 'company' : lot.jobId === express.jobId ? 'express' : lot.jobId === normal.jobId ? 'normal' : 'other';
  });
  // A new device first proves itself on known-answer lots, even while express lots wait.
  const fresh = await app.join('fay');
  for (let i = 0; i < 2; i++) {
    const { leases } = await fresh.claim(4);
    assert.deepEqual(kinds(leases), ['canary']);
    await fresh.finish(leases[0]);
  }
  // Proven devices asking for 2 lots each: the express lots fill first, including the hedge lease
  // (replication 2 + hedge 1), although bob's normal lots were sent earlier.
  for (const device of [devices.cy, devices.dee, devices.eve])
    assert.deepEqual(kinds((await device.claim(2)).leases), ['express', 'express']);
  // Then the normal user lots, and company work only after them.
  assert.deepEqual(kinds((await devices.gus.claim(4)).leases), ['normal', 'normal', 'company', 'company']);
});

void test('hedge: three owners get the lot, two agreeing pass it, the slow one is released unpaid', async (t) => {
  const app = poolApp(t, EXPRESS, entitled);
  await app.grant('ann', 1000);
  const devices = await proven(app, ['bob', 'cy', 'dee', 'eve', 'ann']);
  const bob2 = await app.join('bob');
  await bob2.prove();
  const job = await submitted(app, 'ann', 1, 'express');
  assert.equal(await app.points('ann'), 1000 - 15);
  // The requester's own device never gets the lot.
  assert.deepEqual((await devices.ann.claim(4)).leases, []);
  const [b] = (await devices.bob.claim(4)).leases;
  // The same owner is never given the same lot twice, hedge or not.
  assert.deepEqual((await bob2.claim(4)).leases, []);
  const [c] = (await devices.cy.claim(4)).leases;
  const [d] = (await devices.dee.claim(4)).leases;
  assert.ok(b && c && d);
  assert.equal(new Set([b, c, d].map((lease) => lotOf(app, lease.runId).jobId)).size, 1);
  // Replication 2 + hedge 1 = 3 leases; a fourth owner gets nothing.
  assert.deepEqual((await devices.eve.claim(4)).leases, []);
  assert.equal((await devices.bob.finish(b)).data.state, 'returned');
  assert.equal((await devices.cy.finish(c)).data.state, 'accepted');
  // The slow third is not waited for: its lease ended, and it is told to stop.
  assert.equal((await devices.dee.finish(d)).status, 409);
  assert.equal((await devices.dee.call('heartbeat', { runId: d.runId, leaseId: d.leaseId })).status, 409);
  const board = await app.board('ann');
  assert.equal(board.jobs[0].status, 'done');
  assert.equal(board.jobs[0].refunded, 0);
  // Base 10 split 5/5; surcharge 5 split 2/2 and 1 to the pool's own account.
  const earned = async (who) => count(app, "SELECT COALESCE(SUM(amount),0) n FROM noah_compute_point_ops WHERE owner_scope=? AND kind='earn'", await ownerScopeFor(who));
  assert.deepEqual([await earned('bob'), await earned('cy'), await earned('dee')], [7, 7, 0]);
  assert.equal(count(app, "SELECT COALESCE(SUM(amount),0) n FROM noah_compute_point_ops WHERE owner_scope=? AND kind='fee'", POOL_SYSTEM.treasury), 1);
  // The released hedge is not counted as a walk-away.
  assert.equal(count(app, 'SELECT lapsed_total n FROM noah_compute_pool_hosts WHERE device_id=?', devices.dee.deviceId), 0);
  // One owner counted once per lot; never the requester.
  assert.equal(count(app, "SELECT count(*) n FROM (SELECT job_id,seq,owner_scope FROM noah_compute_pool_runs WHERE status='accepted' GROUP BY 1,2,3 HAVING count(*)>1)"), 0);
  assert.equal(count(app, 'SELECT count(*) n FROM noah_compute_pool_runs r JOIN noah_compute_pool_jobs j ON j.id=r.job_id WHERE r.owner_scope=j.owner_scope'), 0);
  const flow = escrowFlow(app, job.jobId);
  assert.deepEqual(flow, { held: 15, out: 15, remaining: 0 });
  assert.equal((await app.store.ledger.balance(POOL_SYSTEM.escrow, app.f.time())).total, 0);
  await balanced(app);
});

void test('ledger with surcharges: never more than the escrow, and every unused point comes back', async (t) => {
  const app = poolApp(t, EXPRESS, entitled);
  await app.grant('ann', 1000);
  const devices = await proven(app, ['bob', 'cy']);
  // express-wide: surcharge 100% (10 per lot), 5/5 to the two owners.
  const wide = await submitted(app, 'ann', 3, 'express-wide');
  assert.equal(await app.points('ann'), 1000 - 60);
  const [first] = (await devices.bob.claim(1)).leases;
  const [again] = (await devices.cy.claim(1)).leases;
  assert.equal(lotOf(app, first.runId).seq, lotOf(app, again.runId).seq);
  await devices.bob.finish(first);
  await devices.cy.finish(again);
  // One lot done (paid 20), two not: cancelling returns 40.
  await app.ok('ann', { action: 'cancel', jobId: wide.jobId });
  assert.deepEqual(escrowFlow(app, wide.jobId), { held: 60, out: 60, remaining: 0 });
  assert.equal(await app.points('ann'), 1000 - 20);
  assert.equal((await app.board('ann')).jobs[0].refunded, 40);
  // An express job nobody computes expires and returns everything.
  const idle = await submitted(app, 'ann', 2, 'express');
  app.f.advance(31 * 60_000);
  await app.store.sweep(app.f.time(), 50);
  assert.deepEqual(escrowFlow(app, idle.jobId), { held: 30, out: 30, remaining: 0 });
  assert.equal(await app.points('ann'), 1000 - 20);
  // Paid out of every escrow never exceeds what it held.
  assert.equal(count(app, `SELECT count(*) n FROM noah_compute_point_lots l WHERE l.owner_scope=? AND
    (SELECT -COALESCE(SUM(delta),0) FROM noah_compute_point_entries e WHERE e.lot_id=l.id AND e.delta<0) > l.amount`, POOL_SYSTEM.escrow), 0);
  assert.equal(count(app, "SELECT count(*) n FROM noah_compute_pool_jobs WHERE status='open' OR settled=0"), 0);
  await balanced(app);
});

void test('switching express off while an express job runs: no surcharge is paid and the reserve is refunded', async (t) => {
  const app = poolApp(t, EXPRESS, entitled);
  await app.grant('ann', 1000);
  const devices = await proven(app, ['bob', 'cy']);
  const job = await submitted(app, 'ann', 1, 'express');
  const [b] = (await devices.bob.claim(1)).leases;
  const [c] = (await devices.cy.claim(1)).leases;
  // The same database, now read with the switch closed.
  const closed = createComputePoolStore(app.f.db, { ...app.config, expressEnabled: false }, () => 0.99);
  const now = app.f.time();
  for (const [device, lease] of [[devices.bob, b], [devices.cy, c]]) {
    const who = await closed.authenticateDevice(device.deviceId, device.deviceToken);
    await closed.complete(who, lease.runId, lease.leaseId, device.solve(lease), 5, now);
  }
  // Done, but the 5 points of surcharge are still held: the job waits for the sweep to refund them.
  assert.equal(count(app, 'SELECT settled n FROM noah_compute_pool_jobs WHERE id=?', job.jobId), 0);
  await closed.sweep(now, 20);
  assert.equal(count(app, 'SELECT settled n FROM noah_compute_pool_jobs WHERE id=?', job.jobId), 1);
  assert.deepEqual(escrowFlow(app, job.jobId), { held: 15, out: 15, remaining: 0 });
  assert.equal(await app.points('ann'), 1000 - 10);
  await balanced(app);
});

void test('width: at most `expressWidth` express lots of one person go first; the rest follow the normal order', async (t) => {
  const app = poolApp(t, { ...EXPRESS, expressWidth: 2, expressWideWidth: 3 }, entitled);
  await app.grant('ann', 1000);
  await app.grant('bob', 1000);
  const names = Array.from({ length: 14 }, (_, i) => 'p' + i);
  // Every device proves itself before any work exists (proving can touch a real lot).
  const all = await proven(app, [...names, 'late']);
  const devices = names.map((name) => all[name]);
  const late = all.late;
  const ann = await ownerScopeFor('ann');
  await submitted(app, 'bob', 2);
  app.f.advance(1000);
  const express = await submitted(app, 'ann', 5, 'express');
  const order = [];
  const given = [];
  for (const device of devices) {
    const { leases } = await device.claim(1);
    for (const lease of leases) {
      const lot = lotOf(app, lease.runId);
      const tag = (lot.jobId === express.jobId ? 'e' : 'n') + lot.seq;
      order.push(tag);
      given.push({ device, lease, tag });
    }
    assert.ok(hedgedLots(app, ann) <= 2, 'width exceeded');
  }
  // Lots 0 and 1 are in the width (3 leases each, first). Bob's earlier normal lots come before
  // ann's lots 2-4, which are not blocked: they get the normal 2 leases each.
  assert.deepEqual(order, ['e0', 'e0', 'e0', 'e1', 'e1', 'e1', 'n0', 'n0', 'n1', 'n1', 'e2', 'e2', 'e3', 'e3']);
  // When a lot in the width passes, the next one moves into it.
  for (const { device, lease } of given.filter((g) => g.tag === 'e0').slice(0, 2)) await device.finish(lease);
  assert.equal(count(app, "SELECT count(*) n FROM noah_compute_pool_lots WHERE job_id=? AND seq=0 AND status='verified'", express.jobId), 1);
  const [next] = (await late.claim(1)).leases;
  // Lot 2 is now in the width and gets its hedge lease.
  assert.equal(lotOf(app, next.runId).seq, 2);
  assert.ok(hedgedLots(app, ann) <= 2);
  // express-wide uses its own, wider width.
  const wideApp = poolApp(t, { ...EXPRESS, expressWidth: 2, expressWideWidth: 3 }, entitled);
  await wideApp.grant('ann', 1000);
  const wideDevices = Object.values(await proven(wideApp, names));
  const wide = await submitted(wideApp, 'ann', 5, 'express-wide');
  for (const device of wideDevices) await device.claim(1);
  const perLot = rows(wideApp, "SELECT seq,count(*) n FROM noah_compute_pool_runs WHERE job_id=? AND status='leased' GROUP BY seq ORDER BY seq", wide.jobId).map((r) => r.n);
  assert.deepEqual(perLot, [3, 3, 3, 2, 2]);
  assert.ok(hedgedLots(wideApp, await ownerScopeFor('ann')) <= 3);
});

// ---- simulation: same world twice, the only difference is the speed of one job ----
async function world(t, seed, speed) {
  let s = seed;
  const random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  // The pool's own dice stay fixed (no spot checks, no random test lots), so both worlds
  // differ only in the target job's speed.
  const app = poolApp(t, { ...EXPRESS, expressWidth: 3 }, { ...entitled, random: () => 0.99 });
  const requesters = ['r0', 'r1', 'r2', 'r3'];
  for (const who of [...requesters, 'ann']) await app.grant(who, 5000);
  const devices = [];
  for (let i = 0; i < 10; i++) {
    const device = await app.join('host' + i);
    await device.prove();
    device.flaky = i % 3 === 0;
    device.taken = 0;
    devices.push(device);
  }
  const ann = await ownerScopeFor('ann');
  let target = null, finishedRound = null, widthMax = 0;
  for (let round = 0; round < 80 && finishedRound === null; round++) {
    // A steady stream of other people's normal work.
    if (round < 30) {
      const who = requesters[round % requesters.length];
      await submitted(app, who, 3 + (round % 4));
    }
    if (round === 4) target = await submitted(app, 'ann', 8, speed);
    const order = devices.map((device) => [random(), device]).sort((a, b) => a[0] - b[0]).map(([, device]) => device);
    for (const device of order) {
      const reply = await device.call('claim', { max: 2, workloads: ['eve-agent-chain-v1'] });
      if (reply.status !== 200) continue;
      for (const lease of reply.data.leases) {
        device.taken++;
        // A flaky device walks away from every third lease it gets.
        if (device.flaky && device.taken % 3 === 0) continue;
        await device.finish(lease);
      }
      widthMax = Math.max(widthMax, hedgedLots(app, ann));
    }
    app.f.advance(20_000);
    await app.store.sweep(app.f.time(), 50);
    if (target && count(app, "SELECT count(*) n FROM noah_compute_pool_jobs WHERE id=? AND status='done'", target.jobId)) finishedRound = round;
  }
  assert.ok(finishedRound !== null, 'the target job did not finish');
  // The rest of the world drains, then the books are checked.
  app.f.advance(31 * 60_000);
  await app.store.sweep(app.f.time(), 500);
  await app.store.sweep(app.f.time(), 500);
  assert.equal(count(app, "SELECT count(*) n FROM noah_compute_pool_jobs WHERE status='open' OR settled=0"), 0);
  await balanced(app);
  assert.equal((await app.store.ledger.balance(POOL_SYSTEM.escrow, app.f.time())).total, 0);
  assert.equal(count(app, 'SELECT count(*) n FROM noah_compute_pool_runs r JOIN noah_compute_pool_jobs j ON j.id=r.job_id WHERE j.canary=0 AND r.owner_scope=j.owner_scope'), 0);
  assert.equal(count(app, "SELECT count(*) n FROM (SELECT job_id,seq,owner_scope FROM noah_compute_pool_runs WHERE status='accepted' GROUP BY 1,2,3 HAVING count(*)>1)"), 0);
  assert.ok(widthMax <= 3, 'width exceeded: ' + widthMax);
  return { finishedRound, finishedAt: count(app, 'SELECT finished_at n FROM noah_compute_pool_jobs WHERE id=?', target.jobId) };
}

void test('simulation: an express job finishes no later than the same job sent as normal', async (t) => {
  const report = [];
  for (const seed of [0x20261214, 7, 42, 1999, 31337]) {
    const normal = await world(t, seed, undefined);
    const express = await world(t, seed, 'express');
    report.push({ seed, normal: normal.finishedRound, express: express.finishedRound });
    assert.ok(express.finishedAt <= normal.finishedAt, JSON.stringify(report));
  }
  t.diagnostic(JSON.stringify(report));
  // The point of the feature: under load it is actually faster somewhere, not only "not slower".
  assert.ok(report.some((r) => r.express < r.normal), JSON.stringify(report));
});
