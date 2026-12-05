// G4（docs/noah/mvp-launch.md の 8 章「巡回」）の数え方。監査（Codex チャット 215）の 6 番: 「200 の disabled を成功に数えない」と「連続 72 時間」。
// 数え方は lib/noah-patrol-record.ts。記録の 1 行は services/noah-patrol-wake/worker.ts が書く。説明は docs/noah/launch-record.md の 3 章。
// 通信はしない。台帳も接続先も、この試験の中の関数（合成のサーバー）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import ts from 'typescript';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { createIntakeTick } from '../lib/noah-intake-api.ts';
import * as wakeLib from '../lib/noah-intake-wake.ts';
import { NOAH_G4, noahMergeWakeLogs, noahPatrolG4, noahWakeLine, noahWakeRecords } from '../lib/noah-patrol-record.ts';
import { fixture, entry, page } from './fixtures/noah/intake.mjs';
import { mcpServer } from './fixtures/noah/mcp-server.mjs';

const { noahWakeOutcome } = wakeLib;
const MINUTE = 60_000, HOUR = 3_600_000;
const WINDOW = NOAH_G4.windowMs / MINUTE; // 4,320 分
/** 試験だけの、合図の鍵（32 文字以上）。本物の鍵ではない。 */
const KEY = 'synthetic-g4-wake-test-key-only-'.repeat(2);
const REGISTRY = 'registry.modelcontextprotocol.io';
/** 分の頭（2026-12-01 00:00 UTC）から n 分目の合図の記録。 */
const START = Date.UTC(2026, 11, 1);
const line = (minute, outcome, status = outcome === 'failed' ? 500 : 200) => ({ event: 'noah-wake', at: START + minute * MINUTE, status, outcome, reason: outcome === 'failed' ? 'http' : null });
const records = (lines) => noahWakeRecords(lines.map((value) => JSON.stringify(value)).join('\n')).records;
/** 0 から n-1 分の記録。skip の分は書かない（記録なし）。pick で、その分の結果を変える。 */
function minutes(n, pick = () => 'ok') {
  const out = [];
  for (let minute = 0; minute < n; minute++) { const outcome = pick(minute); if (outcome) out.push(line(minute, outcome)); }
  return out;
}

void test('G4: a 200 {"disabled":true} wake is closed, never a success, and breaks the 72 hours', () => {
  // 応答ごとの結果。2xx でも、閉じていた（disabled）・形の違う本文は、成功ではない。
  const patrolled = { pages: 1, seen: 100, changed: 3, more: true, probe: { probes: 8 } };
  assert.equal(noahWakeOutcome(200, patrolled), 'ok');
  assert.equal(noahWakeOutcome(200, { pages: 0, seen: 0, changed: 0, more: false }), 'ok', '失敗の後の待ちの間の合図（何もしない 200）は、失敗ではない（spec-97 の 4 章）');
  assert.equal(noahWakeOutcome(200, { disabled: true }), 'closed');
  assert.equal(noahWakeOutcome(200, { disabled: true, pages: 1, seen: 1 }), 'closed', 'disabled があれば、閉じていた');
  for (const [status, body, why] of [
    [500, { pages: 0, seen: 0, error: 'unavailable' }, '台帳を読めなかった'], [503, { error: '…' }, '表を読み書きできない'], [401, { error: 'Unauthorized' }, '鍵が合わない'],
    [302, null, '転送'], [200, null, '本文が読めない（別の頁が 200 を返した）'], [200, ['pages'], '並び'], [200, { ok: true }, '巡回の答えの形でない'],
    [200, { pages: 1, seen: 1, error: 'rate_limited' }, '誤りの符号がある'], [204, null, '本文なし'], [Number.NaN, patrolled, '数でない'],
  ]) assert.equal(noahWakeOutcome(status, body), 'failed', why);

  // 72 時間、ずっと閉じていた。HTTP の 2xx で数えると 100% だが、G4 の数え方では 0%。
  const closed = records(minutes(WINDOW, () => 'closed'));
  const byHttp = closed.filter((record) => record.status >= 200 && record.status < 300).length / closed.length;
  assert.equal(byHttp, 1, 'Cloudflare の画面の「成功」と同じ数え方（2xx）なら、全部が成功に見える');
  const g4 = noahPatrolG4(closed);
  assert.deepEqual([g4.minutes.ok, g4.minutes.closed, g4.percent, g4.passed, g4.closedSpells], [0, WINDOW, 0, false, 1]);
  assert.match(g4.why, /0%/);

  // 72 時間のうち 1 分だけ閉じていた: その 1 分を含む窓は、成功の割合が足りていても、合格にしない（続きが切れる）。
  const once = noahPatrolG4(records(minutes(WINDOW, (minute) => (minute === 30 ? 'closed' : 'ok'))));
  assert.deepEqual([once.window.ok, once.window.closed, once.window.percent, once.passed], [WINDOW - 1, 1, 99.97, false]);
  assert.match(once.why, /閉じていた時間があります/);
  // その後に 1 時間続けて動くと、閉じていた分より後から始まる 72 時間が合格する（いちばん新しい窓を出す）。
  const after = noahPatrolG4(records(minutes(WINDOW + 60, (minute) => (minute === 30 ? 'closed' : 'ok'))));
  assert.equal(after.passed, true);
  assert.deepEqual([after.window.closed, after.window.ok, after.window.from, after.window.to], [0, WINDOW, START + 60 * MINUTE, START + (WINDOW + 60) * MINUTE]);
  assert.ok(after.window.from > START + 30 * MINUTE, '閉じていた分を含まない');
});

void test('G4: 72 hours in a row at 99% or more, counting missing minutes as not success', () => {
  // 境目: 4,320 分の 99% は 4,276.8 分。成功が 4,277 分なら合格、4,276 分なら不合格。記録の無い分も、失敗と同じく成功に数えない。
  const gaps = (n) => (minute) => (minute % 97 === 5 && minute < 97 * n ? null : 'ok');
  const missing43 = noahPatrolG4(records(minutes(WINDOW, gaps(43))));
  assert.deepEqual([missing43.minutes.missing, missing43.window.ok, missing43.passed, missing43.window.percent], [43, 4_277, true, 99]);
  const missing44 = noahPatrolG4(records(minutes(WINDOW, gaps(44))));
  assert.deepEqual([missing44.minutes.missing, missing44.window.ok, missing44.passed, missing44.window.percent], [44, 4_276, false, 98.98]);
  assert.match(missing44.why, /98\.98%/, '上に丸めて 99% に見せない');
  const failed = (n) => (minute) => (minute % 97 === 5 && minute < 97 * n ? 'failed' : 'ok');
  assert.equal(noahPatrolG4(records(minutes(WINDOW, failed(43)))).passed, true);
  assert.equal(noahPatrolG4(records(minutes(WINDOW, failed(44)))).passed, false);

  // 1 回の長い止まり（記録の無い 44 分続き）も、割合で落ちる。いちばん長い止まりを、数で出す。
  const silent = noahPatrolG4(records(minutes(WINDOW, (minute) => (minute >= 1_000 && minute < 1_044 ? null : 'ok'))));
  assert.deepEqual([silent.passed, silent.longestSilenceMinutes, silent.longestFailedMinutes], [false, 44, 0]);

  // 同じ分に 2 つの記録（2 つの Worker が動いた時など）は、悪い方を採る。同じ行が重なっても、1 つに数える。
  const doubled = [...minutes(WINDOW), line(10, 'failed'), line(11, 'closed'), line(12, 'ok')];
  const merged = noahMergeWakeLogs([noahWakeRecords(doubled.map((value) => JSON.stringify(value)).join('\n')), noahWakeRecords(doubled.map((value) => JSON.stringify(value)).join('\n'))]);
  assert.equal(merged.duplicates, doubled.length + 1, '2 回渡した分と、12 分目の同じ行');
  const worst = noahPatrolG4(merged.records);
  assert.deepEqual([worst.minutes.ok, worst.minutes.failed, worst.minutes.closed], [WINDOW - 2, 1, 1]);

  // 72 時間に足りない記録は、合格にしない（理由を出す）。
  const short = noahPatrolG4(records(minutes(71 * 60)));
  assert.deepEqual([short.passed, short.window, short.minutes.ok], [false, null, 71 * 60]);
  assert.match(short.why, /71 時間分しかありません/);
  assert.deepEqual(noahPatrolG4([]), { range: null, minutes: { expected: 0, ok: 0, closed: 0, failed: 0, missing: 0 }, outside: 0, percent: null, longestSilenceMinutes: 0, longestFailedMinutes: 0, closedSpells: 0, window: null, passed: false, why: '合図の記録がありません。' });

  // 見る範囲を決めると、その外の記録は数えず、範囲の中の記録の無い分は、成功に数えない（最後の記録の後も、今までの分は数える）。
  const bounded = noahPatrolG4(records(minutes(WINDOW)), { from: START + 60 * MINUTE, to: START + (WINDOW + 60) * MINUTE });
  assert.deepEqual([bounded.outside, bounded.minutes.expected, bounded.minutes.ok, bounded.minutes.missing, bounded.passed], [60, WINDOW, WINDOW - 60, 60, false]);
  assert.equal(NOAH_G4.minPercent, 99);
});

void test('G4: reading log exports — tail lines, JSON arrays, nested strings; runs without the line are not counted', () => {
  const ok = JSON.stringify(line(0, 'ok')), closed = JSON.stringify(line(1, 'closed'));
  // `wrangler tail --format json`: 1 行 1 出来事。console の 1 行は logs[].message の文字列。
  const tail = (message, outcome = 'ok') => JSON.stringify({ outcome, scriptName: 'noah-patrol-wake', exceptions: [], logs: message ? [{ message: [message], level: 'info', timestamp: 1 }] : [], eventTimestamp: 1, event: { cron: '* * * * *', scheduledTime: 1 } });
  const read = noahWakeRecords([tail(ok), tail(closed), tail(null), 'not json', '', tail(JSON.stringify(line(2, 'failed')), 'exception')].join('\n'));
  assert.deepEqual(read.records.map((record) => record.outcome), ['ok', 'closed', 'failed']);
  // この数え方より前の Worker（1 行を書かない）の実行は、Cloudflare では ok でも、数えない（成功に見せない）。
  assert.deepEqual([read.events, read.unclassified, read.unreadable, read.duplicates], [4, 1, 1, 0]);
  // 書き出しの画面の JSON（並び。JSON に直された中身）と、API の応答（1 つの値の中の入れ子）。
  const array = noahWakeRecords(JSON.stringify([{ source: line(0, 'ok') }, { $metadata: { message: closed } }, { source: { message: 'other' } }]));
  assert.deepEqual([array.records.length, array.events, array.unclassified], [2, 3, 1]);
  const nested = noahWakeRecords(JSON.stringify({ result: { events: { events: [{ source: line(0, 'ok') }, { source: line(1, 'failed') }] } } }));
  assert.deepEqual(nested.records.map((record) => record.outcome), ['ok', 'failed']);
  // 形の違う行は数えない（時刻が無い・結果が知らない値・event が違う）。理由の符号は、知っている物だけを残す。
  for (const bad of [{ ...line(0, 'ok'), at: '1' }, { ...line(0, 'ok'), outcome: 'success' }, { ...line(0, 'ok'), event: 'noah-patrol' }, { ...line(0, 'ok'), at: -1 }]) assert.equal(noahWakeLine(bad), null, JSON.stringify(bad));
  assert.deepEqual(noahWakeLine({ ...line(0, 'failed'), reason: 'https://secret.example', status: 9_999 }), { at: START, outcome: 'failed', status: null, reason: null });
});

/**
 * 専用の Worker（services/noah-patrol-wake/worker.ts）を、手元で動かす（tests/noah-launch-ops.test.mjs と同じ読み方）。
 * console.info の行を受け取れるように、console を渡す。合図の作りは本物（lib/noah-intake-wake.ts）。
 */
function wakeWorker({ fetch, now, lines }) {
  const source = readFileSync(new URL('../services/noah-patrol-wake/worker.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const unit = { exports: {} };
  const context = createContext({ fetch, AbortSignal, Error, String, RegExp, console: { info: (text) => lines.push(text) }, Date: class extends Date { static now() { return now(); } } });
  const require = (id) => { if (id === '../../lib/noah-intake-wake') return wakeLib; throw Error(`専用の Worker が、知らない物を読み込んでいます: ${id}`); };
  runInContext(`(function (exports, require, module) {${code}\n})`, context)(unit.exports, require, unit);
  return unit.exports.default;
}

void test('G4: the wake worker writes one line per run that tells ok, closed and failed apart', async (t) => {
  const agent = mcpServer();
  let registry = () => page([entry(1)]);
  const f = fixture(t, async (url, init) => (new URL(String(url)).hostname === REGISTRY ? registry() : agent.fetch(url, init)));
  // Web の本体の側の 1 行（noah-patrol）は、tests/noah-launch-ops.test.mjs が確かめている。ここでは出さない。
  t.mock.method(console, 'info', () => {});
  const lines = [];
  const tick = (env, config = {}) => createIntakeTick({ ...f.deps, authenticate: async () => { throw Error('UNAUTHORIZED'); }, reviewers: [], flags: parseNoahFlags(env), wakeKey: KEY, ...config });
  const through = (handler) => async (url, init) => handler(new Request(url, { method: init.method, body: init.body, headers: init.headers }));
  // 実行ごとに、cron の予定の時刻（1 分ずつ）を渡す。1 回だけ、予定の時刻を持たない実行を混ぜる。
  let minute = 0;
  const run = (fetch, env = {}, event = { scheduledTime: START + minute++ * MINUTE }) => wakeWorker({ fetch, now: () => f.time(), lines }).scheduled(event, { NOAH_ORIGIN: 'noah.test', NOAH_PATROL_WAKE_KEY: KEY, ...env });
  const last = () => JSON.parse(lines.at(-1));

  // 巡回が閉じている: Web の本体は 200 {"disabled":true}。実行は失敗にしない（前からの決まり）が、1 行は closed。
  await run(through(tick({})));
  assert.deepEqual(last(), { event: 'noah-wake', at: START, status: 200, outcome: 'closed', reason: null });
  // 巡回が開いている: 台帳を読み、握手した 200。ok。
  await run(through(tick({ NOAH_PATROL_ENABLED: 'true' })));
  assert.deepEqual(last(), { event: 'noah-wake', at: START + MINUTE, status: 200, outcome: 'ok', reason: null });
  // 鍵が合わない（401）・台帳が読めない（500）: 実行は失敗。1 行は failed（http）。
  await assert.rejects(run(through(tick({ NOAH_PATROL_ENABLED: 'true' }, { wakeKey: KEY.replace('g4', 'g5') })), {}, {}), /Noah wake HTTP 401/);
  assert.deepEqual([last().status, last().outcome, last().reason], [401, 'failed', 'http']);
  f.advance(2 * HOUR);
  registry = () => new Response('', { status: 503 });
  await assert.rejects(run(through(tick({ NOAH_PATROL_ENABLED: 'true' }))), /Noah wake HTTP 500/);
  assert.deepEqual([last().status, last().outcome, last().reason], [500, 'failed', 'http']);
  // 行き先を取り違えて、別の頁が 200 を返した: 成功に見せない（実行も失敗）。
  await assert.rejects(run(async () => new Response('<!doctype html><title>Noah</title>', { status: 200 })), /Noah wake unexpected response/);
  assert.deepEqual([last().status, last().outcome, last().reason], [200, 'failed', 'body']);
  await assert.rejects(run(async () => Response.json({ ok: true })), /Noah wake unexpected response/);
  // 送れなかった（相手に届かない）・設定が違う: 0 と failed。設定が違う時は、送らない。
  await assert.rejects(run(async () => { throw new TypeError('fetch failed'); }), /fetch failed/);
  assert.deepEqual([last().status, last().outcome, last().reason], [0, 'failed', 'network']);
  let sent = 0;
  await assert.rejects(run(async () => { sent++; return Response.json({ disabled: true }); }, { NOAH_PATROL_WAKE_KEY: 'short' }), /Invalid Noah wake configuration/);
  assert.deepEqual([sent, last().outcome, last().reason], [0, 'failed', 'config']);

  // 1 行の形: 決まった 5 つの項目だけ。鍵・行き先・本文は書かない。予定の時刻が無い時は、今の時刻。
  for (const text of lines) {
    const parsed = JSON.parse(text);
    assert.deepEqual(Object.keys(parsed), ['event', 'at', 'status', 'outcome', 'reason']);
    for (const secret of [KEY, 'noah.test', 'disabled', 'Unauthorized']) assert.equal(text.includes(secret), false, `${secret}: ${text}`);
  }
  assert.equal(JSON.parse(lines[2]).at, f.time() - 2 * HOUR, '予定の時刻が無い時は、合図を送った時刻');
  // 書いた行は、そのまま G4 の記録として読める（tail の形でも）。
  const exported = lines.map((text) => JSON.stringify({ outcome: 'ok', scriptName: 'noah-patrol-wake', logs: [{ message: [text], level: 'info' }] })).join('\n');
  const log = noahWakeRecords(exported);
  assert.deepEqual([log.records.length, log.unclassified], [lines.length, 0]);
  assert.deepEqual(log.records.map((record) => record.outcome).sort(), ['closed', 'failed', 'failed', 'failed', 'failed', 'failed', 'failed', 'ok']);
});
