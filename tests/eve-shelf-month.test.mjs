// Eve のモデルの棚の月の締め（task 247）。作業票 codex/tasks/247-eve-shelf-wiring.md の 10 章 M1〜M8。
// 設計: docs/noah/model-shelf-wiring-20261211.md の 6 章。
import test from 'node:test';
import assert from 'node:assert/strict';
import { closeShelfMonth } from '../lib/eve-shelf-month.ts';
import { readShelfLedger, shelfDigest } from '../lib/eve-shelf-ledger.ts';
import { stepBaseline, stepPrice } from '../lib/eve-step-price.ts';
import { NoahAgentError } from '../lib/noah-agent-upload.ts';

const OLD = 'a'.repeat(64), NEW = 'b'.repeat(64);
const M20 = '@cf/openai/gpt-oss-20b', M120 = '@cf/openai/gpt-oss-120b';
const row = (values = {}) => ({ stepRef: 'extract', modelRef: M20, place: 'cloud', ownerKind: 'provider', providerRef: 'cloudflare-workers-ai', exam: null, accepted30d: 0, attempts30d: 0, costMilliYen30d: 0, medianMs30d: 0, ...values });
const previous = (values = {}) => readShelfLedger({
  schema: 'eve-shelf-ledger/1', month: '2026-12', markupBps: 3000, yenPerUsd: 157,
  steps: [{ stepRef: 'extract', nameJa: '抽出', examSet: 'extract-v1', examSetSha256: OLD }],
  rows: [row(), row({ modelRef: M120 })], sponsors: [], prices: [],
  ...values,
});
const examSets = [{ id: 'extract-v1', stepRef: 'extract', sha256: NEW }];
const items = (passed) => Array.from({ length: 10 }, (_, i) => ({ id: `d${i < 5 ? 1 : 2}-${(i % 5) + 1}`, passed: i < passed, finish: 'stop', ms: 1000 + i * 100, inputTokens: 10, outputTokens: 5 }));
const record = (values = {}, passed = 10) => {
  const list = items(passed);
  return { schema: 'eve-shelf-exam/1', examSet: 'extract-v1', examSetSha256: NEW, modelRef: M20, place: 'cloud', measuredOn: '2026-12-20', items: list, passed, total: 10, medianMs: 1400, costMilliYen: 12, ...values };
};
const sample = (values = {}) => ({ stepRef: 'extract', modelRef: M20, bucket: 'S', state: 'returned', costMilliYen: 100, charged: 130, stepPrice: null, activeMs: 2000, finishedOn: '2026-12-15', accepted: null, ...values });
const close = (values = {}) => closeShelfMonth({ previous: previous(), toMonth: '2027-01', examSets, records: [], samples: [], ...values });
const r20 = (ledger) => ledger.rows.find((r) => r.modelRef === M20);

void test('M1: the target month must be after the previous month', () => {
  assert.throws(() => close({ toMonth: '2026-12' }), NoahAgentError);
  assert.throws(() => close({ toMonth: '2026-11' }), NoahAgentError);
  assert.throws(() => close({ toMonth: '2027-1' }), NoahAgentError);
  assert.equal(close().month, '2027-01');
  assert.equal(close().steps[0].examSetSha256, NEW);
});

void test('M2: the window is the 30 days before the first day of the target month', () => {
  const samples = ['2026-12-01', '2026-12-02', '2026-12-31', '2027-01-01'].map((finishedOn, i) => sample({ finishedOn, activeMs: 1000 * (i + 1) }));
  const ledger = close({ samples });
  assert.equal(r20(ledger).attempts30d, 2);
  assert.equal(r20(ledger).costMilliYen30d, 200);
  assert.equal(r20(ledger).medianMs30d, 2000);
  assert.equal(ledger.rows.find((r) => r.modelRef === M120).attempts30d, 0);
});

void test('M3: acceptance null counts as an attempt, never as accepted', () => {
  const ledger = close({ samples: [sample(), sample({ accepted: true }), sample({ accepted: false }), sample({ state: 'failed', activeMs: null })] });
  assert.equal(r20(ledger).attempts30d, 4);
  assert.equal(r20(ledger).accepted30d, 1);
  assert.equal(r20(ledger).medianMs30d, 2000);
});

void test('M4: only records with the current hash are copied, newest first', () => {
  const stale = { record: record({ examSetSha256: OLD, measuredOn: '2026-12-25' }), sha256: 'c'.repeat(64) };
  assert.equal(r20(close({ records: [stale] })).exam, null);
  const early = { record: record({ measuredOn: '2026-12-05' }, 9), sha256: 'd'.repeat(64) };
  const late = { record: record({ measuredOn: '2026-12-20' }), sha256: 'e'.repeat(64) };
  const exam = r20(close({ records: [late, stale, early] })).exam;
  assert.equal(exam.measuredOn, '2026-12-20');
  assert.equal(exam.recordSha256, 'e'.repeat(64));
  assert.equal(exam.passed, 10);
  const sameDay = { record: record({ measuredOn: '2026-12-20' }, 9), sha256: 'f'.repeat(64) };
  assert.equal(r20(close({ records: [late, sameDay] })).exam.recordSha256, 'f'.repeat(64));
  // device の行は、30 日の数を前の月のまま持つ。
  const withDevice = previous({ rows: [row(), row({ place: 'device', attempts30d: 3, accepted30d: 1, costMilliYen30d: 9, medianMs30d: 50 })] });
  const device = closeShelfMonth({ previous: withDevice, toMonth: '2027-01', examSets, records: [], samples: [sample()] }).rows.find((r) => r.place === 'device');
  assert.deepEqual([device.attempts30d, device.accepted30d, device.costMilliYen30d, device.medianMs30d], [3, 1, 9, 50]);
});

void test('M5: a price row needs 20 accepted; it matches stepBaseline and stepPrice and stays within 20% of last month', () => {
  const passed = [{ record: record(), sha256: 'e'.repeat(64) }];
  const nineteen = [...Array(19)].map(() => sample({ accepted: true, costMilliYen: 1200 }));
  assert.deepEqual(close({ records: passed, samples: nineteen }).prices, []);
  const samples = [...[...Array(20)].map(() => sample({ accepted: true, costMilliYen: 1200 })), ...[...Array(5)].map(() => sample({ accepted: false, costMilliYen: 1200 }))];
  const ledger = close({ records: passed, samples });
  const baseline = stepBaseline(samples.map((s) => ({ costMilliYen: s.costMilliYen, accepted: s.accepted === true })));
  assert.equal(ledger.prices.length, 1);
  assert.equal(ledger.prices[0].baselineMilliYen, baseline.baselineMilliYen);
  assert.equal(ledger.prices[0].priceMilliYen, stepPrice(baseline.baselineMilliYen, 3000));
  assert.equal(ledger.prices[0].priceMilliYen, 2000);
  assert.deepEqual([ledger.prices[0].accepted, ledger.prices[0].attempts, ledger.prices[0].bucket], [20, 25, 'S']);
  // 例題に通っていないモデルの記録からは、値段を作らない。
  assert.deepEqual(close({ samples }).prices, []);
  // 前の月の値段が 1,000 なら、今回の 2,000 は 1,200 に収める。
  const before = previous({ prices: [{ stepRef: 'extract', bucket: 'S', baselineModelRef: M20, baselineMilliYen: 700, accepted: 20, attempts: 20, priceMilliYen: 1000 }] });
  assert.equal(closeShelfMonth({ previous: before, toMonth: '2027-01', examSets, records: passed, samples }).prices[0].priceMilliYen, 1200);
  // 前の月の値段があっても、今回の基準が出せなければ行を作らない。
  assert.deepEqual(closeShelfMonth({ previous: before, toMonth: '2027-01', examSets, records: passed, samples: nineteen }).prices, []);
});

void test('M6: with two provider models, the smaller baseline becomes the baseline model', () => {
  const records = [{ record: record(), sha256: 'e'.repeat(64) }, { record: record({ modelRef: M120 }), sha256: 'f'.repeat(64) }];
  const samples = [
    ...[...Array(20)].map(() => sample({ accepted: true, costMilliYen: 1200 })),
    ...[...Array(20)].map(() => sample({ modelRef: M120, accepted: true, costMilliYen: 900 })),
  ];
  const ledger = close({ records, samples });
  assert.equal(ledger.prices[0].baselineModelRef, M120);
  assert.equal(ledger.prices[0].baselineMilliYen, 900);
});

void test('M7: contracts ending on the first day of the target month are dropped', () => {
  const s = (endsOn, receiptRef) => ({ providerRef: 'cloudflare-workers-ai', tier: 30, startsOn: endsOn === '2027-01-01' ? '2026-12-01' : '2027-01-01', endsOn, receiptRef });
  const ledger = closeShelfMonth({ previous: previous({ sponsors: [s('2027-01-01', 'INV-1'), s('2027-02-01', 'INV-2')] }), toMonth: '2027-01', examSets, records: [], samples: [] });
  assert.deepEqual(ledger.sponsors.map((x) => x.receiptRef), ['INV-2']);
});

void test('M8: the same input gives the same ledger, which reads back', async () => {
  const input = () => ({ records: [{ record: record(), sha256: 'e'.repeat(64) }], samples: [...Array(25)].map((_, i) => sample({ accepted: i < 20, costMilliYen: 1000 + i })) });
  const a = close(input()), b = close(input());
  assert.equal(await shelfDigest(a), await shelfDigest(b));
  assert.deepEqual(readShelfLedger(JSON.parse(JSON.stringify(a))), a);
});
