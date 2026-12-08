/**
 * 負を読む入口（task 176。設計は docs/noah/spec-176-need-resolution.md の 2 章）。
 *
 * SNS が「今欲しい物」を推定する時に使う信号は、検索・閲覧・購入・予定・反応・時間帯などである。Noah は同じ視点を全部持つ。
 * 違いは 3 つ。
 *  1. どの入口も、本人が設定で 1 つずつオンにした時だけ読む（初めは全部オフ）。
 *  2. 読むのは、本人が書き出したファイルか、本人がつないだサービスから、本人の端末の中で。サーバーへは送らない。
 *  3. 読む量は、負を推定するのに要る分だけ（メールは件名だけ、家計は「毎月の支払い」と「手数料」だけ、健康は「睡眠が短い週」のような週の様子だけ）。
 *
 * 読まない入口（同意があっても読まない）: 呼びかけていない時のマイク・裏の録音（部屋の別の人の声が入り、その人は同意していない）、
 * 他のアプリの画面や通知、広告会社などから買った行動のデータ、連絡先、細かい位置の跡、他の人から届いたメッセージの本文。
 *
 * ここは通信も保存も時計もしない。時刻は呼ぶ側が渡す。
 */

import { noahNeedIsCrisis, noahNeedIsSensitive, type NoahRecurrence } from './noah-need-concepts.ts';
import { noahSearchQueryFromUrl } from './noah-need-signals.ts';

/** 声の種類。本人が言った物（told）が一番確かで、測った物（measured）は様子だけを表す。 */
export type NoahNeedVoice = 'told' | 'searched' | 'did' | 'received' | 'measured';

export const NOAH_NEED_EVENT_SOURCES = [
  'pain-entrance', 'eve-talk', 'wish', 'own-post', 'reminder', 'noah-search', 'history-search', 'history-visit',
  'calendar', 'purchase', 'noah-outcome', 'mail', 'screen-time', 'health', 'money',
] as const;
export type NoahNeedEventSource = (typeof NOAH_NEED_EVENT_SOURCES)[number];

export type NoahNeedSourceInfo = {
  label: string;
  /** 設定の画面に出す 1 行。 */
  what: string;
  voice: NoahNeedVoice;
  /** 1 回の重み（0〜1）。 */
  weight: number;
  /** 半減期（日）。 */
  halfLifeDays: number;
  /** 読む窓（日）。毎月の繰り返しを見る入口は長い。 */
  windowDays: number;
  /** この入口の物は、言葉に関係なく慎重（人に見られたくない）とする。 */
  alwaysSensitive: boolean;
};

export const NOAH_NEED_SOURCE_INFO: Readonly<Record<NoahNeedEventSource, NoahNeedSourceInfo>> = Object.freeze({
  'pain-entrance': { label: '困りごとから選ぶ', what: '「困りごとから選ぶ」に話した・書いた文', voice: 'told', weight: 1, halfLifeDays: 21, windowDays: 90, alwaysSensitive: false },
  'eve-talk': { label: 'Eve への話', what: 'Eve に書いた文と、呼びかけかボタンで始めた時の声（端末の中で文字にした物）', voice: 'told', weight: 0.8, halfLifeDays: 14, windowDays: 90, alwaysSensitive: false },
  wish: { label: '願いの入口', what: '願いの入口に書いた「こうなりたい」「作ってほしい」', voice: 'told', weight: 0.9, halfLifeDays: 21, windowDays: 90, alwaysSensitive: false },
  'own-post': { label: '自分の投稿', what: '本人が書き出した、自分の X の投稿（他の人の投稿・リポストは読まない）', voice: 'told', weight: 0.5, halfLifeDays: 21, windowDays: 90, alwaysSensitive: false },
  reminder: { label: 'リマインダーとメモ', what: '本人のリマインダーと To-do の題名・期日・済んだか', voice: 'told', weight: 0.7, halfLifeDays: 14, windowDays: 90, alwaysSensitive: false },
  'noah-search': { label: 'Noah の検索', what: 'Noah の検索窓に打った言葉', voice: 'searched', weight: 0.6, halfLifeDays: 7, windowDays: 90, alwaysSensitive: false },
  'history-search': { label: '検索履歴', what: '本人が Google から書き出した検索の言葉（閲覧した頁は別の入口）', voice: 'searched', weight: 0.35, halfLifeDays: 10, windowDays: 90, alwaysSensitive: false },
  'history-visit': { label: '閲覧した頁の題名', what: '本人が書き出した Chrome の履歴のうち、頁の題名だけ（URL は残さない）', voice: 'did', weight: 0.15, halfLifeDays: 7, windowDays: 30, alwaysSensitive: false },
  calendar: { label: '予定', what: '本人がつないだカレンダーの予定の題名・日時・繰り返し', voice: 'did', weight: 0.5, halfLifeDays: 14, windowDays: 120, alwaysSensitive: false },
  purchase: { label: '買った記録', what: '本人が書き出した通販の注文の品名・日付・金額', voice: 'did', weight: 0.5, halfLifeDays: 30, windowDays: 180, alwaysSensitive: false },
  'noah-outcome': { label: 'Noah での結果', what: 'Noah で試した道具の「消えた」「消えなかった」「これじゃない」と、途中でやめた頼み', voice: 'did', weight: 0.7, halfLifeDays: 30, windowDays: 90, alwaysSensitive: false },
  mail: { label: 'メールの件名', what: '本人がつないだメールの件名と日付だけ（本文と差出人は読まない）', voice: 'received', weight: 0.3, halfLifeDays: 10, windowDays: 60, alwaysSensitive: false },
  'screen-time': { label: '画面の時間', what: 'スマホの「スクリーンタイム」の分類ごとの週の時間', voice: 'measured', weight: 0.3, halfLifeDays: 14, windowDays: 60, alwaysSensitive: false },
  health: { label: '健康の様子', what: '睡眠と歩数から、「睡眠が短い週」「歩く量が少ない週」だけを作る（数字そのものは残さない）', voice: 'measured', weight: 0.4, halfLifeDays: 14, windowDays: 60, alwaysSensitive: true },
  money: { label: '家計の様子', what: '本人が書き出した明細から、「毎月の支払い」と「手数料」だけを作る（他の明細は残さない）', voice: 'measured', weight: 0.5, halfLifeDays: 30, windowDays: 180, alwaysSensitive: true },
});

/** 読まない入口。この名前の物が来たら止める。 */
export const NOAH_NEED_REFUSED_SOURCES = [
  'ambient-mic', 'background-audio', 'other-app-scrape', 'third-party-data', 'contacts', 'precise-location', 'others-message-body',
] as const;

export type NoahNeedOutcome = 'solved' | 'not-solved' | 'declined' | 'abandoned';

export type NoahNeedEvent = {
  source: NoahNeedEventSource;
  /** 読む文（300 文字まで）。 */
  text: string;
  /** 出来事の時刻（ミリ秒、今以前）。 */
  at: number;
  /** 期日（ミリ秒）。予定の日時・リマインダーの期日・件名の日付。 */
  due?: number | null;
  /** 金額（円）。 */
  amountYen?: number | null;
  /** かかった時間（分）。画面の時間・残った手間。 */
  minutes?: number | null;
  /** 同じ物の繰り返しを結ぶ印（予定の UID・品名・店の名前）。 */
  series?: string | null;
  /** 入口が知っている繰り返し（予定の RRULE など）。 */
  recurrence?: NoahRecurrence | null;
  /** 期日を過ぎても済んでいない。 */
  overdue?: boolean;
  /** Noah での結果。 */
  outcome?: { cardKey: string; result: NoahNeedOutcome } | null;
  /** 本人が付けた場所の名前（家・仕事・外）。細かい位置は読まない。 */
  place?: 'home' | 'work' | 'away' | null;
};

export type NoahNeedEventConsent = Readonly<Partial<Record<NoahNeedEventSource, boolean>>>;
export class NoahNeedSourceError extends Error {}

const DAY = 86_400_000;
export const NOAH_NEED_EVENT_MAX = 2000;
const MAX_CHARS = 300;
/** 文字か数の値だけを文字にする（物や配列は空にする。読み取りの元が壊れていても [object Object] を読まない）。 */
const str = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : '');
const clean = (text: unknown) => str(text).normalize('NFKC').replace(/\s+/gu, ' ').trim();
const finite = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/**
 * 出来事をそろえる。許可の無い入口・窓の外・先の時刻・空の文・命に関わる言葉の入った文は捨てる。
 * 読まない入口と、知らない入口は止める（呼ぶ側の作りの誤り）。同じ入口・同じ文・同じ日は、新しい 1 つだけ残す。
 * 新しい順に NOAH_NEED_EVENT_MAX 件まで。
 */
export function noahNeedEvents(raw: readonly (Omit<NoahNeedEvent, 'source'> & { source: string })[], consent: NoahNeedEventConsent, now: number): NoahNeedEvent[] {
  const refused = new Set<string>(NOAH_NEED_REFUSED_SOURCES);
  const known = new Set<string>(NOAH_NEED_EVENT_SOURCES);
  const seen = new Map<string, NoahNeedEvent>();
  for (const item of raw) {
    if (refused.has(item.source)) throw new NoahNeedSourceError(`入口 ${item.source} は、設計で読みません。`);
    if (!known.has(item.source)) throw new NoahNeedSourceError(`入口 ${item.source} は、知らない入口です。`);
    const source = item.source as NoahNeedEventSource;
    if (consent[source] !== true) continue;
    const info = NOAH_NEED_SOURCE_INFO[source];
    if (!Number.isFinite(item.at) || item.at > now || now - item.at > info.windowDays * DAY) continue;
    const text = clean(item.text).slice(0, MAX_CHARS);
    if (!text || noahNeedIsCrisis(text)) continue;
    const event: NoahNeedEvent = { ...item, source, text };
    const key = `${source}\u0000${text.toLowerCase()}\u0000${Math.floor(item.at / DAY)}`;
    const before = seen.get(key);
    if (!before || before.at < item.at) seen.set(key, event);
  }
  return [...seen.values()]
    .sort((a, b) => b.at - a.at || a.source.localeCompare(b.source) || a.text.localeCompare(b.text))
    .slice(0, NOAH_NEED_EVENT_MAX);
}

/** この出来事は慎重か（入口が慎重か、言葉が慎重か）。 */
export const noahNeedEventSensitive = (event: Pick<NoahNeedEvent, 'source' | 'text'>) =>
  NOAH_NEED_SOURCE_INFO[event.source].alwaysSensitive || noahNeedIsSensitive(event.text);

// ---------------------------------------------------------------------------
// 書き出しの読み取り（どれも、読めない形なら空を返す。例外を投げない）
// ---------------------------------------------------------------------------

type Raw = Omit<NoahNeedEvent, 'source'> & { source: NoahNeedEventSource };
const parseJson = (text: string): unknown => { try { return JSON.parse(text); } catch { return undefined; } };
const inWindow = (at: number, now: number, source: NoahNeedEventSource) => Number.isFinite(at) && at <= now && now - at <= NOAH_NEED_SOURCE_INFO[source].windowDays * DAY;

/** 円の金額を読む（「¥1,280」「1,280円」「JPY 1280」「-1280」）。 */
export function noahYen(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.abs(Math.round(value)) : null;
  const text = clean(value).replace(/[,，]/gu, '');
  const found = /(?:[¥￥]|JPY\s*)?(-?\d+(?:\.\d+)?)\s*円?/u.exec(text);
  return found ? Math.abs(Math.round(Number(found[1]))) : null;
}

/** 件名などの「12月15日」「12/15」を、今に近い年の日付にする（過去なら来年ではなく今年のまま。期日を過ぎた物も読むため）。 */
export function noahDateInText(text: string, now: number): number | null {
  const found = /(\d{1,2})\s*月\s*(\d{1,2})\s*日|(?<![\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/u.exec(text);
  if (!found) return null;
  const month = Number(found[1] ?? found[3]);
  const day = Number(found[2] ?? found[4]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const year = new Date(now).getUTCFullYear();
  let at = Date.UTC(year, month - 1, day, 0, 0, 0);
  if (at < now - 300 * DAY) at = Date.UTC(year + 1, month - 1, day);
  return at;
}

/**
 * Chrome の履歴（Google Takeout の BrowserHistory.json）から、検索の言葉（history-search）と、閲覧した頁の題名（history-visit）を読む。
 * 題名は、検索の頁・空の題名・URL だけの題名を除く。URL そのものは残さない。
 * Google の「マイアクティビティ → 検索」（配列）も読める（検索の言葉だけ）。
 */
export function noahNeedFromBrowserHistory(json: string, now: number): Raw[] {
  const value = parseJson(json);
  const out: Raw[] = [];
  if (Array.isArray(value)) {
    for (const row of value) {
      if (!row || typeof row !== 'object') continue;
      const { title, time } = row as { title?: unknown; time?: unknown };
      if (typeof title !== 'string' || typeof time !== 'string') continue;
      const at = Date.parse(time);
      const query = /^Searched for (.+)$/u.exec(title)?.[1] ?? /^(.+?)\s*を検索しました$/u.exec(title)?.[1]?.replace(/^「(.+)」$/u, '$1');
      if (query && inWindow(at, now, 'history-search')) out.push({ source: 'history-search', text: query.trim(), at });
    }
    return out;
  }
  const rows = value && typeof value === 'object' ? (value as Record<string, unknown>)['Browser History'] : undefined;
  if (!Array.isArray(rows)) return [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const { url, title, time_usec } = row as { url?: unknown; title?: unknown; time_usec?: unknown };
    if (typeof url !== 'string' || typeof time_usec !== 'number') continue;
    const at = Math.floor(time_usec / 1000);
    const query = noahSearchQueryFromUrl(url);
    if (query) { if (inWindow(at, now, 'history-search')) out.push({ source: 'history-search', text: query, at }); continue; }
    const name = clean(title);
    if (!name || /^https?:\/\//u.test(name) || name.length < 4 || !inWindow(at, now, 'history-visit')) continue;
    out.push({ source: 'history-visit', text: name.slice(0, 120), at });
  }
  return out;
}

const ICS_DATE = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/u;
function icsTime(value: string): number | null {
  const found = ICS_DATE.exec(value.trim());
  if (!found) return null;
  const [, y, mo, d, h = '00', mi = '00', s = '00'] = found;
  return Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
}
const RRULE_FREQ: Readonly<Record<string, NoahRecurrence>> = { DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly', YEARLY: 'yearly' };
const recurrenceOf = (rule: string | undefined): NoahRecurrence | null => (rule ? RRULE_FREQ[/FREQ=([A-Z]+)/u.exec(rule)?.[1] ?? ''] ?? null : null);

/**
 * 予定を読む。読める形は 2 つ。iCalendar（.ics の文字）と、Google カレンダーの events.list の items（JSON の配列）。
 * 読むのは題名・開始・繰り返し・UID だけ（場所・参加者・説明は読まない）。
 * 過去 120 日から先 30 日まで。先の予定は「今」の出来事として、期日（due）に開始を入れる。
 */
export function noahNeedFromCalendar(text: string, now: number): Raw[] {
  const out: Raw[] = [];
  const push = (summary: unknown, start: number | null, rule: string | undefined, uid: unknown) => {
    const title = clean(summary);
    if (!title || start === null || start < now - NOAH_NEED_SOURCE_INFO.calendar.windowDays * DAY || start > now + 30 * DAY) return;
    out.push({ source: 'calendar', text: title.slice(0, 120), at: Math.min(start, now), due: start > now ? start : null, recurrence: recurrenceOf(rule), series: rule && typeof uid === 'string' ? uid : null });
  };
  if (/BEGIN:VCALENDAR/u.test(text)) {
    const unfolded = text.replace(/\r?\n[ \t]/gu, '');
    for (const block of unfolded.split(/BEGIN:VEVENT/u).slice(1)) {
      const body = block.split(/END:VEVENT/u)[0];
      const field = (name: string) => new RegExp(`^${name}(?:;[^:\\n]*)?:(.*)$`, 'mu').exec(body)?.[1]?.trim();
      push(field('SUMMARY')?.replace(/\\,/gu, ',').replace(/\\n/giu, ' '), icsTime(field('DTSTART') ?? ''), field('RRULE'), field('UID'));
    }
    return out;
  }
  const value = parseJson(text);
  const items = Array.isArray(value) ? value : value && typeof value === 'object' && Array.isArray((value as { items?: unknown }).items) ? (value as { items: unknown[] }).items : [];
  for (const row of items) {
    if (!row || typeof row !== 'object') continue;
    const item = row as { summary?: unknown; start?: { dateTime?: unknown; date?: unknown }; recurrence?: unknown; recurringEventId?: unknown; id?: unknown };
    const start = typeof item.start?.dateTime === 'string' ? Date.parse(item.start.dateTime) : typeof item.start?.date === 'string' ? Date.parse(`${item.start.date}T00:00:00Z`) : NaN;
    const rule = Array.isArray(item.recurrence) ? item.recurrence.find((line): line is string => typeof line === 'string' && line.startsWith('RRULE:')) : undefined;
    push(item.summary, Number.isFinite(start) ? start : null, rule ?? (item.recurringEventId ? 'FREQ=WEEKLY' : undefined), item.recurringEventId ?? item.id);
  }
  return out;
}

/** メールの件名を読む（JSON の配列 {subject, date}。Gmail のつなぎ先の形）。本文と差出人は受け取っても読まない。 */
export function noahNeedFromMail(json: string, now: number): Raw[] {
  const value = parseJson(json);
  if (!Array.isArray(value)) return [];
  const out: Raw[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const { subject, date } = row as { subject?: unknown; date?: unknown };
    const title = clean(subject).replace(/^(re|fw|fwd)\s*:\s*/giu, '');
    const at = typeof date === 'number' ? date : Date.parse(str(date));
    if (!title || !inWindow(at, now, 'mail')) continue;
    const yen = /[¥￥]\s*[\d,]+|[\d,]+\s*円/u.test(title) ? noahYen(/[¥￥]\s*[\d,]+|[\d,]+\s*円/u.exec(title)?.[0]) : null;
    out.push({ source: 'mail', text: title.slice(0, 160), at, due: noahDateInText(title, now), amountYen: yen });
  }
  return out;
}

/** 品名を、繰り返しを結ぶ印にする（容量・個数・括弧の中を落とす）。 */
export const noahItemSeries = (name: string) =>
  clean(name).toLowerCase().replace(/[（(【[].*?[）)\]】]/gu, ' ').replace(/\d+(\.\d+)?\s*(ml|l|g|kg|個|本|枚|袋|箱|パック|入り?|セット|pcs|pack)/giu, ' ')
    // 売り方の言葉（「セット」「まとめ買い」「詰め替え」など）は、同じ品物の印から外す。
    .replace(/セット|まとめ買い|詰め替え|詰替|大容量|お徳用|お得用|送料無料|\bset\b|\bpack\b|\bbulk\b/giu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 40);

function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (char === '"') quoted = false; else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') { if (char === '\r' && text[i + 1] === '\n') i += 1; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((line) => line.some((value) => value.trim()));
}

/**
 * 買った記録を読む。読める形は 2 つ。Amazon の注文履歴の書き出し（CSV。列に Order Date と Product Name）と、
 * JSON の配列 {item, at, amountYen}。品名・日付・金額だけを読む（住所・支払い方法の列は読まない）。
 */
export function noahNeedFromPurchases(text: string, now: number): Raw[] {
  const out: Raw[] = [];
  const push = (item: unknown, at: number, amount: unknown) => {
    const name = clean(item);
    if (!name || !inWindow(at, now, 'purchase')) return;
    out.push({ source: 'purchase', text: name.slice(0, 120), at, amountYen: noahYen(amount), series: noahItemSeries(name) });
  };
  const value = parseJson(text);
  if (Array.isArray(value)) {
    for (const row of value) if (row && typeof row === 'object') {
      const { item, at, amountYen } = row as { item?: unknown; at?: unknown; amountYen?: unknown };
      push(item, typeof at === 'number' ? at : Date.parse(str(at)), amountYen);
    }
    return out;
  }
  const rows = csvRows(text);
  const header = rows[0]?.map((cell) => cell.trim().toLowerCase()) ?? [];
  const col = (...names: string[]) => header.findIndex((cell) => names.includes(cell));
  const date = col('order date', '注文日');
  const name = col('product name', '商品名');
  const total = col('total owed', 'unit price', '合計', '金額', '価格');
  if (date < 0 || name < 0) return [];
  for (const row of rows.slice(1)) push(row[name], Date.parse(row[date] ?? ''), total >= 0 ? row[total] : null);
  return out;
}

/** リマインダーと To-do を読む（JSON の配列 {title, due?, done?, at?}。Google Tasks・リマインダーの書き出しの形）。 */
export function noahNeedFromReminders(json: string, now: number): Raw[] {
  const value = parseJson(json);
  if (!Array.isArray(value)) return [];
  const out: Raw[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const { title, due, done, at, status, updated } = row as Record<string, unknown>;
    const name = clean(title);
    const dueAt = typeof due === 'number' ? due : due ? Date.parse(str(due)) : NaN;
    const finished = done === true || status === 'completed';
    const created = typeof at === 'number' ? at : Date.parse(str(at) || str(updated));
    // 済んでいないリマインダーは、今も残っている負なので「今」の出来事にする（作った日が古くても弱めない）。
    const when = !finished ? now : Number.isFinite(created) ? Math.min(created, now) : Number.isFinite(dueAt) ? Math.min(dueAt, now) : NaN;
    if (!name || !inWindow(when, now, 'reminder')) continue;
    out.push({ source: 'reminder', text: name.slice(0, 120), at: when, due: Number.isFinite(dueAt) ? dueAt : null, overdue: !finished && Number.isFinite(dueAt) && dueAt < now });
  }
  return out;
}

/** 本人の X の投稿の書き出し（tweets.js。先頭の「window.YTD.tweets.part0 = 」を外して読む）。リポストと返信の先頭の @ は外す。 */
export function noahNeedFromOwnPosts(text: string, now: number): Raw[] {
  const value = parseJson(text.replace(/^\s*window\.YTD\.[\w.]+\s*=\s*/u, ''));
  if (!Array.isArray(value)) return [];
  const out: Raw[] = [];
  for (const row of value) {
    const tweet = (row && typeof row === 'object' ? (row as { tweet?: unknown }).tweet ?? row : null) as { full_text?: unknown; created_at?: unknown } | null;
    if (!tweet) continue;
    const body = clean(tweet.full_text);
    const at = Date.parse(str(tweet.created_at));
    if (!body || body.startsWith('RT @') || !inWindow(at, now, 'own-post')) continue;
    const words = body.replace(/^(@\w+\s+)+/u, '').replace(/https?:\/\/\S+/gu, '').trim();
    if (words) out.push({ source: 'own-post', text: words.slice(0, 280), at });
  }
  return out;
}

/** 画面の時間（JSON の配列 {category, minutesPerWeek, weekStart}）。週に 7 時間以上の分類だけ、出来事にする。 */
export function noahNeedFromScreenTime(json: string, now: number): Raw[] {
  const value = parseJson(json);
  if (!Array.isArray(value)) return [];
  const out: Raw[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const { category, minutesPerWeek, weekStart } = row as Record<string, unknown>;
    const minutes = finite(minutesPerWeek);
    const at = Date.parse(str(weekStart));
    const name = clean(category);
    if (!name || minutes === null || minutes < 420 || !inWindow(at, now, 'screen-time')) continue;
    out.push({ source: 'screen-time', text: `${name} に週 ${Math.round(minutes / 60)} 時間 時間がかかる`, at, minutes });
  }
  return out;
}

/**
 * 睡眠と歩数（JSON の配列 {date, sleepMinutes?, steps?}）から、週の様子だけを作る。
 * 7 日の平均の睡眠が 6 時間未満の週は「睡眠が短い週」、平均の歩数が 3,000 歩未満の週は「歩く量が少ない週」。数字そのものは出来事に残さない。
 */
export function noahNeedFromHealth(json: string, now: number): Raw[] {
  const value = parseJson(json);
  if (!Array.isArray(value)) return [];
  const weeks = new Map<number, { sleep: number[]; steps: number[] }>();
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const { date, sleepMinutes, steps } = row as Record<string, unknown>;
    const at = Date.parse(str(date));
    if (!inWindow(at, now, 'health')) continue;
    const week = Math.floor((now - at) / (7 * DAY));
    const slot = weeks.get(week) ?? { sleep: [], steps: [] };
    if (finite(sleepMinutes) !== null) slot.sleep.push(sleepMinutes as number);
    if (finite(steps) !== null) slot.steps.push(steps as number);
    weeks.set(week, slot);
  }
  const out: Raw[] = [];
  const avg = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;
  for (const [week, slot] of [...weeks.entries()].sort((a, b) => a[0] - b[0])) {
    const at = now - week * 7 * DAY;
    if (slot.sleep.length >= 4 && avg(slot.sleep) < 360) out.push({ source: 'health', text: '睡眠が短い週が続いて、眠れない', at });
    if (slot.steps.length >= 4 && avg(slot.steps) < 3000) out.push({ source: 'health', text: '歩く量が少ない週で、運動が足りない', at });
  }
  return out;
}

const merchantOf = (text: string) => clean(text).toLowerCase().replace(/\d+/gu, '').replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 30);

/**
 * 家計の明細（CSV の列 date・description・amount、または日本語の 日付・摘要/内容・金額/出金）から、2 つだけを作る。
 *  - 毎月の支払い: 同じ店（摘要）が 2 か月以上、金額の差 1 割以内で続く支払い。1 回ごとに出来事にする（series に店、recurrence は monthly）。
 *  - 手数料: 摘要に「手数料」「延滞」「利息」「振込料」がある行。
 * それ以外の明細は出来事にしない。
 */
export function noahNeedFromMoney(text: string, now: number): Raw[] {
  const rows = csvRows(text);
  const header = rows[0]?.map((cell) => cell.trim().toLowerCase()) ?? [];
  const col = (...names: string[]) => header.findIndex((cell) => names.includes(cell));
  const date = col('date', '日付', '取引日', '利用日');
  const desc = col('description', '摘要', '内容', 'ご利用店名', '利用店名');
  const amount = col('amount', '金額', '出金', 'お支払金額', '利用金額');
  if (date < 0 || desc < 0 || amount < 0) return [];
  const lines = rows.slice(1).map((row) => ({ at: Date.parse((row[date] ?? '').replace(/\//gu, '-')), desc: clean(row[desc]), yen: noahYen(row[amount]) }))
    .filter((line) => line.desc && line.yen !== null && line.yen > 0 && inWindow(line.at, now, 'money')) as { at: number; desc: string; yen: number }[];
  const out: Raw[] = [];
  const byMerchant = new Map<string, typeof lines>();
  for (const line of lines) {
    if (/手数料|延滞|利息|振込料|再発行|fee|interest|late/iu.test(line.desc)) { out.push({ source: 'money', text: `${line.desc} の手数料`, at: line.at, amountYen: line.yen }); continue; }
    const key = merchantOf(line.desc);
    if (key) byMerchant.set(key, [...(byMerchant.get(key) ?? []), line]);
  }
  for (const [merchant, list] of byMerchant) {
    const months = new Set(list.map((line) => new Date(line.at).toISOString().slice(0, 7)));
    if (months.size < 2) continue;
    const yen = list.map((line) => line.yen).sort((a, b) => a - b);
    if (yen[yen.length - 1] > yen[0] * 1.1) continue;
    for (const line of list) out.push({ source: 'money', text: `${line.desc} の毎月の支払い`, at: line.at, amountYen: line.yen, series: merchant, recurrence: 'monthly' });
  }
  return out;
}
