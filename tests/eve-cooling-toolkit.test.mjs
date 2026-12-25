// 冷える道の試し（作業票 241、R-eve-agent-engineering-04）の道具。モデルも通信も使わず、小さい作り物の入力で確かめる。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { KINDS, writeJsonl } from '../toolkits/eve-cooling/common.mjs';
import { collect, robotsAllows, textProblem } from '../toolkits/eve-cooling/collect.mjs';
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

void test('かたまりの分け方: 学習用だけに 1,500 文字の切れを足し、500 文字に足りない端は捨てる', () => {
  const long = text(100, 100).slice(0, 3_400);
  const train = rowsOf('0a', long), evaluation = rowsOf('af', long);
  assert.equal(train.filter((r) => r.source === 'slice').length, 2);
  assert.ok(evaluation.length > 1 && evaluation.every((r) => r.source === 'part' && r.maxTokens === 900));
  assert.deepEqual(rowsOf('af', line(1)).map((r) => [r.user, r.maxTokens]), [[`規約の文:\n${line(1)}`, 1_200]]);
  const count = countRows([...train, ...evaluation]);
  assert.deepEqual([count.train.docs, count.train.slice, count.eval.docs, count.eval.slice], [1, 2, 1, 0]);
});

void test('採点は決まった数を返し、2 回流しても同じ', async () => {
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

void test('返事が足りない時は止まり、途中までと言った時だけ、そろった分を数える', async () => {
  const docs = { aa: text(1, 5), bb: text(1, 5) };
  const expected = Object.entries(docs).flatMap(([doc, t]) => rowsOf(doc, t));
  const replies = [{ doc: 'aa', source: 'part', index: 0, reply: '読めません', seconds: 1, newTokens: 3 }];
  await assert.rejects(grade(expected, replies, (doc) => docs[doc]), /1 個足りません/u);
  const { summary } = await grade(expected, replies, (doc) => docs[doc], { partial: true });
  assert.deepEqual([summary.complete, summary.missingChunks, summary.jsonOk, summary.chunk.passed, summary.chunk.total, summary.doc.total], [false, 1, 0, 0, 1, 1]);
});

void test('学習の答えには、確かめに通った項目だけが残る', () => {
  assert.deepEqual(JSON.parse(answerOf(reply(1, 99), text(1, 5))), JSON.parse(reply(1)));
  assert.equal(answerOf(reply(99), text(1, 5)), null);
  assert.equal(answerOf('読めません', text(1, 5)), null);
});

void test('robots.txt が断った頁と、条件に合わない文は使わない', () => {
  const robots = 'User-agent: other\nDisallow: /\n\nUser-agent: *\nDisallow: /private\nAllow: /private/terms$\nDisallow: /*?q=';
  assert.deepEqual(['/terms', '/private/a', '/private/terms', '/terms?q=1'].map((p) => robotsAllows(robots, p)), [true, false, true, false]);
  assert.equal(robotsAllows('User-agent: *\nDisallow:', '/terms'), true);
  assert.match(textProblem('規約'), /短い/u);
  assert.match(textProblem('規'.repeat(60_001)), /長い/u);
  assert.equal(textProblem('規約'.repeat(2_000)), null);
});

void test('学習の例は、返事が足りない時は作らずに止まり、途中までと言った時だけ作る', (t) => {
  const work = mkdtempSync(join(tmpdir(), 'eve-cooling-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const rows = Array.from({ length: 82 }, (_, index) => ({ doc: '0a', split: 'train', source: 'part', index, system: 's', user: 'u' }));
  writeJsonl(`${work}/chunks.jsonl`, [...rows, { ...rows[0], doc: 'af', split: 'eval' }]);
  writeJsonl(`${work}/docs/0a.txt`, [text(1, 5)]);
  const run = (count, ...more) => {
    writeJsonl(`${work}/replies/ref-train.jsonl`, rows.slice(0, count).map((r) => ({ ...r, reply: reply(1) })));
    return spawnSync(process.execPath, ['--experimental-strip-types', fileURLToPath(new URL('toolkits/eve-cooling/make_train.mjs', root)), '--work', work, ...more], { encoding: 'utf8' });
  };
  // 81 個は使える例の下限（80 個）を超えるが、1 個足りないので止まる。
  const stopped = run(81);
  assert.notEqual(stopped.status, 0);
  assert.match(stopped.stderr, /返事が 1 個足りません（82 個のうち）/u);
  assert.equal(existsSync(`${work}/train.jsonl`), false);
  const partial = run(81, '--partial', 'yes');
  assert.equal(partial.status, 0, partial.stderr);
  assert.deepEqual(JSON.parse(partial.stdout), { used: 81, discarded: 0, missingChunks: 1 });
  const full = run(82);
  assert.equal(full.status, 0, full.stderr);
  assert.deepEqual(JSON.parse(full.stdout), { used: 82, discarded: 0, missingChunks: 0 });
});

/** 通信しない偽の取り寄せ。pages は URL ごとの { body, to（転送先） }。無い頁は 404。 */
const fakeGet = (pages, calls) => async (url) => {
  calls.push(String(url));
  const page = pages[String(url)];
  const response = new Response(page?.body ?? '', { status: page ? 200 : 404 });
  Object.defineProperty(response, 'url', { value: page?.to ?? String(url) });
  return response;
};
const collecting = (t) => {
  const work = mkdtempSync(join(tmpdir(), 'eve-cooling-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const list = `${work}/corpus.json`, calls = [], logs = [];
  const run = (urls, pages, sleep = async () => {}) => collect({ candidates: Object.fromEntries(KINDS.map((k, i) => [k, i ? [] : urls])), list, work, get: fakeGet(pages, calls), sleep, log: (l) => logs.push(l) });
  return { work, list, calls, logs, run, read: () => JSON.parse(readFileSync(list, 'utf8')) };
};
const terms = (name) => `${name}規約`.repeat(1_500);

void test('集める道具は 1 頁ごとに一覧を書き、途中で落ちても同じ頁を読み直さない', async (t) => {
  const { work, list, calls, logs, run, read } = collecting(t);
  const a = 'https://a.example/terms', b = 'https://b.example/terms';
  const pages = { [a]: { body: terms('甲') }, [b]: { body: terms('乙') } };
  // 1 頁目が取れた後の待ち時間（2 回目の sleep）で落とす。
  let sleeps = 0;
  await assert.rejects(run([a, b], pages, async () => { if (++sleeps === 2) throw new Error('落ちた'); }), /落ちた/u);
  const first = read();
  assert.deepEqual(first.map((c) => c.url), [a]);
  await run([a, b], pages);
  assert.equal(calls.filter((c) => c === a).length, 1);
  assert.deepEqual(read().map((c) => c.url), [a, b]);
  assert.deepEqual(read()[0], first[0]);
  // 文が手元に無くても、今ある記録は消えない。中身が変わった頁は使わず、記録もそのまま。
  const before = readFileSync(list, 'utf8');
  rmSync(`${work}/docs`, { recursive: true });
  await run([a, b], { ...pages, [b]: { body: terms('丙') } });
  assert.equal(readFileSync(list, 'utf8'), before);
  assert.deepEqual(readdirSync(`${work}/docs`), [`${first[0].sha256}.txt`]);
  assert.match(logs.at(-1), /記録と中身が違う/u);
});

void test('転送先が https でない頁と、転送先の robots.txt が断る頁は使わない', async (t) => {
  const { calls, logs, run, read } = collecting(t);
  const from = (n) => `https://from${n}.example/terms`;
  const deny = { body: 'User-agent: *\nDisallow: /private' };
  await run([1, 2, 3, 4].map(from), {
    [from(1)]: { body: terms('甲'), to: 'http://plain.example/terms' },
    [from(2)]: { body: terms('乙'), to: 'https://to.example/private/terms' },
    'https://to.example/robots.txt': deny,
    [from(3)]: { body: terms('丙'), to: 'https://from3.example/private/terms' },
    'https://from3.example/robots.txt': deny,
    [from(4)]: { body: terms('丁'), to: 'https://to.example/terms' },
  });
  assert.match(logs[0], /転送先が https ではない/u);
  assert.match(logs[1], /転送先の robots\.txt が断っている/u);
  assert.match(logs[2], /転送先の robots\.txt が断っている/u);
  assert.deepEqual(read().map((c) => c.url), [from(4)]);
  assert.ok(!calls.some((c) => c.startsWith('http:')));
  assert.equal(calls.filter((c) => c === 'https://from3.example/robots.txt').length, 1);
});

void test('Git に入れる一覧には、出どころと数だけがあり、規約の文は無い', () => {
  const corpus = JSON.parse(readFileSync(new URL('toolkits/eve-cooling/corpus.json', root), 'utf8'));
  for (const c of corpus) {
    assert.deepEqual(Object.keys(c), ['url', 'kind', 'fetchedAt', 'chars', 'sha256']);
    assert.ok(c.url.startsWith('https://') && KINDS.includes(c.kind) && /^[0-9a-f]{64}$/u.test(c.sha256));
  }
  assert.equal(new Set(corpus.map((c) => c.sha256)).size, corpus.length);
});

void test('本番のコード（lib・app）は、冷える道の道具を使っていない', () => {
  for (const dir of ['lib', 'app']) {
    for (const name of readdirSync(new URL(`${dir}/`, root), { recursive: true, encoding: 'utf8' })) {
      if (!/\.(?:[cm]?[jt]sx?|json)$/u.test(name)) continue;
      assert.ok(!readFileSync(new URL(`${dir}/${name}`, root), 'utf8').includes('eve-cooling'), `${dir}/${name}`);
    }
  }
});
