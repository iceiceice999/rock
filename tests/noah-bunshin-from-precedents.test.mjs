import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { bunshinRequestsFromPrecedents } from '../scripts/noah-bunshin-from-precedents.mjs';
import { NOAH_BUNSHIN_LIMITS as L, NOAH_BUNSHIN_POINTS as P } from '../lib/noah-bunshin.ts';
import { bunshinWorld, NOW } from './fixtures/noah/bunshin.mjs';

const script = fileURLToPath(new URL('../scripts/noah-bunshin-from-precedents.mjs', import.meta.url));
// 文は全部、試験のための偽の文。
const row = (id, quote, extra = {}) => ({ id, date: '2026-12-10', speaker: 'N', kind: '決定', quote, ...extra });
const held = ({ quote: _quote, ...point }) => ({ ...point, quote: null, quoteHeld: true });
const build = (rows, { links = [], dispositions = [], points = rows.map(held) } = {}) =>
  bunshinRequestsFromPrecedents({ points, local: rows, links, dispositions, madeAt: NOW });
const pointsOf = ({ requests }) => requests.flatMap(({ points }) => points);
const ids = (result) => pointsOf(result).map(({ id }) => id);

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
  assert.deepEqual(ids(result), ['back', 'new', 'wide']);
  assert.equal(result.counts.replaced, 3);
  assert.deepEqual(pointsOf(result).map(({ replaces }) => replaces), [[], ['old', 'old2'], []]);
});

void test('論点 1 つを、番号・日付・種類・原文・読み・会話のまま、1 つの行にする', () => {
  const result = build([
    row('a', '私: 見本の箱は\n青い色にする', { reading: '見本の箱の色を青に決めた', source: { chat: 'c1' } }),
    row('b', '見本の棚は二段の形にしない', { kind: '却下' }),
  ]);
  assert.deepEqual(pointsOf(result), [
    { id: 'a', date: '2026-12-10', speaker: 'N', kind: '決定', quote: '私: 見本の箱は 青い色にする', reading: '見本の箱の色を青に決めた', replaces: [], chat: 'c1' },
    { id: 'b', date: '2026-12-10', speaker: 'N', kind: '却下', quote: '見本の棚は二段の形にしない', reading: null, replaces: [], chat: null },
  ]);
  assert.deepEqual(result.requests.map(({ action, kind, madeAt, ids: all, consent }) => [action, kind, madeAt, all, consent]),
    [['ingest', 'conversation', NOW, ['a', 'b'], undefined]]);
});

void test('ぶつかったままの論点は、両方とも渡さない', () => {
  const rows = [row('a', '見本の箱は青い色にする'), row('b', '見本の箱は赤い色にする'), row('c', '見本の棚は二段の形にする')];
  const result = build(rows, { links: [{ from: 'a', to: 'b', type: 'ぶつかる' }, { from: 'c', to: 'x', type: 'ぶつかる' }] });
  assert.deepEqual(ids(result), ['c']);
  assert.equal(result.counts.clash, 2);
});

void test('新しい日から並べる。日付の形が違う物では止まる。渡す物が無くても、空の 1 件を作る', () => {
  assert.deepEqual(ids(build([row('a', '見本の棚は二段の形にする'), row('b', '見本の箱は青い色にする', { date: '2026-12-12' })])), ['b', 'a']);
  for (const date of ['12/10', '2026-02-30']) assert.throws(() => build([row('x', '見本の箱は青い色にする', { date })]), /日付の形が違います: x/u);
  assert.deepEqual(build([]).requests.map(({ ids: all, points }) => [all, points]), [[[], []]]);
});

void test('短すぎる・長すぎる・原文が無い・長い番号が入った論点を落とし、1 回に渡す量と全部の数を上限に収める', () => {
  const edge = build([
    row('short', '箱'.repeat(L.statementMinChars - 1)), row('min', '箱'.repeat(L.statementMinChars)),
    row('max', '箱'.repeat(P.quoteChars)), row('long', '箱'.repeat(P.quoteChars + 1)), row('none', null), row('phone', '見本の番号は 000-0000-0000 にする'),
  ]);
  assert.deepEqual(ids(edge), ['min', 'max']);
  assert.deepEqual([edge.counts.tooShort, edge.counts.tooLong, edge.counts.noQuote, edge.counts.notAllowed], [1, 1, 1, 1]);

  const many = build(Array.from({ length: L.statementsPerOwner + 1 }, (_, i) =>
    row(`m${i}`, `${i} 番目の見本`.padEnd(i < 60 ? P.quoteChars : 20, '箱'), { date: i === 7 ? '2026-12-01' : '2026-12-10' })));
  assert.equal(ids(many).length, L.statementsPerOwner);
  assert.equal(many.counts.overLimit, 1);
  assert.ok(!ids(many).includes('m7')); // 落とすのは、一番古い物。
  for (const request of many.requests) {
    assert.ok(request.points.length <= P.perRequest);
    assert.deepEqual(request.ids, ids(many));
    assert.ok(Buffer.byteLength(JSON.stringify({ ...request, consent: true, audience: Array(5).fill('0'.repeat(36)) })) <= L.bodyBytes);
  }
});

void test('入口は、同意が付くまで断り、付いた後は「分からない」の候補で、番号ごとに 1 行で受け取る', async (t) => {
  const { requests: [request] } = build([row('a', '私: 見本の箱は青い色にする')]);
  const w = bunshinWorld(t);
  assert.equal((await w.post({ action: 'create', consent: true })).status, 200);
  assert.equal((await w.post(request)).status, 400);
  const accepted = await w.post({ ...request, consent: true });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  assert.deepEqual(accepted.body.ingest, { state: 'done', statements: 1, droppedLines: 0, points: { added: 1, updated: 0, removed: 0, left: 0 } });
  assert.deepEqual(w.rows('statements').map(({ state, said_at }) => [state, said_at]), [['candidate', Date.UTC(2026, 11, 9, 15)]]);
  assert.deepEqual(w.rows('statement_points').map(({ point_id, speaker }) => [point_id, speaker]), [['a', 'unknown']]);
  assert.equal(w.prompts.length, 0);
});

void test('命令は、手元のファイルを書き、画面には件数だけを出す', (t) => {
  const quote = '見本の箱は青い色にする';
  const dir = dictionary(t, [row('a', quote), row('b', '見本の箱は赤い色にする')], [{ from: 'a', to: 'b', type: '置き換える' }]);
  const result = run('--data', dir);
  assert.equal(result.status, 0, result.stderr);
  const out = path.join(dir, 'local/noah-bunshin-sources.json');
  assert.deepEqual(JSON.parse(readFileSync(out, 'utf8')).requests.flatMap(({ points }) => points.map((point) => point.quote)), [quote]);
  assert.equal(statSync(out).mode & 0o777, 0o600);
  assert.match(result.stdout, /論点 1 件（1 回に分けて渡す）/u);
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
