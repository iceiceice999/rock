import test from 'node:test';
import assert from 'node:assert/strict';
import { poolApp } from './fixtures/noah/compute-pool.mjs';
import { REVENUE_POOL_TERMS, revenuePool } from '../lib/eve-revenue-pool.ts';
import { resolveOperatorPool } from '../lib/noah-operator-pool.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';

const active = async () => true;
const topics = [
  '動画編集 YouTube', '日本語 中国語 翻訳', 'ロゴ デザイン', 'WordPress サイト 開発',
  '動画編集 YouTube', 'Excel データ 分析', '日本語 中国語 翻訳', '写真 加工 バナー',
];
const cards = topics.map((topic, i) => ({
  requestId: String(98765000 + i),
  category: '',
  title: `${topic} 山田太郎 secret${i}@example.com 090-1234-567${i} 案件${98765000 + i}`,
  body: '非公開の本文',
}));
const ids = (ranking) => ranking.cards.map((c) => c.requestId);

async function setup(t, { devices = ['bob', 'cy'], maxLots, ...overrides } = {}) {
  const app = poolApp(t, {
    companyEnabled: true, companyMintDaily: 1000, companyBacklogMax: 1, canaryReward: 0, ...overrides,
  });
  const joined = [];
  for (const who of devices) {
    const device = await app.join(who);
    await device.prove();
    joined.push(device);
  }
  await app.store.mintCompany(200, 'test', app.f.time());
  const pool = revenuePool(app.f.db, app.config, app.f.time, maxLots);
  const company = async () => (await app.store.ledger.balance('pool:company', app.f.time())).total;
  const companyJobs = () => app.f.sql.prepare("SELECT id,status,request_id FROM noah_compute_pool_jobs WHERE owner_scope='pool:company' AND canary=0").all();
  const inputs = () => app.f.sql.prepare("SELECT l.input_json AS input FROM noah_compute_pool_lots l JOIN noah_compute_pool_jobs j ON j.id=l.job_id WHERE j.owner_scope='pool:company' AND j.canary=0 ORDER BY l.seq").all().map((r) => JSON.parse(r.input));
  const balanced = async () => assert.equal((await app.store.ledger.audit()).balanced, true);
  return { app, pool, devices: joined, company, companyJobs, inputs, balanced };
}
const cloudOrder = async (app) => ids(await revenuePool(app.f.db, null).rank(cards, undefined, active));

void test('no participating device: the cloud finishes the same work and the record says cloud', async (t) => {
  const { app, pool, company, companyJobs } = await setup(t, { devices: [] });
  const done = await pool.rank(cards, undefined, active, 'dana');
  assert.equal(done.report.via, 'cloud');
  assert.equal(done.report.place, 'cloud');
  assert.equal(done.cards.length, cards.length);
  assert.deepEqual(ids(done), await cloudOrder(app));
  assert.equal(companyJobs().length, 0);
  assert.equal(await company(), 200);
});

void test('only fixed words reach a device, in one lot or in several', async (t) => {
  for (const [maxLots, lots] of [[1, 1], [4, 4]]) {
    const { pool, devices, inputs, companyJobs } = await setup(t, { maxLots, companyBacklogMax: 100 });
    assert.equal((await pool.rank(cards, undefined, active, 'dana')).report.via, 'waiting');
    assert.equal(inputs().length, lots);
    const { leases } = await devices[0].claim(4);
    assert.ok(leases.length > 0);
    for (const input of [...inputs(), ...leases.map((l) => l.input)]) {
      assert.deepEqual(Object.keys(input), ['docs']);
      for (const word of input.docs.flatMap((doc) => doc.split(' ')))
        assert.ok(REVENUE_POOL_TERMS.includes(word), word);
    }
    const sent = JSON.stringify([inputs(), leases, companyJobs()]);
    for (const secret of ['山田', '@example', '090-', '98765', '非公開', 'dana'])
      assert.ok(!sent.includes(secret), secret);
  }
});

void test('accepted device results are recorded as pool, and a repeat neither computes nor pays again', async (t) => {
  const { app, pool, devices, company, companyJobs, balanced } = await setup(t);
  const [one, two] = await Promise.all([
    pool.rank(cards, undefined, active, 'dana'),
    pool.rank(cards, undefined, active, 'dana'),
  ]);
  assert.equal(one.report.jobId, two.report.jobId);
  assert.equal(one.report.place, undefined);
  for (const device of devices) await device.work();
  const done = await pool.rank(cards, one.report, active, 'dana');
  assert.equal(done.report.place, 'pool');
  assert.deepEqual(ids(done), await cloudOrder(app));
  const left = await company();
  assert.equal(left, 200 - done.report.cost);
  assert.deepEqual(await pool.rank(cards, undefined, active, 'dana'), done);
  assert.equal(companyJobs().length, 1);
  assert.equal(await company(), left);
  await balanced();
});

void test('own is recorded only when the person\'s own devices did all of the work', async (t) => {
  // A device with a record of correct work may compute alone.
  const { pool, devices, app } = await setup(t, { replication: 1, trustAfter: 1 });
  const first = await pool.rank(cards, undefined, active, 'bob');
  await devices[0].work();
  assert.equal((await pool.rank(cards, first.report, active, 'bob')).report.place, 'own');
  assert.equal((await pool.rank(cards, undefined, active, 'cy')).report.place, 'pool');
  assert.equal((await pool.rank(cards, undefined, active)).report.place, 'pool');
  assert.equal((await app.store.ledger.audit()).balanced, true);

  // With a second person's device checking it, it is everyone's work.
  const shared = await setup(t);
  const wait = await shared.pool.rank(cards, undefined, active, 'bob');
  for (const device of shared.devices) await device.work();
  assert.equal((await shared.pool.rank(cards, wait.report, active, 'bob')).report.place, 'pool');
});

void test('a device that disappears: the cloud takes over, the points return, and nothing is paid twice', async (t) => {
  const { app, pool, devices, company, companyJobs, balanced } = await setup(t);
  const wait = await pool.rank(cards, undefined, active, 'dana');
  const lease = (await devices[0].claim(1)).leases[0];
  assert.ok(lease);
  app.f.advance(120_000);
  const done = await pool.rank(cards, wait.report, active, 'dana');
  assert.equal(done.report.via, 'cloud');
  assert.equal(done.report.place, 'cloud');
  assert.deepEqual(ids(done), await cloudOrder(app));
  assert.equal(await company(), 200);
  // The device comes back too late: no pay, and the record does not change.
  await devices[0].finish(lease);
  assert.equal((await pool.rank(cards, done.report, active, 'dana')).report.place, 'cloud');
  assert.equal(companyJobs().length, 1);
  assert.equal(companyJobs()[0].status, 'cancelled');
  assert.equal(await company(), 200);
  await balanced();
});

void test('several lots let more devices share one board, with the same order as the cloud', async (t) => {
  const { app, pool, devices, inputs, company, balanced } = await setup(t, {
    devices: ['bob', 'cy', 'dee', 'eli'], maxLots: 4, companyBacklogMax: 4,
  });
  const wait = await pool.rank(cards, undefined, active, 'dana');
  assert.equal(inputs().length, 4);
  const working = new Set();
  for (let left = true; left; ) {
    left = false;
    for (const device of devices)
      for (const lease of (await device.claim(1)).leases) {
        await device.finish(lease);
        working.add(device.who);
        left = true;
      }
  }
  assert.ok(working.size > 2, String(working.size));
  const done = await pool.rank(cards, wait.report, active, 'dana');
  assert.equal(done.report.place, 'pool', JSON.stringify(done.report));
  assert.deepEqual(ids(done), await cloudOrder(app));
  // Equal topics are in different lots, and the later one still moves back.
  assert.deepEqual(ids(done).slice(-2), ['98765004', '98765006']);
  assert.equal(await company(), 200 - done.report.cost);
  await balanced();
});

void test('one unfinished lot sends the whole board to the cloud', async (t) => {
  const { app, pool, devices, company, balanced } = await setup(t, { maxLots: 4, companyBacklogMax: 4 });
  const wait = await pool.rank(cards, undefined, active, 'dana');
  for (const device of devices) await device.finish((await device.claim(1)).leases[0]);
  app.f.advance(120_000);
  const done = await pool.rank(cards, wait.report, active, 'dana');
  assert.equal(done.report.place, 'cloud');
  assert.deepEqual(ids(done), await cloudOrder(app));
  assert.ok((await company()) >= 200 - 10);
  await balanced();
});

void test('the operator pool keeps one waiting company lot, and never splits a board', async (t) => {
  const { config } = await resolveOperatorPool({
    NOAH_COMPUTE_OPERATOR_POOL: 'on', NOAH_REVIEWER_USER_IDS: 'bob,cy',
  });
  assert.equal(config.companyBacklogMax, 1);
  assert.deepEqual(config.owners, [await ownerScopeFor('bob'), await ownerScopeFor('cy')]);
  const { pool, inputs } = await setup(t, { maxLots: 8, companyBacklogMax: config.companyBacklogMax });
  assert.equal((await pool.rank(cards, undefined, active, 'bob')).report.via, 'waiting');
  assert.equal(inputs().length, 1);
});
