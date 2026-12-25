// 本人の端末から先に使う（R-noah-compute-pool-13・04、W-noah-compute-pool-9）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { poolApp } from './fixtures/noah/compute-pool.mjs';
import { revenuePool } from '../lib/eve-revenue-pool.ts';
import { NO_OWN_DEVICES, chooseOwnDevice, runOnOwnDevice } from '../lib/noah-own-device-first.ts';
import { SIGNATURE_WORKLOAD, runSignature } from '../public/noah-shared-compute/pool-programs.mjs';

const active = async () => true;
const cards = ['動画編集 YouTube', '動画編集 YouTube', '日本語 中国語 翻訳'].map((title, i) => ({ requestId: String(i), category: '', title }));
const ids = (r) => r.cards.map((c) => c.requestId);
const mac = (values = {}) => ({ deviceId: 'mac', connected: true, idle: true, workloads: [SIGNATURE_WORKLOAD], ...values });

async function setup(t, devices, run = async (_owner, _id, job) => runSignature(job.input)) {
  const app = poolApp(t, { companyEnabled: true, companyMintDaily: 100, companyBacklogMax: 1, canaryReward: 0 });
  const others = [await app.join('bob'), await app.join('cy')];
  for (const device of others) await device.prove();
  await app.store.mintCompany(20, 'test', app.f.time());
  const jobs = [], asked = [];
  const own = {
    list: async (owner) => { asked.push(owner); return devices; },
    run: (owner, id, job, signal) => { jobs.push({ owner, id, job }); return run(owner, id, job, signal); },
  };
  let charges = 0;
  const neurons = { charge: async () => { charges++; return true; }, refund: async () => {} };
  const pool = revenuePool(app.f.db, app.config, app.f.time, 1, { own, neurons });
  const submitted = () => app.f.sql.prepare('SELECT count(*) n FROM noah_compute_pool_jobs WHERE canary=0').get().n;
  const points = async () => [await app.points('dana'), (await app.store.ledger.balance('pool:company', app.f.time())).total];
  return { app, others, pool, jobs, asked, submitted, points, charges: () => charges };
}

void test('the three conditions, and one word for the one that is missing', () => {
  const choose = (...devices) => chooseOwnDevice(devices, SIGNATURE_WORKLOAD);
  assert.deepEqual(choose(), { reason: '未接続' });
  assert.deepEqual(choose(mac({ connected: false })), { reason: '未接続' });
  assert.deepEqual(choose(mac({ workloads: [] })), { reason: '力不足' });
  assert.deepEqual(choose(mac({ idle: false })), { reason: '使用中' });
  assert.deepEqual(choose(mac({ idle: false }), mac({ deviceId: 'phone' })), { deviceId: 'phone' });
});

void test('a free device of the person does the work: nothing goes to the pool, no points, no neurons', async (t) => {
  const w = await setup(t, [mac()]);
  const before = await w.points();
  for (let i = 0; i < 2; i++) {
    const done = await w.pool.rank(cards, undefined, active, 'dana');
    assert.deepEqual(done.report, { via: 'own', place: 'own', reason: '本人の端末' });
    assert.deepEqual(ids(done), ['0', '2', '1']);
  }
  assert.equal(w.submitted(), 0);
  assert.deepEqual(await w.points(), before);
  assert.equal(w.charges(), 0);
  assert.equal(w.jobs[0].job.jobId, w.jobs[1].job.jobId, 'the same work keeps its number');
  // Company work has no owner, so no person's device is asked.
  await w.pool.rank(cards, undefined, active);
  assert.deepEqual(w.asked, ['dana', 'dana']);
});

void test('a missing condition is written down before the work goes to the next place', async (t) => {
  for (const [devices, reason] of [[[], '未接続'], [[mac({ workloads: [] })], '力不足'], [[mac({ idle: false })], '使用中']]) {
    const w = await setup(t, devices);
    const wait = await w.pool.rank(cards, undefined, active, 'dana');
    assert.deepEqual([wait.report.via, wait.report.ownSkipped], ['waiting', reason]);
    assert.equal(w.submitted(), 1);
    assert.equal(w.jobs.length, 0);
    for (const device of w.others) await device.work();
    const done = await w.pool.rank(cards, wait.report, active, 'dana');
    assert.deepEqual([done.report.place, done.report.ownSkipped], ['pool', reason]);
  }
});

void test('a device that stops on the way: the next place takes over and only one result remains', async (t) => {
  for (const run of [async () => { throw Error('gone'); }, async () => ({ signatures: [], pairs: [] }), async () => null]) {
    const w = await setup(t, [mac()], run);
    const wait = await w.pool.rank(cards, undefined, active, 'dana');
    assert.deepEqual([wait.report.via, wait.report.ownSkipped], ['waiting', '停止']);
    // While the pool has the work, the own device is not asked again.
    await w.pool.rank(cards, wait.report, active, 'dana');
    assert.equal(w.jobs.length, 1);
    for (const device of w.others) await device.work();
    const done = await w.pool.rank(cards, wait.report, active, 'dana');
    assert.equal(done.report.place, 'pool');
    assert.equal(done.cards.length, cards.length);
    assert.equal(w.submitted(), 1);
  }
});

void test('an answer that comes after the wait is thrown away', async () => {
  let answer, signal, accepted = 0;
  const devices = { list: async () => [mac()], run: (_o, _d, _j, s) => { signal = s; return new Promise((resolve) => { answer = resolve; }); } };
  const job = { jobId: 'j', workload: SIGNATURE_WORKLOAD, input: {} };
  assert.deepEqual(await runOnOwnDevice(devices, 'dana', job, () => { accepted++; return 1; }, 10), { reason: '停止' });
  assert.equal(signal.aborted, true, 'the device is told to stop');
  answer('late');
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(accepted, 0);
  assert.deepEqual(await runOnOwnDevice(NO_OWN_DEVICES, 'dana', job, () => 1), { reason: '未接続' });
});
