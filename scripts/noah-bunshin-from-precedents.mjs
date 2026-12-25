#!/usr/bin/env node
// 発言の辞書から、分身（noah-bunshin）の写しに渡すファイルを作る（R-noah-proxy-04・10、W-noah-proxy-3）。
//
//   node --experimental-strip-types scripts/noah-bunshin-from-precedents.mjs [--data <data/precedents>] [--out <書く場所>]
//
// 手元のファイルを 1 つ書くだけで、どこへも送らない。送るのは、本人が画面で行う。画面には件数だけを出し、原文を出さない。
// 書く物: { madeAt, requests: [入口（lib/noah-bunshin-api.ts）の action "ingest" の、論点の形] }
// - 論点 1 つが、分身の言葉 1 つになる。番号・日付・種類・原文・読み・置き換えの関係を、辞書のまま渡す。
// - ids は、今の辞書から渡す番号の全部。入口は、ids に無い番号を、写しでも使わなくする。だから、辞書を直したら流し直して渡すだけでよい。
// - madeAt は、このファイルを作った時刻。前に渡した物より古いファイルを、入口は断る。
// - 話し手 N は、運営の 2 人のどちらかを分けていない。だから入口は「分からない」の候補で止め、本人が「私の言葉です」を押した物だけを使う。
// - consent は入れない。材料を渡す同意と、見せる相手は、本人が画面で付ける（付くまで、入口は断る）。
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { bunshinPointAllowed, bunshinPointKinds, bunshinPointTime, NOAH_BUNSHIN_LIMITS as L, NOAH_BUNSHIN_POINTS as P } from '../lib/noah-bunshin.ts';

const chars = (text) => Array.from(text).length;
const tidy = (text) => text.replace(/\s+/gu, ' ').trim();

/** 辞書の行（公開の版・手元の原文・関係・行き先）から、入口へ渡す形と件数を作る。 */
export function bunshinRequestsFromPrecedents({ points, local, links, dispositions, madeAt }) {
  const full = new Map(local.map((row) => [row.id, row]));
  const dates = new Map(points.map((point) => [point.id, point.date]));
  const replaced = new Map(); // 古い論点 → 新しい論点の番号
  const replace = (old, by) => replaced.set(old, [...(replaced.get(old) ?? []), by]);
  for (const link of links) if (link.type === '置き換える') replace(link.to, link.from);
  for (const row of dispositions) if (row.state === '置き換え') replace(row.point, row.by);
  // 置き換えられた言葉のくり返しも、置き換えた日より後の物でなければ、古い言葉として扱う。
  const isOld = (point) => replaced.has(point.id) ||
    (replaced.get(point.dupOf) ?? []).some((by) => !(point.date > dates.get(by)));

  const counts = { selected: 0, private: 0, replaced: 0, clash: 0, noQuote: 0, tooShort: 0, tooLong: 0, notAllowed: 0, overLimit: 0 };
  const picked = [];
  for (const point of points) {
    if (point.speaker !== 'N' || !Object.hasOwn(bunshinPointKinds, point.kind)) continue;
    const row = full.get(point.id);
    const raw = row?.quote ?? point.quote; // 原文の正本は、手元の版。
    if (point.private || row?.private) { counts.private++; continue; }
    if (isOld(point)) { counts.replaced++; continue; }
    if (typeof raw !== 'string' || !raw.trim()) { counts.noQuote++; continue; }
    const quote = tidy(raw);
    if (chars(quote) < L.statementMinChars) { counts.tooShort++; continue; }
    // 長い文は切らない。途中で切ると「しない」が落ちて、意味が逆になる事がある。
    if (chars(quote) > P.quoteChars) { counts.tooLong++; continue; }
    if (!bunshinPointAllowed(quote)) { counts.notAllowed++; continue; }
    if (bunshinPointTime(point.date) === null) throw new Error(`日付の形が違います: ${point.id}`);
    const reading = tidy(row?.reading ?? point.reading ?? '');
    const replaces = [...new Set([...replaced].flatMap(([old, by]) => by.includes(point.id) ? [old] : []))].slice(0, 20);
    picked.push({ id: point.id, date: point.date, speaker: 'N', kind: point.kind, quote,
      reading: reading && chars(reading) <= P.readingChars ? reading : null, replaces, chat: point.source?.chat ?? null });
  }
  // ぶつかったまま決まっていない論点は、両方とも渡さない。分身は、辞書の言葉どうしを比べないため。
  const chosen = new Set(picked.map(({ id }) => id));
  const clash = new Set(links.flatMap((link) => link.type === 'ぶつかる' && chosen.has(link.from) && chosen.has(link.to) ? [link.from, link.to] : []));
  counts.clash = clash.size;
  // 新しい日から渡す。同じ日の中は、辞書の順のまま。入る数を超える分は、古い方を落とす。
  const kept = picked.filter(({ id }) => !clash.has(id)).sort((a, b) => b.date < a.date ? -1 : Number(b.date > a.date));
  counts.overLimit = Math.max(0, kept.length - L.statementsPerOwner);
  kept.length -= counts.overLimit;
  counts.selected = kept.length;

  const ids = kept.map(({ id }) => id);
  const make = () => ({ action: 'ingest', kind: 'conversation', madeAt, ids, points: [] });
  // 渡す論点が 0 でも、1 件は作る（辞書から全部消えた事を、写しに伝えるため）。
  const requests = [make()];
  const size = (value) => Buffer.byteLength(JSON.stringify(value));
  for (const point of kept) {
    let last = requests.at(-1);
    if (last.points.length && (last.points.length >= P.perRequest || size(last) + size(point) + 1 > P.requestBytes)) requests.push(last = make());
    last.points.push(point);
  }
  return { madeAt, requests, counts };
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
  const { madeAt, requests, counts } = bunshinRequestsFromPrecedents({ points, local, links, dispositions, madeAt: Date.now() });
  // まだ無い書き先は、辞書と同じ物ではない。
  const real = (file) => { try { return realpathSync(file); } catch { return null; } };
  if (real(out) !== null && inputs.some((file) => real(file) === real(out))) throw new Error('辞書そのものには書きません。');
  assertOutsideGit(out);
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ madeAt, requests }, null, 2) + '\n', { mode: 0o600 });
  chmodSync(out, 0o600);
  log(`書きました: ${out}`);
  log(`論点 ${counts.selected} 件（${requests.length} 回に分けて渡す）。渡さない論点: 公開しない ${counts.private}・置き換えられた ${counts.replaced}・ぶつかったまま ${counts.clash}・原文が無い ${counts.noQuote}・短すぎる ${counts.tooShort}・長すぎる ${counts.tooLong}・連絡先や長い番号が入っている ${counts.notAllowed}・入る数（${L.statementsPerOwner}）を超えた古い物 ${counts.overLimit}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
