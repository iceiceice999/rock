// Eve が「つなげる LLM」を棚から選ぶ所（task 247）。作業票 codex/tasks/247-eve-shelf-wiring.md の 10 章 S1〜S9。
// 設計: docs/noah/model-shelf-wiring-20261211.md の 4 章。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEveShelfSelect, eveShelfRunChoice, readEveShelfChoice, eveShelfReasonText, EVE_SHELF_REASON_TEXTS } from '../lib/eve-shelf-select.ts';
import { readShelfLedger } from '../lib/eve-shelf-ledger.ts';
import { eveChatWorkload } from '../lib/eve-chat.ts';

const SHA = 'a'.repeat(64), LEDGER_SHA = 'd'.repeat(64);
const M20 = '@cf/openai/gpt-oss-20b', M120 = '@cf/openai/gpt-oss-120b';
const exam = (examSet, values = {}) => ({ examSet, examSetSha256: SHA, recordSha256: 'c'.repeat(64), measuredOn: '2026-12-12', passed: 10, total: 10, medianMs: 2000, costMilliYen: null, ...values });
const row = (stepRef, modelRef, values = {}) => ({ stepRef, modelRef, place: 'cloud', ownerKind: 'provider', providerRef: 'cloudflare-workers-ai', exam: null, accepted30d: 0, attempts30d: 0, costMilliYen30d: 0, medianMs30d: 0, ...values });
const steps = ['extract', 'classify', 'synthesize', 'plan'].map((stepRef) => ({ stepRef, nameJa: stepRef, examSet: `${stepRef}-v1`, examSetSha256: SHA }));
const ledger = (rows, values = {}) => readShelfLedger({ schema: 'eve-shelf-ledger/1', month: '2026-12', markupBps: 3000, yenPerUsd: 157, steps, rows, sponsors: [], prices: [], ...values });
const plan = (values = {}) => ({ name: '計画', summary: '予定を立てる', input: 'メモ', outcome: '段取り', acceptance: '日付が合う', workload: 'plan', steps: [{ role: '並べる', output: '段取り' }], ...values });
const only120 = ledger([row('plan', M20, { exam: exam('plan-v1', { passed: 9 }) }), row('plan', M120, { exam: exam('plan-v1') })]);
const input = (values = {}) => ({ plan: plan(), namedByUser: false, select: true, sponsorOpen: false, ledger: only120, ledgerSha256: LEDGER_SHA, onDate: '2026-12-15', ...values });

void test('S1: EVE_SHELF_SELECT opens only on true; odd values stay closed with one warning', () => {
  assert.deepEqual(parseEveShelfSelect({}), { select: false, warnings: [] });
  assert.deepEqual(parseEveShelfSelect({ EVE_SHELF_SELECT: '' }), { select: false, warnings: [] });
  assert.deepEqual(parseEveShelfSelect({ EVE_SHELF_SELECT: 'false' }), { select: false, warnings: [] });
  assert.deepEqual(parseEveShelfSelect({ EVE_SHELF_SELECT: 'true' }), { select: true, warnings: [] });
  for (const value of ['1', 'TRUE']) {
    const parsed = parseEveShelfSelect({ EVE_SHELF_SELECT: value });
    assert.equal(parsed.select, false);
    assert.equal(parsed.warnings.length, 1);
  }
});

void test('S2: the six cases that leave the shelf unused return null', () => {
  assert.equal(eveShelfRunChoice(input({ select: false })), null);
  assert.equal(eveShelfRunChoice(input({ namedByUser: true })), null);
  assert.equal(eveShelfRunChoice(input({ ledger: null })), null);
  assert.equal(eveShelfRunChoice(input({ ledgerSha256: null })), null);
  const noPlanStep = readShelfLedger({ ...JSON.parse(JSON.stringify(only120)), steps: steps.filter((s) => s.stepRef !== 'plan'), rows: [] });
  assert.equal(eveShelfRunChoice(input({ ledger: noPlanStep })), null);
  assert.equal(eveShelfRunChoice(input({ ledger: ledger([row('plan', '@cf/meta/llama-x', { exam: exam('plan-v1') })]) })), null);
  assert.equal(eveShelfRunChoice(input({ ledger: ledger([row('plan', M20), row('plan', M120)]) })), null);
});

void test('S3: a plan design with only 120B passing picks 120B by speed, unsponsored', () => {
  const choice = eveShelfRunChoice(input());
  assert.equal(choice.model, M120);
  assert.deepEqual(choice.record, { schema: 'eve-shelf-choice/1', month: '2026-12', ledgerSha256: LEDGER_SHA, stepRef: 'plan', examSet: 'plan-v1', modelRef: M120, sponsored: false, basis: 'speed', band: 1, considered: 1 });
});

void test('S4: a design without a workload uses the same step as eveChatWorkload', () => {
  const design = plan({ workload: undefined, outcome: '作業の優先順位' });
  assert.equal(eveChatWorkload(design), 'plan');
  assert.equal(eveShelfRunChoice(input({ plan: design })).record.stepRef, 'plan');
  const extract = plan({ workload: undefined, summary: '抜き出す', outcome: '一覧', steps: [{ role: '拾う', output: '一覧' }] });
  assert.equal(eveChatWorkload(extract), 'extract');
  assert.equal(eveShelfRunChoice(input({ plan: extract })), null);
});

void test('S5: models the cloud runner cannot run are never chosen and not counted', () => {
  const llama = row('plan', '@cf/meta/llama-x', { exam: exam('plan-v1', { medianMs: 100 }) });
  assert.equal(eveShelfRunChoice(input({ ledger: ledger([llama]) })), null);
  const both = eveShelfRunChoice(input({ ledger: ledger([llama, row('plan', M20, { exam: exam('plan-v1') })]) }));
  assert.equal(both.model, M20);
  assert.equal(both.record.considered, 1);
});

void test('S6: a sponsored choice is recorded as sponsored', () => {
  const counted = { accepted30d: 25, attempts30d: 25, costMilliYen30d: 2500 };
  const sponsoredLedger = ledger([
    row('plan', M20, { ...counted, medianMs30d: 1000, exam: exam('plan-v1') }),
    row('plan', M120, { ...counted, medianMs30d: 5000, providerRef: 'sponsor-co', exam: exam('plan-v1') }),
  ], { sponsors: [{ providerRef: 'sponsor-co', tier: 100, startsOn: '2026-12-01', endsOn: '2027-01-01', receiptRef: 'INV-9' }] });
  const choice = eveShelfRunChoice(input({ ledger: sponsoredLedger, sponsorOpen: true }));
  assert.equal(choice.model, M120);
  assert.equal(choice.record.sponsored, true);
  assert.equal(choice.record.basis, 'cost');
  assert.equal(eveShelfRunChoice(input({ ledger: sponsoredLedger, sponsorOpen: false })).record.sponsored, false);
});

void test('S7: the same input gives the same answer', () => {
  assert.deepEqual(eveShelfRunChoice(input()), eveShelfRunChoice(input()));
});

void test('S8: a sponsored record always gets the ad-slot text; others never do', () => {
  const base = eveShelfRunChoice(input()).record;
  for (const basis of ['cost', 'speed']) {
    const text = eveShelfReasonText({ ...base, sponsored: true, basis, band: 3 });
    assert.ok(text.source.includes('広告枠'));
    assert.equal(text.source, EVE_SHELF_REASON_TEXTS.sponsored);
    assert.deepEqual(text.values, { n: 3 });
  }
  assert.ok(!eveShelfReasonText({ ...base, sponsored: false, basis: 'cost' }).source.includes('広告枠'));
  assert.ok(!eveShelfReasonText({ ...base, sponsored: false, basis: 'speed' }).source.includes('広告枠'));
  assert.equal(eveShelfReasonText({ ...base, basis: 'cost' }).source, EVE_SHELF_REASON_TEXTS.cost);
  assert.equal(eveShelfReasonText({ ...base, basis: 'speed' }).source, EVE_SHELF_REASON_TEXTS.speed);
});

void test('S9: readEveShelfChoice accepts only exact, valid records', () => {
  const record = eveShelfRunChoice(input()).record;
  assert.deepEqual(readEveShelfChoice(JSON.parse(JSON.stringify(record))), record);
  assert.equal(readEveShelfChoice({ ...record, extra: 1 }), null);
  assert.equal(readEveShelfChoice({ ...record, modelRef: '@cf/meta/llama-x' }), null);
  assert.equal(readEveShelfChoice({ ...record, basis: 'price' }), null);
  assert.equal(readEveShelfChoice(null), null);
  assert.equal(readEveShelfChoice('x'), null);
});
