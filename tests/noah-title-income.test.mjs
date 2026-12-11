// 名義の純収入を、帳簿の行から作る（codex/tasks/222 の 2.1・3 章の表の 1 行目。設計は docs/noah/agent-market.md の 3.2・3.5）。
// 期待の数は、手で計算した値。金額は作り話。
import assert from 'node:assert/strict';
import test from 'node:test';

import { noahTitleIncome } from '../lib/noah-title-income.ts';
import { noahValuation } from '../lib/noah-agent-worth.ts';

const jst = (iso) => Date.parse(`${iso}+09:00`);
let n = 0;
const line = (kind, amountYen, at, payer, extra = {}) => ({ id: `l${++n}`, kind, amountYen, at: jst(at), payer, verified: true, ...extra });

void test('月の並べ方: 最初の入金の月から。締まっていない月・照合待ちの月は並べない。入金の無い月は 0 円', () => {
  const lines = [
    line('upkeep', 1_000, '2026-09-20T12:00:00', 'owner'), // 最初の入金より前の月は並べない
    line('sale', 10_000, '2026-10-05T12:00:00', 'u1'),
    line('sale', 6_000, '2027-01-05T12:00:00', 'u2', { pending: true }), // 1 月: 照合待ち
    line('sale', 9_000, '2027-02-03T12:00:00', 'u3'), // 2 月: まだ締まっていない
  ];
  const income = noahTitleIncome(lines, new Set(), jst('2027-02-10T00:00:00'));
  assert.deepEqual(income.months.map((m) => [m.month, m.titleYen]), [['2026-10', 10_000], ['2026-11', 0], ['2026-12', 0]]);
  assert.deepEqual(income.pendingMonths, ['2027-01']);
  // 入金が 1 つも無い時は、何も並べない。
  assert.deepEqual(noahTitleIncome([line('upkeep', 500, '2026-10-05T12:00:00', 'owner')], new Set(), jst('2027-02-01T00:00:00')).months, []);
  // 月の境目は日本時間（10 月 31 日 23:59 JST は 10 月、11 月 1 日 0:00 JST は 11 月）。
  const edge = noahTitleIncome([line('sale', 1, '2026-10-31T23:59:00', 'u1'), line('sale', 2, '2026-11-01T00:00:00', 'u1')], new Set(), jst('2026-12-01T00:00:00'));
  assert.deepEqual(edge.months.map((m) => [m.month, m.titleYen]), [['2026-10', 1], ['2026-11', 2]]);
});

void test('関係者 3 種と、同じ人と見分けられる払い手は relatedYen へ。本人の確認が無い払い手は unverifiedYen へ。返金・不審請求を数える', () => {
  // 関係者: 名義の持ち主（owner）・働く単位を作った人（maker）・進行中の売り買いの買い手（bidder）と、maker と同じ支払い方法の印（card:m）。
  const related = new Set(['owner', 'maker', 'bidder', 'card:m']);
  const lines = [
    line('sale', 50_000, '2026-10-03T12:00:00', 'u1'),
    line('sale', 30_000, '2026-10-04T12:00:00', 'u2'),
    line('sale', 20_000, '2026-10-05T12:00:00', 'u3'),
    line('sale', 10_000, '2026-11-02T12:00:00', 'owner'),
    line('sale', 8_000, '2026-11-03T12:00:00', 'maker'),
    line('sale', 4_000, '2026-11-04T12:00:00', 'bidder'),
    line('sale', 5_000, '2026-11-05T12:00:00', 'someone', { marks: ['device:9', 'card:m'] }),
    line('upkeep', 2_000, '2026-11-20T12:00:00', 'owner'),
    line('sale', 7_000, '2026-12-02T12:00:00', 'anon', { verified: false }),
    line('refund_sale', 5_000, '2026-12-03T12:00:00', 'u1', { cause: 'refund' }),
    line('refund_sale', 3_000, '2026-12-04T12:00:00', 'u2', { cause: 'dispute' }),
    line('refund_sale', 1_000, '2026-12-05T12:00:00', 'owner', { cause: 'refund' }),
  ];
  const income = noahTitleIncome(lines, related, jst('2027-01-10T00:00:00'));
  assert.deepEqual(income.months, [
    { month: '2026-10', titleYen: 100_000, relatedYen: 0, upkeepYen: 0, refunds: 0, disputes: 0 },
    { month: '2026-11', titleYen: 0, relatedYen: 27_000, upkeepYen: 2_000, refunds: 0, disputes: 0 },
    // 12 月: u1 の返金 −5,000 と u2 の不審請求 −3,000 ＝ −8,000。持ち主の返金 −1,000 は関係者の側から引く。
    { month: '2026-12', titleYen: -8_000, relatedYen: -1_000, upkeepYen: 0, refunds: 2, disputes: 1 },
  ]);
  assert.equal(income.unverifiedYen, 7_000);
  // 買い手は u1・u2・u3 の 3 人（関係者と、確認の無い払い手は数えない）。
  assert.equal(income.buyers, 3);
  // 偏り: u1 45,000・u2 27,000・u3 20,000、合計 92,000 → 45,000 ÷ 92,000。
  assert.equal(income.topBuyerShare, 45_000 / 92_000);
  // 評価額へのつなぎ方（task 222 の 2.1）: 月ごとに titleYen − upkeepYen を渡す。関係者の入金は根拠の文に出る。
  const valuation = noahValuation({ monthlyNetYen: income.months.map((m) => m.titleYen - m.upkeepYen), topBuyerShare: income.topBuyerShare, ownerMinutesPerMonth: null,
    excludedRelatedYen: income.months.reduce((sum, m) => sum + m.relatedYen, 0) });
  assert.deepEqual(valuation.ownMonthlyYen, (100_000 - 2_000 - 8_000) / 3);
  assert.ok(valuation.notes.some((note) => note.includes('関係者からの入金') && note.includes('¥26,000')));
});

void test('一番大きい買い手の割合: 3 人が 50・30・20 → 0.5。買い手を見分けられない時は null。本人の確認を読めない時は、確認の決まりをあてない', () => {
  const lines = [line('sale', 50_000, '2026-10-03T12:00:00', 'u1'), line('sale', 30_000, '2026-10-04T12:00:00', 'u2'), line('sale', 20_000, '2026-10-05T12:00:00', 'u3')];
  const until = jst('2026-11-01T00:00:00');
  const income = noahTitleIncome(lines, new Set(), until);
  assert.equal(income.topBuyerShare, 0.5);
  assert.equal(income.buyers, 3);
  assert.equal(noahTitleIncome([...lines, line('sale', 1_000, '2026-10-06T12:00:00', null)], new Set(), until).topBuyerShare, null);
  // verified が null（読めない）の行は、数える（unverifiedYen は 0）。
  const unread = noahTitleIncome(lines.map((l) => ({ ...l, verified: null })), new Set(), until);
  assert.deepEqual([unread.months[0].titleYen, unread.unverifiedYen, unread.topBuyerShare], [100_000, 0, 0.5]);
  // 直近 12 か月だけを数える（13 か月前の買い手は、数に入らない）。
  const older = noahTitleIncome([line('sale', 9_000, '2025-09-10T12:00:00', 'old'), ...lines], new Set(), until);
  assert.equal(older.buyers, 3);
  assert.equal(older.months.length, 14);
});

void test('壊れた行は受けない', () => {
  for (const bad of [{ kind: 'sale', amountYen: 0 }, { kind: 'sale', amountYen: 1.5 }, { kind: 'gift', amountYen: 1 }, { kind: 'sale', amountYen: 1, at: Number.NaN }]) {
    assert.throws(() => noahTitleIncome([{ ...line('sale', 1, '2026-10-01T00:00:00', 'u1'), ...bad }], new Set(), jst('2026-12-01T00:00:00')), RangeError);
  }
});
