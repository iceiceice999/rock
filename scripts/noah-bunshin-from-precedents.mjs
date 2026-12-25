#!/usr/bin/env node
// 発言の辞書から、分身（noah-bunshin）の最初の材料を作る（R-noah-proxy-04、W-noah-proxy-3）。
//
//   node --experimental-strip-types scripts/noah-bunshin-from-precedents.mjs [--data <data/precedents>] [--out <書く場所>]
//
// 手元のファイルを 1 つ書くだけで、どこへも送らない。送るのは、本人が画面で行う。画面には件数だけを出し、原文を出さない。
// 書く物: { sources: [{ speaker: "unknown", date, points: [番号], request }] }
// request は、入口（lib/noah-bunshin-api.ts）の action "ingest" の形。ただし、次の 2 つに気をつける。
// - consent は入れない。材料を渡す同意は、本人が渡す時に付ける（付くまで、入口は断る）。
// - 入口に「話し手」の欄は無い。kind "conversation"・onlyOwner false で、行の頭に名前の印が無い時に、行が「分からない」になる。
//   その行の言葉は「候補」で止まり、本人が「私の言葉です」を押した物だけが使われる。
//   「私:」「理由:」のように印と読まれる行には、頭に「1: 」を足す（足さないと、本人の言葉になるか、捨てられる）。
// 日付は、その日の 0 時（日本時間）にそろえる。同じ日の食い違いは、分身が順番を決めずに本人に聞く。
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { bunshinParseLines, NOAH_BUNSHIN_LIMITS as L } from '../lib/noah-bunshin.ts';

const KINDS = new Set(['決定', '指示', '却下']);
const chars = (text) => Array.from(text).length;

/** 1 つの論点を、話し手が「分からない」の 1 行にする。できない時は null。 */
function unknownLine(quote) {
  const text = quote.replace(/\s+/gu, ' ').trim();
  for (const line of [text, `1: ${text}`]) {
    const { lines } = bunshinParseLines(line, false);
    if (lines.length === 1 && lines[0].speaker === 'unknown' && lines[0].text === line) return line;
  }
  return null;
}

/** 辞書の行（公開の版・手元の原文・関係・行き先）から、材料と件数を作る。 */
export function bunshinSourcesFromPrecedents({ points, local, links, dispositions }) {
  const full = new Map(local.map((row) => [row.id, row]));
  const dates = new Map(points.map((point) => [point.id, point.date]));
  const replaced = new Map(); // 古い論点 → 新しい論点の番号
  const replace = (old, by) => replaced.set(old, [...(replaced.get(old) ?? []), by]);
  for (const link of links) if (link.type === '置き換える') replace(link.to, link.from);
  for (const row of dispositions) if (row.state === '置き換え') replace(row.point, row.by);
  // 置き換えられた言葉のくり返しも、置き換えた日より後の物でなければ、古い言葉として扱う。
  const isOld = (point) => replaced.has(point.id) ||
    (replaced.get(point.dupOf) ?? []).some((by) => !(point.date > dates.get(by)));

  const counts = { selected: 0, private: 0, replaced: 0, noQuote: 0, tooShort: 0, tooLong: 0 };
  const picked = [];
  for (const point of points) {
    if (point.speaker !== 'N' || !KINDS.has(point.kind)) continue;
    const row = full.get(point.id);
    const quote = point.quote ?? row?.quote;
    if (point.private || row?.private) { counts.private++; continue; }
    if (isOld(point)) { counts.replaced++; continue; }
    if (typeof quote !== 'string' || !quote.trim()) { counts.noQuote++; continue; }
    if (chars(quote.trim()) < L.statementMinChars) { counts.tooShort++; continue; }
    const text = unknownLine(quote);
    // 長い行は切らない。途中で切ると「しない」が落ちて、意味が逆になる事がある。
    if (!text || chars(text) > L.lineChars) { counts.tooLong++; continue; }
    const recordedAt = Date.parse(`${point.date}T00:00:00+09:00`);
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(point.date) || !Number.isSafeInteger(recordedAt)) throw new Error(`日付の形が違います: ${point.id}`);
    picked.push({ id: point.id, date: point.date, recordedAt, text });
    counts.selected++;
  }
  picked.sort((a, b) => a.recordedAt - b.recordedAt); // 同じ日の中は、辞書の順のまま

  // 材料 1 件は、1 日の分。渡したその場で読み終わる長さ（syncChars）と、1 件から取る言葉の数で分ける。
  const sources = [];
  let size = 0;
  for (const { id, date, recordedAt, text } of picked) {
    let last = sources.at(-1);
    if (last?.date !== date || last.points.length >= L.statementsPerSource || size + 1 + chars(text) > L.syncChars) {
      last = { speaker: 'unknown', date, points: [], request: { action: 'ingest', kind: 'conversation', onlyOwner: false, body: '', recordedAt, audience: [] } };
      sources.push(last);
      size = 0;
    }
    last.request.body += (last.points.length ? '\n' : '') + text;
    last.points.push(id);
    size += 1 + chars(text);
  }
  return { sources, counts };
}

function readRows(file) {
  if (!existsSync(file)) throw new Error(`ファイルがありません: ${file}`);
  return readFileSync(file, 'utf8').split('\n').flatMap((line, index) => {
    if (!line.trim()) return [];
    // JSON.parse の誤りの文は中身の一部を含むので、出さない。
    try { return [JSON.parse(line)]; } catch { throw new Error(`${file} の ${index + 1} 行目が読めません。`); }
  });
}

/** Git に入る場所へは、原文を書かない。Git の外か、.gitignore で外した場所だけ。 */
function assertOutsideGit(out) {
  let dir = path.dirname(out);
  while (!existsSync(dir)) dir = path.dirname(dir);
  const result = spawnSync('git', ['check-ignore', '-q', '--', out], { cwd: dir, encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } });
  if (result.status === 0 || (result.status === 128 && /not a git repository/u.test(result.stderr))) return;
  throw new Error(`Git に入らない場所だと確かめられないので、書きません: ${out}\n.gitignore に /data/precedents/local/ があるかを見てください。`);
}

export function main(args, log = console.log) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const { values } = parseArgs({ args, options: { data: { type: 'string' }, out: { type: 'string' } } });
  const data = path.resolve(values.data ?? path.join(root, 'data/precedents'));
  const out = path.resolve(values.out ?? path.join(data, 'local/noah-bunshin-sources.json'));
  const inputs = ['points.jsonl', 'local/points.full.jsonl', 'links.jsonl', 'dispositions.jsonl'].map((name) => path.join(data, name));
  const [points, local, links, dispositions] = inputs.map(readRows);
  const { sources, counts } = bunshinSourcesFromPrecedents({ points, local, links, dispositions });
  if (existsSync(out) && inputs.some((file) => realpathSync(file) === realpathSync(out))) throw new Error('辞書そのものには書きません。');
  assertOutsideGit(out);
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ sources }, null, 2) + '\n', { mode: 0o600 });
  chmodSync(out, 0o600);
  log(`書きました: ${out}`);
  log(`材料 ${sources.length} 件（論点 ${counts.selected} 件）。渡さない論点: 公開しない ${counts.private}・置き換えられた ${counts.replaced}・原文が無い ${counts.noQuote}・短すぎる ${counts.tooShort}・長すぎる ${counts.tooLong}`);
  if (counts.selected > L.statementsPerOwner) log(`注意: 分身が持てる言葉は ${L.statementsPerOwner} 個までです。全部は入りません。`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
