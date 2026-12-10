// Eve のモデルの棚の影の計算（task 247）。作業票 codex/tasks/247-eve-shelf-wiring.md の 10 章 H1〜H6。
// 設計: docs/noah/model-shelf-wiring-20261211.md の 5 章。
import test from 'node:test';
import assert from 'node:assert/strict';
import { EVE_SHELF_MICRO_USD_PER_NEURON, shelfCostMilliYen, eveShelfShadow, shelfJobSample, summarizeShelfShadow } from '../lib/eve-shelf-shadow.ts';
import { readShelfLedger } from '../lib/eve-shelf-ledger.ts';

const M20 = '@cf/openai/gpt-oss-20b', M120 = '@cf/openai/gpt-oss-120b';
const row = (values = {}) => ({ stepRef: 'extract', modelRef: M20, place: 'cloud', ownerKind: 'provider', providerRef: 'cloudflare-workers-ai', exam: null, accepted30d: 0, attempts30d: 0, costMilliYen30d: 0, medianMs30d: 0, ...values });
const ledger = (values = {}) => readShelfLedger({
  schema: 'eve-shelf-ledger/1', month: '2026-12', markupBps: 3000, yenPerUsd: 157,
  steps: [{ stepRef: 'extract', nameJa: '抽出', examSet: 'extract-v1', examSetSha256: 'a'.repeat(64) }],
  rows: [row()], sponsors: [], prices: [], ...values,
});
const usage = (inputTokens, neurons = 1000) => ({ inputTokens, outputTokens: 100, neurons });

void test('H1: one neuron is 11 micro-dollars; cost rounds up', () => {
  assert.equal(EVE_SHELF_MICRO_USD_PER_NEURON, 11);
  assert.equal(shelfCostMilliYen(1000, 157), 1727);
  assert.equal(shelfCostMilliYen(1, 157), 2);
  assert.equal(shelfCostMilliYen(0, 157), 0);
  assert.equal(shelfCostMilliYen(10_000_000, 157), 17_270_000);
});

void test('H2: no ledger, no usage, or an unknown step gives null', () => {
  assert.equal(eveShelfShadow({ ledger: null, stepRef: 'extract', modelRef: M20, usage: usage(1500) }), null);
  assert.equal(eveShelfShadow({ ledger: ledger(), stepRef: 'extract', modelRef: M20, usage: null }), null);
  assert.equal(eveShelfShadow({ ledger: ledger(), stepRef: 'plan', modelRef: M20, usage: usage(1500) }), null);
});

void test('H3: without a price row, the quote has no step price and charges cost x 1.3 rounded up', () => {
  const shadow = eveShelfShadow({ ledger: ledger(), stepRef: 'extract', modelRef: M20, usage: usage(1500) });
  assert.deepEqual(shadow, {
    schema: 'eve-shelf-shadow/1', month: '2026-12', stepRef: 'extract', modelRef: M20, costMilliYen: 1727,
    quote: { schema: 'eve-step-price-shadow/1', bucket: 'S', charged: Math.ceil(1727 * 1.3), stepPrice: null, reason: 'too-few-samples' },
  });
  assert.equal(shadow.quote.charged, 2246);
});

void test('H4: a price row fills the step price only for its bucket; too large inputs never get one', () => {
  const priced = ledger({ prices: [{ stepRef: 'extract', bucket: 'S', baselineModelRef: M20, baselineMilliYen: 1200, accepted: 25, attempts: 30, priceMilliYen: 1600 }] });
  const s = eveShelfShadow({ ledger: priced, stepRef: 'extract', modelRef: M20, usage: usage(1500) });
  assert.deepEqual([s.quote.bucket, s.quote.stepPrice, s.quote.reason], ['S', 1600, null]);
  const m = eveShelfShadow({ ledger: priced, stepRef: 'extract', modelRef: M20, usage: usage(5000) });
  assert.deepEqual([m.quote.bucket, m.quote.stepPrice, m.quote.reason], ['M', null, 'too-few-samples']);
  const large = eveShelfShadow({ ledger: priced, stepRef: 'extract', modelRef: M20, usage: usage(40000) });
  assert.deepEqual([large.quote.bucket, large.quote.stepPrice, large.quote.reason], [null, null, 'too-large']);
});

const shadowOf = (values = {}) => ({ ...eveShelfShadow({ ledger: ledger(), stepRef: 'extract', modelRef: M20, usage: usage(1500) }), ...values });
const work = (state, cloud = { stepPriceShadow: shadowOf() }, extra = {}) => ({ id: 'w', noahRemote: { state, startedAt: Date.UTC(2026, 11, 10, 15, 0, 0), completedAt: Date.UTC(2026, 11, 10, 15, 0, 4), cloud: { projectId: 'p', profile: 'hermes', version: 'v', ...cloud }, ...extra } });

void test('H5: shelfJobSample reads only finished work with a shadow, and acceptance is always null', () => {
  assert.equal(shelfJobSample(work('returned', {})), null);
  assert.equal(shelfJobSample(work('running')), null);
  assert.equal(shelfJobSample(work('queued')), null);
  assert.equal(shelfJobSample(null), null);
  assert.equal(shelfJobSample({ noahRemote: 'x' }), null);
  assert.equal(shelfJobSample(work('returned', { stepPriceShadow: shadowOf({ costMilliYen: -1 }) })), null);
  assert.equal(shelfJobSample(work('returned', { stepPriceShadow: shadowOf({ quote: { schema: 'x' } }) })), null);
  assert.equal(shelfJobSample(work('returned', undefined, { completedAt: undefined })), null);
  const done = shelfJobSample(work('returned'));
  assert.deepEqual(done, { stepRef: 'extract', modelRef: M20, bucket: 'S', state: 'returned', costMilliYen: 1727, charged: 2246, stepPrice: null, activeMs: 4000, finishedOn: '2026-12-11', accepted: null });
  assert.equal(shelfJobSample(work('failed', undefined, { startedAt: undefined })).activeMs, null);
  assert.equal(shelfJobSample(work('failed')).accepted, null);
});

void test('H6: the summary counts attempts, returns and missing acceptance; order does not depend on input order', () => {
  const s = (values) => ({ stepRef: 'extract', modelRef: M20, bucket: 'S', state: 'returned', costMilliYen: 100, charged: 130, stepPrice: null, activeMs: 1000, finishedOn: '2026-12-10', accepted: null, ...values });
  const samples = [s({}), s({ costMilliYen: 200 }), s({ stepPrice: 1600 }), s({ state: 'failed', costMilliYen: 50 }), s({ modelRef: M120 }), s({ bucket: null }), s({ stepRef: 'classify' }), s({ bucket: 'M' })];
  const { rows, markdown } = summarizeShelfShadow(samples);
  const main = rows.find((r) => r.stepRef === 'extract' && r.bucket === 'S' && r.modelRef === M20);
  assert.deepEqual(main, { stepRef: 'extract', bucket: 'S', modelRef: M20, attempts: 4, returned: 3, accepted: 0, acceptanceUnknown: 4, costMilliYen: 450, costPerReturnedMilliYen: 150, chargedMilliYen: 520, stepPriceMilliYen: 1600, stepPriceMissing: 3 });
  assert.deepEqual(rows.map((r) => [r.stepRef, r.bucket, r.modelRef]), [['classify', 'S', M20], ['extract', 'S', M120], ['extract', 'S', M20], ['extract', 'M', M20], ['extract', null, M20]]);
  assert.ok(markdown.includes('「返った 1 件あたりの実費」は、基準の実費（B）ではありません。検収に通った件数で割った数ではないためです。'));
  assert.ok(markdown.includes('「今の形での額」は、有料の値段で数えた時の額です。無料の枠の中の実際の請求は 0 円です。'));
  const reversed = summarizeShelfShadow([...samples].reverse());
  assert.deepEqual(reversed.rows, rows);
  assert.equal(reversed.markdown, markdown);
});
