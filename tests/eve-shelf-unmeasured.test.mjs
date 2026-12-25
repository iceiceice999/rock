// 棚が空でも、測った数字が無くても、自動の選択は今の動き（決めたモデル）に戻る（審議 eve-model-shelf の 7 章「千人が使っても壊れない条件」）。
// eveShelfRunChoice が null を返した時に、保存する Agent が今と 1 バイトも変わらない事は、tests/eve-shelf-wiring.test.mjs の W1 が確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eveShelfRunChoice } from '../lib/eve-shelf-select.ts';
import { readShelfLedger } from '../lib/eve-shelf-ledger.ts';
import { eveChatWorkloads } from '../lib/eve-chat.ts';

const real = JSON.parse(readFileSync(new URL('../data/eve-model-shelf/2026-12.json', import.meta.url), 'utf8'));
const plan = (workload) => ({ name: '係', summary: '文を直す', input: 'メモ', outcome: '直した文', acceptance: '中身が同じ', workload, steps: [{ role: '直す', output: '直した文' }] });
// 設定を 2 つとも開けた時でも、という条件で確かめる。
const choose = (rows, workload) => eveShelfRunChoice({
  plan: plan(workload), namedByUser: false, select: true, sponsorOpen: true,
  ledger: readShelfLedger({ ...real, rows }), ledgerSha256: 'd'.repeat(64), onDate: '2026-12-25',
});
// 運営が測った後も、この試験が「測る前」を確かめ続けるように、数字を外して使う。
const unmeasured = real.rows.map((row) => ({ ...row, exam: null }));

void test('N1: with no measured numbers, every step falls back to the current model', () => {
  for (const workload of eveChatWorkloads) assert.equal(choose(unmeasured, workload), null, workload);
});

void test('N2: with an empty shelf, every step falls back to the current model', () => {
  for (const workload of eveChatWorkloads) assert.equal(choose([], workload), null, workload);
});

void test('N3: work records alone, without an exam, do not open the shelf', () => {
  const worked = unmeasured.map((row) => ({ ...row, accepted30d: 50, attempts30d: 50, costMilliYen30d: 5000, medianMs30d: 1000 }));
  for (const workload of eveChatWorkloads) assert.equal(choose(worked, workload), null, workload);
});

void test('N4: measuring one step opens only that step', () => {
  const step = real.steps.find((s) => s.stepRef === 'reformat');
  const exam = { examSet: step.examSet, examSetSha256: step.examSetSha256, recordSha256: 'c'.repeat(64), measuredOn: '2026-12-25', passed: 10, total: 10, medianMs: 2000, costMilliYen: 12 };
  const rows = unmeasured.map((row) => (row.stepRef === 'reformat' ? { ...row, exam } : row));
  for (const workload of eveChatWorkloads) assert.equal(choose(rows, workload) !== null, workload === 'reformat', workload);
});
