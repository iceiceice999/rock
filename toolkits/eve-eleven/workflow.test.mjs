import test from 'node:test';
import assert from 'node:assert/strict';
import { examples, run } from './workflow.mjs';

const ctx = (infer) => ({ now: '2027-01-01T00:00:00.000Z', runId: 'test-run', infer });

test('01 keeps independent outputs and blocks only dependent work after refusal', async () => {
  const state = {};
  const out = await run('01', examples['01'], state, ctx(async () => { throw new Error('must not call fallback'); }));
  assert.equal(out.status, 'partial');
  assert.equal(out.steps.B.status, 'refused');
  assert.equal(out.steps.C.status, 'blocked');
  assert.equal(out.steps.A.status, 'done');
  assert.equal(out.steps.D.status, 'done');
  assert.equal(out.steps.B.fallbackCalls, 0);
  assert.equal(out.outputs.A, '既存の表');
  assert.equal(state.agents['01'].lastStatus, 'partial');
});

test('01 distinguishes timeout and unsent events', async () => {
  const out = await run('01', {
    steps: [{ id: 'sent', output: 'verified' }, { id: 'lost' }, { id: 'never' }],
    failures: { lost: 'timeout', never: 'unsent' },
  }, {}, ctx());
  assert.equal(out.steps.sent.status, 'done');
  assert.equal(out.steps.lost.failureType, 'timeout');
  assert.equal(out.steps.lost.status, 'unknown');
  assert.equal(out.steps.never.status, 'not_sent');
});

test('02 requires four explicit model IDs and never calls infer', async () => {
  let calls = 0;
  const out = await run('02', {
    modelIds: ['A', 'B', 'C', 'D'],
    answers: {
      A: '入力 出力 工程 検収 重複 欠損 未確認 外部送信 端末 合計350円 重複1件 欠損1件',
      B: '入力 出力 工程 検収 重複 欠損 未確認 外部送信 端末 合計350円 重複1件 欠損1件',
      C: '入力 出力 工程 検収 重複 欠損 未確認 外部送信 端末 合計350円 重複1件 欠損1件',
      D: '入力 出力 工程 検収 重複 欠損 未確認 外部送信 端末 合計350円 重複1件 欠損1件',
    },
    csv: examples['02'].input.csv,
  }, {}, ctx(async () => { calls += 1; return { text: '' }; }));
  assert.equal(out.status, 'done');
  assert.equal(out.inferCalls, 0);
  assert.equal(calls, 0);
  assert.equal(out.comparisons.length, 4);
  assert.equal(out.comparisons[0].evaluation.total, 8);
  assert.equal(out.task.validTotal, 350);
  assert.equal(out.comparisons[0].evaluation.taskCheck.pass, true);
});

test('02 runs four real inference calls only when ctx.infer is supplied', async () => {
  const calls = [];
  const out = await run('02', { ...examples['02'].input, modelIds: ['A', 'B', 'C', 'D'] }, {}, ctx(async ({ model, prompt }) => {
    calls.push({ model, prompt });
    return { model, text: '入力 出力 工程 検収 重複 欠損 未確認 外部送信 端末 合計350円 重複1件 欠損1件' };
  }));
  assert.equal(out.status, 'done');
  assert.equal(out.inferCalls, 4);
  assert.deepEqual(calls.map((call) => call.model), ['A', 'B', 'C', 'D']);
  assert.equal(new Set(calls.map((call) => call.prompt)).size, 1);
  assert.equal(out.task.validTotal, 350);
  assert.equal(out.comparisons.every((row) => row.evaluation.taskCheck.pass), true);
});

test('02 does not invent missing model answers', async () => {
  const out = await run('02', { modelIds: ['A', 'B', 'C', 'D'], answers: { A: '入力 出力' } }, {}, ctx());
  assert.equal(out.status, 'partial');
  assert.deepEqual(out.missingModels, ['B', 'C', 'D']);
  assert.equal(out.inferCalls, 0);
});

test('02 reconciles quoted CSV deterministically for partial and no imported answers', async () => {
  const csv = [
    'key,day,category,amount',
    '"a,1",2027-01-01,"food, lunch",100',
    '"a,1",2027-01-01,"food, lunch",100',
    '"b",,"book",250',
    '"c",2027-01-01,"line 1',
    'line 2",50',
  ].join('\n');
  const modelIds = ['A', 'B', 'C', 'D'];
  const partial = await run('02', { modelIds, answers: { A: '入力 出力' }, csv }, {}, ctx());
  assert.equal(partial.status, 'partial');
  assert.equal(partial.inferCalls, 0);
  assert.equal(partial.task.validTotal, 150);
  assert.equal(partial.task.correctedTotal, 150);
  assert.deepEqual(partial.task.validRows.map((row) => row.key), ['a,1', 'c']);
  assert.deepEqual(partial.task.lineDecisions.map((row) => row.decision), ['accepted', 'duplicate', 'excluded_missing_day', 'accepted']);
  assert.equal(partial.task.lineDecisions[3].line, 5);

  const pending = await run('02', { modelIds, csv }, {}, ctx());
  assert.equal(pending.status, 'pending');
  assert.equal(pending.inferCalls, 0);
  assert.equal(pending.task.validTotal, 150);
  assert.equal(pending.task.lineDecisions.length, 4);
});

test('02 refuses malformed, non-integer, and conflicting duplicate expense records', async () => {
  const modelIds = ['A', 'B', 'C', 'D'];
  for (const [csv, error] of [
    ['key,day,amount\na,2027-01-01,1.0', 'invalid_integer_amount'],
    ['key,day,amount\na,2027-01-01,1e3', 'invalid_integer_amount'],
    ['key,day,amount,amount\na,2027-01-01,100,200', 'duplicate_header'],
    ['key,day,amount\na,2027-01-01,100,unexpected', 'row_shape_mismatch'],
    ['key,day,amount\na,2027-01-01,"100', 'unclosed_quote'],
    ['key,day,amount\na,2027-01-01,100\na,2027-01-01,200', 'conflicting_duplicate'],
  ]) {
    const out = await run('02', { modelIds, answers: { A: '入力' }, csv }, {}, ctx());
    assert.equal(out.status, 'blocked');
    assert.equal(out.error, error);
    assert.equal(out.inferCalls, 0);
    assert.equal(out.task.ok, false);
    assert.ok(out.task.lineDecisions.some((row) => row.decision === 'refused'));
  }
});

test('02 refuses unsafe accumulated totals while excluding missing-day rows', async () => {
  const max = Number.MAX_SAFE_INTEGER;
  const csv = [
    'key,day,amount',
    `a,2027-01-01,${max}`,
    `b,,1`,
    'c,2027-01-01,1',
  ].join('\n');
  const safeCsv = [
    'key,day,amount',
    `a,2027-01-01,${max}`,
    'b,,1',
  ].join('\n');
  const safe = await run('02', { modelIds: ['A', 'B', 'C', 'D'], answers: { A: '入力' }, csv: safeCsv }, {}, ctx());
  assert.equal(safe.status, 'partial');
  assert.equal(safe.task.validTotal, max);
  assert.equal(safe.task.missingDayCount, 1);
  assert.equal(safe.task.lineDecisions[1].decision, 'excluded_missing_day');

  const unsafe = await run('02', { modelIds: ['A', 'B', 'C', 'D'], answers: { A: '入力' }, csv }, {}, ctx());
  assert.equal(unsafe.status, 'blocked');
  assert.equal(unsafe.error, 'unsafe_accumulated_total');
  assert.equal(unsafe.inferCalls, 0);
});

test('03 deterministic mode extracts grounded meeting rows without inference', async () => {
  let calls = 0;
  const notes = '青木は原稿を1月10日まで。森はテスト結果を1月12日まで。担当未定の作業は会議室予約。期限は書かれていない。';
  const out = await run('03', { notes, mode: 'deterministic' }, {}, ctx(async () => { calls += 1; }));
  assert.equal(out.status, 'done');
  assert.equal(calls, 0);
  assert.equal(out.rows.length, 3);
  assert.equal(out.rows[0].assignee, '青木');
  assert.equal(out.rows[1].due, '1月12日');
  assert.equal(out.rows[2].assignee, '未定');
  assert.equal(out.verifiedSourceGrounded, true);
  assert.match(out.csv, /担当,作業,期限,根拠/);
});

test('03 generates a definition and executes the local model when requested', async () => {
  const calls = [];
  const notes = '青木は原稿を1月10日まで。森はテスト結果を1月12日まで。担当未定の作業は会議室予約。期限は書かれていない。';
  const out = await run('03', { notes, designModel: 'design-local', executionModel: 'qwen-local' }, {}, ctx(async ({ model }) => {
    calls.push(model);
    return model === 'design-local'
      ? { text: '{"fields":["担当","作業","期限","根拠"]}', model }
      : { text: '青木は原稿を1月10日まで\n森はテスト結果を1月12日まで\n担当未定の作業は会議室予約', model };
  }));
  assert.equal(out.status, 'done');
  assert.deepEqual(calls, ['design-local', 'qwen-local']);
  assert.equal(out.execution.inferCalls, 2);
  assert.equal(out.definition.generated, true);
  assert.equal(out.verifiedSourceGrounded, true);
});

test('03 verifies JSON rows returned by the local model against the source', async () => {
  const notes = '青木は原稿を1月10日まで。森はテスト結果を1月12日まで。担当未定の作業は会議室予約。期限は書かれていない。';
  const out = await run('03', { notes, designModel: 'design-local', executionModel: 'qwen-local' }, {}, ctx(async ({ model }) => model === 'design-local'
    ? { text: '{"fields":["担当","作業","期限","根拠"]}', model }
    : { text: JSON.stringify([
      { 担当: '青木', 作業: '原稿', 期限: '1月10日' },
      { 担当: '森', 作業: 'テスト結果', 期限: '1月12日' },
      { 担当: '未定', 作業: '会議室予約', 期限: '' },
    ]), model }));
  assert.equal(out.status, 'done');
  assert.equal(out.rows.length, 3);
  assert.equal(out.verifiedSourceGrounded, true);
  assert.equal(out.rows[0].source, '青木は原稿を1月10日まで。');
});

test('03 blocks cloud fallback explicitly', async () => {
  const out = await run('03', { notes: '青木は原稿を1月10日まで。', network: true }, {}, ctx());
  assert.equal(out.status, 'blocked');
  assert.equal(out.error, 'offline_policy_required');
});
