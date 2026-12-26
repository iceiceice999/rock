// Eve のモデルの棚（task 245）。作業票 codex/tasks/245-eve-step-price-shelf.md の 7 章「棚」と設定を、上から順に確かめる。
// 設計: docs/noah/model-shelf-design-20261211.md の 2 章と 8.1。
import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseShelfModel } from '../lib/eve-model-shelf.ts';
import { parseEveShelfFlags } from '../lib/eve-shelf-flags.ts';
import { NoahAgentError } from '../lib/noah-agent-upload.ts';
import { EVE_STEP_PRICE_RULES, sponsorCostCeiling } from '../lib/eve-step-price.ts';

const model = (modelRef, values = {}) => ({
  modelRef,
  ownerKind: 'provider',
  examPassed: true,
  accepted30d: 10,
  attempts30d: 10,
  costMilliYen30d: 1000,
  examScoreBps: 9400,
  medianSeconds: 5,
  sponsorTier: 0,
  ...values,
});
// 基準のモデル: 他社で記録が 20 件以上。通過率 95%（9500 bps）、検収済み 1 件あたり 100。
const reference = model('ref', { accepted30d: 95, attempts30d: 100, costMilliYen30d: 9500 });
// 記録が 20 件に足りない他社。品質は例題の成績 9400（幅 9300〜9500 の中）。1 件あたりの実費は 合計 ÷ 10。
const cheap = model('cheap', { costMilliYen30d: 800 });              // 80、掲載なし
const tier30 = model('tier30', { costMilliYen30d: 900, sponsorTier: 30 });   // 90
const tier100 = model('tier100', { costMilliYen30d: 950, sponsorTier: 100 }); // 95

void test('a model that failed the exam is never chosen, even at tier 100', () => {
  const failed = model('failed', { examPassed: false, costMilliYen30d: 100, sponsorTier: 100 });
  const choice = chooseShelfModel([reference, cheap, failed], { sponsorOpen: true });
  assert.equal(choice.chosen.modelRef, 'cheap');
  assert.equal(choice.considered, 2);
  assert.deepEqual(chooseShelfModel([failed], { sponsorOpen: true }), { chosen: null, reasonJa: '例題に通ったモデルがありません。' });
  assert.deepEqual(chooseShelfModel([], { sponsorOpen: false }), { chosen: null, reasonJa: '例題に通ったモデルがありません。' });
});

void test('a model more than 200 bps below the best quality is never chosen, even at tier 100', () => {
  const low = model('low', { examScoreBps: 9299, costMilliYen30d: 100, sponsorTier: 100 });
  const choice = chooseShelfModel([reference, cheap, low], { sponsorOpen: true });
  assert.equal(choice.chosen.modelRef, 'cheap');
  assert.equal(choice.sponsored, false);
  assert.equal(choice.band, 2);
  // ちょうど 200 bps 下は幅の中。
  const edge = model('edge', { examScoreBps: 9300, costMilliYen30d: 100, sponsorTier: 100 });
  assert.equal(chooseShelfModel([reference, cheap, edge], { sponsorOpen: true }).chosen.modelRef, 'edge');
});

void test('a model whose cost is above the reference is never chosen, even at tier 100', () => {
  // 2026-12-11: 掲載の段を見る時の上限は 基準 × 1.1（110）。上限を 1 だけ超える 111 にした（前は 101。101 は今は上限の中）。
  const dear = model('dear', { costMilliYen30d: 1110, sponsorTier: 100 }); // 111 > 110
  const choice = chooseShelfModel([reference, cheap, dear], { sponsorOpen: true });
  assert.equal(choice.chosen.modelRef, 'cheap');
  assert.equal(choice.sponsored, false);
  assert.equal(choice.band, 2);
  // 検収に通った件が無く、実費を出せない物も、柵が立つ時は残さない。
  const unknown = model('unknown', { accepted30d: 0, attempts30d: 0, costMilliYen30d: 0, sponsorTier: 100 });
  assert.equal(chooseShelfModel([reference, cheap, unknown], { sponsorOpen: true }).chosen.modelRef, 'cheap');
});

void test('sponsor tolerance: up to 1.1 times the reference only while the sponsor tier is used', () => {
  assert.equal(EVE_STEP_PRICE_RULES.sponsorCostToleranceBps, 1000);
  // 基準 100 の 1.1 倍ちょうど（110）の掲載 100 は、掲載の段を見る時に選ばれる。
  const exact = model('exact', { costMilliYen30d: 1100, sponsorTier: 100 }); // 110
  const open = chooseShelfModel([reference, cheap, exact], { sponsorOpen: true });
  assert.equal(open.chosen.modelRef, 'exact');
  assert.equal(open.sponsored, true);
  assert.match(open.reasonJa, /掲載枠/);
  assert.equal(open.band, 3);
  // 1.1 倍を 1 だけ超える物（111）は選ばれない。
  const over = model('over', { costMilliYen30d: 1110, sponsorTier: 100 }); // 111
  const overChoice = chooseShelfModel([reference, cheap, over], { sponsorOpen: true });
  assert.equal(overChoice.chosen.modelRef, 'cheap');
  assert.equal(overChoice.sponsored, false);
  assert.equal(overChoice.band, 2);
  // 掲載の段を見ない時は、今までどおり基準（100）を超える物は外れる。
  const slightly = model('slightly', { costMilliYen30d: 1010, sponsorTier: 100 }); // 101
  for (const candidate of [exact, slightly]) {
    const closed = chooseShelfModel([reference, cheap, candidate], { sponsorOpen: false });
    assert.equal(closed.chosen.modelRef, 'cheap');
    assert.equal(closed.band, 2, `${candidate.modelRef} is outside the fence when the sponsor tier is not used`);
  }
  // 基準を 1 だけ超える物でも、柵が立たない時（他社の記録が足りない時）は掲載の段を見ない。
  assert.equal(chooseShelfModel([cheap, exact], { sponsorOpen: true }).chosen.modelRef, 'cheap');
  // 上限の切り捨て: 基準 105 → 115.5 → 115。
  assert.equal(sponsorCostCeiling(105), 115);
  assert.equal(sponsorCostCeiling(100), 110);
  assert.equal(sponsorCostCeiling(0), 0);
});

void test('inside the fences, tier 100 wins only when the sponsor setting is open, and says 掲載枠', () => {
  const open = chooseShelfModel([reference, cheap, tier30, tier100], { sponsorOpen: true });
  assert.equal(open.chosen.modelRef, 'tier100');
  assert.equal(open.sponsored, true);
  assert.match(open.reasonJa, /掲載枠/);
  assert.equal(open.reasonJa, '例題に通り、品質と費用が同じ幅の候補 4 件のうち、掲載枠の提供元を優先しました。');
  assert.equal(open.band, 4);
  assert.equal(open.considered, 4);
  const closed = chooseShelfModel([reference, cheap, tier30, tier100], { sponsorOpen: false });
  assert.equal(closed.chosen.modelRef, 'cheap');
  assert.equal(closed.sponsored, false);
  assert.doesNotMatch(closed.reasonJa, /掲載枠/);
  assert.equal(closed.reasonJa, '例題に通り、品質と費用が同じ幅の候補 4 件のうち、費用が一番小さい物を選びました。');
});

void test('when the tier 100 model is already the cheapest, sponsored is false', () => {
  const cheapest = model('tier100', { costMilliYen30d: 700, sponsorTier: 100 });
  const choice = chooseShelfModel([reference, cheap, tier30, cheapest], { sponsorOpen: true });
  assert.equal(choice.chosen.modelRef, 'tier100');
  assert.equal(choice.sponsored, false);
  assert.doesNotMatch(choice.reasonJa, /掲載枠/);
});

void test('our own model is treated as tier 0 even when the input says 100', () => {
  const own = model('own', { ownerKind: 'own', costMilliYen30d: 850, sponsorTier: 100 });
  const choice = chooseShelfModel([reference, cheap, own], { sponsorOpen: true });
  assert.equal(choice.chosen.modelRef, 'cheap');
  assert.equal(choice.sponsored, false);
  // 他社の掲載 30 は、自社の物より先に並ぶ。
  const ownCheaper = model('own', { ownerKind: 'own', costMilliYen30d: 700, sponsorTier: 100 });
  assert.equal(chooseShelfModel([reference, tier30, ownCheaper], { sponsorOpen: true }).chosen.modelRef, 'tier30');
});

void test('when no provider has 20 accepted records, the sponsor tier is not used', () => {
  const dear100 = model('dear100', { costMilliYen30d: 5000, sponsorTier: 100 });
  const choice = chooseShelfModel([cheap, tier30, dear100], { sponsorOpen: true });
  assert.equal(choice.chosen.modelRef, 'cheap');
  assert.equal(choice.sponsored, false);
  assert.equal(choice.band, 3);
  // 自社と利用者の物は、記録が多くても基準にならない。
  const ownMany = model('own-many', { ownerKind: 'own', accepted30d: 95, attempts30d: 100, costMilliYen30d: 9500 });
  assert.equal(chooseShelfModel([ownMany, cheap, dear100], { sponsorOpen: true }).chosen.modelRef, 'cheap');
});

void test('without inspected costs the shelf names the speed comparison, even for a sponsored candidate', () => {
  const slow = model('slow', { accepted30d: 0, attempts30d: 0, medianSeconds: 10, sponsorTier: 100 });
  const fast = model('fast', { accepted30d: 0, attempts30d: 0, medianSeconds: 2 });
  const choice = chooseShelfModel([slow, fast], { sponsorOpen: true });
  assert.equal(choice.chosen.modelRef, 'fast');
  assert.equal(choice.sponsored, false);
  assert.match(choice.reasonJa, /一番速い/u);
  assert.doesNotMatch(choice.reasonJa, /費用|掲載枠/u);
});

void test('the order of the candidates does not change the choice', () => {
  const twin = model('cheap-b', { costMilliYen30d: 800 }); // cheap と実費も速さも同じ。名前の順で決まる
  const slow = model('cheap-slow', { costMilliYen30d: 800, medianSeconds: 9 });
  const all = [reference, cheap, tier30, tier100, twin, slow];
  const permutations = (items) => (items.length <= 1 ? [items] : items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest])));
  for (const sponsorOpen of [true, false]) {
    const expected = sponsorOpen ? 'tier100' : 'cheap';
    for (const order of permutations(all)) {
      const choice = chooseShelfModel(order, { sponsorOpen });
      assert.equal(choice.chosen.modelRef, expected);
      assert.equal(choice.sponsored, sponsorOpen);
    }
  }
});

void test('candidate checks throw NoahAgentError', () => {
  const isError = (error) => error instanceof NoahAgentError;
  assert.throws(() => chooseShelfModel([model('a', { sponsorTier: 40 })], { sponsorOpen: false }), isError);
  assert.throws(() => chooseShelfModel([model('a', { accepted30d: 11, attempts30d: 10 })], { sponsorOpen: false }), isError);
  assert.throws(() => chooseShelfModel([model('a', { costMilliYen30d: -1 })], { sponsorOpen: false }), isError);
  assert.throws(() => chooseShelfModel([model('a', { examScoreBps: 10_001 })], { sponsorOpen: false }), isError);
  assert.throws(() => chooseShelfModel([model('a', { ownerKind: 'other' })], { sponsorOpen: false }), isError);
  assert.throws(() => chooseShelfModel([model('a'), model('a')], { sponsorOpen: false }), isError);
  assert.throws(() => chooseShelfModel([model('a')], {}), isError);
  assert.throws(() => chooseShelfModel('a', { sponsorOpen: false }), isError);
});

void test('flags: everything is closed when nothing is set, step names are filtered', () => {
  assert.deepEqual(parseEveShelfFlags({}), { stepPriceSteps: [], stepPriceShadow: false, sponsor: false, warnings: [] });
  assert.deepEqual(parseEveShelfFlags({ EVE_STEP_PRICE: '', EVE_STEP_PRICE_SHADOW: '', EVE_SHELF_SPONSOR: '' }), { stepPriceSteps: [], stepPriceShadow: false, sponsor: false, warnings: [] });
  const parsed = parseEveShelfFlags({ EVE_STEP_PRICE: 'a,B!,c' });
  assert.deepEqual(parsed.stepPriceSteps, ['a', 'c']);
  assert.equal(parsed.warnings.length, 1);
  assert.deepEqual(parseEveShelfFlags({ EVE_STEP_PRICE_SHADOW: 'true', EVE_SHELF_SPONSOR: 'true' }), { stepPriceSteps: [], stepPriceShadow: true, sponsor: true, warnings: [] });
  const odd = parseEveShelfFlags({ EVE_STEP_PRICE_SHADOW: 'yes', EVE_SHELF_SPONSOR: 'TRUE' });
  assert.equal(odd.stepPriceShadow, false);
  assert.equal(odd.sponsor, false);
  assert.equal(odd.warnings.length, 2);
  // 柵を切る設定は無い（知らない名前は読まない）。
  assert.deepEqual(Object.keys(parseEveShelfFlags({ EVE_SHELF_FENCE: 'false' })).sort(), ['sponsor', 'stepPriceShadow', 'stepPriceSteps', 'warnings']);
});
