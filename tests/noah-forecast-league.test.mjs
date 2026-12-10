// 予測リーグの段 1（codex/tasks/224 の 3 章。設計は docs/noah/agent-market.md の 8 章）。お金を賭けない。
// task 224 の 3 章の表の「手で計算した例」を、全部書く。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  NOAH_LEAGUE_RULES, noahLeagueCounted, noahLeagueCrowd, noahLeagueDeadline, noahLeaguePick, noahLeagueRank, noahLeagueSkill,
} from '../lib/noah-forecast-league.ts';
import { eveFundScore } from '../lib/eve-fund.ts';

const near = (actual, expected, tolerance = 1e-12) => assert.ok(Math.abs(actual - expected) <= tolerance, `期待 ${expected}、実際 ${actual}`);

void test('数は 1 つの定数にまとめる（全部、候補）', () => {
  assert.deepEqual(NOAH_LEAGUE_RULES, { pick: { up: 1.15, flat: 1, down: 0.85 }, band: { z: 1.28, fallback: 0.3 }, minMonths: 3, shrink: 20, crowdMin: 10 });
});

void test('noahLeaguePick: かんたんな出し方を、3 つの数に直す', () => {
  // 月 [90,000, 100,000, 110,000]・「上がる」→ 真ん中 115,000。ゆれ 10,000 → 低め 102,200・高め 127,800。
  assert.deepEqual(noahLeaguePick([90_000, 100_000, 110_000], 'up'), { p10Yen: 102_200, p50Yen: 115_000, p90Yen: 127_800 });
  // 「同じくらい」→ 100,000・87,200・112,800。
  assert.deepEqual(noahLeaguePick([90_000, 100_000, 110_000], 'flat'), { p10Yen: 87_200, p50Yen: 100_000, p90Yen: 112_800 });
  // 毎月 100,000 円（ゆれ 0）・「下がる」→ 85,000・59,500・110,500。
  assert.deepEqual(noahLeaguePick([100_000, 100_000, 100_000], 'down'), { p10Yen: 59_500, p50Yen: 85_000, p90Yen: 110_500 });
  // 月が 3 つより少ない時は null。
  assert.equal(noahLeaguePick([100_000, 100_000], 'up'), null);
  // 低めは 0 より下にしない（ゆれが大きい月）。
  assert.equal(noahLeaguePick([0, 200_000, 0, 200_000], 'flat').p10Yen, 0);
  // 真ん中は直近 3 か月、ゆれは直近 12 か月まで。
  assert.equal(noahLeaguePick([1_000_000, 100_000, 100_000, 100_000], 'flat').p50Yen, 100_000);
});

void test('noahLeagueSkill: うまさ ＝ 1 −（自分の損失 ÷ 既定の損失）。下の端は −1', () => {
  near(noahLeagueSkill(2_000, 5_000), 0.6);
  assert.equal(noahLeagueSkill(5_000, 5_000), 0);
  assert.equal(noahLeagueSkill(20_000, 5_000), -1);
  // 既定の損失が 0 の時: 自分も 0 なら 0、自分が 0 より大きければ −1。
  assert.equal(noahLeagueSkill(0, 0), 0);
  assert.equal(noahLeagueSkill(1, 0), -1);
  // 採点は今ある eveFundScore。いつも「同じくらい」を選ぶ人のうまさは 0。
  const months = [90_000, 100_000, 110_000], actual = 130_000;
  const flat = eveFundScore(noahLeaguePick(months, 'flat'), actual), up = eveFundScore(noahLeaguePick(months, 'up'), actual);
  assert.equal(noahLeagueSkill(flat, flat), 0);
  assert.ok(noahLeagueSkill(up, flat) > 0, '上がると選んで、上がった人は 0 より上');
  assert.throws(() => noahLeagueSkill(-1, 5), RangeError);
});

void test('noahLeagueRank: うまさの平均 × 件数 ÷（件数 ＋ 20）。件数の多い方が上', () => {
  near(noahLeagueRank(Array(5).fill(0.6)), 0.12);
  near(noahLeagueRank(Array(80).fill(0.4)), 0.32);
  assert.ok(noahLeagueRank(Array(80).fill(0.4)) > noahLeagueRank(Array(5).fill(0.6)));
  assert.equal(noahLeagueRank([]), 0);
});

void test('noahLeagueCounted: 入金を自分で動かせる 4 種の人は数えない', () => {
  const agent = { owner: 'owner', makers: ['maker'], trade: ['seller', 'buyer'], operators: ['operator'] };
  for (const person of ['owner', 'maker', 'seller', 'buyer', 'operator']) assert.equal(noahLeagueCounted(person, agent), false, person);
  assert.equal(noahLeagueCounted('someone', agent), true);
  assert.equal(noahLeagueCounted('someone', { owner: null, makers: [], trade: [], operators: [] }), true);
});

void test('noahLeagueCrowd: 数える予測が 10 人ぶん以上ある時だけ。うまさで重みを付けた真ん中の値', () => {
  // 10 人が 100,000 円・重み 1、1 人が 1,000,000 円・重み 0 → 100,000。
  const crowd = [...Array.from({ length: 10 }, () => ({ p50Yen: 100_000, skill: 1, counted: true })), { p50Yen: 1_000_000, skill: 0, counted: true }];
  assert.equal(noahLeagueCrowd(crowd), 100_000);
  // 9 人しかいない → null。数えない人は、人数に入らない。
  assert.equal(noahLeagueCrowd(crowd.slice(0, 9)), null);
  assert.equal(noahLeagueCrowd([...crowd.slice(0, 9), { p50Yen: 5, skill: 1, counted: false }]), null);
  // うまさが 0 以下の人の重みは 0。重みの合計が 0 の時は、重みなしの真ん中の値。
  assert.equal(noahLeagueCrowd(Array.from({ length: 10 }, (_, i) => ({ p50Yen: (i + 1) * 1_000, skill: -0.5, counted: true }))), 5_500);
  assert.equal(noahLeagueCrowd(Array.from({ length: 11 }, (_, i) => ({ p50Yen: (i + 1) * 1_000, skill: 0, counted: true }))), 6_000);
  // 重みの大きい人の方へ寄る: 9 人が 50,000 円・重み 0.1、2 人が 200,000 円・重み 0.9 → 累計の半分は 200,000 円で届く。
  assert.equal(noahLeagueCrowd([...Array.from({ length: 9 }, () => ({ p50Yen: 50_000, skill: 0.1, counted: true })), ...Array.from({ length: 2 }, () => ({ p50Yen: 200_000, skill: 0.9, counted: true }))]), 200_000);
});

void test('noahLeagueDeadline: 前の月の最後の日の 23:59:59（日本時間）', () => {
  assert.equal(noahLeagueDeadline('2027-01'), Date.parse('2026-12-31T23:59:59+09:00'));
  assert.equal(new Date(noahLeagueDeadline('2027-03')).toISOString(), '2027-02-28T14:59:59.000Z');
});

void test('賭け金・景品・換金・持分・注文を作らない。今ある予測の表（0070）は、そのまま', () => {
  const source = readFileSync(new URL('../lib/noah-forecast-league.ts', import.meta.url), 'utf8');
  for (const word of ['stake', 'wager', 'payout', 'prize', 'cashout', 'order']) assert.ok(!new RegExp(`\\b${word}`, 'iu').test(source), word);
  assert.ok(!/eve_fund_forecasts|addForecast|prepare\(/u.test(source), '保存も、今ある表も触らない');
});
