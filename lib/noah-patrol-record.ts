/**
 * G4（docs/noah/mvp-launch.md の 8 章「巡回」）を、合図の記録から数える。監査（Codex チャット 215、2026-11-26）の 6 番。
 * 数え方の説明は docs/noah/launch-record.md の 3 章。
 *
 * 記録は、巡回を起こす専用の Worker（services/noah-patrol-wake/worker.ts）が、合図 1 回ごとに書く 1 行:
 *   {"event":"noah-wake","at":<予定の時刻（ミリ秒）>,"status":<HTTP。送れなかった時は 0>,"outcome":"ok"|"closed"|"failed","reason":…}
 * Cloudflare の画面の「成功」の数は、巡回が閉じていた回（200 {"disabled":true}）も成功に入れるので、G4 には使わない。
 *
 * 数え方（数は、mvp-launch.md の G4 の候補）:
 * - 1 分を 1 枠にする（cron は毎分）。同じ分に記録が 2 つ以上ある時は、悪い方を採る（failed ＞ closed ＞ ok）。
 * - 成功は ok の枠だけ。closed（閉じていた）・failed・記録の無い枠（missing）は、成功に数えない。
 * - 割合の分母は、見た範囲の全部の枠（記録の無い枠も入る）。
 * - 「連続 72 時間」は、続いた 4,320 枠の中に closed が 0 で、ok が 99% 以上（4,277 枠以上）の時。
 * - noah-wake の行を持たない出来事（この数え方より前の Worker の記録など）は、どの枠にも入れない（成功に見せない）。数だけ返す。
 */
import type { NoahWakeOutcome } from './noah-intake-wake.ts';

/** 数は候補（mvp-launch.md の G4）。 */
export const NOAH_G4 = {
  /** 合図の間隔（専用の Worker の cron は毎分）。 */
  everyMs: 60_000,
  /** 人が触らずに続けて動く長さ。 */
  windowMs: 72 * 3_600_000,
  /** 合図の成功の割合の下限（百分率）。 */
  minPercent: 99,
};

export type NoahWakeRecord = { at: number; outcome: NoahWakeOutcome; status: number | null; reason: string | null };
export type NoahWakeLog = {
  /** 読めた合図の記録（時刻の順。同じ行の重なりは 1 つにした）。 */
  records: NoahWakeRecord[];
  /** 読んだ出来事の数（JSON の行、または JSON の並びの要素）。 */
  events: number;
  /** noah-wake の行を持たない出来事の数（数えない）。 */
  unclassified: number;
  /** JSON として読めなかった行の数。 */
  unreadable: number;
  /** 同じ行の重なり（同じ書き出しを 2 回渡した時など）。 */
  duplicates: number;
};

const OUTCOMES = new Set(['ok', 'closed', 'failed']);
const REASONS = new Set(['config', 'network', 'http', 'body']);
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** noah-wake の 1 行の形を確かめる。形が違えば null（数えない）。 */
export function noahWakeLine(value: unknown): NoahWakeRecord | null {
  if (!object(value) || value.event !== 'noah-wake' || typeof value.at !== 'number' || !Number.isSafeInteger(value.at) || value.at <= 0 || typeof value.outcome !== 'string' || !OUTCOMES.has(value.outcome)) return null;
  const status = typeof value.status === 'number' && Number.isInteger(value.status) && value.status >= 0 && value.status <= 599 ? value.status : null;
  const reason = typeof value.reason === 'string' && REASONS.has(value.reason) ? value.reason : null;
  return { at: value.at, outcome: value.outcome as NoahWakeOutcome, status, reason };
}

/** 1 つの出来事の中から、noah-wake の行を探す。`wrangler tail --format json` の logs[].message の文字列や、書き出しの中で JSON に直された物も読む。 */
function collect(value: unknown, out: NoahWakeRecord[], depth: number, budget: { nodes: number }) {
  if (depth > 8 || --budget.nodes < 0) return;
  if (typeof value === 'string') {
    const text = value.trim();
    if (text.startsWith('{') && text.includes('noah-wake') && text.length <= 4096) {
      try { collect(JSON.parse(text), out, depth + 1, budget); } catch { /* 文の一部が JSON に見えただけ。 */ }
    }
    return;
  }
  if (Array.isArray(value)) { for (const item of value) collect(item, out, depth + 1, budget); return; }
  if (!object(value)) return;
  const line = noahWakeLine(value);
  if (line) { out.push(line); return; }
  for (const item of Object.values(value)) collect(item, out, depth + 1, budget);
}

/**
 * 合図の記録の書き出しを読む。形は 3 つ: JSON の行（1 行 1 出来事。`wrangler tail --format json` など）、JSON の並び（1 要素 1 出来事）、JSON の 1 つの値（中を全部探す）。
 * 読めない行・noah-wake の行を持たない出来事は、数えずに、数だけ返す。
 */
export function noahWakeRecords(text: string): NoahWakeLog {
  const found: NoahWakeRecord[] = [];
  let events = 0, unclassified = 0, unreadable = 0;
  const event = (value: unknown) => {
    events++;
    const before = found.length;
    collect(value, found, 0, { nodes: 10_000 });
    if (found.length === before) unclassified++;
  };
  let whole: unknown, single = false;
  try { whole = JSON.parse(text); single = true; } catch { /* 行ごとに読む。 */ }
  if (single && Array.isArray(whole)) for (const item of whole) event(item);
  else if (single) event(whole);
  else {
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      let value: unknown;
      try { value = JSON.parse(line); } catch { unreadable++; continue; }
      event(value);
    }
  }
  const { records, duplicates } = unique(found);
  return { records, events, unclassified, unreadable, duplicates };
}

/** 同じ行の重なりを 1 つにして、時刻の順に並べる。 */
function unique(found: readonly NoahWakeRecord[]) {
  const seen = new Set<string>(), records: NoahWakeRecord[] = [];
  let duplicates = 0;
  for (const record of found) {
    const key = `${record.at}|${record.outcome}|${record.status}|${record.reason}`;
    if (seen.has(key)) { duplicates++; continue; }
    seen.add(key);
    records.push(record);
  }
  records.sort((a, b) => a.at - b.at);
  return { records, duplicates };
}

/** 書き出しを何回かに分けて取った時に、まとめる（重なった行は 1 つにする）。 */
export function noahMergeWakeLogs(logs: readonly NoahWakeLog[]): NoahWakeLog {
  const { records, duplicates } = unique(logs.flatMap((log) => log.records));
  const sum = (key: 'events' | 'unclassified' | 'unreadable' | 'duplicates') => logs.reduce((total, log) => total + log[key], 0);
  return { records, events: sum('events'), unclassified: sum('unclassified'), unreadable: sum('unreadable'), duplicates: sum('duplicates') + duplicates };
}

export type NoahG4Minutes = { expected: number; ok: number; closed: number; failed: number; missing: number };
export type NoahG4Window = NoahG4Minutes & { from: number; to: number; percent: number; passed: boolean };
export type NoahG4Wake = {
  /** 見た範囲（ミリ秒。to は最後の枠の終わり）。記録が無ければ null。 */
  range: { from: number; to: number } | null;
  minutes: NoahG4Minutes;
  /** 範囲の外にあって、数えなかった記録の数。 */
  outside: number;
  /** ok の枠の割合（百分率。小数 2 桁で切り捨て。上に丸めて 99% に見せない）。範囲が無ければ null。 */
  percent: number | null;
  /** 記録の無い枠が続いた、いちばん長い分数。 */
  longestSilenceMinutes: number;
  /** failed が続いた、いちばん長い分数。 */
  longestFailedMinutes: number;
  /** 閉じていた時間のかたまりの数。 */
  closedSpells: number;
  /** 合格した 72 時間の窓のうち、いちばん新しい物。合格が無ければ、いちばん良い窓（ok の多い順）。範囲が 72 時間に足りなければ null。 */
  window: NoahG4Window | null;
  /** 合図の記録の分の合格（同じ接続先への握手の数と、人が触らなかった事は、別に確かめる。lib/noah-launch-record.ts）。 */
  passed: boolean;
  /** 合格しない理由（1 文）。合格なら null。 */
  why: string | null;
};

const MISSING = 0, OK = 1, CLOSED = 2, FAILED = 3;
const percentOf = (ok: number, expected: number) => Math.floor((ok * 10_000) / expected) / 100;

/** 合図の記録から、G4 の「合図の成功が 99% 以上」と「72 時間続けて」を数える。options.from・to（ミリ秒）で、見る範囲を決められる（to は含まない）。 */
export function noahPatrolG4(records: readonly NoahWakeRecord[], options: { from?: number; to?: number } = {}): NoahG4Wake {
  const every = NOAH_G4.everyMs, size = Math.round(NOAH_G4.windowMs / every);
  const none: NoahG4Minutes = { expected: 0, ok: 0, closed: 0, failed: 0, missing: 0 };
  let first = options.from === undefined ? Infinity : Math.floor(options.from / every);
  let last = options.to === undefined ? -Infinity : Math.floor((options.to - 1) / every);
  for (const record of records) {
    const minute = Math.floor(record.at / every);
    if (options.from === undefined) first = Math.min(first, minute);
    if (options.to === undefined) last = Math.max(last, minute);
  }
  if (!Number.isFinite(first) || !Number.isFinite(last) || last < first) {
    return { range: null, minutes: none, outside: records.length, percent: null, longestSilenceMinutes: 0, longestFailedMinutes: 0, closedSpells: 0, window: null, passed: false, why: '合図の記録がありません。' };
  }
  const span = last - first + 1, cells = new Uint8Array(span);
  let outside = 0;
  for (const record of records) {
    const index = Math.floor(record.at / every) - first;
    if (index < 0 || index >= span) { outside++; continue; }
    const code = record.outcome === 'ok' ? OK : record.outcome === 'closed' ? CLOSED : FAILED;
    if (code > cells[index]) cells[index] = code;
  }
  const minutes = { ...none, expected: span };
  let silence = 0, longestSilence = 0, failing = 0, longestFailed = 0, closedSpells = 0;
  const okPrefix = new Uint32Array(span + 1), closedPrefix = new Uint32Array(span + 1), failedPrefix = new Uint32Array(span + 1);
  for (let i = 0; i < span; i++) {
    const cell = cells[i];
    if (cell === OK) minutes.ok++; else if (cell === CLOSED) minutes.closed++; else if (cell === FAILED) minutes.failed++; else minutes.missing++;
    silence = cell === MISSING ? silence + 1 : 0; longestSilence = Math.max(longestSilence, silence);
    failing = cell === FAILED ? failing + 1 : 0; longestFailed = Math.max(longestFailed, failing);
    if (cell === CLOSED && (i === 0 || cells[i - 1] !== CLOSED)) closedSpells++;
    okPrefix[i + 1] = okPrefix[i] + (cell === OK ? 1 : 0);
    closedPrefix[i + 1] = closedPrefix[i] + (cell === CLOSED ? 1 : 0);
    failedPrefix[i + 1] = failedPrefix[i] + (cell === FAILED ? 1 : 0);
  }
  const base = { range: { from: first * every, to: (last + 1) * every }, minutes, outside, percent: percentOf(minutes.ok, span), longestSilenceMinutes: longestSilence, longestFailedMinutes: longestFailed, closedSpells };
  if (span < size) {
    const hours = Math.floor((span * every) / 360_000) / 10;
    return { ...base, window: null, passed: false, why: `合図の記録が ${hours} 時間分しかありません（72 時間続けた記録が要ります）。` };
  }
  const windowAt = (start: number): NoahG4Window => {
    const ok = okPrefix[start + size] - okPrefix[start], closed = closedPrefix[start + size] - closedPrefix[start], failed = failedPrefix[start + size] - failedPrefix[start];
    return { from: (first + start) * every, to: (first + start + size) * every, expected: size, ok, closed, failed, missing: size - ok - closed - failed, percent: percentOf(ok, size), passed: closed === 0 && ok * 100 >= NOAH_G4.minPercent * size };
  };
  let latestPassing: NoahG4Window | null = null, best: NoahG4Window | null = null;
  for (let start = 0; start + size <= span; start++) {
    const candidate = windowAt(start);
    if (candidate.passed) latestPassing = candidate;
    if (!best || candidate.ok > best.ok || (candidate.ok === best.ok && candidate.closed <= best.closed)) best = candidate;
  }
  if (latestPassing) return { ...base, window: latestPassing, passed: true, why: null };
  const shown = best!;
  const why = shown.closed > 0 && shown.ok * 100 >= NOAH_G4.minPercent * size
    ? 'どの 72 時間にも、巡回が閉じていた時間があります（閉じていた時間は、成功に数えず、続きも切ります）。'
    : `いちばん良い 72 時間でも、合図の成功は ${shown.percent}% です（${NOAH_G4.minPercent}% 以上が要ります。閉じていた・失敗・記録の無い分は、成功に数えません）。`;
  return { ...base, window: shown, passed: false, why };
}
