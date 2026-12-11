// Agent の成長（レベル・能力値・理論値・飾り）と、珍しさ・試算の評価額（本人の指示 2026-12-05 19:05。設計は docs/noah/agent-genome.md）。
// 合格条件: 数えるのは確かめられた記録だけ。同じ記録からは同じ答え。少ない回数の良い成績は、割り引いて数える。
// 評価額は、根拠の文と幅を必ず付ける。記録が無ければ、評価額を出さない。期待する数は、式から手で計算した値。
import test from 'node:test';
import assert from 'node:assert/strict';
import { noahGenomeBook, noahGenomeFuse, noahGenomeRoot } from '../lib/noah-genome.ts';
import { noahPhenotype } from '../lib/noah-creature.ts';
import {
  NOAH_RECORD_EMPTY, NOAH_STATS, NOAH_WORTH_RULES, noahBayesRating, noahCensus, noahEarnedGear, noahLevel, noahOutcome, noahPaperScore, noahRankTop, noahRarity,
  noahDeal, noahRecordProblems, noahStats, noahTheory, noahTraits, noahValuation, noahWilson, noahWorth,
} from '../lib/noah-agent-worth.ts';

const near = (actual, expected, tolerance, note = '') => assert.ok(Math.abs(actual - expected) <= tolerance, `${note} 期待 ${expected}、実際 ${actual}`);
const record = (change = {}) => ({ ...NOAH_RECORD_EMPTY, ...change });

void test('レベルは、合格した回数の 3 乗根（8 回で 2、1,000 回で 10、100 万回で 100）', () => {
  assert.deepEqual(noahLevel(0), { level: 1, next: 8 });
  assert.deepEqual(noahLevel(7), { level: 1, next: 8 });
  assert.deepEqual(noahLevel(8), { level: 2, next: 27 });
  assert.deepEqual(noahLevel(26), { level: 2, next: 27 });
  assert.deepEqual(noahLevel(27), { level: 3, next: 64 });
  assert.equal(noahLevel(999).level, 9);
  assert.equal(noahLevel(1000).level, 10);
  assert.equal(noahLevel(999_999).level, 99);
  assert.deepEqual(noahLevel(1_000_000), { level: 100, next: null });
  assert.equal(noahLevel(5_000_000).level, 100);
});

void test('少ない回数の良い成績は、割り引く: 5 回中 5 回より、50 回中 48 回の方が上', () => {
  near(noahWilson(5, 5), 5 / (5 + 1.28 * 1.28), 1e-9);
  near(noahWilson(5, 5), 0.7532, 0.0001);
  near(noahWilson(50, 50), 0.9683, 0.0001);
  near(noahWilson(48, 50), 0.9076, 0.0001);
  assert.ok(noahWilson(48, 50) > noahWilson(5, 5));
  assert.equal(noahWilson(0, 0), 0);
  near(noahWilson(0, 10), 0, 1e-12);
  near(noahWilson(10, 20), 0.3624, 0.0001);
  // 評価（星）: 件数が少ない間は、ふつうの評価（3）へ寄せる。
  assert.equal(noahBayesRating(50, 10), 4);
  near(noahBayesRating(500, 100), 4.8182, 0.0001);
  assert.equal(noahBayesRating(0, 0), 3);
  // 順位: 1 位は 1 ÷（相手の数 + 1）。
  assert.equal(noahRankTop(10, [1, 2, 3]), 0.25);
  assert.equal(noahRankTop(0, [1, 2, 3]), 1);
  assert.equal(noahRankTop(2, [2, 2, 3]), 0.5);
});

void test('成果は、分野ごとに意味のある数で見る（お金・評価・検証売買）', () => {
  const net = noahOutcome(record({ kind: 'net', monthlyNetYen: [10_000, 20_000, 30_000, 40_000] }));
  assert.equal(net.now, 30_000, '直近 3 か月の平均（最近の成果を重く見る）');
  assert.equal(net.total, 100_000);
  assert.equal(net.n, 4);
  near(net.score, 49.705, 0.01);
  assert.equal(noahOutcome(record({ kind: 'net', monthlyNetYen: [1_000_000, 1_000_000, 1_000_000] })).score, 100);
  assert.equal(noahOutcome(record({ kind: 'net', monthlyNetYen: [-5000, -5000, -5000] })).score, 0, '赤字は 0 点');

  // 評価: 10 人が全員 5 つ星 → 割り引いた平均は 4.0 → 満足した人は 10 ×（4 − 1）÷ 4 = 7.5 人。
  const rating = noahOutcome(record({ kind: 'rating', ratingSum: 50, ratingCount: 10 }));
  assert.equal(rating.now, 7.5);
  near(rating.score, 30.976, 0.01);
  // 同じ 5 つ星でも、100 人の方がずっと上。
  near(noahOutcome(record({ kind: 'rating', ratingSum: 500, ratingCount: 100 })).now, 95.45, 0.01);
  // 評価が低ければ、人数が多くても伸びない（星 1 だけ 100 件 → 割り引いた平均 1.18 → 4.5 人）。
  near(noahOutcome(record({ kind: 'rating', ratingSum: 100, ratingCount: 100 })).now, 4.545, 0.01);

  // 星の評価が無い時は、Noah の王冠（1 人 1 票）で数える: 使った人 ×「使った人のうち、王冠を付けた人」の割合（少ない人数は割り引く）。
  // 10 人中 10 人 → 割り引いた割合は 10 ÷（10 + 1.28²）= 0.8592 → 8.59 人。
  const crowned = noahOutcome(record({ kind: 'rating', users: 10, endorsed: 10 }));
  near(crowned.now, 100 / (10 + 1.28 * 1.28), 1e-9);
  near(crowned.now, 8.592, 0.001);
  assert.equal(crowned.n, 10, '根拠の数は、使った人の数');
  // 100 人中 100 人 → 98.39 人。1,000 人中 100 人 → 割り引いた割合 0.0885 → 88.5 人（人数が多くても、付けた人が少なければ伸びない）。
  near(noahOutcome(record({ kind: 'rating', users: 100, endorsed: 100 })).now, 98.388, 0.001);
  near(noahOutcome(record({ kind: 'rating', users: 1000, endorsed: 100 })).now, 88.503, 0.001);
  assert.equal(noahOutcome(record({ kind: 'rating', users: 50, endorsed: 0 })).now, 0, '王冠が 0 なら 0 人');
  assert.equal(noahOutcome(record({ kind: 'rating' })).n, 0, '使った人も評価も無ければ、根拠は 0');
  // 星の評価がある時は、星を使う（王冠と二重に数えない）。
  assert.equal(noahOutcome(record({ kind: 'rating', ratingSum: 50, ratingCount: 10, users: 100, endorsed: 100 })).now, 7.5);
  // 使っていない人の王冠は数えないので、王冠を付けた人が、使った人より多い記録は誤り。
  assert.deepEqual(noahRecordProblems(record({ users: 3, endorsed: 4 })), ['王冠を付けた人の数は、使った人の数より多くできません。']);

  // 検証売買: +2 % と 0 % を 40 日くり返す → 平均 1 %、ゆれ 1.0127 % → 0.9874 × √252 = 15.675 → 短い期間の割り引き（40 ÷ 100）で 6.270。
  const daily = Array.from({ length: 40 }, (_, i) => (i % 2 ? 0 : 0.02));
  const paper = noahPaperScore(daily);
  near(paper.score, 6.2699, 0.001);
  assert.equal(paper.days, 40);
  assert.equal(paper.drawdown, 0);
  assert.equal(noahPaperScore(daily.slice(0, 19)).score, 0, '20 日より短い記録では、成績を出さない');
  assert.equal(noahPaperScore(Array(60).fill(0.01)).score, 0, 'ゆれが 0 の記録は、成績を出さない（作った数字を疑う）');
  near(noahPaperScore([0.1, -0.5, 0.1]).drawdown, 0.5, 1e-9);
  const trade = noahOutcome(record({ kind: 'paper', paperDailyReturns: daily }));
  assert.equal(trade.score, 100);
  assert.equal(trade.total, 40, '成績が正なら、日数を節目に数える');
  assert.equal(noahOutcome(record({ kind: 'paper', paperDailyReturns: daily.map((x) => -x) })).total, 0);
});

void test('能力値は 6 つ。理論値は、部品の実績から出る上限（たしかさは掛け算、時間・費用・手間は足し算）', () => {
  const stats = noahStats(record({ runs: 50, accepted: 48, minutes: 480, costYen: 4800, ownerMinutes: 240, users: 20, returning: 10, monthlyNetYen: [30_000, 30_000, 30_000] }),
    [{ sure: 0.9, minutes: 2, costYen: 10, ownerMinutes: 1 }, { sure: 0.8, minutes: 3, costYen: 5 }, {}]);
  assert.deepEqual(stats.map((stat) => stat.id), [...NOAH_STATS]);
  const by = Object.fromEntries(stats.map((stat) => [stat.id, stat]));
  assert.equal(by.sure.value, 0.96);
  near(by.sure.score, 90.76, 0.01);
  near(by.sure.theory, 0.72, 1e-12);
  near(by.sure.theoryScore, 72, 1e-9);
  assert.equal(by.fast.value, 10);
  assert.equal(by.fast.score, 50, '1 回 10 分で 50 点');
  assert.equal(by.fast.theory, 5);
  near(by.fast.theoryScore, 66.667, 0.001);
  assert.equal(by.cheap.value, 100);
  assert.equal(by.cheap.score, 50, '1 回 100 円で 50 点');
  assert.equal(by.cheap.theory, 15);
  assert.equal(by.hands.value, 5);
  assert.equal(by.hands.score, 50, '1 回 5 分の手間で 50 点');
  assert.equal(by.hands.theory, 1);
  assert.equal(by.lasting.value, 0.5);
  near(by.lasting.score, 36.24, 0.01);
  assert.equal(by.outcome.value, 30_000);
  assert.equal(noahTheory([]), null);
  assert.equal(noahTheory([{}, {}]), null, '実績のある部品が 1 つも無い時は、理論値を出さない');
  // 記録が無い個体は、全部 0 点で、値は「無し」。
  for (const stat of noahStats(NOAH_RECORD_EMPTY)) { assert.equal(stat.value, null); assert.equal(stat.score, 0); assert.equal(stat.theory, null); }
  // 時間・費用・手間の記録が無い（null）時は、合格した回があっても、値も点数も出さない（0 分・0 円として満点にしない）。
  const unmeasured = Object.fromEntries(noahStats(record({ runs: 10, accepted: 10 })).map((stat) => [stat.id, stat]));
  for (const id of ['fast', 'cheap', 'hands']) { assert.equal(unmeasured[id].value, null, id); assert.equal(unmeasured[id].score, 0, id); }
  near(unmeasured.sure.score, 100 * (10 / (10 + 1.28 * 1.28)), 1e-9, 'たしかさは出る');
  // 0 と書いた時は、「0 円だった」の意味（満点）。
  assert.equal(Object.fromEntries(noahStats(record({ runs: 10, accepted: 10, costYen: 0 })).map((stat) => [stat.id, stat])).cheap.score, 100);
});

void test('飾りは、確かめられた実績だけで決まる。なぜその飾りかを、文で返す', () => {
  const peers = Array.from({ length: 99 }, (_, i) => i + 1);
  const earned = (change, context) => noahEarnedGear(record(change), context).gear;
  assert.deepEqual(noahEarnedGear(NOAH_RECORD_EMPTY).gear, { item: false, medal: 0, rank: 0, scarf: 0, aura: 0, frame: 0 }, '生まれたばかりの個体は、飾りなし');
  assert.equal(earned({ runs: 1, accepted: 1 }).item, true);
  // メダル: 純収入の合計が 1 万・10 万・100 万円。
  assert.equal(earned({ monthlyNetYen: [9_999] }).medal, 0);
  assert.equal(earned({ monthlyNetYen: [10_000] }).medal, 1);
  assert.equal(earned({ monthlyNetYen: [50_000, 50_000] }).medal, 2);
  assert.equal(earned({ monthlyNetYen: Array(10).fill(100_000) }).medal, 3);
  assert.equal(earned({ kind: 'rating', ratingSum: 500, ratingCount: 100 }).medal, 1, '満足した人が 95 人 → 銅（10 人より多く、100 人より少ない）');
  assert.equal(earned({ kind: 'rating', users: 100, endorsed: 100 }).medal, 1, '王冠で数えても同じ。100 人中 100 人 → 98 人 → 銅');
  assert.equal(earned({ kind: 'rating', users: 200, endorsed: 150 }).medal, 2, '200 人中 150 人 → 割り引いて 71 % → 142 人 → 銀');
  // はちまき: 同じ分野の 100 体の中での順位。相手が少ない間・合格が少ない間は出さない。
  const ranked = (now, extra = {}) => earned({ runs: 10, accepted: 10, monthlyNetYen: [now, now, now], ...extra }, { peers }).rank;
  assert.equal(ranked(30_000), 3, '1 位（上から 1 %）');
  assert.equal(ranked(95), 2, '5 位（上から 5 %）');
  assert.equal(ranked(50), 1, '50 位（上から 50 %）');
  assert.equal(ranked(49), 0);
  assert.equal(earned({ runs: 10, accepted: 10, monthlyNetYen: [30_000] }, { peers: peers.slice(0, 19) }).rank, 0, '相手が 20 体より少ない');
  assert.equal(ranked(30_000, { runs: 4, accepted: 4 }), 0, '合格が 5 回より少ない');
  // えりまき: また使った人の割合（少ない人数を割り引く）。
  assert.equal(earned({ users: 20, returning: 10 }).scarf, 1);
  assert.equal(earned({ users: 100, returning: 90 }).scarf, 3);
  assert.equal(earned({ users: 2, returning: 2 }).scarf, 2, '2 人中 2 人は、割り引いて 55 %');
  // 後光: 親のメダルを、血の割合で平均する。
  assert.equal(earned({}, { pedigree: [{ share: 0.5, medal: 3 }, { share: 0.5, medal: 2 }] }).aura, 3);
  assert.equal(earned({}, { pedigree: [{ share: 0.5, medal: 1 }, { share: 0.5, medal: 0 }] }).aura, 1);
  assert.equal(earned({}, { pedigree: [{ share: 0.25, medal: 1 }] }).aura, 0);
  // わく: 珍しさの順位。
  assert.equal(earned({}, { rarityTop: 0.5 }).frame, 0);
  assert.equal(earned({}, { rarityTop: 0.2 }).frame, 1);
  assert.equal(earned({}, { rarityTop: 0.04 }).frame, 2);
  assert.equal(earned({}, { rarityTop: 0.01 }).frame, 3);
  const { why } = noahEarnedGear(record({ runs: 10, accepted: 10, monthlyNetYen: [50_000, 50_000] }), { peers });
  assert.deepEqual(why.map((item) => item.key), ['item', 'medal', 'rank', 'scarf', 'aura', 'frame']);
  assert.ok(why.find((item) => item.key === 'medal').text.includes('¥100,000'));
  assert.ok(why.every((item) => item.text.endsWith('。')));
});

void test('珍しさは、形質ごとの出にくさを足す。まだ 1 体もいない組み合わせは「初めて」', () => {
  // 98 体の表。kind=a+b は 0 体、face=a は 49 体。
  const census = { total: 98, counts: new Map([['face=a', 49]]) };
  const rarity = noahRarity([{ key: 'kind', label: '動物の組み合わせ', value: 'a+b' }, { key: 'face', label: '顔', value: 'a' }], census);
  near(rarity.parts[0].bits, Math.log2(100), 1e-9);
  near(rarity.parts[0].bits, 6.6439, 0.0001);
  assert.equal(rarity.parts[1].bits, 1);
  near(rarity.bits, 7.6439, 0.0001);
  assert.equal(rarity.first, true);
  assert.equal(noahRarity([{ key: 'kind', label: '', value: 'a+b' }], { total: 98, counts: new Map([['kind=a+b', 3]]) }).first, false);

  // 姿から形質を取り出す。
  const book = noahGenomeBook();
  const a = book.add(noahGenomeRoot({ ref: 'a@1', born: '2026-12-05', maker: 'm', topic: 'money' }));
  const b = book.add(noahGenomeRoot({ ref: 'b@1', born: '2026-12-05', maker: 'm', topic: 'words' }));
  const child = book.add(noahGenomeFuse({ ref: 'c@1', born: '2026-12-05', maker: 'm', topic: 'money', units: [{ key: '1', by: a }, { key: '2', by: b }] }));
  const phenotype = noahPhenotype(child, book.lookup);
  const traits = noahTraits(phenotype, { medal: 2 });
  assert.deepEqual(traits.map((trait) => trait.key), ['kind', 'face', 'animals', 'families', 'tone', 'mark', 'generation', 'medal', 'rank', 'scarf', 'aura']);
  const value = Object.fromEntries(traits.map((trait) => [trait.key, trait.value]));
  assert.equal(value.kind, phenotype.kind);
  assert.equal(value.animals, '2');
  assert.equal(value.families, '2');
  assert.equal(value.generation, '2 代目');
  assert.equal(value.medal, '2');
  assert.equal(value.rank, '0');
  // 表を作って、同じ個体をもう 1 回数えると、初めてではなくなる。
  const roots = [noahTraits(noahPhenotype(a, book.lookup)), noahTraits(noahPhenotype(b, book.lookup))];
  assert.equal(noahRarity(traits, noahCensus(roots)).first, true);
  assert.equal(noahRarity(traits, noahCensus([...roots, traits])).first, false);
  assert.ok(noahRarity(traits, noahCensus(roots)).bits > noahRarity(traits, noahCensus([...roots, traits])).bits, '同じ形質の個体が増えると、珍しさは下がる');
});

void test('試算の評価額: 月の見込み × 12 × 年数。根拠の文と幅を必ず付ける', () => {
  // (a) 12 か月、毎月 10 万円 → 信じる重さ 100 %、年数 2.3 → 100,000 × 12 × 2.3 = 2,760,000 → 上から 2 けたで 2,800,000。
  const steady = noahValuation({ monthlyNetYen: Array(12).fill(100_000), topBuyerShare: 0 });
  assert.equal(steady.ok, true);
  assert.equal(steady.basis, 'record');
  assert.equal(steady.trust, 1);
  assert.equal(steady.expectedMonthlyYen, 100_000);
  assert.equal(steady.years, 2.3);
  near(steady.yieldRate, 0.4348, 0.0001);
  assert.deepEqual([steady.lowYen, steady.midYen, steady.highYen], [2_300_000, 2_800_000, 3_200_000]);
  assert.equal(steady.notes.length, 4);
  assert.ok(steady.notes.at(-1).includes('実際の値段は、売る人と買う人が決める'));
  assert.ok(steady.notes.every((note) => !/遺伝子|劣性|淘汰/u.test(note)));

  // (b) 生まれたばかりで、親の見込みが 月 10 万円と 5 万円（血は半分ずつ）→ 75,000 × 25 % = 18,750。年数は下限の 1.1 → 247,500 → 250,000。
  const parents = [{ share: 0.5, expectedMonthlyYen: 100_000 }, { share: 0.5, expectedMonthlyYen: 50_000 }];
  const born = noahValuation({ monthlyNetYen: [], topBuyerShare: 0 }, parents);
  assert.equal(born.basis, 'pedigree');
  assert.equal(born.trust, 0);
  assert.equal(born.pedigreeMonthlyYen, 75_000);
  assert.equal(born.expectedMonthlyYen, 18_750);
  near(born.years, 1.1, 1e-12);
  assert.deepEqual([born.lowYen, born.midYen, born.highYen], [110_000, 250_000, 430_000]);
  assert.ok(born.midYen < steady.midYen / 10, '実績の無い子は、親より 1 けた小さい');

  // (c) 3 か月、毎月 6 万円、親なし → 信じる重さ √(3/12) = 50 % → 月 3 万円。年数 1.1 +（2.3 − 1.1）× 0.5 = 1.7 → 612,000 → 610,000。
  const young = noahValuation({ monthlyNetYen: [60_000, 60_000, 60_000], topBuyerShare: 0 });
  assert.equal(young.trust, 0.5);
  assert.equal(young.expectedMonthlyYen, 30_000);
  near(young.years, 1.7, 1e-12);
  assert.equal(young.midYen, 610_000);
  // (j) 同じ 3 か月に、親の見込みを足す → 30,000 + 0.5 × 0.25 × 75,000 = 39,375 → 803,250 → 800,000。
  const mixed = noahValuation({ monthlyNetYen: [60_000, 60_000, 60_000], topBuyerShare: 0 }, parents);
  assert.equal(mixed.basis, 'mixed');
  assert.equal(mixed.expectedMonthlyYen, 39_375);
  assert.equal(mixed.midYen, 800_000);
  assert.equal(mixed.notes.length, 5);

  // (d)(e) 記録も親も無い・赤字 → 評価額を出さない。
  const none = noahValuation({ monthlyNetYen: [], topBuyerShare: 0 });
  assert.deepEqual([none.ok, none.basis, none.midYen], [false, 'none', 0]);
  assert.ok(none.reason.includes('試算できません'));
  const loss = noahValuation({ monthlyNetYen: [-1000, -2000], topBuyerShare: 0 });
  assert.deepEqual([loss.ok, loss.midYen], [false, 0]);
  assert.ok(loss.reason.includes('入金が費用を上回っていない'));

  // (f) 月ごとのゆれが大きい（0 円と 20 万円をくり返す。平均は同じ 10 万円）→ 年数は半分の 1.15。
  const swing = noahValuation({ monthlyNetYen: Array.from({ length: 12 }, (_, i) => (i % 2 ? 200_000 : 0)), topBuyerShare: 0 });
  near(swing.years, 1.15, 1e-9);
  assert.equal(swing.midYen, 1_400_000);
  assert.ok(swing.highYen - swing.lowYen > steady.highYen - steady.lowYen, 'ゆれが大きいと、幅も広い');
  // (g) 直近 3 か月が半分に下がった（10 万円 × 9、5 万円 × 3）→ 年数 2.3 × 0.8708 × 0.75 = 1.502。
  const falling = noahValuation({ monthlyNetYen: [...Array(9).fill(100_000), ...Array(3).fill(50_000)], topBuyerShare: 0 });
  near(falling.years, 1.5021, 0.0005);
  assert.equal(falling.midYen, 1_600_000);
  // (h) 24 か月、ゆれなし、買い手の偏りなし → 上乗せ 0.3 年 → 2.6 年 → 3,120,000 → 3,100,000。
  const long = noahValuation({ monthlyNetYen: Array(24).fill(100_000), topBuyerShare: 0 });
  near(long.years, 2.6, 1e-9);
  assert.equal(long.midYen, 3_100_000);
  // 買い手の偏りが 20 % あると、2.3 × 0.9 + 0.3 = 2.37 年。
  near(noahValuation({ monthlyNetYen: Array(24).fill(100_000), topBuyerShare: 0.2 }).years, 2.37, 1e-9);
  // (i) 買い手が 1 人だけ → 年数は半分。
  const oneBuyer = noahValuation({ monthlyNetYen: Array(12).fill(100_000), topBuyerShare: 1 });
  near(oneBuyer.years, 1.15, 1e-9);
  // (k) 買い手の内訳の記録が無い（null）→ 買い手が 1 人の場合として数える。年数 2.3 × 0.5 = 1.15 → 100,000 × 12 × 1.15 = 1,380,000 → 1,400,000。
  const unknownBuyer = noahValuation({ monthlyNetYen: Array(12).fill(100_000), topBuyerShare: null });
  near(unknownBuyer.years, 1.15, 1e-9);
  assert.equal(unknownBuyer.midYen, 1_400_000);
  assert.ok(unknownBuyer.notes.some((note) => note.includes('一番大きい買い手 記録なし（1 人として数える）')));
  assert.ok(steady.notes.some((note) => note.includes('一番大きい買い手 0 %')));
  // 年数は、いつも 1.1〜2.6 の間。
  for (const sample of [steady, born, young, mixed, swing, falling, long, oneBuyer, unknownBuyer]) assert.ok(sample.years >= NOAH_WORTH_RULES.value.minYears - 1e-9 && sample.years <= NOAH_WORTH_RULES.value.maxYears + 1e-9 && sample.lowYen <= sample.midYen && sample.midYen <= sample.highYen);
});

void test('まとめ: 記録に誤りがあれば、何も数えない。同じ記録からは、同じ答え', () => {
  const good = record({ runs: 30, accepted: 27, minutes: 270, costYen: 2700, ownerMinutes: 54, users: 12, returning: 9, monthlyNetYen: Array(12).fill(100_000), topBuyerShare: 0 });
  const context = { steps: [{ sure: 0.95, minutes: 4, costYen: 40 }, { sure: 0.98, minutes: 3, costYen: 30, ownerMinutes: 1 }], parents: [{ share: 0.5, medal: 2, expectedMonthlyYen: 80_000 }, { share: 0.5, medal: 1, expectedMonthlyYen: 20_000 }], rarityTop: 0.03 };
  const worth = noahWorth(good, context);
  assert.deepEqual(worth.problems, []);
  assert.equal(worth.level, 3);
  assert.equal(worth.nextLevelAt, 64);
  assert.equal(worth.stats.length, 6);
  assert.equal(worth.total, Math.round(worth.stats.reduce((sum, stat) => sum + stat.score, 0)));
  assert.ok(worth.total > 0 && worth.total <= 600);
  assert.deepEqual(worth.gear, { item: true, medal: 3, rank: 0, scarf: 2, aura: 2, frame: 2 });
  assert.equal(worth.valuation.midYen, 2_800_000);
  assert.deepEqual(noahWorth(good, context), worth);
  // 誤りのある記録（合格が、動いた回数より多い）。
  const bad = noahWorth(record({ runs: 3, accepted: 10, monthlyNetYen: Array(12).fill(100_000) }));
  assert.equal(bad.problems.length, 1);
  assert.equal(bad.level, 1);
  assert.equal(bad.total, 0);
  assert.equal(bad.valuation.ok, false);
  assert.deepEqual(noahRecordProblems(NOAH_RECORD_EMPTY), []);
  assert.equal(noahRecordProblems(record({ users: 1, returning: 2 })).length, 1);
  assert.equal(noahRecordProblems(record({ ratingCount: 2, ratingSum: 11 })).length, 1);
  assert.equal(noahRecordProblems(record({ topBuyerShare: 1.5 })).length, 1);
  assert.equal(noahRecordProblems(record({ minutes: -1 })).length, 1);
  assert.deepEqual(noahRecordProblems(record({ minutes: null, costYen: null, ownerMinutes: null, topBuyerShare: null })), []);
  assert.equal(noahRecordProblems(record({ paperDailyReturns: [-1] })).length, 1);
});

// ---------------------------------------------------------------------------
// 第 2 版（noah-worth/2。設計は docs/noah/agent-market.md の 3 章）。上の検査（第 1 版の数）は、1 行も変えていない。
// ---------------------------------------------------------------------------

void test('評価額（第 2 版）: 長く続いた記録は、年数の上限が伸びる。24 か月で 2.6 年、36 か月で 3.2 年、62 か月から 4.5 年', () => {
  const flat = (months, share = 0) => noahValuation({ monthlyNetYen: Array(months).fill(100_000), topBuyerShare: share });
  // 36 か月: 上乗せ 0.3 + 0.05 × 12 = 0.9 年 → 2.3 + 0.9 = 3.2 年 → 100,000 × 12 × 3.2 = 3,840,000 → 3,800,000。
  const three = flat(36);
  near(three.years, 3.2, 1e-9);
  assert.equal(three.tenureMonths, 36);
  assert.equal(three.midYen, 3_800_000);
  assert.ok(three.notes.some((note) => note.includes('今の半分以上を 36 か月続けた記録の上乗せ +0.9 年')));
  // 48 か月 → 3.8 年。60 か月 → 4.4 年。62 か月 → 4.5 年（一番上）。120 か月でも 4.5 年。
  near(flat(48).years, 3.8, 1e-9);
  near(flat(60).years, 4.4, 1e-9);
  near(flat(62).years, 4.5, 1e-9);
  near(flat(120).years, 4.5, 1e-9);
  assert.equal(flat(62).midYen, 5_400_000);
  // 買い手の偏りが 20 % あると、36 か月で 2.3 × 0.9 + 0.9 = 2.97 年。偏りが 30 % を超えると、上乗せは無い（2.3 × 0.8 = 1.84 年）。
  near(flat(36, 0.2).years, 2.97, 1e-9);
  near(flat(36, 0.4).years, 1.84, 1e-9);
  // 記録は 36 か月でも、今の半分以上を稼いだのが直近 24 か月だけなら、続いた月数は 24（最初の 12 か月は月 3 万円）→ 2.6 年。
  const grown = noahValuation({ monthlyNetYen: [...Array(12).fill(30_000), ...Array(24).fill(100_000)], topBuyerShare: 0 });
  assert.equal(grown.tenureMonths, 24);
  near(grown.years, 2.6, 1e-9);
  // 続いた月数が 23 か月なら、上乗せは無い（2.3 年）。
  const short = noahValuation({ monthlyNetYen: [...Array(13).fill(30_000), ...Array(23).fill(100_000)], topBuyerShare: 0 });
  assert.equal(short.tenureMonths, 23);
  near(short.years, 2.3, 1e-9);
  // 年数は、いつも 1.1〜4.5 の間。
  for (const sample of [three, flat(48), flat(62), flat(120), grown, short]) assert.ok(sample.years >= NOAH_WORTH_RULES.value.minYears - 1e-9 && sample.years <= NOAH_WORTH_RULES.value.long.maxYears + 1e-9);
});

void test('評価額（第 2 版）: 直近 3 か月の急な伸びは、その前の月の 2 倍までしか数えない', () => {
  // 10 万円 × 9 か月の後に、30 万円 × 3 か月。その前の平均は 10 万円なので、直近 3 か月は 20 万円として数える。
  // 月の平均 =（900,000 + 600,000）÷ 12 = 125,000。数えなかった分は、月 100,000 円。
  const spike = noahValuation({ monthlyNetYen: [...Array(9).fill(100_000), ...Array(3).fill(300_000)], topBuyerShare: 0 });
  assert.equal(spike.ownMonthlyYen, 125_000);
  assert.equal(spike.spikeCutMonthlyYen, 100_000);
  // ゆれ = √((9 × 25,000² + 3 × 75,000²) ÷ 11) = 45,227 → 36.18 % → 年数 2.3 ×（1 − 0.1809）= 1.884 → 125,000 × 12 × 1.884 = 2,825,900 → 2,800,000。
  near(spike.years, 1.8839, 0.0005);
  assert.equal(spike.midYen, 2_800_000);
  assert.ok(spike.notes.some((note) => note.includes('急な伸び') && note.includes('¥100,000')));
  assert.equal(spike.notes.length, 5);
  // ちょうど 2 倍は、抑えない。
  const double = noahValuation({ monthlyNetYen: [...Array(9).fill(100_000), ...Array(3).fill(200_000)], topBuyerShare: 0 });
  assert.equal(double.spikeCutMonthlyYen, 0);
  assert.equal(double.ownMonthlyYen, 125_000);
  // 記録が 5 か月の間は、あてない（比べる月が足りない）。
  const few = noahValuation({ monthlyNetYen: [10_000, 10_000, 90_000, 90_000, 90_000], topBuyerShare: 0 });
  assert.equal(few.spikeCutMonthlyYen, 0);
  // その前の月が 0 円の時は、倍を出せないので、あてない（ゆれと、信じる重さが、割り引く）。
  const fromZero = noahValuation({ monthlyNetYen: [...Array(9).fill(0), ...Array(3).fill(100_000)], topBuyerShare: 0 });
  assert.equal(fromZero.spikeCutMonthlyYen, 0);
  near(fromZero.years, 1.15, 1e-9);
});

void test('評価額（第 2 版）: 持ち主の手間は、記録がある時だけ引く。関係者の入金は、根拠の文に出す', () => {
  // 月 600 分（10 時間）× 1,500 円 = 15,000 円 → 月 85,000 円 → 85,000 × 12 × 2.3 = 2,346,000 → 2,300,000。
  const labor = noahValuation({ monthlyNetYen: Array(12).fill(100_000), topBuyerShare: 0, ownerMinutesPerMonth: 600 });
  assert.equal(labor.laborMonthlyYen, 15_000);
  assert.equal(labor.ownMonthlyYen, 85_000);
  assert.equal(labor.expectedMonthlyYen, 85_000);
  assert.equal(labor.midYen, 2_300_000);
  assert.ok(labor.notes.some((note) => note.includes('持ち主の手間') && note.includes('¥15,000')));
  // 記録が無い（null・省く）時は、引かない。文にも出さない。
  for (const none of [noahValuation({ monthlyNetYen: Array(12).fill(100_000), topBuyerShare: 0, ownerMinutesPerMonth: null }), noahValuation({ monthlyNetYen: Array(12).fill(100_000), topBuyerShare: 0 })]) {
    assert.equal(none.laborMonthlyYen, 0);
    assert.equal(none.midYen, 2_800_000);
    assert.equal(none.notes.length, 4);
  }
  // 手間の方が大きい時は、評価額を出さない。
  const tooMuch = noahValuation({ monthlyNetYen: Array(12).fill(10_000), topBuyerShare: 0, ownerMinutesPerMonth: 600 });
  assert.equal(tooMuch.ok, false);
  // 関係者の入金は、渡す前に外してある。外した額を、根拠の文に出す。
  const related = noahValuation({ monthlyNetYen: Array(12).fill(100_000), topBuyerShare: 0, excludedRelatedYen: 240_000 });
  assert.equal(related.midYen, 2_800_000);
  assert.ok(related.notes.some((note) => note.includes('関係者からの入金') && note.includes('¥240,000')));
});

void test('売買の計算: 売り手の手取り・買い手の利回り・元を取る月数', () => {
  // 300 万円で売る。手数料 16 % = 48 万円を、売り手が払う。月の純収入は 10 万円。
  const seller = noahDeal({ priceYen: 3_000_000, feeYen: 480_000, payer: 'seller', monthlyNetYen: 100_000 });
  assert.deepEqual(seller, { buyerPaysYen: 3_000_000, sellerGetsYen: 2_520_000, sellerMonths: 25.2, paybackMonths: 30, grossYield: 0.4, netYield: 0.4, years: 2.5 });
  // 同じ売買で、手数料 3 % = 9 万円を、買い手が払う（2026-12-06 の決まり）。
  const buyer = noahDeal({ priceYen: 3_000_000, feeYen: 90_000, payer: 'buyer', monthlyNetYen: 100_000, monthlyGrossYen: 120_000 });
  assert.equal(buyer.buyerPaysYen, 3_090_000);
  assert.equal(buyer.sellerGetsYen, 3_000_000);
  assert.equal(buyer.sellerMonths, 30);
  near(buyer.paybackMonths, 30.9, 1e-9);
  near(buyer.grossYield, 1_440_000 / 3_090_000, 1e-12);
  near(buyer.netYield, 1_200_000 / 3_090_000, 1e-12);
  // 月の純収入が無い時は、月数と利回りを出さない（0 とも書かない）。
  const none = noahDeal({ priceYen: 3_000_000, feeYen: 480_000, payer: 'seller', monthlyNetYen: 0 });
  assert.deepEqual([none.sellerMonths, none.paybackMonths, none.grossYield, none.netYield, none.years], [null, null, null, null, null]);
});

void test('第 1 版の決まりを渡すと、第 1 版と同じ答えになる（検算で、2 つの版を比べるため）', () => {
  const V1 = { ...NOAH_WORTH_RULES, value: { ...NOAH_WORTH_RULES.value, spike: { minMonths: Infinity, window: 9, cap: 2 }, long: { perMonth: 0, maxYears: NOAH_WORTH_RULES.value.maxYears, floor: -Infinity } } };
  // 36 か月、毎月 10 万円: 第 1 版は 2.6 年（上限）。第 2 版は 3.2 年。
  const flat = { monthlyNetYen: Array(36).fill(100_000), topBuyerShare: 0 };
  near(noahValuation(flat, [], V1).years, 2.6, 1e-9);
  near(noahValuation(flat).years, 3.2, 1e-9);
  // 急な伸び: 第 1 版は抑えない（月の平均 150,000 円）。
  const spike = { monthlyNetYen: [...Array(9).fill(100_000), ...Array(3).fill(300_000)], topBuyerShare: 0 };
  assert.equal(noahValuation(spike, [], V1).ownMonthlyYen, 150_000);
  assert.equal(noahValuation(spike, [], V1).spikeCutMonthlyYen, 0);
  // 30 か月のうち、8 か月前の 1 か月だけ 45,000 円（今の水準の半分より下）。第 1 版は、記録の月数だけを見るので、上乗せ 0.3 年が付く。
  // 直近 12 か月: 平均 95,416.67、ゆれ 15,877.13 → 16.64 % → 2.3 ×（1 − 0.0832）+ 0.3 = 2.4086 年。第 2 版は、続いた月数が 7 か月なので、上乗せなし（2.1086 年）。
  const dip = { monthlyNetYen: [...Array(22).fill(100_000), 45_000, ...Array(7).fill(100_000)], topBuyerShare: 0 };
  near(noahValuation(dip, [], V1).years, 2.4086, 0.0005);
  assert.equal(noahValuation(dip).tenureMonths, 7);
  near(noahValuation(dip).years, 2.1086, 0.0005);
  // 第 1 版の例（12 か月・24 か月）は、どちらの決まりでも同じ。
  for (const months of [12, 24]) assert.equal(noahValuation({ monthlyNetYen: Array(months).fill(100_000), topBuyerShare: 0 }, [], V1).midYen, noahValuation({ monthlyNetYen: Array(months).fill(100_000), topBuyerShare: 0 }).midYen);
});
