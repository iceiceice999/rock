import test from 'node:test';
import assert from 'node:assert/strict';
import { poolApp } from './fixtures/noah/compute-pool.mjs';
import { revenuePool } from '../lib/eve-revenue-pool.ts';
import { resolveOperatorPool } from '../lib/noah-operator-pool.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { NEURONS_WAITING_TEXT, noahNeuronMeter } from '../lib/noah-compute-neurons.ts';
import { noahCloudDigest } from '../lib/noah-cloud-contract.ts';

const cards = [
  '動画編集 YouTube secret@example.com',
  '動画編集 YouTube 山田',
  '日本語 中国語 翻訳',
].map((title, i) => ({ requestId: String(i), category: '', title }));
const active = async () => true;
async function fixture(t) {
  const app = poolApp(t, {
    companyEnabled: true,
    companyMintDaily: 100,
    companyBacklogMax: 1,
    canaryReward: 0,
  });
  const pool = revenuePool(app.f.db, app.config, app.f.time);
  const a = await app.join('bob'),
    b = await app.join('cy');
  await a.prove();
  await b.prove();
  await app.store.mintCompany(20, 'test', app.f.time());
  return { pool, app, a, b };
}
void test('operator-only intake requires pinned accounts and respects public shutdown or drain', async () => {
  const settings = {
    NOAH_COMPUTE_OPERATOR_POOL: 'on',
    NOAH_REVIEWER_USER_IDS: 'a,noah-browser:b',
  };
  const { config } = await resolveOperatorPool(settings);
  assert.deepEqual(config.owners, [await ownerScopeFor('a')]);
  assert.equal(config.companyEnabled, true);
  assert.equal(config.companyMintDaily, 0);
  assert.equal(
    (await resolveOperatorPool({ ...settings, NOAH_COMPUTE_POOL: 'drain' }))
      .config.accepting,
    false,
  );
  assert.equal(
    (await resolveOperatorPool({ ...settings, NOAH_COMPUTE_POOL: 'off' }))
      .config,
    null,
  );
  assert.equal(
    (await resolveOperatorPool({ NOAH_COMPUTE_OPERATOR_POOL: 'on' })).config,
    null,
  );
});
void test('two owners verify one public label batch, reuse its receipt, and never receive raw listings', async (t) => {
  const { pool, a, b, app } = await fixture(t);
  const first = await pool.rank(cards, undefined, active);
  assert.equal(first.report.via, 'waiting', JSON.stringify(first.report));
  const lease = (await a.claim(1)).leases[0];
  assert.deepEqual(lease.input, {
    docs: ['動画 編集 YouTube', '動画 編集 YouTube', '翻訳 日本語 中国語'],
  });
  await a.finish(lease);
  assert.equal(
    (await pool.rank(cards, first.report, active)).report.via,
    'waiting',
  );
  await b.work();
  const done = await pool.rank(cards, first.report, active);
  assert.equal(done.report.via, 'pool', JSON.stringify(done.report));
  assert.deepEqual(
    done.cards.map((c) => c.requestId),
    ['0', '2', '1'],
  );
  assert.ok(done.report.receiptId);
  assert.deepEqual(await pool.rank(cards, undefined, active), done);
  assert.equal((await app.store.ledger.audit()).balanced, true);
});
void test('closed uses fixed reference, stop cancels pending work and refunds company balance', async (t) => {
  const { pool, app } = await fixture(t);
  assert.equal(
    (await revenuePool(app.f.db, null).rank(cards, undefined, active)).report
      .via,
    'cloud',
  );
  const pending = await pool.rank(cards, undefined, active);
  await pool.cancel(pending.report);
  assert.equal(
    await app.store.ledger
      .balance('pool:company', app.f.time())
      .then((v) => v.total),
    20,
  );
  assert.equal(
    (await pool.rank(cards, pending.report, active)).report.via,
    'cloud',
  );
});

// ---- クラウドへ回した分のニューロン（R-noah-compute-pool-12、W-noah-compute-pool-5） ----
/** The same promises as the budget in services/noah-cloud-agents/worker.mjs: one charge per work number. */
function neurons(left = 10) {
  const charged = new Map();
  const seen = { charges: 0, refunds: 0 };
  return {
    seen, charged,
    left: () => left - [...charged.values()].reduce((a, b) => a + b, 0),
    async charge(owner, job, amount) {
      if (charged.has(owner + job)) return true;
      if (this.left() < amount) return false;
      seen.charges++;
      charged.set(owner + job, amount);
      return true;
    },
    async refund(owner, job) { if (charged.delete(owner + job)) seen.refunds++; },
  };
}
const ids = (r) => r.cards.map((c) => c.requestId);

void test('work sent to the cloud twice takes the neurons once, and company work takes none', async (t) => {
  const { app } = await fixture(t);
  const meter = neurons();
  const cloud = revenuePool(app.f.db, null, app.f.time, 1, { neurons: meter });
  const [one, two] = await Promise.all([cloud.rank(cards, undefined, active, 'dana'), cloud.rank(cards, undefined, active, 'dana')]);
  assert.equal(one.report.place, 'cloud');
  assert.deepEqual(ids(one), ids(two));
  await cloud.rank(cards, one.report, active, 'dana');
  assert.equal(meter.seen.charges, 1);
  assert.equal(meter.left(), 9);
  await cloud.rank(cards, undefined, active); // the company's own work
  assert.equal(meter.seen.charges, 1);
  // Nothing is computed for one card, so nothing is taken.
  await cloud.rank(cards.slice(0, 1), undefined, active, 'dana');
  assert.equal(meter.seen.charges, 1);
});

void test('a device answer and a cloud answer for the same work: one place is used and one is paid', async (t) => {
  // The devices finish: no neurons, however often it is asked.
  const done = await fixture(t), m1 = neurons();
  const pool = revenuePool(done.app.f.db, done.app.config, done.app.f.time, 1, { neurons: m1 });
  const wait = await pool.rank(cards, undefined, active, 'dana');
  await done.a.work(); await done.b.work();
  done.app.f.advance(120_000); // read late: the finished answer still wins over the cloud
  assert.equal((await pool.rank(cards, wait.report, active, 'dana')).report.place, 'pool');
  assert.equal(m1.seen.charges, 0);
  // The pool paid for a result that can no longer be read: the person does not pay again.
  done.app.f.sql.exec('UPDATE noah_compute_pool_lots SET result_json=NULL');
  assert.equal((await pool.rank(cards, undefined, active, 'dana')).report.place, 'cloud');
  assert.equal(m1.seen.charges, 0);

  // The device is late: the cloud answers and is paid once; the late answer earns nothing.
  const late = await fixture(t), m2 = neurons();
  const slow = revenuePool(late.app.f.db, late.app.config, late.app.f.time, 1, { neurons: m2 });
  const first = await slow.rank(cards, undefined, active, 'dana');
  const lease = (await late.a.claim(1)).leases[0];
  late.app.f.advance(120_000);
  assert.equal((await slow.rank(cards, first.report, active, 'dana')).report.place, 'cloud');
  await late.a.finish(lease);
  assert.equal((await slow.rank(cards, undefined, active, 'dana')).report.place, 'cloud');
  assert.equal(m2.seen.charges, 1);
  assert.equal((await late.app.store.ledger.balance('pool:company', late.app.f.time())).total, 20);
});

void test('a failed cloud computation gives the neurons back', async (t) => {
  const { app } = await fixture(t);
  const meter = neurons();
  let broken = true;
  const { runSignature } = await import('../public/noah-shared-compute/pool-programs.mjs');
  const cloud = revenuePool(app.f.db, null, app.f.time, 1, { neurons: meter, compute: (input) => { if (broken) throw Error('down'); return runSignature(input); } });
  await assert.rejects(cloud.rank(cards, undefined, active, 'dana'), /down/);
  assert.deepEqual([meter.seen.charges, meter.seen.refunds, meter.left()], [1, 1, 10]);
  broken = false;
  assert.equal((await cloud.rank(cards, undefined, active, 'dana')).report.place, 'cloud');
  assert.equal(meter.left(), 9);
});

void test('without neurons the work does not start; it waits, says so, and starts when they return', async (t) => {
  const { app } = await fixture(t);
  let runs = 0;
  const { runSignature } = await import('../public/noah-shared-compute/pool-programs.mjs');
  const compute = (input) => { runs++; return runSignature(input); };
  const waiting = await revenuePool(app.f.db, null, app.f.time, 1, { neurons: neurons(0), compute }).rank(cards, undefined, active, 'dana');
  assert.deepEqual(waiting, { cards: [], report: { via: 'waiting', reason: '計算の枠が戻るまで待っています' } });
  assert.equal(runs, 0);
  const back = await revenuePool(app.f.db, null, app.f.time, 1, { neurons: neurons(1), compute }).rank(cards, waiting.report, active, 'dana');
  assert.equal(back.report.place, 'cloud');
  assert.equal(runs, 1);
});

void test('the meter speaks to the cloud budget by a digest, and an unreadable budget starts nothing', async () => {
  const sent = [];
  const meter = (status) => noahNeuronMeter(async (body) => { sent.push(body); return Response.json({}, { status }); });
  assert.equal(await meter(200).charge('dana', 'j'.repeat(64), 1), true);
  assert.equal(await meter(429).charge('dana', 'j'.repeat(64), 1), false);
  await assert.rejects(meter(400).charge('dana', 'j'.repeat(64), 1));
  await assert.rejects(meter(503).refund('dana', 'j'.repeat(64)));
  assert.deepEqual(sent[0], { action: 'compute-charge', owner: await noahCloudDigest('dana'), job: 'j'.repeat(64), neurons: 1 });
  assert.equal(JSON.stringify(sent).includes('dana'), false);
  assert.equal(NEURONS_WAITING_TEXT, '計算の枠が戻るまで待っています');
});
