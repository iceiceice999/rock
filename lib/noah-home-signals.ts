/**
 * ホームの数を 2 つ数える（docs/noah/spec-250-first-look.md の 5 章。担当 D）。
 * 1. ホームを開いた人のうち、カードを 1 枚でも押した人の割合。
 * 2. 検索のうち、0 件で終わった割合と、0 件だった検索の分野ごとの件数。
 *
 * 人を見分ける物（本人の id・cookie・IP・入れた言葉）は、送らない・残さない。数と分野の id だけ。
 * この file は、それ自体では通信も保存もしない。保存（R2）と入口は lib/noah-home-signals-server.ts、
 * ブラウザの部品は components/noah-home-signals.tsx（送り方と sessionStorage は、そこから渡す）。
 */
import { NOAH_PIN_TOPIC_LABELS, noahPinTopic, type NoahPinTopic } from './noah-pins.ts';

export const NOAH_HOME_SIGNAL_KINDS = ['home_open', 'home_card', 'search', 'search_zero'] as const;
export type NoahHomeSignalKind = (typeof NOAH_HOME_SIGNAL_KINDS)[number];
export type NoahHomeSignal = { kind: 'home_open' | 'home_card' | 'search' } | { kind: 'search_zero'; topic: NoahPinTopic };
export type NoahHomeSignalDay = {
  version: 1; date: string;
  homeOpen: number; homeCard: number; search: number; searchZero: number;
  zeroTopics: Record<NoahPinTopic, number>;
};

/** 入口の本文の上限（バイト）。 */
export const NOAH_HOME_SIGNAL_MAX_BYTES = 200;
/** 入口の path。 */
export const NOAH_HOME_SIGNAL_PATH = '/api/noah/home-signal';
/** R2 の鍵。日付は日本時間の YYYY-MM-DD。 */
export const noahHomeSignalKey = (date: string) => `noah/home-signals/v1/${date}.json`;

const TOPICS = Object.keys(NOAH_PIN_TOPIC_LABELS) as NoahPinTopic[];
const isTopic = (value: unknown): value is NoahPinTopic => typeof value === 'string' && Object.hasOwn(NOAH_PIN_TOPIC_LABELS, value);
const FIELD: Record<Exclude<NoahHomeSignalKind, 'search_zero'>, 'homeOpen' | 'homeCard' | 'search'> = { home_open: 'homeOpen', home_card: 'homeCard', search: 'search' };

/** 本文の形を確かめる。正しくなければ null。鍵は kind（と、search_zero の時だけ topic）だけ。 */
export function parseNoahHomeSignal(body: unknown): NoahHomeSignal | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const value = body as Record<string, unknown>;
  const keys = Object.keys(value).sort().join(',');
  if (value.kind === 'search_zero') return keys === 'kind,topic' && isTopic(value.topic) ? { kind: 'search_zero', topic: value.topic } : null;
  if (keys !== 'kind') return null;
  return value.kind === 'home_open' || value.kind === 'home_card' || value.kind === 'search' ? { kind: value.kind } : null;
}

/** 日本時間の日付（YYYY-MM-DD）。 */
export function noahHomeSignalDate(now: number): string {
  return new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
}

/** 何も数えていない 1 日。 */
export function emptyNoahHomeSignalDay(date: string): NoahHomeSignalDay {
  return { version: 1, date, homeOpen: 0, homeCard: 0, search: 0, searchZero: 0, zeroTopics: Object.fromEntries(TOPICS.map(topic => [topic, 0])) as Record<NoahPinTopic, number> };
}

const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;

/** 保存してあった JSON を読む。壊れた所は 0 にする。知らない分野は捨てる。 */
export function readNoahHomeSignalDay(text: string | null, date: string): NoahHomeSignalDay {
  const day = emptyNoahHomeSignalDay(date);
  if (!text) return day;
  let value: Record<string, unknown>;
  try { value = JSON.parse(text) as Record<string, unknown>; } catch { return day; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return day;
  day.homeOpen = count(value.homeOpen); day.homeCard = count(value.homeCard);
  day.search = count(value.search); day.searchZero = count(value.searchZero);
  const topics = value.zeroTopics && typeof value.zeroTopics === 'object' ? value.zeroTopics as Record<string, unknown> : {};
  for (const topic of TOPICS) day.zeroTopics[topic] = count(topics[topic]);
  return day;
}

/** 1 足した新しい day を返す（元の day は変えない）。search_zero は、検索の数と 0 件の数と、その分野の数を 1 ずつ足す。 */
export function applyNoahHomeSignal(day: NoahHomeSignalDay, signal: NoahHomeSignal): NoahHomeSignalDay {
  const next: NoahHomeSignalDay = { ...day, zeroTopics: { ...day.zeroTopics } };
  if (signal.kind === 'search_zero') {
    next.search++; next.searchZero++;
    next.zeroTopics[signal.topic] = (next.zeroTopics[signal.topic] ?? 0) + 1;
  } else next[FIELD[signal.kind]]++;
  return next;
}

/** 同じ日の未保存分を足す。分野は既存の分類だけを使う。 */
export function addNoahHomeSignalCounts(day: NoahHomeSignalDay, counts: NoahHomeSignalDay): NoahHomeSignalDay {
  const zeroTopics = { ...day.zeroTopics };
  for (const topic of TOPICS) zeroTopics[topic] += counts.zeroTopics[topic];
  return {
    ...day, zeroTopics,
    homeOpen: day.homeOpen + counts.homeOpen, homeCard: day.homeCard + counts.homeCard,
    search: day.search + counts.search, searchZero: day.searchZero + counts.searchZero,
  };
}

const rate = (part: number, whole: number) => whole > 0 ? part / whole : null;
export type NoahHomeSignalRow = NoahHomeSignalDay & { cardRate: number | null; zeroRate: number | null };
export type NoahHomeSignalsReport = {
  days: NoahHomeSignalRow[];
  total: Omit<NoahHomeSignalRow, 'version' | 'date'>;
};

/** 日ごとと合計の割合。分母が 0 の時は null。日は新しい順。 */
export function noahHomeSignalRates(days: readonly NoahHomeSignalDay[]): NoahHomeSignalsReport {
  const total = emptyNoahHomeSignalDay('');
  for (const day of days) {
    total.homeOpen += day.homeOpen; total.homeCard += day.homeCard; total.search += day.search; total.searchZero += day.searchZero;
    for (const topic of TOPICS) total.zeroTopics[topic] += day.zeroTopics[topic] ?? 0;
  }
  const withRates = <T extends Omit<NoahHomeSignalDay, 'version' | 'date'>>(row: T) => ({ ...row, cardRate: rate(row.homeCard, row.homeOpen), zeroRate: rate(row.searchZero, row.search) });
  const { version: _version, date: _date, ...sums } = total;
  return {
    days: [...days].sort((a, b) => b.date.localeCompare(a.date)).map(withRates),
    total: withRates(sums),
  };
}

/** 入れた言葉から分野を決める。言葉そのものは、どこにも送らない・残さない。分野の id だけを使う。 */
export function noahSearchTopic(query: string): NoahPinTopic {
  return noahPinTopic(query, '');
}

// ---------------------------------------------------------------------------
// ブラウザ側の決まり（components/noah-home-signals.tsx が、本物の sessionStorage・送り方・時計を渡して使う）。
// ---------------------------------------------------------------------------

export const NOAH_HOME_SIGNAL_STORAGE = {
  open: 'noah-home-open-v1',
  card: 'noah-home-card-v1',
  /** 数えた検索の言葉の SHA-256 の先頭 12 文字（言葉そのものは入れない）。 */
  searches: 'noah-home-search-v1',
  /** このタブで送った回数。 */
  sent: 'noah-home-sent-v1',
} as const;
export const NOAH_HOME_SIGNAL_LIMITS = { waitMs: 2_000, searches: 50, sendsPerTab: 30 } as const;

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;
export type NoahHomeSignalClientDeps = {
  /** sessionStorage。使えない環境では null（何も送らない）。 */
  storage: () => Storage | null;
  /** 本文（JSON の文字列）を送る。失敗しても何も言わない。 */
  send: (body: string) => void;
  /** 言葉の SHA-256（16 進）。 */
  digest: (text: string) => Promise<string>;
  setTimer: (run: () => void, ms: number) => unknown;
  clearTimer: (timer: unknown) => void;
};

export function createNoahHomeSignalClient(deps: NoahHomeSignalClientDeps) {
  let pending: unknown = null;
  const storage = () => { try { return deps.storage(); } catch { return null; } };
  /** 30 回までに入っていれば送る。 */
  function emit(store: Storage, signal: NoahHomeSignal) {
    const sent = Number(store.getItem(NOAH_HOME_SIGNAL_STORAGE.sent)) || 0;
    if (sent >= NOAH_HOME_SIGNAL_LIMITS.sendsPerTab) return false;
    store.setItem(NOAH_HOME_SIGNAL_STORAGE.sent, String(sent + 1));
    try { deps.send(JSON.stringify(signal)); } catch { /* 画面には何も出さない。 */ }
    return true;
  }
  /** タブを開いている間に 1 回だけ送る物。 */
  function once(key: string, kind: 'home_open' | 'home_card') {
    try {
      const store = storage();
      if (!store || store.getItem(key)) return;
      if (emit(store, { kind })) store.setItem(key, '1');
    } catch { /* sessionStorage が使えない時は送らない。 */ }
  }
  async function settle(query: string, total: number) {
    try {
      const store = storage();
      if (!store) return;
      const mark = (await deps.digest(query)).slice(0, 12);
      let seen: string[] = [];
      try { const value = JSON.parse(store.getItem(NOAH_HOME_SIGNAL_STORAGE.searches) ?? '[]'); if (Array.isArray(value)) seen = value.filter((item): item is string => typeof item === 'string'); } catch { /* 壊れていたら空から。 */ }
      if (seen.includes(mark)) return;
      const signal: NoahHomeSignal = total === 0 ? { kind: 'search_zero', topic: noahSearchTopic(query) } : { kind: 'search' };
      if (!emit(store, signal)) return;
      store.setItem(NOAH_HOME_SIGNAL_STORAGE.searches, JSON.stringify([...seen, mark].slice(-NOAH_HOME_SIGNAL_LIMITS.searches)));
    } catch { /* 画面には何も出さない。 */ }
  }
  return {
    homeOpen: () => once(NOAH_HOME_SIGNAL_STORAGE.open, 'home_open'),
    homeCard: () => once(NOAH_HOME_SIGNAL_STORAGE.card, 'home_card'),
    /** 検索の結果が来た時。打っている途中の言葉を数えないために 2 秒待ち、その間に次が来たら前の分は捨てる。 */
    searchSettled(query: string, total: number) {
      const trimmed = query.trim();
      if (!trimmed) return;
      if (pending !== null) deps.clearTimer(pending);
      pending = deps.setTimer(() => { pending = null; void settle(trimmed, total); }, NOAH_HOME_SIGNAL_LIMITS.waitMs);
    },
  };
}
