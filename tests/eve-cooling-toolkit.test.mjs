// 冷える道の試し（作業票 241、R-eve-agent-engineering-04）の道具。モデルも通信も使わず、小さい作り物の入力で確かめる。
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { KINDS } from '../toolkits/eve-cooling/common.mjs';
import { robotsAllows, textProblem } from '../toolkits/eve-cooling/collect.mjs';
import { countRows, rowsOf } from '../toolkits/eve-cooling/chunks.mjs';
import { grade } from '../toolkits/eve-cooling/grade.mjs';
import { answerOf } from '../toolkits/eve-cooling/make_train.mjs';
// 採点の 4 つの確かめ（作業票の手順 6）も、ここから一緒に流す。
import '../toolkits/eve-cooling/grade.test.mjs';

const root = new URL('../', import.meta.url);
const line = (i) => `第${i}条 会員は、登録の時に、番号${i}の正しい情報を届け出るものとします。`;
const text = (from, count) => Array.from({ length: count }, (_, i) => line(from + i)).join('\n');
const quote = (i) => `番号${i}の正しい情報を届け出るものとします`;
const reply = (...ids) => JSON.stringify(ids.map((i) => ({ kind: '登録の条件', item: `情報${i}`, quote: quote(i) })));

test('かたまりの分け方: 学習用だけに 1,500 文字の切れを足し、500 文字に足りない端は捨てる', () => {
  const long = text(100, 100).slice(0, 3_400);
  const train = rowsOf('0a', long), evaluation = rowsOf('af', long);
  assert.equal(train.filter((r) => r.source === 'slice').length, 2);
  assert.ok(evaluation.length > 1 && evaluation.every((r) => r.source === 'part' && r.maxTokens === 900));
  assert.deepEqual(rowsOf('af', line(1)).map((r) => [r.user, r.maxTokens]), [[`規約の文:\n${line(1)}`, 1_200]]);
  const count = countRows([...train, ...evaluation]);
  assert.deepEqual([count.train.docs, count.train.slice, count.eval.docs, count.eval.slice], [1, 2, 1, 0]);
});

test('採点は決まった数を返し、2 回流しても同じ', async () => {
  const docs = { aa: text(1, 5), bb: text(1, 5) };
  const expected = Object.entries(docs).flatMap(([doc, t]) => rowsOf(doc, t));
  const replies = [
    { doc: 'aa', source: 'part', index: 0, reply: reply(1, 2, 3), seconds: 2, newTokens: 10 },
    { doc: 'bb', source: 'part', index: 0, reply: reply(1, 99), seconds: 4, newTokens: 30 },
  ];
  const run = () => grade(expected, replies, (doc) => docs[doc]);
  const first = await run();
  assert.deepEqual(await run(), first);
  const { chunk, doc, ...rest } = first.summary;
  // bb は引用が 1 つ合うので、かたまりは通る。3 項目に足りないので、文は通らない。
  assert.deepEqual([chunk.passed, chunk.total, doc.passed, doc.total], [2, 2, 1, 2]);
  assert.deepEqual(rest, { complete: true, missingChunks: 0, jsonOk: 2, kept: 4, dropped: 1, meanSeconds: 3, meanNewTokens: 20 });
});

test('返事が足りない時は止まり、途中までと言った時だけ、そろった分を数える', async () => {
  const docs = { aa: text(1, 5), bb: text(1, 5) };
  const expected = Object.entries(docs).flatMap(([doc, t]) => rowsOf(doc, t));
  const replies = [{ doc: 'aa', source: 'part', index: 0, reply: '読めません', seconds: 1, newTokens: 3 }];
  await assert.rejects(grade(expected, replies, (doc) => docs[doc]), /1 個足りません/u);
  const { summary } = await grade(expected, replies, (doc) => docs[doc], { partial: true });
  assert.deepEqual([summary.complete, summary.missingChunks, summary.jsonOk, summary.chunk.passed, summary.chunk.total, summary.doc.total], [false, 1, 0, 0, 1, 1]);
});

test('学習の答えには、確かめに通った項目だけが残る', () => {
  assert.deepEqual(JSON.parse(answerOf(reply(1, 99), text(1, 5))), JSON.parse(reply(1)));
  assert.equal(answerOf(reply(99), text(1, 5)), null);
  assert.equal(answerOf('読めません', text(1, 5)), null);
});

test('robots.txt が断った頁と、条件に合わない文は使わない', () => {
  const robots = 'User-agent: other\nDisallow: /\n\nUser-agent: *\nDisallow: /private\nAllow: /private/terms$\nDisallow: /*?q=';
  assert.deepEqual(['/terms', '/private/a', '/private/terms', '/terms?q=1'].map((p) => robotsAllows(robots, p)), [true, false, true, false]);
  assert.equal(robotsAllows('User-agent: *\nDisallow:', '/terms'), true);
  assert.match(textProblem('規約'), /短い/u);
  assert.match(textProblem('規'.repeat(60_001)), /長い/u);
  assert.equal(textProblem('規約'.repeat(2_000)), null);
});

test('Git に入れる一覧には、出どころと数だけがあり、規約の文は無い', () => {
  const corpus = JSON.parse(readFileSync(new URL('toolkits/eve-cooling/corpus.json', root), 'utf8'));
  for (const c of corpus) {
    assert.deepEqual(Object.keys(c), ['url', 'kind', 'fetchedAt', 'chars', 'sha256']);
    assert.ok(c.url.startsWith('https://') && KINDS.includes(c.kind) && /^[0-9a-f]{64}$/u.test(c.sha256));
  }
  assert.equal(new Set(corpus.map((c) => c.sha256)).size, corpus.length);
});

test('本番のコード（lib・app）は、冷える道の道具を使っていない', () => {
  for (const dir of ['lib', 'app']) {
    for (const name of readdirSync(new URL(`${dir}/`, root), { recursive: true })) {
      if (!/\.(?:[cm]?[jt]sx?|json)$/u.test(name)) continue;
      assert.ok(!readFileSync(new URL(`${dir}/${name}`, root), 'utf8').includes('eve-cooling'), `${dir}/${name}`);
    }
  }
});
