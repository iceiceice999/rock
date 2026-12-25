import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { bunshinSourcesFromPrecedents } from '../scripts/noah-bunshin-from-precedents.mjs';
import { bunshinParseLines, NOAH_BUNSHIN_LIMITS as L } from '../lib/noah-bunshin.ts';
import { bunshinWorld, NOW } from './fixtures/noah/bunshin.mjs';

const script = fileURLToPath(new URL('../scripts/noah-bunshin-from-precedents.mjs', import.meta.url));
// 文は全部、試験のための偽の文。
const row = (id, quote, extra = {}) => ({ id, date: '2026-12-10', speaker: 'N', kind: '決定', quote, ...extra });
const held = ({ quote: _quote, ...point }) => ({ ...point, quote: null, quoteHeld: true });
const build = (rows, { links = [], dispositions = [], points = rows.map(held) } = {}) =>
  bunshinSourcesFromPrecedents({ points, local: rows, links, dispositions });
const ids = ({ sources }) => sources.flatMap(({ points }) => points);
const linesOf = ({ sources }) => sources.flatMap(({ request }) => bunshinParseLines(request.body, false).lines);

function dictionary(t, rows, links = []) {
  const dir = mkdtempSync(path.join(tmpdir(), 'bunshin-precedents-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(path.join(dir, 'local'));
  const put = (name, items) => writeFileSync(path.join(dir, name), items.map((item) => JSON.stringify(item) + '\n').join(''));
  put('points.jsonl', rows.map(held));
  put('local/points.full.jsonl', rows);
  put('links.jsonl', links);
  put('dispositions.jsonl', []);
  return dir;
}
const run = (...args) => spawnSync(process.execPath, ['--experimental-strip-types', script, ...args], { encoding: 'utf8' });

void test('N の決定・指示・却下だけを選ぶ', () => {
  const result = build([
    row('a', '見本の箱は青い色にする'), row('b', '見本の箱を三つ並べて', { kind: '指示' }), row('c', '見本の箱は丸くしない', { kind: '却下' }),
    ...['理由', '案', '希望', '問い', '事実', '不満', '未決'].map((kind) => row(kind, '選ばれない種類の見本の文', { kind })),
    ...['V1', 'V2', 'R'].map((speaker) => row(speaker, '選ばれない話し手の見本の文', { speaker })),
  ]);
  assert.deepEqual(ids(result), ['a', 'b', 'c']);
  assert.equal(result.counts.selected, 3);
});

void test('公開しない論点は、公開の版と手元の版のどちらに印があっても渡さない', () => {
  const rows = [row('a', '見本の箱は青い色にする'), row('b', '外に出さない見本の文です', { private: true }), row('c', '外に出さない見本の文です')];
  const points = rows.map(held);
  delete points[1].private;
  points[2].private = true;
  const result = build(rows, { points });
  assert.deepEqual(ids(result), ['a']);
  assert.equal(result.counts.private, 2);
  assert.ok(!JSON.stringify(result).includes('外に出さない'));
});

void test('置き換えられた古い方と、その古いくり返しは渡さない。ほかの関係は落とさない', () => {
  const rows = [
    row('old', '見本の箱は赤い色にする'), row('new', '見本の箱は青い色にする', { date: '2026-12-12' }),
    row('again', '見本の箱は赤い色にする', { date: '2026-12-11', dupOf: 'old' }),
    row('back', '見本の箱は赤い色にする', { date: '2026-12-13', dupOf: 'old' }),
    row('old2', '見本の棚は二段の形にする'), row('wide', '見本の札は大きい字にする'),
  ];
  const result = build(rows, {
    links: [{ from: 'new', to: 'old', type: '置き換える' }, { from: 'new', to: 'wide', type: '広げる' }],
    dispositions: [{ point: 'old2', state: '置き換え', by: 'new' }, { point: 'wide', state: '記録だけ' }],
  });
  assert.deepEqual(ids(result), ['wide', 'new', 'back']);
  assert.equal(result.counts.replaced, 3);
});

void test('どの行も「分からない」になり、名前の印に見える行も本人の言葉にならず、捨てられない', () => {
  const result = build([
    row('a', '見本の箱は青い色にする'), row('b', '私: 見本の箱は青い色にする'), row('c', '理由：見本の棚が青いから'),
    row('d', 'me: 見本の箱を並べて'), row('e', '見本の箱は次の形にしない\n理由: 丸い形は転がる'), row('f', '12:30 に見本の箱を並べて'),
  ]);
  const lines = linesOf(result);
  assert.equal(lines.length, 6);
  assert.ok(lines.every(({ speaker }) => speaker === 'unknown'));
  assert.ok(result.sources.every(({ speaker, request }) => speaker === 'unknown' && request.onlyOwner === false && request.kind !== 'typed'));
  assert.equal(result.sources.reduce((sum, { request }) => sum + bunshinParseLines(request.body, false).dropped, 0), 0);
  assert.match(lines[4].text, /形にしない 理由: 丸い形は転がる/u);
});

void test('日ごとに分け、古い日から並べ、日本時間のその日の 0 時を付ける', () => {
  const { sources } = build([row('b', '見本の箱は青い色にする', { date: '2026-12-12', time: '21:55' }), row('a', '見本の棚は二段の形にする')]);
  assert.deepEqual(sources.map(({ date, request }) => [date, request.recordedAt]), [
    ['2026-12-10', Date.UTC(2026, 11, 9, 15)], ['2026-12-12', Date.UTC(2026, 11, 11, 15)],
  ]);
  assert.throws(() => build([row('x', '見本の箱は青い色にする', { date: '12/10' })]), /日付の形が違います: x/u);
});

void test('短すぎる・長すぎる・原文が無い論点を落とし、材料 1 件を上限の中に収める', () => {
  const fill = (n) => Array.from({ length: n }, (_, i) => row(`p${i}`, `${i} 番目の見本`.padEnd(L.lineChars, '箱')));
  const edge = build([
    row('short', '箱'.repeat(L.statementMinChars - 1)), row('min', '箱'.repeat(L.statementMinChars)),
    row('max', '箱'.repeat(L.lineChars)), row('long', '箱'.repeat(L.lineChars + 1)), row('none', null),
  ]);
  assert.deepEqual(ids(edge), ['min', 'max']);
  assert.deepEqual([edge.counts.tooShort, edge.counts.tooLong, edge.counts.noQuote], [1, 1, 1]);

  const many = Array.from({ length: L.statementsPerSource + 1 }, (_, i) => row(`m${i}`, `見本の箱の番号は ${i} にする`));
  assert.deepEqual(build(many).sources.map(({ points }) => points.length), [L.statementsPerSource, 1]);
  for (const { sources } of [build(fill(30)), build(many)]) {
    for (const { request } of sources) {
      assert.ok(Array.from(request.body).length <= L.syncChars);
      assert.ok(request.body.split('\n').length <= L.sourceLines);
      assert.ok(Buffer.byteLength(JSON.stringify({ ...request, consent: true })) <= L.bodyBytes);
    }
  }
  assert.equal(ids(build(fill(30))).length, 30);
});

void test('今の入口は、同意が付くまで断り、付いた後は「候補」で受け取る', async (t) => {
  const quote = '私: 見本の箱は青い色にする';
  const { sources: [{ request }] } = build([row('a', quote)]);
  const w = bunshinWorld(t, { replies: [{ statements: [{ line: 1, quote: '見本の箱は青い色にする', kind: 'decision' }] }] });
  assert.equal((await w.post({ action: 'create', consent: true })).status, 200);
  assert.equal((await w.post(request)).status, 400);
  const accepted = await w.post({ ...request, consent: true });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  assert.deepEqual(accepted.body.ingest, { state: 'done', statements: 1, droppedLines: 0 });
  assert.ok(request.recordedAt < NOW);
  assert.deepEqual(w.rows('statements').map(({ state, said_at }) => [state, said_at]), [['candidate', request.recordedAt]]);
});

void test('命令は、手元のファイルを書き、画面には件数だけを出す', (t) => {
  const quote = '見本の箱は青い色にする';
  const dir = dictionary(t, [row('a', quote), row('b', '見本の箱は赤い色にする')], [{ from: 'a', to: 'b', type: '置き換える' }]);
  const result = run('--data', dir);
  assert.equal(result.status, 0, result.stderr);
  const out = path.join(dir, 'local/noah-bunshin-sources.json');
  assert.deepEqual(JSON.parse(readFileSync(out, 'utf8')).sources.map(({ request }) => request.body), [quote]);
  assert.equal(statSync(out).mode & 0o777, 0o600);
  assert.match(result.stdout, /材料 1 件（論点 1 件）/u);
  assert.ok(!(result.stdout + result.stderr).includes('見本の箱'));
});

void test('Git に入る場所・辞書そのもの・読めない辞書では、書かずに止まり、原文も出さない', (t) => {
  const dir = dictionary(t, [row('a', '見本の箱は青い色にする')]);
  const full = path.join(dir, 'local/points.full.jsonl');
  const before = readFileSync(full, 'utf8');
  assert.equal(run('--data', dir, '--out', full).status, 1);
  assert.equal(readFileSync(full, 'utf8'), before);

  assert.equal(spawnSync('git', ['init', '-q', dir]).status, 0);
  const out = path.join(dir, 'local/noah-bunshin-sources.json');
  assert.equal(run('--data', dir).status, 1);
  assert.ok(!existsSync(out));
  writeFileSync(path.join(dir, '.gitignore'), '/local/\n');
  assert.equal(run('--data', dir).status, 0);
  rmSync(out);

  writeFileSync(full, before + '見本の箱は壊れた行\n');
  const broken = run('--data', dir);
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /2 行目が読めません/u);
  assert.ok(!(broken.stdout + broken.stderr).includes('見本の箱'));
  writeFileSync(full, before);
  rmSync(path.join(dir, 'links.jsonl'));
  assert.equal(run('--data', dir).status, 1);
  assert.ok(!existsSync(out));
});

void test('道具は、ネットワークへ送る手段を持たない', () => {
  const source = readFileSync(script, 'utf8');
  assert.doesNotMatch(source, /fetch|https?|WebSocket|node:(?:net|tls|dgram|http2)|curl/iu);
  const allowed = ['node:child_process', 'node:fs', 'node:path', 'node:url', 'node:util', '../lib/noah-bunshin.ts'];
  assert.deepEqual(Array.from(source.matchAll(/from '([^']+)'/gu), ([, name]) => name), allowed);
  assert.deepEqual(Array.from(source.matchAll(/spawnSync\('([^']+)', \['([^']+)'/gu), ([, command, first]) => [command, first]), [['git', 'check-ignore']]);
});
