/**
 * 「渡し」と、頁と拡張の間の「知らせ」（task 260。決まりの正本は docs/noah/spec-260-deep-bridge.md の 7 章）。
 *
 * 渡し ＝ 拡張や別の頁から、URL を使わずに文を渡す仕組み。言葉を URL に載せないため
 * （components/noah-pain-entrance.tsx の「URL には段と言語だけを載せ、困りごとの文は載せない」と同じ線）。
 *  - 中身は { kind, text, at }。120 秒を過ぎた物・先の時刻の物・種類が違う物・空の文は渡さない。
 *  - 読んだら、すぐ消す（1 回だけ）。
 *  - 置き場は、同じサイトの中なら sessionStorage、拡張からなら chrome.storage.session（どちらも呼ぶ側が渡す）。
 *
 * 知らせ ＝ 頁と、拡張が頁に入れた橋（deep-bridge.js）の間の window.postMessage。形は noahBridgeMessage で確かめ、
 * spec 7 章の表の 5 つの形だけを通す。余分な欄は落とす。
 *
 * ここは chrome の API を使わない。通信・時計を持たない（時刻は呼ぶ側が渡す）。文を記録に出さない。
 */

import { noahDeepPlace } from './noah-deep-places.ts';
import { noahDeepClean, noahDeepTermOk } from './noah-deep-terms.ts';

/** 置き場の鍵。 */
export const NOAH_HANDOFF_KEY = 'noah-handoff-v1';
/** 渡しが生きている時間（ミリ秒）。 */
export const NOAH_HANDOFF_TTL_MS = 120_000;
/** 渡しの種類。deep ＝奥の入口へ。pain ＝困りごとの入口へ。 */
export const NOAH_HANDOFF_KINDS = Object.freeze(['deep', 'pain'] as const);
export type NoahHandoffKind = (typeof NOAH_HANDOFF_KINDS)[number];
/** 種類ごとの文の上限（字）。 */
export const NOAH_HANDOFF_MAX: Readonly<Record<NoahHandoffKind, number>> = Object.freeze({ deep: 2000, pain: 1000 });

export type NoahHandoff = { kind: NoahHandoffKind; text: string; at: number };
/** 渡しの置き場（sessionStorage など）のうち、ここで使う所。 */
export type NoahHandoffStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const isKind = (value: unknown): value is NoahHandoffKind => value === 'deep' || value === 'pain';
const cut = (value: string, max: number) => (value.length <= max ? value : Array.from(value).slice(0, max).join(''));
const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** 種類ごとの行き先の頁。 */
export function noahHandoffPath(kind: NoahHandoffKind): '/noah/deep' | '/noah/pain' {
  return kind === 'pain' ? '/noah/pain' : '/noah/deep';
}

/** 渡しの中身を作る。文は整えて（noahDeepClean）、種類の上限で切る。種類が違う・文が空・時刻が数でない時は null。 */
export function noahHandoffPack(kind: NoahHandoffKind, text: unknown, now: number): NoahHandoff | null {
  if (!isKind(kind) || !Number.isFinite(now)) return null;
  const clean = cut(noahDeepClean(text), NOAH_HANDOFF_MAX[kind]);
  return clean ? { kind, text: clean, at: now } : null;
}

/**
 * 渡しを確かめて、文を返す。value は置き場から読んだ文字（JSON）か、その中身。
 * 種類が違う・120 秒を過ぎた・先の時刻・文が空・JSON でない時は null。長すぎる文は、上限で切って渡す。
 */
export function noahHandoffParse(value: unknown, kind: NoahHandoffKind, now: number): string | null {
  if (!isKind(kind) || !Number.isFinite(now)) return null;
  let data: unknown = value;
  if (typeof value === 'string') {
    try { data = JSON.parse(value); } catch { return null; }
  }
  if (!isObject(data) || data.kind !== kind || typeof data.at !== 'number' || !Number.isFinite(data.at)) return null;
  if (data.at > now || now - data.at > NOAH_HANDOFF_TTL_MS) return null;
  const text = cut(noahDeepClean(data.text), NOAH_HANDOFF_MAX[kind]);
  return text || null;
}

/** 渡しを置く。置けたら true。文が空・置き場が使えない（例外を投げる）時は false。 */
export function noahHandoffPut(storage: NoahHandoffStorage | null | undefined, kind: NoahHandoffKind, text: unknown, now: number): boolean {
  const packed = noahHandoffPack(kind, text, now);
  if (!packed || !storage) return false;
  try {
    storage.setItem(NOAH_HANDOFF_KEY, JSON.stringify(packed));
    return true;
  } catch {
    return false;
  }
}

/**
 * 渡しを 1 回だけ受け取る。読んだら、種類が合わなくても、すぐ消す（文を置き場に残さないため）。
 * 無い・確かめに通らない・置き場が使えない時は null。
 */
export function noahHandoffTake(storage: NoahHandoffStorage | null | undefined, kind: NoahHandoffKind, now: number): string | null {
  if (!storage) return null;
  let raw: string | null = null;
  try { raw = storage.getItem(NOAH_HANDOFF_KEY); } catch { raw = null; }
  try { storage.removeItem(NOAH_HANDOFF_KEY); } catch { /* 消せない置き場でも、受け取りは続ける */ }
  return raw === null ? null : noahHandoffParse(raw, kind, now);
}

// ---------------------------------------------------------------------------
// 頁と橋の間の知らせ
// ---------------------------------------------------------------------------

/** 知らせの印。 */
export const NOAH_BRIDGE_TAG = 'bridge/1';

/** 頁と橋の間の知らせの 5 つの形（spec 7 章の表）。 */
export type NoahBridgeMessage =
  | { noah: 'bridge/1'; type: 'ready'; kind: NoahHandoffKind }
  | { noah: 'bridge/1'; type: 'extension'; version: string }
  | { noah: 'bridge/1'; type: 'handoff'; kind: NoahHandoffKind; text: string }
  | { noah: 'bridge/1'; type: 'ask'; id: string; place: string; terms: { ja: string[]; latin: string[] } }
  | { noah: 'bridge/1'; type: 'answer'; id: string; result: unknown };

const ID = /^[A-Za-z0-9-]{1,64}$/u;
/** 拡張の版の形（manifest の version と同じ、数字と点。spec に無いので、短い英数字と . - + を許す）。 */
const VERSION = /^[0-9A-Za-z.+-]{1,32}$/u;
/** 1 つの言葉の配列の上限。 */
const TERMS_MAX = 8;

/** 言葉の配列（0〜8 個、各 1〜40 字）を確かめる。だめなら null。 */
function termList(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > TERMS_MAX) return null;
  return value.every(noahDeepTermOk) ? Array.from(value) : null;
}

/**
 * 拡張の裏側が受ける言葉（{ ja, latin }）を、知らせの ask と同じ決まり（配列・8 個まで・各 1〜40 字）で確かめる。
 * 通れば、決まった欄だけを持つ新しい物を返す。だめなら null。
 */
export function noahBridgeTerms(value: unknown): { ja: string[]; latin: string[] } | null {
  if (!isObject(value)) return null;
  const ja = termList(value.ja);
  const latin = termList(value.latin);
  return ja && latin ? { ja, latin } : null;
}

/**
 * 頁の path から、渡しの種類を決める。`/noah/deep` か、その下（`/noah/deep/…`）なら deep、`/noah/pain` も同じ。
 * ほか（`/noah/deeper` のような似た path を含む）は null。拡張の橋と裏側が、送り主の頁を確かめるのに使う。
 */
export function noahHandoffKindOfPath(pathname: unknown): NoahHandoffKind | null {
  if (typeof pathname !== 'string') return null;
  for (const kind of NOAH_HANDOFF_KINDS) {
    const path = noahHandoffPath(kind);
    if (pathname === path || pathname.startsWith(`${path}/`)) return kind;
  }
  return null;
}

/** 知らせの形を確かめ、5 つの形のどれかなら、決まった欄だけを持つ新しい物を返す。それ以外は null。 */
export function noahBridgeMessage(value: unknown): NoahBridgeMessage | null {
  if (!isObject(value) || value.noah !== NOAH_BRIDGE_TAG) return null;
  const noah = NOAH_BRIDGE_TAG;
  switch (value.type) {
    case 'ready':
      return isKind(value.kind) ? { noah, type: 'ready', kind: value.kind } : null;
    case 'extension':
      return typeof value.version === 'string' && VERSION.test(value.version) ? { noah, type: 'extension', version: value.version } : null;
    case 'handoff': {
      if (!isKind(value.kind) || typeof value.text !== 'string') return null;
      const length = Array.from(value.text).length;
      return length >= 1 && length <= NOAH_HANDOFF_MAX[value.kind] && value.text.trim() ? { noah, type: 'handoff', kind: value.kind, text: value.text } : null;
    }
    case 'ask': {
      if (typeof value.id !== 'string' || !ID.test(value.id) || typeof value.place !== 'string' || !noahDeepPlace(value.place) || !isObject(value.terms)) return null;
      const ja = termList(value.terms.ja);
      const latin = termList(value.terms.latin);
      return ja && latin ? { noah, type: 'ask', id: value.id, place: value.place, terms: { ja, latin } } : null;
    }
    case 'answer':
      // 結果の形は、ここでは確かめない（頁が noahDeepResultProblems で確かめ直す）。
      return typeof value.id === 'string' && ID.test(value.id) && Object.hasOwn(value, 'result') ? { noah, type: 'answer', id: value.id, result: value.result } : null;
    default:
      return null;
  }
}

/** 「これ不便」の題の上限（字）。 */
const PAIN_TITLE_MAX = 80;
/** 「これ不便」の一言の上限（字）。 */
const PAIN_NOTE_MAX = 200;

/**
 * 「これ不便」の文を作る。`<頁の題（80 字まで）>（<host>）で: <一言（200 字まで）>`。一言が空なら null。
 * 題が空なら host だけ、host も読めなければ一言だけにする（spec に無い。報告に書いた）。
 */
export function noahPainNote(title: unknown, host: unknown, note: unknown): string | null {
  const said = cut(noahDeepClean(note), PAIN_NOTE_MAX);
  if (!said) return null;
  const name = cut(noahDeepClean(title), PAIN_TITLE_MAX);
  const site = typeof host === 'string' && /^[a-z0-9.-]{1,253}$/u.test(host.trim().toLowerCase()) ? host.trim().toLowerCase() : '';
  const where = name && site ? `${name}（${site}）` : name || site;
  return where ? `${where}で: ${said}` : said;
}
