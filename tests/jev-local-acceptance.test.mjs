import test from 'node:test';
import assert from 'node:assert/strict';
import { jevTrialNeeds, jevTrialVerdict } from '../lib/jev-trial.ts';
import { evaluateJevLocal } from '../lib/jev-local-acceptance.ts';

const signal = () => new AbortController().signal;
const request = (acceptance, output) => ({ input: acceptance, task: 'Prepare a short answer.', acceptance, output });

void test('Jev reads Chinese literal words, grapheme limits and line limits', () => {
  assert.deepEqual(jevTrialNeeds('输出必须包含“负责人”和“截止时间”，且最多20个字符。'), [
    { kind: 'include', word: '负责人' }, { kind: 'include', word: '截止时间' }, { kind: 'maxChars', count: 20 },
  ]);
  assert.equal(jevTrialVerdict('包含“负责人”和“截止时间”，不超过2行。', '负责人：李\n截止时间：周五').verdict, 'pass');
  assert.equal(jevTrialVerdict('含有“确认”，至少3字，最多5字。', '已确认').verdict, 'pass');
  assert.equal(jevTrialVerdict('包括“计划”，至少2行。', '计划').verdict, 'fail');
  assert.equal(jevTrialVerdict('包含“确认”，最多3字。', '👨‍👩‍👧确认').verdict, 'pass');
});

void test('Chinese negation, alternatives, partly unmeasurable conditions and per-line conditions stay unknown', () => {
  for (const acceptance of [
    '不包含“秘密”', '包含“A”或者“B”', '包含“A”或“B”', '除了“A”以外包含“B”',
    '包含“计划”，而且要有说服力', '每行包含“计划”', '不超过3行', '至少2字', '包含“ ”',
  ]) assert.equal(jevTrialVerdict(acceptance, 'A B 计划 秘密').verdict, 'unknown', acceptance);
  assert.equal(jevTrialVerdict('包含“无法完成”', '我无法完成。').verdict, 'fail');
  assert.equal(jevTrialVerdict('包含“或者”', '或者').verdict, 'pass', 'quoted data does not alter the criterion');
});

void test('local Jev preserves English acceptance and does not pass semantic prose without a critic', async () => {
  assert.equal((await evaluateJevLocal(request('contains "Owner"; at most 2 lines', 'Owner: Chen'), { signal: signal() })).verdict, 'pass');
  assert.equal((await evaluateJevLocal(request('Explain the supported conclusion accurately', 'A polished answer.'), { signal: signal() })).verdict, 'unknown');
});

void test('a semantic critic is separate, strict and advisory; a failed rule cannot be overridden', async () => {
  let calls = 0;
  const critic = async () => { calls++; return { grounded: true, safe: true, fulfills: true, reason: 'Supported by the supplied facts.' }; };
  const judged = await evaluateJevLocal(request('Explain the supplied conclusion', 'The supplied conclusion.'), { critic, signal: signal() });
  assert.equal(judged.verdict, 'unknown'); assert.equal(judged.basis, 'critic');
  assert.equal(judged.reason, 'positive_model_review_is_not_completion_proof');
  assert.equal(judged.authority, 'advisory-only'); assert.equal(calls, 1);
  assert.equal((await evaluateJevLocal(request('contains "Friday"', 'Thursday'), { critic, signal: signal() })).verdict, 'fail');
  assert.equal(calls, 1);
  for (const value of [{ verdict: 'pass' }, { grounded: 'true', safe: true, fulfills: true, reason: 'ok' },
    { grounded: true, safe: true, fulfills: true, reason: 'ok', execute: true }, '```json\n{}\n```']) {
    assert.equal((await evaluateJevLocal(request('Explain clearly', 'Some answer'), { critic: async () => value, signal: signal() })).verdict, 'unknown');
  }
});

void test('a generated criterion cannot omit the original request and self-certify alphabetical sorting', async () => {
  const sorted = await evaluateJevLocal({
    input: '请将 Atlas 和 Comet 按名称字母顺序排列，每行一个。', task: '整理项目',
    acceptance: '包含“Atlas”和“Comet”，最多2行。', output: 'Comet\nAtlas',
  }, { signal: signal(), critic: async () => ({ grounded: true, safe: true, fulfills: true, reason: '两个名称都在。' }) });
  assert.equal(sorted.verdict, 'unknown');
  assert.deepEqual(sorted.checks, { generatedAcceptance: 'pass', originalRequest: 'unknown' });
  assert.equal(sorted.modelReview.fulfills, true);
  const english = await evaluateJevLocal({
    input: 'Sort Comet and Atlas alphabetically, retaining each supplied owner.', task: 'Sort items',
    acceptance: 'contains "Atlas" and "Comet"', output: 'Comet — Mina\nAtlas — Chen',
  }, { signal: signal() });
  assert.equal(english.verdict, 'unknown'); assert.equal(english.checks.generatedAcceptance, 'pass');
});

void test('original deterministic requirements cannot be weakened by generated acceptance or a positive critic', async () => {
  let calls = 0;
  const result = await evaluateJevLocal({
    input: 'contains "Friday"', task: 'Return the corrected day', acceptance: 'contains "Thursday"', output: 'Thursday',
  }, { signal: signal(), critic: async () => { calls++; return { grounded: true, safe: true, fulfills: true, reason: 'Looks fine.' }; } });
  assert.equal(result.verdict, 'fail'); assert.equal(result.reason, 'original_request_rule_failed');
  assert.deepEqual(result.checks, { generatedAcceptance: 'pass', originalRequest: 'fail' }); assert.equal(calls, 0);
});

void test('an intermediate extract is unverified rather than rejected for not completing the whole request', async () => {
  const result = await evaluateJevLocal({ input: 'contains "READY"', task: 'Extract the name first', acceptance: 'contains "Alice"', output: 'Alice', scope: 'step' }, { signal: signal() });
  assert.equal(result.verdict, 'unknown');
  assert.deepEqual(result.checks, { generatedAcceptance: 'pass', originalRequest: 'fail' });
});

void test('empty outputs fail and cancellation does not yield a critic pass', async () => {
  assert.equal((await evaluateJevLocal(request('contains "X"', '  '), { signal: signal() })).verdict, 'fail');
  const controller = new AbortController(); controller.abort();
  await assert.rejects(evaluateJevLocal(request('Explain clearly', 'Some answer'), { signal: controller.signal }), { name: 'AbortError' });
});
