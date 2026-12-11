// Eve の工程 1 件の値段（task 245）。作業票 codex/tasks/245-eve-step-price-shelf.md の 7 章「値段」を、上から順に確かめる。
// 設計: docs/noah/model-shelf-design-20261211.md の 1 章。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EVE_STEP_PRICE_RULES,
  ownBreakEvenEscalationBps,
  ownStepPrice,
  stepBaseline,
  stepBucket,
  stepMargin,
  stepPrice,
  stepPriceNextMonth,
  stepShadowQuote,
  sponsoredStepMargin,
} from '../lib/eve-step-price.ts';
import { NoahAgentError } from '../lib/noah-agent-upload.ts';

const rows = (count, costMilliYen, accepted) => Array.from({ length: count }, () => ({ costMilliYen, accepted }));
const isError = (error) => error instanceof NoahAgentError;

void test('rules: the candidate numbers sit in one frozen object', () => {
  assert.equal(Object.isFrozen(EVE_STEP_PRICE_RULES), true);
  assert.equal(EVE_STEP_PRICE_RULES.minAccepted, 20);
  assert.equal(EVE_STEP_PRICE_RULES.windowDays, 30);
  assert.equal(EVE_STEP_PRICE_RULES.ownDiscountBps, 7000);
  assert.equal(EVE_STEP_PRICE_RULES.monthlyChangeBps, 2000);
  assert.equal(EVE_STEP_PRICE_RULES.priceUnitMilliYen, 100);
  assert.deepEqual(EVE_STEP_PRICE_RULES.buckets.map((b) => [b.id, b.maxInputTokens]), [['S', 2000], ['M', 8000], ['L', 32000]]);
});

void test('stepBucket: S up to 2000, M up to 8000, L up to 32000, larger is null', () => {
  assert.deepEqual([0, 2000, 2001, 8000, 8001, 32000, 32001].map(stepBucket), ['S', 'S', 'M', 'M', 'L', 'L', null]);
});

void test('stepBaseline: needs 20 accepted, counts failed attempts in the cost, rounds up', () => {
  assert.equal(stepBaseline([...rows(19, 100, true), ...rows(50, 100, false)]), null);
  // 通った 20 件・落ちた 5 件。合計 2,500 ÷ 20 = 125。落ちた分の実費も入る。
  assert.deepEqual(stepBaseline([...rows(20, 100, true), ...rows(5, 100, false)]), { baselineMilliYen: 125, accepted: 20, attempts: 25 });
  // 2,501 ÷ 20 = 125.05 → 126。
  assert.deepEqual(stepBaseline([...rows(20, 100, true), ...rows(4, 100, false), { costMilliYen: 101, accepted: false }]), { baselineMilliYen: 126, accepted: 20, attempts: 25 });
  assert.equal(stepBaseline([]), null);
});

void test('stepPrice: baseline times (1 + markup), rounded up to the 0.1 yen unit', () => {
  assert.equal(stepPrice(1000, 2000), 1200);
  // 1,001 × 1.2 = 1,201.2 → 1,300。
  assert.equal(stepPrice(1001, 2000), 1300);
  assert.equal(stepPrice(0, 2000), 0);
});

void test('stepPriceNextMonth: stays within ±20% of last month, on the unit', () => {
  assert.equal(stepPriceNextMonth(1000, 2000), 1200);
  assert.equal(stepPriceNextMonth(1000, 100), 800);
  assert.equal(stepPriceNextMonth(null, 2000), 2000);
  assert.equal(stepPriceNextMonth(1000, 1100), 1100);
  // 1,700 × 1.2 = 2,040 → 切り捨てて 2,000。1,700 × 0.8 = 1,360 → 切り上げて 1,400。
  assert.equal(stepPriceNextMonth(1700, 9000), 2000);
  assert.equal(stepPriceNextMonth(1700, 100), 1400);
  assert.throws(() => stepPriceNextMonth(1000, 1201), isError);
  assert.throws(() => stepPriceNextMonth(1050, 1200), isError);
});

void test('ownStepPrice: 70% rounded up to the unit, never above the original', () => {
  assert.equal(ownStepPrice(1000), 700);
  // 1,100 × 0.7 = 770 → 800。
  assert.equal(ownStepPrice(1100), 800);
  for (const price of [0, 100, 200, 300, 1000, 12345, 999_999]) assert.ok(ownStepPrice(price) <= price, `price ${price}`);
  assert.equal(ownStepPrice(100), 100);
});

void test('sponsoredStepMargin: the price stays, the company absorbs the cost above the reference', () => {
  const baseline = 10_000;
  const price = stepPrice(baseline, 2000); // 12,000。利用者の値段は、選ばれた物に関わらず同じ。
  // 基準そのものが選ばれた時は、stepMargin の基準のモデルと同じ 2,000。
  assert.deepEqual(sponsoredStepMargin({ price, baselineMilliYen: baseline, chosenCostMilliYen: baseline }), { margin: 2000, absorbed: 0 });
  assert.equal(stepMargin({ price, baselineMilliYen: baseline, ownCostMilliYen: 0, escalationBps: 0, own: false }), 2000);
  // 1.1 倍ちょうど（11,000）の掲載の物が選ばれると、残る額は 1,000 に減り、差額 1,000 を会社が持つ。
  assert.deepEqual(sponsoredStepMargin({ price, baselineMilliYen: baseline, chosenCostMilliYen: 11_000 }), { margin: 1000, absorbed: 1000 });
  // 基準より安い物なら、会社が持つ額は 0 で、残る額は増える。
  assert.deepEqual(sponsoredStepMargin({ price, baselineMilliYen: baseline, chosenCostMilliYen: 9000 }), { margin: 3000, absorbed: 0 });
  // 上限（11,000）を 1 でも超えたら、柵の外。
  assert.throws(() => sponsoredStepMargin({ price, baselineMilliYen: baseline, chosenCostMilliYen: 11_001 }), isError);
  assert.throws(() => sponsoredStepMargin({ price: -1, baselineMilliYen: baseline, chosenCostMilliYen: 0 }), isError);
  assert.throws(() => sponsoredStepMargin(null), isError);
});

void test('stepMargin and break-even: the design 1.2 example (m = 0.2, d = 0.7, c_own / B = 0.1, r = 30%)', () => {
  const baseline = 10_000;
  const price = stepPrice(baseline, 2000);
  assert.equal(price, 12_000);
  const own = stepMargin({ price, baselineMilliYen: baseline, ownCostMilliYen: 1000, escalationBps: 3000, own: true });
  const reference = stepMargin({ price, baselineMilliYen: baseline, ownCostMilliYen: 1000, escalationBps: 3000, own: false });
  assert.equal(own, 4400); // 0.44B
  assert.equal(reference, 2000); // 0.2B
  assert.equal(ownBreakEvenEscalationBps({ markupBps: 2000, ownCostMilliYen: 1000, baselineMilliYen: baseline }), 5400);
  // 回し直しが 74% を超えると赤字（設計書 1.2）。
  assert.ok(stepMargin({ price, baselineMilliYen: baseline, ownCostMilliYen: 1000, escalationBps: 7500, own: true }) < 0);
  // 自社の実費が値段より大きい時や、上乗せが大きすぎる時は 0。上乗せ 0・自社の実費 0 なら d そのもの（7000）。
  assert.equal(ownBreakEvenEscalationBps({ markupBps: 2000, ownCostMilliYen: 50_000, baselineMilliYen: baseline }), 0);
  assert.equal(ownBreakEvenEscalationBps({ markupBps: 100_000, ownCostMilliYen: 0, baselineMilliYen: baseline }), 0);
  assert.equal(ownBreakEvenEscalationBps({ markupBps: 0, ownCostMilliYen: 0, baselineMilliYen: baseline }), 7000);
});

void test('stepShadowQuote: never changes the charge, gives a reason when no step price', () => {
  const base = { chargedMilliYen: 3456, inputTokens: 1500, modelNamedByUser: false, markupBps: 2000, previousPriceMilliYen: null };
  const enough = [...rows(20, 1000, true), ...rows(5, 1000, false)];
  assert.deepEqual(stepShadowQuote({ ...base, samples: enough }), { schema: 'eve-step-price-shadow/1', bucket: 'S', charged: 3456, stepPrice: 1500, reason: null });
  assert.deepEqual(stepShadowQuote({ ...base, samples: enough, previousPriceMilliYen: 1000 }).stepPrice, 1200);
  assert.deepEqual(stepShadowQuote({ ...base, samples: rows(19, 1000, true) }), { schema: 'eve-step-price-shadow/1', bucket: 'S', charged: 3456, stepPrice: null, reason: 'too-few-samples' });
  assert.deepEqual(stepShadowQuote({ ...base, inputTokens: 32001, samples: enough }), { schema: 'eve-step-price-shadow/1', bucket: null, charged: 3456, stepPrice: null, reason: 'too-large' });
  assert.deepEqual(stepShadowQuote({ ...base, modelNamedByUser: true, samples: enough }), { schema: 'eve-step-price-shadow/1', bucket: 'S', charged: 3456, stepPrice: null, reason: 'model-named-by-user' });
});

void test('input checks: negative, fractional and too-large values throw NoahAgentError', () => {
  for (const bad of [-1, 1.5, 1_000_000_000_001, Number.NaN, '100', null]) {
    assert.throws(() => stepBucket(bad), isError, `stepBucket ${bad}`);
    assert.throws(() => stepPrice(bad, 2000), isError, `stepPrice baseline ${bad}`);
    assert.throws(() => stepPrice(1000, bad), isError, `stepPrice markup ${bad}`);
    assert.throws(() => ownStepPrice(bad), isError, `ownStepPrice ${bad}`);
    assert.throws(() => stepBaseline([{ costMilliYen: bad, accepted: true }]), isError, `stepBaseline ${bad}`);
    assert.throws(() => stepMargin({ price: bad, baselineMilliYen: 1, ownCostMilliYen: 1, escalationBps: 1, own: true }), isError, `stepMargin ${bad}`);
    assert.throws(() => stepShadowQuote({ chargedMilliYen: bad, inputTokens: 1, modelNamedByUser: false, samples: [], markupBps: 0, previousPriceMilliYen: null }), isError, `stepShadowQuote ${bad}`);
  }
  assert.throws(() => stepMargin({ price: 1, baselineMilliYen: 1, ownCostMilliYen: 1, escalationBps: 10_001, own: true }), isError);
  assert.throws(() => stepBaseline([{ costMilliYen: 1, accepted: 'yes' }]), isError);
  assert.throws(() => stepBaseline(rows(100_001, 1, true)), isError);
  assert.throws(() => stepBaseline('rows'), isError);
  assert.throws(() => ownBreakEvenEscalationBps({ markupBps: 2000, ownCostMilliYen: 0, baselineMilliYen: 0 }), isError);
  // 合計が上限を超えても、正しく扱い、答えが上限を超えたら投げる。
  assert.throws(() => stepPrice(1_000_000_000_000, 2000), isError);
});
