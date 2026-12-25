// 掲載の条件（R-eve-model-shelf-02、W-eve-model-shelf-4）。手順は docs/services/eve-model-shelf.md の「掲載の申し込みを、運営が台帳に入れる手順」。
// 台帳の契約（sponsors）から、Eve がモデルを選ぶ所までを通して確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readShelfLedger } from '../lib/eve-shelf-ledger.ts';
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
const choose = (rows, sponsorOpen = true) => eveShelfRunChoice({
  plan, namedByUser: false, select: true, sponsorOpen, ledger: readShelfLedger(ledger(rows)), ledgerSha256: 'd'.repeat(64), onDate: '2026-12-15',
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

void test('T5: a contract without a payment record number cannot be read', () => {
  for (const receiptRef of ['', '   ', null]) assert.throws(() => readShelfLedger(ledger([other, paid()], [contract({ receiptRef })])), NoahAgentError);
});

void test('T6: the example in the procedure is a contract the ledger can read', () => {
  const body = readFileSync(new URL('../docs/services/eve-model-shelf.md', import.meta.url), 'utf8');
  const block = body.split('### 台帳に入れる 1 件の形')[1]?.match(/```json\n([\s\S]*?)\n```/);
  assert.ok(block, 'example not found');
  const example = JSON.parse(block[1]);
  assert.deepEqual(readShelfLedger(ledger([other, paid()], [example])).sponsors, [example]);
});
