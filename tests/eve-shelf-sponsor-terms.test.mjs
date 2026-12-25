// 掲載の条件（R-eve-model-shelf-02、W-eve-model-shelf-4）。手順は docs/services/eve-model-shelf.md の「掲載の申し込みを、運営が台帳に入れる手順」。
// 台帳の契約（sponsors）から、Eve がモデルを選ぶ所までを通して確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readShelfLedger, shelfDigest, shelfSponsorTier } from '../lib/eve-shelf-ledger.ts';
import { eveShelfRunChoice } from '../lib/eve-shelf-select.ts';
import { NoahAgentError } from '../lib/noah-agent-upload.ts';

const SHA = 'a'.repeat(64), OLD = 'b'.repeat(64);
const M20 = '@cf/openai/gpt-oss-20b', M120 = '@cf/openai/gpt-oss-120b';
const exam = (values = {}) => ({ examSet: 'plan-v1', examSetSha256: SHA, recordSha256: 'c'.repeat(64), measuredOn: '2026-12-12', passed: 10, total: 10, medianMs: 2000, costMilliYen: null, ...values });
// どちらの行にも検収の記録が 25 件あり、実費は同じ。だから、契約のある提供元が選ばれないとすれば、理由は例題だけになる。
const row = (modelRef, providerRef, values = {}) => ({ stepRef: 'plan', modelRef, place: 'cloud', ownerKind: 'provider', providerRef, exam: exam(), accepted30d: 25, attempts30d: 25, costMilliYen30d: 2500, medianMs30d: 1000, ...values });
const contract = (values = {}) => ({ providerRef: 'example-provider', tier: 100, startsOn: '2026-12-01', endsOn: '2027-01-01', receiptRef: 'EXAMPLE-0001', ...values });
const other = row(M20, 'other-provider');
const paid = (values = {}) => row(M120, 'example-provider', { medianMs30d: 5000, ...values });
const ledger = (rows, sponsors = [contract()]) => ({
  schema: 'eve-shelf-ledger/1', month: '2026-12',
  steps: [{ stepRef: 'plan', nameJa: '計画', examSet: 'plan-v1', examSetSha256: SHA }],
  rows, sponsors, prices: [],
});
const plan = { name: '計画', summary: '予定を立てる', input: 'メモ', outcome: '段取り', acceptance: '日付が合う', workload: 'plan', steps: [{ role: '並べる', output: '段取り' }] };
const choose = (rows, sponsorOpen = true, sponsors = [contract()], onDate = '2026-12-15') => eveShelfRunChoice({
  plan, namedByUser: false, select: true, sponsorOpen, ledger: readShelfLedger(ledger(rows, sponsors)), ledgerSha256: 'd'.repeat(64), onDate,
});
const notPassed = {
  'not measured': { exam: null },
  'one question missed': { exam: exam({ passed: 9 }) },
  'passed an older exam set': { exam: exam({ examSetSha256: OLD }) },
};

void test('T1: a paid model that passed the exam is preferred, and the record says so', () => {
  const choice = choose([other, paid()]);
  assert.equal(choice.model, M120);
  assert.equal(choice.record.sponsored, true);
});

void test('T2: a paid model that did not pass the current exam is never chosen, even at tier 100', () => {
  for (const [name, values] of Object.entries(notPassed)) {
    for (const sponsorOpen of [true, false]) {
      const choice = choose([other, paid(values)], sponsorOpen);
      assert.equal(choice.model, M20, name);
      assert.equal(choice.record.sponsored, false, name);
      assert.equal(choice.record.considered, 1, name);
    }
  }
});

void test('T3: when only the paid model is there and it did not pass, the shelf is not used', () => {
  for (const [name, values] of Object.entries(notPassed)) assert.equal(choose([paid(values)]), null, name);
});

void test('T4: only tiers 30, 50 and 100 can be read; any other value fails the whole ledger', () => {
  for (const tier of [30, 50, 100]) assert.equal(readShelfLedger(ledger([other, paid()], [contract({ tier })])).sponsors[0].tier, tier);
  for (const tier of [0, 10, 40, 99, 101, 200, 300000, -30, 30.5, '30', null]) {
    assert.throws(() => readShelfLedger(ledger([other, paid()], [contract({ tier })])), NoahAgentError, String(tier));
  }
});

void test('T5: a blank payment record number cannot be read; it is a number, or null until the payment is matched', () => {
  for (const receiptRef of ['', '   ', undefined, 0, false]) assert.throws(() => readShelfLedger(ledger([other, paid()], [contract({ receiptRef })])), NoahAgentError);
});

void test('T6: the example in the procedure is a contract the ledger can read', () => {
  const body = readFileSync(new URL('../docs/services/eve-model-shelf.md', import.meta.url), 'utf8');
  const block = body.split('### 台帳に入れる 1 件の形')[1]?.match(/```json\n([\s\S]*?)\n```/);
  assert.ok(block, 'example not found');
  const example = JSON.parse(block[1]);
  assert.deepEqual(readShelfLedger(ledger([other, paid()], [example])).sponsors, [example]);
});

void test('T7: the same contract entered twice, or by two people at once, is one row; the ledger is the same as with one', async () => {
  const once = readShelfLedger(ledger([other, paid()])), twice = readShelfLedger(ledger([other, paid()], [contract(), contract(), contract()]));
  assert.equal(twice.sponsors.length, 1);
  assert.equal(await shelfDigest(twice), await shelfDigest(once));
});

void test('T8: one provider holds one slot a month: any second, different contract in the same month stops the ledger', () => {
  for (const second of [{ tier: 30 }, { receiptRef: 'EXAMPLE-0002' }, { receiptRef: null }, { endsOn: '2026-12-10' }, { startsOn: '2026-11-01', endsOn: '2026-12-15' }]) {
    assert.throws(() => readShelfLedger(ledger([other, paid()], [contract(), contract(second)])), NoahAgentError, JSON.stringify(second));
  }
  // 月の途中で終わった後の枠も、同じ月にはもう 1 つ入れられない（始まりは月の 1 日だけ）。
  const ended = contract({ endsOn: '2026-12-15' });
  assert.throws(() => readShelfLedger(ledger([other, paid()], [ended, contract({ startsOn: '2026-12-15' })])), NoahAgentError);
  assert.equal(readShelfLedger(ledger([other, paid()], [ended, contract({ startsOn: '2027-01-01', endsOn: '2027-02-01' })])).sponsors.length, 2);
});

void test('T9: a slot that ended in the middle of a month is tier 0 from the day it ended', () => {
  const sponsors = [contract({ endsOn: '2026-12-16' })], book = readShelfLedger(ledger([other, paid()], sponsors));
  assert.deepEqual(['2026-11-30', '2026-12-01', '2026-12-15', '2026-12-16', '2026-12-31'].map((day) => shelfSponsorTier(book, 'example-provider', day)), [0, 100, 100, 0, 0]);
  assert.equal(choose([other, paid()], true, sponsors, '2026-12-15').record.sponsored, true);
  const after = choose([other, paid()], true, sponsors, '2026-12-16');
  assert.deepEqual([after.model, after.record.sponsored], [M20, false]);
  for (const endsOn of ['2026-12-32', '2026-02-30', '2026-12', null]) assert.throws(() => readShelfLedger(ledger([other, paid()], [contract({ endsOn })])), NoahAgentError, String(endsOn));
});

void test('T10: a slot whose payment is not matched is tier 0, and the unpaid provider stays a candidate', () => {
  const choice = choose([other, paid()], true, [contract({ receiptRef: null })]);
  assert.deepEqual([choice.model, choice.record.sponsored, choice.record.band], [M20, false, 2]);
});
