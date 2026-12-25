/**
 * たまった物（docs/services/noah-wish.md の 4 章）。このブラウザの中だけに置く記録の、形と決まり。
 *
 * 本人の指示（2026-12-04）「日常を過ごしてるだけで、そういうサジェストがどんどん溜まってって、あとはやるだけ」。
 * 願いを言うたびに、言葉と結果を 1 件とっておく。やる事・買い物・持ち物の印も残る。サーバーへは送らない（会員登録なしの決まりと同じ。2026-11-27）。
 *
 * とっておかない物: つらい気持ち・体調・お金の相談（ほかの人が画面を見た時に、本人が困る言葉）。
 * まだ係がいない願いは「作ってほしい物」として残す（Eve に渡す時は、本人が押す）。
 */

import type { NoahWishReading } from './noah-wish.ts';
import type { NoahUse } from './noah-life.ts';
import { noahWishDay, noahWishFold, noahWishHash } from './noah-wish-text.ts';

export const NOAH_WISH_STORE_KEY = 'noah-wish-v1';
/** Eve へ渡す願いの言葉の置き場（sessionStorage）。Eve の画面が 1 回だけ読んで、消す。 */
export const NOAH_WISH_EVE_KEY = 'noah-wish-for-eve';
export const NOAH_WISH_KEEP_LIMIT = 60;
const NOAH_WISH_DAYS = 30;
/** とっておかない願いの型。 */
export const NOAH_WISH_PRIVATE_NEEDS = ['crisis', 'sick', 'calm', 'money'] as const;

export type NoahKept = {
  /** 言葉の指紋。同じ言葉は、何日言っても 1 件（上へ移すだけ）。 */
  id: string; text: string;
  /** 最後に言った時刻。 */
  at: number;
  /** 言った日（端末の暦。新しい 30 日ぶん）。いつもの願いを見つけるのに使う。 */
  days: string[];
  need: string | null;
  /** 1 番目に名乗り出た係（その場で答える Agent の名前、または door・shelf・eve）。 */
  first: string | null;
  done: boolean;
  /** まだ係がいない（作ってほしい物）。 */
  unmet: boolean;
  /** 一覧の印（済みにした項目の文）。日が変わって言い直した時は、消す（献立は、日ごとに変わる）。 */
  checks?: string[];
};
export type NoahWishState = { version: 1; kept: NoahKept[]; uses: Record<string, NoahUse> };
export const NOAH_WISH_EMPTY: NoahWishState = { version: 1, kept: [], uses: {} };

const isUse = (value: unknown): value is NoahUse => !!value && typeof value === 'object'
  && ['uses', 'first', 'last'].every((key) => Number.isFinite((value as Record<string, unknown>)[key]));
const isKept = (value: unknown): value is NoahKept => {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'string' && typeof item.text === 'string' && item.text.length <= 400 && Number.isFinite(item.at)
    && Array.isArray(item.days) && item.days.length <= NOAH_WISH_DAYS && item.days.every((day) => typeof day === 'string' && day.length === 10)
    && (item.need === null || typeof item.need === 'string') && (item.first === null || typeof item.first === 'string')
    && typeof item.done === 'boolean' && typeof item.unmet === 'boolean'
    && (item.checks === undefined || (Array.isArray(item.checks) && item.checks.every((check) => typeof check === 'string')));
};

/** 保存した文字列を読む。壊れている時・知らない版の時は、空から始める（画面を止めない）。 */
export function noahWishParse(raw: string | null | undefined): NoahWishState {
  if (!raw) return NOAH_WISH_EMPTY;
  try {
    const data = JSON.parse(raw) as Partial<NoahWishState> | null;
    if (!data || data.version !== 1 || !Array.isArray(data.kept) || !data.uses || typeof data.uses !== 'object') return NOAH_WISH_EMPTY;
    return { version: 1, kept: data.kept.filter(isKept).slice(0, NOAH_WISH_KEEP_LIMIT),
      uses: Object.fromEntries(Object.entries(data.uses).filter(([key, value]) => key.length <= 200 && isUse(value)).slice(0, 400)) };
  } catch { return NOAH_WISH_EMPTY; }
}

const helperKey = (reading: NoahWishReading) => {
  const first = reading.helpers[0];
  return !first ? null : first.kind === 'instant' ? first.id : first.kind === 'door' ? `door:${first.id}` : first.kind;
};

/**
 * 願いを 1 件とっておく。同じ言葉は、増やさずに上へ移す（言った日だけを足す）。上限を超えたら、済んだ古い物から外す。
 * 日が変わって言い直した時は、済みの印と一覧の印を外す（今日の分として、もう一度出す）。
 */
export function noahWishKeep(state: NoahWishState, reading: NoahWishReading, now: Date): NoahWishState {
  if (!reading.text || (NOAH_WISH_PRIVATE_NEEDS as readonly string[]).includes(reading.need ?? '')) return state;
  const id = noahWishHash(noahWishFold(reading.text)).toString(36);
  const today = noahWishDay(now);
  const old = state.kept.find((item) => item.id === id);
  const sameDay = old?.days.at(-1) === today;
  const item: NoahKept = {
    id, text: reading.text, at: now.getTime(), days: [...(old?.days ?? []).filter((day) => day !== today), today].slice(-NOAH_WISH_DAYS),
    need: reading.need, first: helperKey(reading), unmet: reading.unmet, done: sameDay ? old!.done : false, ...(sameDay && old?.checks ? { checks: old.checks } : {}),
  };
  let kept = [item, ...state.kept.filter((other) => other.id !== id)];
  if (kept.length > NOAH_WISH_KEEP_LIMIT) {
    const drop = kept.findLast((other) => other.done) ?? kept.at(-1)!;
    kept = kept.filter((other) => other !== drop);
  }
  return { ...state, kept };
}

/** 後から係が見つかった願いを、「作ってほしい物」から外す（言った時刻と日は変えない）。 */
export const noahWishMet = (state: NoahWishState, text: string, first: string): NoahWishState =>
  (state.kept.some((item) => item.text === text && item.unmet) ? { ...state, kept: state.kept.map((item) => (item.text === text ? { ...item, unmet: false, first } : item)) } : state);

export const noahWishDone = (state: NoahWishState, id: string, done: boolean): NoahWishState =>
  ({ ...state, kept: state.kept.map((item) => (item.id === id ? { ...item, done } : item)) });
export const noahWishRemove = (state: NoahWishState, id: string): NoahWishState => ({ ...state, kept: state.kept.filter((item) => item.id !== id) });

/** 一覧の 1 行の印を付ける・外す。 */
export function noahWishCheck(state: NoahWishState, id: string, line: string, on: boolean): NoahWishState {
  return { ...state, kept: state.kept.map((item) => {
    if (item.id !== id) return item;
    const checks = new Set(item.checks ?? []);
    if (on) checks.add(line.slice(0, 120)); else checks.delete(line.slice(0, 120));
    return { ...item, checks: [...checks].slice(0, 200) };
  }) };
}

/** 係を使った事を記録する（育ちと、うとうと・冬眠の元。lib/noah-life.ts）。 */
export function noahWishUse(state: NoahWishState, helper: string, now: number): NoahWishState {
  const old = state.uses[helper];
  return { ...state, uses: { ...state.uses, [helper]: { uses: (old?.uses ?? 0) + 1, first: old?.first ?? now, last: now } } };
}

/** 作ってほしい物（まだ係がいない願い）。新しい順。 */
export const noahWishDemand = (state: NoahWishState): NoahKept[] => state.kept.filter((item) => item.unmet && !item.done);
/** あとはやるだけの物（済んでいない願い。作ってほしい物は除く）。新しい順。 */
export const noahWishOpen = (state: NoahWishState): NoahKept[] => state.kept.filter((item) => !item.unmet && !item.done);

/**
 * いつもの願い。今日より前の 2 日以上に言っていて、最後に言った時刻が今と近い（前後 2 時間）言葉を、新しい順に 2 つまで返す。
 * 入口の例の先頭に出す（言わなくても、いつもの物が先に出る）。
 */
export function noahWishHabits(state: NoahWishState, now: Date): string[] {
  const hour = now.getHours() + now.getMinutes() / 60;
  const today = noahWishDay(now);
  return state.kept.filter((item) => {
    const at = new Date(item.at);
    const gap = Math.abs(at.getHours() + at.getMinutes() / 60 - hour);
    return !item.unmet && item.days.filter((day) => day !== today).length >= 2 && Math.min(gap, 24 - gap) <= 2;
  }).sort((a, b) => b.at - a.at).slice(0, 2).map((item) => item.text);
}

/** このブラウザの保存場所から読む。保存できないブラウザでも、画面は動く（その時は、とっておけないだけ）。 */
export function noahWishLoad(storage: Pick<Storage, 'getItem'> | undefined): NoahWishState {
  try { return noahWishParse(storage?.getItem(NOAH_WISH_STORE_KEY)); } catch { return NOAH_WISH_EMPTY; }
}
export function noahWishSave(storage: Pick<Storage, 'setItem'> | undefined, state: NoahWishState): boolean {
  try { storage?.setItem(NOAH_WISH_STORE_KEY, JSON.stringify(state)); return Boolean(storage); } catch { return false; }
}
