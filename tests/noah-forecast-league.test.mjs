import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { eveFundScore } from '../lib/eve-fund.ts';
import {
  NOAH_LEAGUE_RULES,
  noahLeagueCounted,
  noahLeagueCrowd,
  noahLeagueDeadline,
  noahLeaguePick,
  noahLeagueRank,
  noahLeagueSkill,
} from '../lib/noah-forecast-league.ts';

// 作業票 codex/tasks/224-noah-forecast-league.md の 3 章の「手で計算した例」を、全部書く。

void test('数は設計書の 10 章の候補と同じ', () => {
  assert.deepEqual(NOAH_LEAGUE_RULES, {
    pick: { up: 1.15, flat: 1, down: 0.85 },
    band: { z: 1.28, fallback: 0.3 },
    minMonths: 3,
    shrink: 20,
    crowdMin: 10,
  });
});

void test('noahLeaguePick: 月 [90,000, 100,000, 110,000] の「上がる」「同じくらい」', () => {
  const months = [90_000, 100_000, 110_000];
  // 平均 100,000。ゆれ（標本の標準偏差）10,000。1.28 × 10,000 = 12,800。
  assert.deepEqual(noahLeaguePick(months, 'up'), { p10Yen: 102_200, p50Yen: 115_000, p90Yen: 127_800 });
  assert.deepEqual(noahLeaguePick(months, 'flat'), { p10Yen: 87_200, p50Yen: 100_000, p90Yen: 112_800 });
  assert.deepEqual(noahLeaguePick(months, 'down'), { p10Yen: 72_200, p50Yen: 85_000, p90Yen: 97_800 });
});

void test('noahLeaguePick: 毎月 100,000 円（ゆれ 0）の「下がる」は上下 30%', () => {
  assert.deepEqual(noahLeaguePick([100_000, 100_000, 100_000], 'down'), { p10Yen: 59_500, p50Yen: 85_000, p90Yen: 110_500 });
});

void test('noahLeaguePick: 真ん中は直近 3 か月、ゆれは直近 12 か月まで', () => {
  // 古い 10 か月は 0 円。直近 3 か月は 30,000。真ん中は 30,000（直近 3 か月だけ）。
  // ゆれは直近 12 か月（0 が 9 個と 30,000 が 3 個）。平均 7,500。偏差の 2 乗の和 = 9×7,500² + 3×22,500² = 2,025,000,000。÷11 の平方根 ≒ 13,568.03。
  const months = [...Array(10).fill(0), 30_000, 30_000, 30_000];
  const sd = Math.sqrt((9 * 7_500 ** 2 + 3 * 22_500 ** 2) / 11);
  const pick = noahLeaguePick(months, 'flat');
  assert.equal(pick.p50Yen, 30_000);
  assert.equal(pick.p10Yen, Math.round(30_000 - 1.28 * sd));
  assert.equal(pick.p90Yen, Math.round(30_000 + 1.28 * sd));
});

void test('noahLeaguePick: 低めは 0 より下にしない。並びは崩さない', () => {
  // 平均 10,000。ゆれ 20,000 → 低め 10,000 − 25,600 は 0 に止める。
  assert.deepEqual(noahLeaguePick([-10_000, 10_000, 30_000], 'flat'), { p10Yen: 0, p50Yen: 10_000, p90Yen: 35_600 });
  // 返金が多くて平均がマイナス。3 つとも 0 に止まる（低め ≦ 真ん中 ≦ 高め を守る）。
  assert.deepEqual(noahLeaguePick([-5_000, -5_000, -5_000], 'up'), { p10Yen: 0, p50Yen: 0, p90Yen: 0 });
});

void test('noahLeaguePick: 整数の円に丸める', () => {
  // 平均 100,001 × 1.15 = 115,001.15 → 115,001。
  const pick = noahLeaguePick([100_001, 100_001, 100_001], 'up');
  assert.deepEqual(pick, { p10Yen: 80_501, p50Yen: 115_001, p90Yen: 149_501 });
  for (const value of Object.values(pick)) assert.ok(Number.isSafeInteger(value));
});

void test('noahLeaguePick: 月が 3 つより少ない・入力がおかしい時は null', () => {
  assert.equal(noahLeaguePick([100_000, 100_000], 'up'), null);
  assert.equal(noahLeaguePick([], 'flat'), null);
  assert.equal(noahLeaguePick([1, 2, 3.5], 'flat'), null);
  assert.equal(noahLeaguePick([1, 2, Number.NaN], 'flat'), null);
  assert.equal(noahLeaguePick([1, 2, 3], 'moon'), null);
  assert.equal(noahLeaguePick([1, 2, 3], 'toString'), null);
  assert.equal(noahLeaguePick([2_000_000_000, 2_000_000_000, 2_000_000_000], 'flat'), null);
});

void test('noahLeagueSkill: 手で計算した例', () => {
  assert.equal(noahLeagueSkill(2_000, 5_000), 0.6);
  assert.equal(noahLeagueSkill(5_000, 5_000), 0);
  assert.equal(noahLeagueSkill(20_000, 5_000), -1);
  assert.equal(noahLeagueSkill(0, 0), 0);
  assert.equal(noahLeagueSkill(1, 0), -1);
  assert.equal(noahLeagueSkill(0, 5_000), 1);
  assert.throws(() => noahLeagueSkill(-1, 5_000), /noah_league_skill_needs_losses/);
  assert.throws(() => noahLeagueSkill(1, Number.NaN), /noah_league_skill_needs_losses/);
});

void test('既定の予測は「同じくらい」と同じ。いつも「同じくらい」の人のうまさは 0。採点は eveFundScore', () => {
  const months = [90_000, 100_000, 110_000];
  const baseline = noahLeaguePick(months, 'flat');
  for (const actual of [0, 80_000, 100_000, 130_000]) {
    const mine = eveFundScore(noahLeaguePick(months, 'flat'), actual);
    const base = eveFundScore(baseline, actual);
    assert.equal(noahLeagueSkill(mine.pinballYen, base.pinballYen), 0);
  }
  // 上がると読んで、実際に 120,000 だった人は、0 より上。
  const up = eveFundScore(noahLeaguePick(months, 'up'), 120_000);
  const base = eveFundScore(baseline, 120_000);
  assert.ok(noahLeagueSkill(up.pinballYen, base.pinballYen) > 0);
});

void test('noahLeagueRank: 件数の多い方が上', () => {
  const few = noahLeagueRank(Array(5).fill(0.6));
  const many = noahLeagueRank(Array(80).fill(0.4));
  assert.ok(Math.abs(few - 0.12) < 1e-12);
  assert.ok(Math.abs(many - 0.32) < 1e-12);
  assert.ok(many > few);
  assert.equal(noahLeagueRank([]), 0);
  assert.throws(() => noahLeagueRank([2]), /noah_league_rank_needs_skills/);
  assert.throws(() => noahLeagueRank([Number.NaN]), /noah_league_rank_needs_skills/);
});

void test('noahLeagueCounted: 4 種の人は数えない。関係の無い人は数える', () => {
  const agent = { owner: 'owner', unitMakers: ['maker'], dealParties: ['seller', 'buyer'] };
  assert.equal(noahLeagueCounted({ forecaster: 'owner', operator: false }, agent), false);
  assert.equal(noahLeagueCounted({ forecaster: 'maker', operator: false }, agent), false);
  assert.equal(noahLeagueCounted({ forecaster: 'seller', operator: false }, agent), false);
  assert.equal(noahLeagueCounted({ forecaster: 'buyer', operator: false }, agent), false);
  assert.equal(noahLeagueCounted({ forecaster: 'staff', operator: true }, agent), false);
  assert.equal(noahLeagueCounted({ forecaster: 'someone', operator: false }, agent), true);
  // 印が空・運営かどうか分からない人は、数えない。
  assert.equal(noahLeagueCounted({ forecaster: '', operator: false }, agent), false);
  assert.equal(noahLeagueCounted({ forecaster: 'someone' }, agent), false);
  // 持ち主のいない Agent。
  assert.equal(noahLeagueCounted({ forecaster: 'someone', operator: false }, { owner: null, unitMakers: [], dealParties: [] }), true);
});

const people = (n, p50Yen, skill, prefix = 'p') =>
  Array.from({ length: n }, (_, i) => ({ forecaster: `${prefix}${i}`, p50Yen, skill, counted: true }));

void test('noahLeagueCrowd: 手で計算した例', () => {
  // 10 人が 100,000 円・重み 1、1 人が 1,000,000 円・重み 0 → 100,000。
  assert.equal(noahLeagueCrowd([...people(10, 100_000, 1), { forecaster: 'x', p50Yen: 1_000_000, skill: 0, counted: true }]), 100_000);
  // 9 人しかいない → null。
  assert.equal(noahLeagueCrowd(people(9, 100_000, 1)), null);
});

void test('noahLeagueCrowd: 数えない人は人数にも値にも入れない', () => {
  const insiders = Array.from({ length: 5 }, (_, i) => ({ forecaster: `in${i}`, p50Yen: 9_000_000, skill: 1, counted: false }));
  assert.equal(noahLeagueCrowd([...people(9, 100_000, 1), ...insiders]), null);
  assert.equal(noahLeagueCrowd([...people(10, 100_000, 0.5), ...insiders]), 100_000);
});

void test('noahLeagueCrowd: うまさが 0 より下は重み 0。重みの合計が 0 なら重みなしの真ん中', () => {
  // 6 人が 50,000 円（うまさ −0.5）、4 人が 200,000 円（うまさ 0.2）→ 重みのある 200,000。
  assert.equal(noahLeagueCrowd([...people(6, 50_000, -0.5, 'a'), ...people(4, 200_000, 0.2, 'b')]), 200_000);
  // 全員 0 以下 → 重みなし。10 人の真ん中は 5 番目と 6 番目の平均。
  const flat = Array.from({ length: 10 }, (_, i) => ({ forecaster: `z${i}`, p50Yen: (i + 1) * 10_000, skill: -0.1, counted: true }));
  assert.equal(noahLeagueCrowd(flat), 55_000);
  // 重みの合計のちょうど半分で切れる時は、その値と次の値の平均。
  assert.equal(noahLeagueCrowd([...people(5, 10_000, 1, 'c'), ...people(5, 30_000, 1, 'd')]), 20_000);
});

void test('noahLeagueCrowd: 同じ人が 2 件ある時は投げる', () => {
  assert.throws(() => noahLeagueCrowd([...people(10, 1, 1), { forecaster: 'p0', p50Yen: 2, skill: 1, counted: true }]), /noah_league_crowd_duplicate_forecaster/);
});

void test('noahLeagueDeadline: 前の月の最後の日の 23:59:59（日本時間）', () => {
  assert.equal(noahLeagueDeadline('2027-01'), Date.parse('2026-12-31T23:59:59+09:00'));
  assert.equal(noahLeagueDeadline('2027-03'), Date.parse('2027-02-28T23:59:59+09:00'));
  assert.equal(noahLeagueDeadline('2028-03'), Date.parse('2028-02-29T23:59:59+09:00'));
  assert.equal(noahLeagueDeadline('2027-13'), null);
  assert.equal(noahLeagueDeadline('2027-1'), null);
  assert.equal(noahLeagueDeadline('2027-00'), null);
});

void test('お金・計算枠・物につながる物が無い（賭け金・景品・換金・持分・注文。Wallet・Broker・アキラ決済を読まない）', () => {
  const source = readFileSync(new URL('../lib/noah-forecast-league.ts', import.meta.url), 'utf8');
  const imports = [...source.matchAll(/^import[^;]*from\s+'([^']+)'/gm)].map((match) => match[1]);
  assert.deepEqual(imports.sort((a, b) => a.localeCompare(b)), ['./eve-fund-revenue.ts', './eve-fund.ts']);
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const word of ['stake', 'wager', 'bet', 'prize', 'payout', 'redeem', 'cashout', 'share', 'order', 'wallet', 'broker', 'akira', 'credit', 'stripe', 'fetch', 'process.env', 'D1']) {
    assert.ok(!new RegExp(`\\b${word}`, 'i').test(code), `コードに ${word} がある`);
  }
});
