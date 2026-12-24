// 会社が受け取るお金の決まり（審議の記録 noah-fees の R-noah-fees-01〜04。W-noah-fees-1〜5）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { akiraFixture, REVIEWER } from './fixtures/noah/akira.mjs';
import {
  OPERATOR_REVENUE_KINDS, SUPPORT_TAKE_BPS, TITLE_SALE_FEE_BPS, TITLE_SALE_FEE_MIN_MINOR, TITLE_SALE_FEE_PAYER, USAGE_TAKE_BPS,
} from '../lib/noah-fee-policy.ts';
import { AKIRA_DECIDED } from '../lib/noah-akira-config.ts';
import {
  AKIRA_LINE_KINDS, AKIRA_LINE_REVENUE, akiraBrokerFeeTiered, akiraLineageSplit, akiraSplit, akiraTestFee,
} from '../lib/noah-akira.ts';
import { AKIRA_LINEAGE_OWNERS_MAX, AKIRA_TITLE_TERMS } from '../lib/noah-akira-title.ts';
import { NOAH_SUPPORT_MAX_MINOR, NOAH_SUPPORT_PSP_BPS, noahSupportChargeMinor } from '../lib/noah-support.ts';
import { listedPackageCommissionMinor, marketplaceCommissionMinor } from '../lib/sky-marketplace-policy.ts';

const MONTH = '2026-12';
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const CLOSED = /2026-12-21 の決定で使わない/u;

void test('the policy holds the decided numbers, and the Akira rules read them', () => {
  assert.deepEqual([...OPERATOR_REVENUE_KINDS], ['product_price', 'esim_fee', 'title_sale_fee']);
  assert.deepEqual([TITLE_SALE_FEE_BPS, TITLE_SALE_FEE_PAYER, TITLE_SALE_FEE_MIN_MINOR, USAGE_TAKE_BPS, SUPPORT_TAKE_BPS], [1_600, 'seller', 0, 0, 0]);
  assert.equal(AKIRA_DECIDED.takeBps, USAGE_TAKE_BPS);
  assert.equal(AKIRA_DECIDED.brokerFeeBps, TITLE_SALE_FEE_BPS);
  assert.deepEqual(AKIRA_DECIDED.brokerFeeTiers, [{ upToMinor: null, bps: TITLE_SALE_FEE_BPS }]);
  assert.equal(AKIRA_DECIDED.brokerFeePayer, TITLE_SALE_FEE_PAYER);
  assert.equal(AKIRA_DECIDED.brokerFeeMinMinor, TITLE_SALE_FEE_MIN_MINOR);
  // 数字を 2 か所に書かない。
  const config = read('lib/noah-akira-config.ts');
  assert.doesNotMatch(config, /\b1_?600\b/u);
  assert.match(config, /takeBps: USAGE_TAKE_BPS,/u);
});

void test('the operator can only add lines whose revenue kind is one of the three; usage is 409 at every entry, also for the operator', async (t) => {
  const f = akiraFixture(t);
  f.method('payer');
  await f.post('payer', { action: 'settings', capMinor: 5_000 });
  const accepted = [];
  for (const kind of AKIRA_LINE_KINDS) {
    const answer = await f.operator({ action: 'line.add', ownerId: 'payer', kind, amount: 100, reference: `kind-${kind}`, label: kind, month: MONTH, instant: true });
    if (answer.status === 200) accepted.push(answer.body.line.revenueKind);
    else { assert.equal(answer.status, 409, kind); assert.match(answer.body.error, CLOSED); assert.equal(AKIRA_LINE_REVENUE[kind], null); }
  }
  assert.deepEqual(new Set(accepted), new Set(OPERATOR_REVENUE_KINDS));
  assert.ok(accepted.every(kind => OPERATOR_REVENUE_KINDS.includes(kind)));
  const before = f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_lines').get().n;

  const usage = (kind, extra = {}) => f.operator({ action: 'usage.add', ownerId: 'payer', kind, day: '2026-12-01', used: 10, label: '使った分', ...extra });
  const plan = (planKey) => f.operator({ action: 'plan.accrue', ownerId: 'payer', planKey, month: MONTH, amount: 800, label: '月額', consent: { terms: 't-1', agreedAt: 1 } });
  const refused = [
    await usage('cloud_usage'),
    await usage('agent_usage', { agentRef: 'tool-a', creatorOwnerId: 'maker' }),
    await plan('noah-pro'), await plan('esimx'), await plan('ESIM'), await plan(undefined), await plan(null),
    await f.operator({ action: 'line.add', ownerId: 'payer', kind: 'agent_usage', amount: 10, reference: 'u-1', label: 'u', month: MONTH, creatorOwnerId: 'maker' }),
  ];
  for (const [i, answer] of refused.entries()) {
    // planKey の項目そのものが無い依頼は、項目の確かめ（400）で落ちる。
    if (i === 5) { assert.equal(answer.status, 400); continue; }
    assert.equal(answer.status, 409, String(i));
    assert.match(answer.body.error, CLOSED, String(i));
  }
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_lines').get().n, before, '断った依頼は、何も書かない');
  assert.equal((await f.post('payer', { action: 'usage.add' })).status, 404, '運営でない人には、入口も見せない');

  // eSIM の月額は残る。2 回呼んでも 1 行。
  const esim = await plan('esim-basic');
  assert.equal(esim.status, 200, JSON.stringify(esim.body));
  assert.equal(esim.body.ok, true);
  assert.equal((await plan('esim-basic')).body.duplicate, true);
  assert.equal(AKIRA_LINE_REVENUE[esim.body.line.kind], 'esim_fee');
  assert.ok(REVIEWER);
});

void test('settling usage, a one-time sale and a support books 0 for the operator; its own product, eSIM and title fee are booked', async (t) => {
  const f = akiraFixture(t);
  f.method('payer');
  await f.store.saveSettings('payer', { capMinor: 5_000 });
  const add = async (kind, reference, extra = {}) => {
    const added = await f.store.addLine({ ownerId: 'payer', kind, amountMinor: 999, reference, label: reference, month: MONTH, instant: true, ...extra });
    assert.equal(added.ok, true, reference);
    const formed = await f.store.formStatement({ ownerId: 'payer', cause: 'instant', lineIds: [added.line.id], offset: false });
    await f.store.simulateCollection(formed.statement.id);
    // 決済の実費の分担（psp_share）は、決済の会社へ渡す実費。会社の売上ではないので、別に見る。
    const booked = f.sql.prepare("SELECT COALESCE(SUM(amount_minor), 0) AS n FROM noah_akira_moves WHERE line_id=? AND to_account='company' AND kind<>'psp_share'").get(added.line.id).n;
    const share = f.sql.prepare("SELECT COALESCE(SUM(amount_minor), 0) AS n FROM noah_akira_moves WHERE line_id=? AND kind='psp_share'").get(added.line.id).n;
    return { booked, share };
  };
  const maker = { creatorOwnerId: 'maker', agentRef: 'tool-a' };
  for (const [kind, reference, extra] of [
    ['agent_usage', 'use', maker], ['purchase', 'buy', maker], ['purchase', 'support', { ...maker, detail: { support: true } }],
  ]) {
    const { booked, share } = await add(kind, reference, extra);
    assert.equal(booked, 0, reference);
    assert.equal(share, akiraTestFee(999, AKIRA_DECIDED.testFeeBps), reference);
  }
  for (const kind of ['purchase', 'plan', 'broker_fee']) assert.equal((await add(kind, `own-${kind}`)).booked, 999, kind);
});

void test('title sale: seller + operator + creators equals the price exactly, the buyer pays the price, and the remainder stays with the operator', () => {
  const families = [
    [],
    [[{ ownerId: 'a', weight: 1 }]],
    [[{ ownerId: 'a', weight: 0.5 }, { ownerId: 'b', weight: 0.5 }], [{ ownerId: 'c', weight: 0.3 }], [{ ownerId: 'a', weight: 1 }]],
    [[{ ownerId: 'a', weight: 1 / 3 }, { ownerId: 'b', weight: 1 / 3 }, { ownerId: 'c', weight: 1 / 3 }]],
  ];
  for (const price of [1, 7, 999, 1_000, 99_999_999, 10 ** 12]) {
    const fee = akiraBrokerFeeTiered(price, AKIRA_DECIDED.brokerFeeTiers, AKIRA_DECIDED.brokerFeeMinMinor);
    assert.equal(BigInt(fee), BigInt(price) * BigInt(TITLE_SALE_FEE_BPS) / 10_000n);
    for (const generations of families) {
      const split = akiraLineageSplit({ feeMinor: fee, shareBps: AKIRA_DECIDED.brokerLineageShareBps, generations, maxOwners: AKIRA_LINEAGE_OWNERS_MAX });
      const creators = split.owners.reduce((sum, row) => sum + row.minor, 0);
      // タンク（作者がいない代・端数）は、会社の口に残る。
      const operator = split.companyMinor + split.tankMinor;
      const seller = price - fee;
      for (const part of [creators, operator, seller]) assert.ok(Number.isSafeInteger(part) && part >= 0);
      assert.equal(seller + operator + creators, price, `${price}`);
      assert.ok(operator >= Math.ceil(fee / 2), '内訳の端数は会社の分');
    }
  }
  assert.equal(AKIRA_DECIDED.brokerFeePayer, 'seller', '買い手の支払いは代金だけ');
});

void test('title sale through the entry: the buyer pays exactly the price and the seller gets the price minus 16%', async (t) => {
  const f = akiraFixture(t);
  await f.store.addLine({ ownerId: 'fan', kind: 'purchase', amountMinor: 1_000, reference: 'first', label: '買い切り', month: MONTH, creatorOwnerId: 'seller', agentRef: 'noah.agent-x', instant: true });
  for (const [price, fee] of [[1, 0], [999, 159], [99_999_999, 15_999_999]]) {
    const quoted = await f.call('seller', 'GET', `?titleQuote=noah.agent-x&price=${price}&deposit=0`);
    assert.equal(quoted.status, 200, JSON.stringify(quoted.body));
    assert.deepEqual([quoted.body.quote.feeMinor, quoted.body.quote.facts.buyerPaysMinor, quoted.body.quote.facts.sellerGetsMinor], [fee, price, price - fee]);
  }
  assert.equal(AKIRA_TITLE_TERMS, 'akira-title-1');
});

void test('support with the fee covered: the creator gets at least the support amount and the operator line is 0 in both modes', () => {
  assert.equal(NOAH_SUPPORT_PSP_BPS, AKIRA_DECIDED.testFeeBps, '実費の見込みと、見本の実費は同じ率');
  assert.equal(noahSupportChargeMinor(1, true), 2);
  assert.equal(noahSupportChargeMinor(999, true), 1_037);
  assert.equal(noahSupportChargeMinor(999, false), 999);
  assert.equal(noahSupportChargeMinor(964, true), 1_000, '割り切れる時は、1 円も足さない');
  for (const bad of [0, -1, 1.5, NaN, '1']) assert.throws(() => noahSupportChargeMinor(bad, true), RangeError);
  for (const bad of [-1, 10_000, 1.5]) assert.throws(() => noahSupportChargeMinor(1, true, bad), RangeError);
  assert.throws(() => noahSupportChargeMinor(Number.MAX_SAFE_INTEGER, true), RangeError);

  const line = (id, amountMinor, max) => ({ id, kind: 'purchase', amountMinor, creatorOwnerId: 'maker', takeBps: SUPPORT_TAKE_BPS, pspBearer: 'creator', ...(max === undefined ? {} : { feeShareMaxMinor: max }) });
  for (const amount of [1, 2, 27, 28, 999, 1_000, NOAH_SUPPORT_MAX_MINOR, 90_000_000]) {
    for (const cover of [false, true]) {
      const charged = noahSupportChargeMinor(amount, cover);
      // 1 行だけの明細・ほかの行と一緒の明細・実費の実額が見込みより多い時（5%）。
      for (const others of [[], [1], [50, 333, 1]]) for (const bps of [NOAH_SUPPORT_PSP_BPS, 500]) {
        const lines = [line('s', charged, cover ? charged - amount : undefined), ...others.map((value, i) => line(`o${i}`, value))];
        const total = lines.reduce((sum, row) => sum + row.amountMinor, 0);
        const split = akiraSplit({ lines, offsetMinor: 0, collectMinor: total, feeMinor: akiraTestFee(total, bps) });
        const row = split.rows[0];
        assert.equal(row.takeMinor, 0);
        assert.equal(row.creatorNetMinor + row.feeShareMinor, charged);
        if (cover) assert.ok(row.creatorNetMinor >= amount, `${amount} ${others.length} ${bps}: ${row.creatorNetMinor}`);
        else assert.equal(row.creatorNetMinor, amount - row.feePartMinor);
      }
    }
  }
});

void test('a Noah-listed user Agent is never charged an operator commission; the Sky tool rate is not used by the Noah settlement', () => {
  for (const amount of [0, 1, 50, 999, 10_000, 99_999_999]) {
    assert.equal(listedPackageCommissionMinor(amount, true), 0);
    assert.equal(listedPackageCommissionMinor(amount, false), marketplaceCommissionMinor(amount));
  }
  for (const bad of [-1, 0.5, NaN]) for (const agent of [true, false]) assert.throws(() => listedPackageCommissionMinor(bad, agent), /INVALID_GROSS_MINOR/u);
  // Noah の精算（アキラ決済・応援・名義）は、Sky の Tool の 10% を読まない。
  for (const file of ['config', 'lines', 'store', 'api', 'title', 'purchase', 'payout', 'collect', 'server'].map(name => `lib/noah-akira-${name}.ts`)
    .concat('lib/noah-akira.ts', 'lib/noah-support.ts', 'lib/noah-support-store.ts', 'lib/noah-title-care.ts')) {
    assert.doesNotMatch(read(file), /sky-marketplace-policy|marketplaceCommissionMinor|SKY_MARKETPLACE_COMMISSION/u, file);
  }
  // 率をそのまま使う計算は、決まりの file の中だけ。ほかは、Agent かどうかを渡す listedPackageCommissionMinor を通る。
  for (const file of ['lib/sky-commerce.ts', 'lib/sky-stripe.ts', 'lib/sky-linux-service.ts', 'components/sky-commerce.tsx']) {
    assert.doesNotMatch(read(file), /\bmarketplaceCommissionMinor\b/u, file);
    assert.match(read(file), /listedPackageCommissionMinor/u, file);
  }
});
