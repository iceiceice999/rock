// 抽出 evidence の評価専用試験。fixtures/eve-extract-evidence.jsonl は作り物の7問であり、学習入力ではない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  DEFAULT_CASE_IDS,
  parseEvidenceJsonl,
  scoreEvidenceSet,
  validateCase,
  validatePrediction,
} from '../toolkits/eve-phone/extract-evidence.mjs';

const cases = parseEvidenceJsonl(readFileSync(new URL('./fixtures/eve-extract-evidence.jsonl', import.meta.url), 'utf8'));
const predictionsFor = (values = cases) => values.map(item => ({ id: item.id, prediction: structuredClone(item.gold) }));
const reportFor = (result, id) => result.cases.find(item => item.id === id);

void test('評価専用7問の正解は、出典・offset・quote・actionを全て照合して通る', () => {
  assert.deepEqual(cases.map(item => item.id), DEFAULT_CASE_IDS);
  const result = scoreEvidenceSet(cases, predictionsFor());
  assert.deepEqual({ ok: result.ok, total: result.total, passed: result.passed, datasetErrors: result.datasetErrors }, {
    ok: true, total: 7, passed: 7, datasetErrors: [],
  });
  assert.ok(result.cases.every(item => item.ok && item.errors.length === 0));
});

void test('回答値を壊すと、根拠の範囲に無い回答として落ちる', () => {
  const predictions = predictionsFor();
  predictions[0].prediction.answer = '10時';
  const result = scoreEvidenceSet(cases, predictions);
  assert.equal(result.ok, false);
  assert.ok(reportFor(result, 'E1').errors.includes('prediction-answer-not-supported'));
});

void test('出典IDを壊すと、未知の出典として落ちる', () => {
  const predictions = predictionsFor();
  predictions[0].prediction.evidence[0].source_id = 'missing-source';
  const result = scoreEvidenceSet(cases, predictions);
  assert.equal(result.ok, false);
  assert.ok(reportFor(result, 'E1').errors.includes('prediction-evidence-unknown-source'));
  assert.equal(JSON.stringify(reportFor(result, 'E1')).includes('missing-source'), false);
});

void test('start/end と quote の対応を壊すと、本文の slice 不一致として落ちる', () => {
  const predictions = predictionsFor();
  predictions[0].prediction.evidence[0].start += 1;
  const result = scoreEvidenceSet(cases, predictions);
  assert.equal(result.ok, false);
  assert.ok(reportFor(result, 'E1').errors.includes('prediction-evidence-quote-mismatch'));
});

void test('answer を no_answer に変えると、無回答の不変条件と gold action の両方を検出する', () => {
  const predictions = predictionsFor();
  predictions[0].prediction = { action: 'no_answer', answer: '', evidence: [] };
  const result = scoreEvidenceSet(cases, predictions);
  assert.equal(result.ok, false);
  const errors = reportFor(result, 'E1').errors;
  assert.ok(errors.includes('action-mismatch'));
  assert.ok(errors.includes('evidence-mismatch'));
});

void test('矛盾を1つの根拠へ縮めると、conflict の2出典条件で落ちる', () => {
  const predictions = predictionsFor();
  predictions[6].prediction.evidence = [predictions[6].prediction.evidence[0]];
  const result = scoreEvidenceSet(cases, predictions);
  assert.equal(result.ok, false);
  assert.ok(reportFor(result, 'E7').errors.includes('prediction-conflict-needs-two-evidence'));
});

void test('欠番・重複IDを候補の無言の欠落にせず、datasetErrorsへ返す', () => {
  const missing = scoreEvidenceSet(cases.slice(0, -1), predictionsFor(cases.slice(0, -1)));
  assert.equal(missing.ok, false);
  assert.ok(missing.datasetErrors.includes('missing-case-id:E7'));
  assert.ok(missing.datasetErrors.includes('missing-prediction-id:E7'));

  const duplicateCases = [...cases, cases[0]];
  const duplicatePredictions = [...predictionsFor(), predictionsFor([cases[0]])[0]];
  const duplicate = scoreEvidenceSet(duplicateCases, duplicatePredictions);
  assert.equal(duplicate.ok, false);
  assert.ok(duplicate.datasetErrors.includes('duplicate-case-id:E1'));
  assert.ok(duplicate.datasetErrors.includes('duplicate-prediction-id:E1'));
});

void test('offset/quoteの検査は原文を返さず、成功と失敗のコードだけを返す', () => {
  const good = validatePrediction(cases[0], cases[0].gold);
  assert.deepEqual(good, { ok: true, errors: [] });
  const bad = structuredClone(cases[0].gold);
  bad.evidence[0].quote = '11';
  const checked = validatePrediction(cases[0], bad);
  assert.equal(checked.ok, false);
  assert.ok(checked.errors.includes('evidence-quote-mismatch'));
  assert.equal(JSON.stringify(checked).includes('改訂版'), false);
});

void test('null予測・null evidence項目・null sourceは例外にせず、shapeエラーとして落とす', () => {
  assert.doesNotThrow(() => scoreEvidenceSet(cases, [{ id: 'E1', prediction: null }]));
  const nullItem = structuredClone(cases[0].gold);
  nullItem.evidence = [null];
  const nullItemResult = scoreEvidenceSet(cases, [{ id: 'E1', prediction: nullItem }]);
  assert.equal(nullItemResult.ok, false);
  assert.ok(reportFor(nullItemResult, 'E1').errors.includes('prediction-evidence-shape'));

  const malformed = structuredClone(cases[0]);
  malformed.input.sources = [{ source_id: 'broken' }];
  assert.doesNotThrow(() => validateCase(malformed));
  const malformedCheck = validateCase(malformed);
  assert.equal(malformedCheck.ok, false);
  assert.ok(malformedCheck.errors.includes('source-text-invalid'));
  assert.equal(JSON.stringify(malformedCheck).includes('broken'), false);
});

void test('offsetはUTF-16 code unitで扱い、astral文字の後もquoteを厳密照合する', () => {
  const astralCase = {
    id: 'E1',
    input: { query: '時刻は？', sources: [{ source_id: 'emoji', text: '😀11時' }] },
    gold: { action: 'answer', answer: '11時', evidence: [{ source_id: 'emoji', start: 2, end: 5, quote: '11時' }] },
    origin: 'synthetic_evaluation_only',
  };
  assert.deepEqual(validatePrediction(astralCase, astralCase.gold), { ok: true, errors: [] });
  const bad = structuredClone(astralCase.gold);
  bad.evidence[0].start = 1;
  const checked = validatePrediction(astralCase, bad);
  assert.equal(checked.ok, false);
  assert.ok(checked.errors.includes('evidence-quote-mismatch'));
});


void test('引用とキーの並びに依存せず、空の採点表を合格させない', () => {
  const predictions = predictionsFor();
  for (const { prediction } of predictions) {
    prediction.evidence = prediction.evidence.reverse().map(({ start, quote, end, source_id }) => ({ end, quote, source_id, start }));
  }
  assert.equal(scoreEvidenceSet(cases, predictions).ok, true);
  assert.throws(() => scoreEvidenceSet([], [], { expectedIds: [] }), /invalid-expected/u);
});
