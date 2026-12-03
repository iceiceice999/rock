import test from 'node:test';
import assert from 'node:assert/strict';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { POOL_SYSTEM } from '../lib/noah-compute-pool-config.ts';
import { poolHash, poolWorkload } from '../lib/noah-compute-pool-workloads.ts';
import { sampleSignatureInput } from '../public/noah-shared-compute/pool-programs.mjs';
import { poolApp } from './fixtures/noah/compute-pool.mjs';

// A whole small society on the pool: 30 people, 40 devices. 3 devices cheat, 4 are
// unreliable. People request work, provide devices, send spare points to each other and
// use the shared tank. At the end every point is accounted for and no wrong result was
// accepted. The run is seeded, so a failure repeats exactly.
test('30 people and 40 devices: the books balance and cheating does not pay', async (t) => {
  let seed = 0x20261204;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const pick = (n) => Math.floor(random() * n);
  const app = poolApp(t, { starterPoints: 100, canaryReward: 10 }, { random });
  const people = Array.from({ length: 30 }, (_, i) => 'person-' + i);
  for (const who of people.slice(0, 20)) await app.grant(who, 400);
  for (const who of people) await app.board(who); // everyone gets the starter points
  const issuedAtStart = (await app.store.ledger.audit()).issued;
  assert.equal(issuedAtStart, 20 * 400 + 30 * 100);

  // 40 devices: one each, and a second one for the first 10 people.
  const devices = [];
  for (const [i, who] of [...people, ...people.slice(0, 10)].entries()) {
    const device = await app.join(who, i % 3 === 0 ? 'browser' : 'node');
    device.cheats = i >= 27 && i < 30; // people 27, 28, 29
    device.flaky = i >= 20 && i < 24;
    devices.push(device);
  }
  const wrong = (lease) => {
    const good = poolWorkload(lease.workload).reference(lease.input);
    return 'text' in good
      ? { ...good, text: good.text + '\nforged-' + pick(1e6) }
      : { ...good, signatures: good.signatures.map((s, i) => (i ? s : pick(16).toString(16) + s.slice(1))) };
  };

  // Requests arrive over the first rounds; devices work every round.
  const requests = [];
  const expected = new Map();
  let stalled = 0, forged = 0, finished = 0;
  for (let round = 0; round < 60; round++) {
    if (round < 24 && round % 2 === 0) {
      const who = people[pick(20)];
      const text = random() < 0.4;
      const lots = Array.from({ length: 2 + pick(7) }, () => (text ? sampleSignatureInput(pick(1e6), 10 + pick(30), 30) : app.eveLot(pick(1e6))));
      const sent = await app.send(who, { action: 'submit', requestId: crypto.randomUUID(), workload: text ? 'public-text-signature-v1' : 'eve-agent-chain-v1', lots, consentVersion: 'pool-requester-v1', acceptThirdParty: true });
      if (sent.status === 200) {
        requests.push({ who, jobId: sent.data.jobId });
        for (const [seq, lot] of lots.entries())
          expected.set(sent.data.jobId + ':' + seq, await poolHash(poolWorkload(text ? 'public-text-signature-v1' : 'eve-agent-chain-v1').reference(lot)));
      } else assert.equal(sent.status, 409, JSON.stringify(sent.data)); // out of points
    }
    if (round === 6) {
      // Sharing: a gift by code, deposits to the tank, and a withdrawal by someone who ran low.
      const gift = await app.ok(people[0], { action: 'giftCreate', requestId: crypto.randomUUID(), amount: 120 });
      await app.ok(people[25], { action: 'giftRedeem', code: gift.code });
      await app.ok(people[1], { action: 'tankDeposit', requestId: crypto.randomUUID(), amount: 150 });
      await app.ok(people[2], { action: 'tankDeposit', requestId: crypto.randomUUID(), amount: 60 });
      await app.f.sql.prepare('SELECT 1').get();
    }
    // Devices ask for work in a different order every round, as they would in real life.
    const order = devices.map((device) => [random(), device]).sort((a, b) => a[0] - b[0]).map(([, device]) => device);
    for (const device of order) {
      const reply = await device.call('claim', { max: 2, workloads: ['eve-agent-chain-v1', 'public-text-signature-v1'] });
      if (reply.status !== 200) continue;
      for (const lease of reply.data.leases) {
        if (device.flaky && random() < 0.4) { stalled++; continue; } // walks away mid-lot
        const cheat = device.cheats && random() < 0.5;
        if (cheat) forged++;
        await device.finish(lease, cheat ? wrong(lease) : device.solve(lease));
        finished++;
      }
    }
    app.f.advance(20_000);
    await app.store.sweep(app.f.time(), 50);
  }
  // Someone who spent everything takes a little from the tank.
  const poor = people.find((who) => who !== people[1] && who !== people[2]);
  const taken = await app.send(people[29], { action: 'tankWithdraw', requestId: crypto.randomUUID(), amount: 50 });
  assert.ok([200, 409].includes(taken.status), JSON.stringify(taken.data));
  assert.ok(poor);
  app.f.advance(31 * 60_000);
  await app.store.sweep(app.f.time(), 200);
  await app.store.sweep(app.f.time(), 200);

  const sql = (query, ...args) => app.f.sql.prepare(query).all(...args);
  // 1. Every request ended, and every point is accounted for.
  assert.equal(sql("SELECT count(*) n FROM noah_compute_pool_jobs WHERE status='open' OR settled=0")[0].n, 0);
  const audit = await app.store.ledger.audit();
  assert.equal(audit.balanced, true, JSON.stringify(audit));
  assert.deepEqual(app.errors, []);
  assert.equal((await app.store.ledger.balance(POOL_SYSTEM.escrow, app.f.time())).total, 0);
  // 2. No wrong result was accepted: every verified lot equals the fixed program's answer.
  const verified = sql("SELECT l.job_id||':'||l.seq AS k,l.result_hash AS h,l.verified_by AS by FROM noah_compute_pool_lots l JOIN noah_compute_pool_jobs j ON j.id=l.job_id WHERE j.canary=0 AND l.status='verified'");
  assert.ok(verified.length > 50, 'verified lots: ' + verified.length);
  for (const lot of verified) assert.equal(lot.h, expected.get(lot.k), lot.k);
  // 3. Nobody computed their own request; one person counted once per lot.
  assert.equal(sql('SELECT count(*) n FROM noah_compute_pool_runs r JOIN noah_compute_pool_jobs j ON j.id=r.job_id WHERE j.canary=0 AND r.owner_scope=j.owner_scope')[0].n, 0);
  assert.equal(sql("SELECT count(*) n FROM (SELECT job_id,seq,owner_scope FROM noah_compute_pool_runs WHERE status='accepted' GROUP BY 1,2,3 HAVING count(*)>1)")[0].n, 0);
  // 4. Cheating devices were caught and earned less than honest ones; unreliable ones are on record.
  const host = (device) => sql('SELECT invalid_total AS invalid,valid_total AS valid,lapsed_total AS lapsed FROM noah_compute_pool_hosts WHERE device_id=?', device.deviceId)[0];
  assert.ok(forged > 0 && stalled > 0);
  for (const device of devices.filter((d) => d.cheats)) assert.ok(host(device).invalid > 0, 'cheater not caught');
  assert.equal(devices.filter((d) => !d.cheats).reduce((sum, d) => sum + host(d).invalid, 0), 0);
  assert.ok(devices.filter((d) => d.flaky).reduce((sum, d) => sum + host(d).lapsed, 0) > 0);
  const earned = async (who) => sql("SELECT COALESCE(SUM(amount),0) n FROM noah_compute_point_ops WHERE owner_scope=? AND kind IN ('earn','mint')", await ownerScopeFor(who))[0].n;
  const cheaters = (await Promise.all(people.slice(27).map(earned))).reduce((a, b) => a + b, 0) / 3;
  const honest = (await Promise.all(people.slice(10, 20).map(earned))).reduce((a, b) => a + b, 0) / 10;
  assert.ok(cheaters < honest, `cheaters ${cheaters} vs honest ${honest}`);
  // 5. The server computed only to referee and to test devices, far less than the devices did.
  const byQuorum = verified.filter((lot) => lot.by === 'quorum').length;
  const report = {
    people: people.length, devices: devices.length, requests: requests.length,
    lotsVerified: verified.length, byQuorum, byReferee: verified.length - byQuorum,
    lotsFailed: sql("SELECT count(*) n FROM noah_compute_pool_lots l JOIN noah_compute_pool_jobs j ON j.id=l.job_id WHERE j.canary=0 AND l.status='failed'")[0].n,
    deviceResults: finished, forged, stalled,
    serverRefereeRuns: app.store.counters.references, testLotsPrepared: app.store.counters.tests,
    issued: audit.issued, destroyed: audit.destroyed, remaining: audit.remaining,
    earnedPerHonestPerson: honest, earnedPerCheater: Math.round(cheaters),
  };
  t.diagnostic(JSON.stringify(report));
  assert.ok(byQuorum > verified.length / 2, JSON.stringify(report));
  // For real lots the server ran its copy of the program for a small share of them only.
  assert.ok(app.store.counters.references <= verified.length / 4, JSON.stringify(report));
});
