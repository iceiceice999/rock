// ニューロンの有料の仕組み（作業票 283）。数え方・月の基本枠・取り置きと確定・後払い・台帳の 3 つの式。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NOAH_NEURON_MONTHLY_INCLUDED,
  NOAH_NEURON_USD,
  noahNeuronBaseExpiry,
  noahNeuronBaseRef,
  noahNeuronOverageMinor,
  noahNeuronPaidOpen,
  noahNeuronSplit,
  noahNeuronsFromMilliYen,
  noahNeuronsFromUsd,
} from '../lib/noah-neuron.ts';
import { createNoahNeuronMeter, noahNeuronAkiraPostpay, NOAH_NEURON_CAP_HREF } from '../lib/noah-neuron-meter.ts';
import { POOL_SYSTEM } from '../lib/noah-compute-pool-config.ts';
import { createPointsLedger } from '../lib/noah-compute-points.ts';
import { parseAkiraRules } from '../lib/noah-akira-config.ts';
import { createNoahAkiraStore } from '../lib/noah-akira-store.ts';
import { createNoahAkiraLines } from '../lib/noah-akira-lines.ts';
import { akiraMonthOf } from '../lib/noah-akira.ts';
import { NOAH_FREE_CLOUD_LIMITS } from '../lib/noah-cloud-contract.ts';
import { tigerMonthLimit } from '../lib/noah-tiger-reward.ts';
import { AKIRA_SQL } from './fixtures/noah/akira.mjs';
import { owners, poolConfig, poolFixture } from './fixtures/noah/compute-pool.mjs';

const JOB = NOAH_FREE_CLOUD_LIMITS.jobNeurons;
const id = () => crypto.randomUUID();

void test('数え方: 実費を 0.000011 ドルで割って切り上げる', () => {
  assert.equal(NOAH_NEURON_USD, 0.000011);
  assert.equal(noahNeuronsFromUsd(0.011), 1000);
  assert.equal(noahNeuronsFromUsd(0.0000111), 2);
  assert.equal(noahNeuronsFromUsd(0.000011), 1);
  assert.equal(noahNeuronsFromUsd(0), 0);
  assert.equal(noahNeuronsFromUsd(-1), 0);
  assert.equal(noahNeuronsFromUsd(Number.NaN), 0);
  assert.equal(noahNeuronsFromUsd(1100), 100_000_000);
  // 157 円/ドルの 1,727 円の 1,000 分の 1 ＝ 0.011 ドル
  assert.equal(noahNeuronsFromMilliYen(1727, 157), 1000);
  assert.equal(noahNeuronsFromMilliYen(1000, 0), 0);
});

void test('超えた分の円: 実費 ＋ 5.5% を切り上げる（10,000 ニューロンで 19 円）', () => {
  assert.equal(noahNeuronOverageMinor(10_000, 157), 19);
  assert.equal(noahNeuronOverageMinor(1000, 157), 2);
  assert.equal(noahNeuronOverageMinor(1, 157), 1);
  assert.equal(noahNeuronOverageMinor(0, 157), 0);
  assert.equal(noahNeuronOverageMinor(-5, 157), 0);
  // 1,000 万ニューロン: 110 ドル × 157 × 1.055 ＝ 18,219.85 → 18,220
  assert.equal(noahNeuronOverageMinor(10_000_000, 157), 18_220);
});

void test('設定・月の番号・分け方', () => {
  assert.equal(noahNeuronPaidOpen({}), false);
  assert.equal(noahNeuronPaidOpen({ NOAH_NEURON_PAID: 'true' }), false);
  assert.equal(noahNeuronPaidOpen({ NOAH_NEURON_PAID: 'on' }), true);
  assert.equal(noahNeuronBaseRef(Date.UTC(2026, 11, 31, 23)), 'base:2026-12');
  assert.equal(noahNeuronBaseExpiry(Date.UTC(2026, 11, 13)), Date.UTC(2027, 1, 1));
  assert.deepEqual(noahNeuronSplit(300, 1200, 0), { fromLedger: 300, overage: 0, refund: 900 });
  assert.deepEqual(noahNeuronSplit(1000, 400, 800), { fromLedger: 400, overage: 600, refund: 0 });
  assert.deepEqual(noahNeuronSplit(5000, 400, 800), { fromLedger: 400, overage: 800, refund: 0 });
  assert.deepEqual(noahNeuronSplit(-1, 400, 800), { fromLedger: 0, overage: 0, refund: 400 });
});

/** 計算枠の台帳とアキラ決済の表を、同じ DB に流す。 */
async function setup(t, options = {}) {
  const f = poolFixture(t);
  // D1 は batch を 1 つずつ順に流す。試験の DB も同じにする（同時に呼んだ物が、間に割り込まない）。
  const batch = f.db.batch.bind(f.db);
  let line = Promise.resolve();
  f.db.batch = (statements) => {
    const next = line.then(() => batch(statements));
    line = next.catch(() => {});
    return next;
  };
  f.sql.exec(AKIRA_SQL.replaceAll('--> statement-breakpoint', ''));
  const config = poolConfig();
  const store = createNoahAkiraStore({ db: f.db, now: f.time, rules: parseAkiraRules(undefined), realm: 'test' });
  const lines = createNoahAkiraLines(store, { db: f.db, now: f.time, teikibin: null });
  const esimUsers = new Set(options.esim ?? ['eve']);
  const reports = [];
  const meter = createNoahNeuronMeter({
    db: f.db, config, isEsim: async (user) => esimUsers.has(user),
    postpay: options.postpay === false ? null : noahNeuronAkiraPostpay(store, lines, akiraMonthOf, f.time),
    report: (event, detail) => reports.push({ event, ...detail }),
  });
  const ledger = createPointsLedger(f.db, config);
  const [eve, fay] = await owners(['eve', 'fay']);
  const method = (owner, cap) => f.sql.prepare(`INSERT INTO noah_akira_people (realm, owner_id, offset_opt, monthly_cap_minor, payer_ref, method_ref, method_label, payer_terms, payer_agreed_at, created_at, updated_at)
    VALUES ('test', ?, 1, ?, 'cus_1', 'pm_1', 'Visa 4242', 'akira-payer-1', 1, 1, 1)`).run(owner, cap);
  const total = async (scope) => (await ledger.balance(scope, f.time())).total;
  const audit = async () => {
    const result = await ledger.audit();
    assert.equal(result.balanced, true, JSON.stringify(result));
    return result;
  };
  const lineRows = () => f.sql.prepare("SELECT owner_id, kind, amount_minor, reference, detail FROM noah_akira_lines WHERE kind='cloud_usage'").all();
  return { f, meter, ledger, eve, fay, method, total, audit, lineRows, reports, store };
}

void test('月の基本枠: eSIM の人に月に 1 回だけ。同時に 2 回でも 1 回。eSIM でない人には配らない', async (t) => {
  const { f, meter, eve, fay, total, audit } = await setup(t);
  const now = f.time();
  const results = await Promise.all([meter.ensureBase('eve', eve, now), meter.ensureBase('eve', eve, now), meter.ensureBase('eve', eve, now)]);
  assert.deepEqual(results.filter(Boolean).length, 1);
  assert.equal(await total(eve), NOAH_NEURON_MONTHLY_INCLUDED);
  assert.equal(await meter.ensureBase('eve', eve, now + 3_600_000), false);
  assert.equal(await meter.ensureBase('fay', fay, now), false);
  assert.equal(await total(fay), 0);
  const op = f.sql.prepare("SELECT ref, amount FROM noah_compute_point_ops WHERE kind='grant' AND owner_scope=?").get(eve);
  assert.deepEqual({ ...op }, { ref: noahNeuronBaseRef(now), amount: NOAH_NEURON_MONTHLY_INCLUDED });
  const lot = f.sql.prepare("SELECT source, giftable, expires_at FROM noah_compute_point_lots WHERE owner_scope=?").get(eve);
  assert.deepEqual({ ...lot }, { source: 'base', giftable: 1, expires_at: noahNeuronBaseExpiry(now) });
  // 次の月には、また 1 回。
  f.advance(40 * 86_400_000);
  assert.equal(await meter.ensureBase('eve', eve, f.time()), true);
  await audit();
});

void test('eSIM の人: 台帳から取り置き → 確定 → 余りが戻る。同じ確定を 2 回しても 1 回だけ。3 つの式が成り立つ', async (t) => {
  const { f, meter, eve, total, audit } = await setup(t);
  const jobId = id();
  const funding = await meter.admit({ user: 'eve', scope: eve, jobId, now: f.time(), freeDay: async () => { throw Error('not used'); } });
  assert.deepEqual(funding, { funding: 'ledger', plan: 'esim', reserved: JOB, overageMax: 0 });
  assert.equal(await total(eve), NOAH_NEURON_MONTHLY_INCLUDED - JOB);
  assert.equal(await total(POOL_SYSTEM.escrow), JOB);
  // 同じ仕事の送り直しは、取り置きを増やさない。
  assert.deepEqual(await meter.admit({ user: 'eve', scope: eve, jobId, now: f.time(), freeDay: async () => null }), funding);
  assert.equal(await total(eve), NOAH_NEURON_MONTHLY_INCLUDED - JOB);
  await audit();
  const settled = await Promise.all([
    meter.settle({ user: 'eve', scope: eve, jobId, funding, used: 300, now: f.time() }),
    meter.settle({ user: 'eve', scope: eve, jobId, funding, used: 300, now: f.time() }),
  ]);
  assert.equal(settled[0].fromLedger, 300);
  assert.equal(await total(eve), NOAH_NEURON_MONTHLY_INCLUDED - 300);
  assert.equal(await total(POOL_SYSTEM.escrow), 0);
  assert.equal(await total(POOL_SYSTEM.treasury), 300);
  await meter.settle({ user: 'eve', scope: eve, jobId, funding, used: 300, now: f.time() + 1 });
  assert.equal(await total(eve), NOAH_NEURON_MONTHLY_INCLUDED - 300);
  await audit();
});

void test('途中で止まった仕事は、全部戻る', async (t) => {
  const { f, meter, eve, total, audit } = await setup(t);
  const jobId = id();
  const funding = await meter.admit({ user: 'eve', scope: eve, jobId, now: f.time(), freeDay: async () => null });
  await meter.settle({ user: 'eve', scope: eve, jobId, funding, used: null, now: f.time() });
  assert.equal(await total(eve), NOAH_NEURON_MONTHLY_INCLUDED);
  assert.equal(await total(POOL_SYSTEM.escrow), 0);
  await audit();
});

void test('途中で止まった batch は、半分だけ進まない', async (t) => {
  const { f, meter, eve, total, audit } = await setup(t);
  await meter.ensureBase('eve', eve, f.time());
  const jobId = id();
  f.hooks.fail = (query) => query.includes('INSERT INTO noah_compute_point_lots');
  await assert.rejects(meter.admit({ user: 'eve', scope: eve, jobId, now: f.time(), freeDay: async () => null }));
  f.hooks.fail = undefined;
  assert.equal(await total(eve), NOAH_NEURON_MONTHLY_INCLUDED);
  assert.equal(f.sql.prepare("SELECT count(*) AS n FROM noah_compute_point_ops WHERE kind='spend'").get().n, 0);
  const funding = await meter.admit({ user: 'eve', scope: eve, jobId, now: f.time(), freeDay: async () => null });
  f.hooks.fail = (query) => query.includes("source,amount,remaining");
  await assert.rejects(meter.settle({ user: 'eve', scope: eve, jobId, funding, used: 100, now: f.time() }));
  f.hooks.fail = undefined;
  assert.equal(await total(POOL_SYSTEM.escrow), JOB);
  await meter.settle({ user: 'eve', scope: eve, jobId, funding, used: 100, now: f.time() });
  assert.equal(await total(eve), NOAH_NEURON_MONTHLY_INCLUDED - 100);
  await audit();
});

void test('無料の人: 無料の分 → 台帳 → 止まる（台帳が足りなければ、今のまま実行器が止める）', async (t) => {
  const { f, meter, ledger, fay, total, audit } = await setup(t);
  const within = await meter.admit({ user: 'fay', scope: fay, jobId: id(), now: f.time(), freeDay: async () => ({ used: 0, limit: 2400 }) });
  assert.equal(within, null);
  // 1 日の分が足りない・台帳も空: 今のまま（null）。
  assert.equal(await meter.admit({ user: 'fay', scope: fay, jobId: id(), now: f.time(), freeDay: async () => ({ used: 1300, limit: 2400 }) }), null);
  // たまっている分（もらった分）があれば、台帳から取り置く。
  await ledger.grant({ owner: fay, amount: 1500, source: 'starter', ref: 'starter', giftable: false, expiresAt: f.time() + 30 * 86_400_000, now: f.time() });
  const jobId = id();
  const funding = await meter.admit({ user: 'fay', scope: fay, jobId, now: f.time(), freeDay: async () => ({ used: 1300, limit: 2400 }) });
  assert.deepEqual(funding, { funding: 'ledger', plan: 'free', reserved: JOB, overageMax: 0 });
  assert.equal(await total(fay), 300);
  // 1 件の最大に届かない残りでは、台帳を使わない（今のまま）。
  assert.equal(await meter.admit({ user: 'fay', scope: fay, jobId: id(), now: f.time(), freeDay: async () => ({ used: 2400, limit: 2400 }) }), null);
  await meter.settle({ user: 'fay', scope: fay, jobId, funding, used: 1100, now: f.time() });
  assert.equal(await total(fay), 400);
  await audit();
});

void test('eSIM の人: 台帳 → 後払い → 上限で止まる。上限 0 なら後払いにならない', async (t) => {
  const { f, meter, ledger, eve, method, total, audit, lineRows } = await setup(t);
  await meter.ensureBase('eve', eve, f.time());
  // 月の分を、ほとんど使った事にする（おすそわけの代わりに、タンクへ入れる）。
  for (let i = 0; i < 99; i++) await ledger.tankDeposit(eve, 1000, `tank-${i}`, f.time());
  assert.equal(await total(eve), 1000);
  // 上限 0（保存していない）: 後払いにならず止まる。
  await assert.rejects(meter.admit({ user: 'eve', scope: eve, jobId: id(), now: f.time(), freeDay: async () => null }), (error) => {
    assert.equal(error.status, 402);
    assert.match(error.message, /続けるには、月の上限を決めてください。/);
    assert.equal(error.href, NOAH_NEURON_CAP_HREF);
    return true;
  });
  assert.equal(await total(eve), 1000);
  method('eve', 3000);
  const jobId = id();
  const funding = await meter.admit({ user: 'eve', scope: eve, jobId, now: f.time(), freeDay: async () => null });
  assert.deepEqual(funding, { funding: 'ledger', plan: 'esim', reserved: 1000, overageMax: JOB - 1000 });
  const settled = await meter.settle({ user: 'eve', scope: eve, jobId, funding, used: 1150, now: f.time() });
  assert.deepEqual(settled, { fromLedger: 1000, overage: 150, refund: 0, chargedMinor: 1 });
  await meter.settle({ user: 'eve', scope: eve, jobId, funding, used: 1150, now: f.time() });
  const rows = lineRows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].owner_id, 'eve');
  assert.equal(rows[0].amount_minor, 1);
  const detail = JSON.parse(rows[0].detail);
  assert.equal(detail.neurons, 150);
  assert.equal(detail.overageBps, 550);
  assert.equal(detail.yenPerUsd, 157);
  assert.equal(await total(eve), 0);
  await audit();
  // 上限に届いたら止まる。
  f.sql.prepare("UPDATE noah_akira_people SET monthly_cap_minor=1 WHERE owner_id='eve'").run();
  await assert.rejects(meter.admit({ user: 'eve', scope: eve, jobId: id(), now: f.time(), freeDay: async () => null }), (error) => {
    assert.equal(error.status, 402);
    assert.match(error.message, /上限に届きました/);
    return true;
  });
});

void test('後払いの口が閉じている時、eSIM の人は台帳が尽きたら止まる', async (t) => {
  const { f, meter, eve } = await setup(t, { postpay: false });
  await meter.ensureBase('eve', eve, f.time());
  const ledger = createPointsLedger(f.db, poolConfig());
  for (let i = 0; i < 100; i++) await ledger.tankDeposit(eve, 1000, `tank-${i}`, f.time());
  await assert.rejects(meter.admit({ user: 'eve', scope: eve, jobId: id(), now: f.time(), freeDay: async () => null }), { status: 402 });
});

void test('同時に 12 件の仕事: 取り置きは残りを超えない', async (t) => {
  const { f, meter, ledger, fay, total, audit } = await setup(t);
  await ledger.grant({ owner: fay, amount: JOB * 5, source: 'starter', ref: 'starter', giftable: false, expiresAt: f.time() + 30 * 86_400_000, now: f.time() });
  const results = await Promise.all(Array.from({ length: 12 }, () =>
    meter.admit({ user: 'fay', scope: fay, jobId: id(), now: f.time(), freeDay: async () => ({ used: 2400, limit: 2400 }) })));
  assert.equal(results.filter(Boolean).length, 5);
  assert.equal(await total(fay), 0);
  assert.equal(await total(POOL_SYSTEM.escrow), JOB * 5);
  await audit();
});

void test('キャラクターのかぶりのニューロン: 台帳の grant。送り直しは 1 回。月の上限', async (t) => {
  const { f, meter, fay, total, audit } = await setup(t);
  assert.equal(await meter.grantCharacter(fay, 'egg:a', 48, f.time()), 48);
  assert.equal(await meter.grantCharacter(fay, 'egg:a', 48, f.time()), 0);
  assert.equal(await total(fay), 48);
  const lot = f.sql.prepare('SELECT source, giftable FROM noah_compute_point_lots WHERE owner_scope=?').get(fay);
  assert.deepEqual({ ...lot }, { source: 'earned', giftable: 0 });
  let sum = 48;
  for (let i = 0; i < 40; i++) sum += await meter.grantCharacter(fay, `puzzle:${i}`, 48, f.time());
  // 上限は、トラのゲームと同じ式（1 日 2,400 × その月の日数 / 100）。最後の 1 回は、残りの分だけ。
  assert.equal(sum, tigerMonthLimit(f.time(), 2400));
  await audit();
});

void test('メニューの数: 今月の分・たまっている分・今月の後払い', async (t) => {
  const { f, meter, ledger, eve, fay, method } = await setup(t);
  method('eve', 3000);
  await ledger.grant({ owner: eve, amount: 1240, source: 'starter', ref: 'starter', giftable: false, expiresAt: f.time() + 20 * 86_400_000, now: f.time() });
  const jobId = id();
  const funding = await meter.admit({ user: 'eve', scope: eve, jobId, now: f.time(), freeDay: async () => null });
  await meter.settle({ user: 'eve', scope: eve, jobId, funding, used: 1000, now: f.time() });
  const view = await meter.view('eve', eve, f.time());
  // 期限の早い starter から先に使う。
  assert.deepEqual(view, {
    plan: 'esim', month: { left: NOAH_NEURON_MONTHLY_INCLUDED, included: NOAH_NEURON_MONTHLY_INCLUDED },
    stored: { total: 240, earliestExpiresAt: f.time() + 20 * 86_400_000 }, postpay: { usedMinor: 0, capMinor: 3000 },
  });
  const free = await meter.view('fay', fay, f.time());
  assert.deepEqual(free, { plan: 'free', month: null, stored: { total: 0, earliestExpiresAt: null }, postpay: null });
});
