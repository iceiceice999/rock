import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateRows, scorePhoneAnswer, worksOf } from '../toolkits/eve-phone/eval.mjs';

const request = 'Search for the source. Do not write anything. Follow this rule.';

void test('works-only hand rows keep the legacy aggregate score', () => {
  const row = { lang: 'en', request, works: ['search'] };
  const score = scorePhoneAnswer(row, JSON.stringify([['search'], 'no', 'rule']));

  assert.equal(worksOf([['write', 'search'], ['search']]), 'search+write');
  assert.equal(score.want, 'search');
  assert.equal(score.got, 'search');
  assert.equal(score.works, true);
  assert.equal(score.strictApplicable, false);
});

void test('labelled JSONL is strict about line and work order', () => {
  const row = {
    lang: 'en',
    request,
    labels: [['search', 'code'], 'no', 'rule'],
  };
  const score = scorePhoneAnswer(row, JSON.stringify([['code', 'search'], 'no', 'rule']));

  // The old works aggregate still passes, but the full request must fail.
  assert.equal(score.works, true);
  assert.equal(score.strict, false);
  assert.equal(score.status, 'wrong');
  assert.deepEqual(score.errors.find(error => error.kind === 'order-mismatch'), {
    line: 1,
    kind: 'order-mismatch',
    expected: ['search', 'code'],
    actual: ['code', 'search'],
  });
});

void test('no and rule mismatches have distinct diagnostics', () => {
  const row = {
    lang: 'en',
    request,
    labels: [['search'], 'no', 'rule'],
  };
  const score = scorePhoneAnswer(row, JSON.stringify([['search'], 'rule', 'no']));
  const kinds = score.errors.map(error => error.kind);

  assert.equal(score.strict, false);
  assert.ok(kinds.includes('no-mismatch'));
  assert.ok(kinds.includes('rule-mismatch'));
  assert.equal(score.errors.find(error => error.kind === 'no-mismatch').line, 2);
  assert.equal(score.errors.find(error => error.kind === 'rule-mismatch').line, 3);
});

void test('missing and malformed model outputs are incorrect with line counts', () => {
  const row = { lang: 'en', request, labels: [['search'], 'no', 'rule'] };
  const missing = scorePhoneAnswer(row, '');
  const short = scorePhoneAnswer(row, JSON.stringify([['search'], 'no']));
  const malformed = scorePhoneAnswer(row, '{not-json');

  assert.equal(missing.status, 'missing');
  assert.equal(missing.works, false);
  assert.equal(missing.errors[0].reason, 'no-output');
  assert.equal(short.status, 'malformed');
  assert.equal(short.expectedLines, 3);
  assert.equal(malformed.status, 'malformed');
  assert.equal(malformed.works, false);
});

void test('evaluateRows supports deterministic offline mocks and explicit denominators', async () => {
  const labelled = { lang: 'en', request, labels: [['search'], 'no', 'rule'] };
  const hand = { lang: 'en', request: 'Search for the source.', works: ['search'] };
  const rows = [
    hand,
    labelled,
    { ...labelled, request: 'Search for the source. Do not write anything. Follow this rule.' },
    { ...labelled, request: 'Search for the source. Do not write anything. Follow this rule.' },
  ];
  const answers = [
    JSON.stringify([['search']]),
    JSON.stringify([['search'], 'no', 'rule']),
    JSON.stringify([['search'], 'rule', 'no']),
    '{broken',
  ];
  let at = 0;
  const result = await evaluateRows(rows, async () => ({ content: answers[at++], tokens_predicted: 3 }), { model: 'mock' });
  const sum = result.sum.en;

  assert.equal(result.model, 'mock');
  assert.equal(sum.n, 4);
  assert.equal(sum.works, 3); // hand + exact labelled + aggregate-only line-order mismatch
  assert.equal(sum.worksTotal, 4);
  assert.equal(sum.strict, 1);
  assert.equal(sum.strictTotal, 3);
  assert.equal(sum.strictLines, 4);
  assert.equal(sum.strictLinesTotal, 9);
  assert.equal(result.wrong.length, 2);
  assert.ok(result.wrong.some(row => row.errors.some(error => error.kind === 'no-mismatch')));
  assert.ok(result.wrong.some(row => row.errors.some(error => error.kind === 'malformed')));
});

void test('採点前に全問を検査し、手元のモデルからの転送を許さない', async t => {
  const fs = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const paths = await import('node:path');
  const { runCli } = await import('../toolkits/eve-phone/eval.mjs');
  const dir = fs.mkdtempSync(paths.join(tmpdir(), 'phone-eval-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const path = paths.join(dir, 'data.json');
  const evaluate = (rows, port = '8099') => {
    fs.writeFileSync(path, JSON.stringify(rows));
    return runCli(['--port=' + port, '--data=' + path]);
  };
  const post = t.mock.method(globalThis, 'fetch', (url, options) => {
    assert.equal(url, 'http://127.0.0.1:8099/completion');
    assert.equal(options.redirect, 'error');
    assert.equal(options.method, 'POST');
    assert.ok(options.signal instanceof AbortSignal);
    return Promise.resolve(Response.json({ content: '[["write"]]' }));
  });
  const ok = ['ja', '案内文を書いて。', ['write']];
  for (const port of ['0', '65536', '80/path', '1e3']) await assert.rejects(evaluate([ok], port), /ポート/u);
  for (const bad of [['__proto__', 'x', []], ['ja', 'a'.repeat(1201), []], ['zh', ' ', []], ['en', 'hello', ['bad']]]) {
    await assert.rejects(evaluate([ok, bad]), /確認/u);
  }
  await assert.rejects(evaluate([]), /ありません/u);
  assert.equal(post.mock.callCount(), 0);
  assert.equal((await evaluate([ok])).sum.ja.works, 1);
  assert.equal(post.mock.callCount(), 1);
});
