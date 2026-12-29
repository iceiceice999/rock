/**
 * Eye（共通の管理者画面）の入口の決め方。docs/services/noah-eye.md。住所だけで決める（2026-12-14。作業票 304）。
 * この file は、Noah のどの頁でも読み込まれる部品（components/eye-gate.tsx）から import する。
 * 小さく保つ: 管理者画面の本体（lib/eye/start.ts 以下）は import しない。DOM・通信・React も使わない。
 */

/** Eye の住所（Noah と別。app/eye）。/eye は招いた人の扉（英語の guest。?for=avokado|salon の時はメニュー）、
 * /eye?preview=1 はホームの編集、/eye/operations は運転（Eye の帯は出さない）。
 * 2026-12-14 15:05（作業票 304）: /eye/<普通の住所> がその頁の編集（next.config.ts と services/sky-web/noah-page-routes.mjs の書き換え）。 */
export const EYE_PATH = '/eye';
/** 転送前の旧プレビュー。発行するリンクは /eye に統一。 */
export const EYE_PREVIEW_PATH = '/eye/preview';
/** 運転の頁（帯は出さない）。 */
export const EYE_OPERATIONS_PATH = '/eye/operations';
/** このタブで選んだ見る人（sessionStorage）。値は EyeState の JSON。タブを閉じると消える。 */
export const EYE_STORAGE_KEY = 'noah.eye.tab';
/** 2026-12-14 より前の印（localStorage）。どの Noah の頁でも Eye を出していた。今は読まず、見つけたら消す。 */
export const EYE_LEGACY_STORAGE_KEY = 'noah.eye.on';
/** Eye の時に html に付ける印（頁の CSS が、帯の分だけ下げるのに使う）。 */
export const EYE_ROOT_ATTRIBUTE = 'data-eye';

/** 見る人。avokado（開発者。日本語。作業票の道具あり）、salon（オンラインサロン。日本語）、guest（招いた人。英語）。 */
export type EyeAudience = 'avokado' | 'salon' | 'guest';
export const EYE_AUDIENCES: readonly EyeAudience[] = ['avokado', 'salon', 'guest'];

export type EyeState = { audience: EyeAudience; since: number };

/** 何をするか。none: 何もしない（普通のサイト）。off: 普通のサイトへ。enter: Eye（/eye そのものなら扉から）。 */
export type EyeDecision =
  | { kind: 'none' }
  | { kind: 'off' }
  | { kind: 'enter'; audience: EyeAudience };

/** ?for= の値を、見る人に直す。知らない値・無い時は guest（招いた人。英語）。 */
export function eyeAudience(value: string | null | undefined): EyeAudience {
  return EYE_AUDIENCES.find(audience => audience === value) ?? 'guest';
}

const trimmed = (pathname: string | null | undefined) => (pathname ?? '').replace(/\/+$/, '') || '/';
/** Eye の帯が出うる住所か（/eye・/eye/preview・/eye/<普通の住所>）。/eye/operations は違う。 */
export function isEyePath(pathname: string | null | undefined): boolean {
  const path = trimmed(pathname);
  return path === EYE_PATH || (path.startsWith(EYE_PATH + '/') && path !== EYE_OPERATIONS_PATH && !path.startsWith(EYE_OPERATIONS_PATH + '/'));
}
/** Eye のホーム（/eye・/eye/preview）か。扉は、ここで、そのタブの最初の 1 回だけ。 */
export function isEyeHome(pathname: string | null | undefined): boolean {
  const path = trimmed(pathname);
  return path === EYE_PATH || path === EYE_PREVIEW_PATH;
}
/** Eye の住所から、普通の住所を作る（/eye・/eye/preview → /noah、/eye/noah/x → /noah/x）。for・key・off は外す。 */
export function eyeNormalHref(pathname: string, search: string | URLSearchParams = ''): string {
  const path = pathname.replace(/\/+$/, '');
  const inner = path === EYE_PATH || path === EYE_PREVIEW_PATH ? '/noah' : path.startsWith(EYE_PATH + '/') ? path.slice(EYE_PATH.length) : path || '/';
  const params = new URLSearchParams(search);
  for (const name of ['for', 'key', 'off', 'preview']) params.delete(name);
  const query = params.toString();
  return inner + (query ? '?' + query : '');
}
/** 普通の住所を、Eye の住所にする（/noah → /eye/preview、/noah/x?y → /eye/noah/x?y、短い住所 /aries → /eye/aries）。Eye の住所はそのまま。
 * ホームの編集（/eye/preview）は ?for= が無いと guest になるので、audience を渡すと ?for= を足す。 */
export function eyeHref(href: string, audience?: EyeAudience): string {
  const at = href.search(/[?#]/), path = at < 0 ? href : href.slice(0, at), rest = at < 0 ? '' : href.slice(at);
  if (isEyePath(path)) return href;
  if (path !== '/noah' && path !== '/noah/') return EYE_PATH + path + rest;
  const hash = rest.includes('#') ? rest.slice(rest.indexOf('#')) : '', query = new URLSearchParams(rest.split('#')[0]);
  if (audience && !query.has('for')) query.set('for', audience);
  query.set('preview', '1');
  return EYE_PATH + '?' + query.toString() + hash;
}

/** 保存した見る人を読む。壊れた値・読めない端末は、無い物として扱う。 */
export function parseEyeState(raw: string | null | undefined): EyeState | null {
  if (!raw || raw.length > 200) return null;
  try {
    const value = JSON.parse(raw) as Partial<EyeState> | null;
    if (!value || typeof value !== 'object' || !EYE_AUDIENCES.includes(value.audience as EyeAudience)) return null;
    return { audience: value.audience as EyeAudience, since: typeof value.since === 'number' && Number.isFinite(value.since) ? value.since : 0 };
  } catch { return null; }
}

/** 住所だけで決める（保存した物で Eye を出す事はない）。通信も DOM も使わない。
 * /eye: ?for=avokado|salon はメニュー（none）、ほかは英語の guest の扉。/eye/preview: ?for= が無ければ guest。
 * /eye/<普通の住所>: ?for= が無ければ、このタブで前に選んだ見る人（stored）、無ければ guest。 */
export function eyeDecision(pathname: string | null | undefined, search: URLSearchParams, stored: EyeState | null): EyeDecision {
  if (!isEyePath(pathname)) return { kind: 'none' };
  const path = trimmed(pathname), asked = search.get('for');
  const preview = path === EYE_PATH && search.get('preview') === '1';
  if (path === EYE_PATH && !preview && (asked === 'avokado' || asked === 'salon')) return { kind: 'none' };
  if (search.get('off') === '1') return { kind: 'off' };
  if (path === EYE_PATH) return { kind: 'enter', audience: preview ? eyeAudience(asked) : 'guest' };
  if (path === EYE_PREVIEW_PATH) return { kind: 'enter', audience: eyeAudience(asked) };
  return { kind: 'enter', audience: asked !== null ? eyeAudience(asked) : stored?.audience ?? 'guest' };
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
function storage(): StorageLike | null {
  try { return typeof window === 'undefined' ? null : window.localStorage ?? null; } catch { return null; }
}
function tabStorage(): StorageLike | null {
  try { return typeof window === 'undefined' ? null : window.sessionStorage ?? null; } catch { return null; }
}
export function readEyeState(store: StorageLike | null = tabStorage()): EyeState | null {
  try { return parseEyeState(store?.getItem(EYE_STORAGE_KEY)); } catch { return null; }
}
export function writeEyeState(audience: EyeAudience, store: StorageLike | null = tabStorage(), now = Date.now()) {
  try { store?.setItem(EYE_STORAGE_KEY, JSON.stringify({ audience, since: now } satisfies EyeState)); } catch { /* 書けない端末では、?for= が無い時は avokado。 */ }
}
export function clearEyeState(store: StorageLike | null = tabStorage()) {
  try { store?.removeItem(EYE_STORAGE_KEY); } catch { /* 同上 */ }
}
/** 前の印（localStorage の noah.eye.on）を消す。前の版では、この印があると普通の頁にも Eye が出た。変えた物（noah.eye.ops）は消さない。 */
export function clearLegacyEyeFlag(store: StorageLike | null = storage()) {
  try { if (store?.getItem(EYE_LEGACY_STORAGE_KEY) !== null) store?.removeItem(EYE_LEGACY_STORAGE_KEY); } catch { /* 読めない端末では、何もしない。 */ }
}

/* ── 扉は、1 つのタブで 1 回だけ（2026-12-14。戻る・読み込み直しで扉をもう一度出さない） ── */
/** このタブで扉を見た印（sessionStorage）。タブを閉じると消える。 */
export const EYE_DOOR_SEEN_KEY = 'noah.eye.door';
type SessionLike = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>;
function session(): SessionLike | null {
  try { return typeof window === 'undefined' ? null : window.sessionStorage ?? null; } catch { return null; }
}
export function eyeDoorSeen(store: SessionLike | null = session()): boolean {
  try { return store?.getItem(EYE_DOOR_SEEN_KEY) === '1'; } catch { return false; }
}
export function markEyeDoorSeen(store: SessionLike | null = session()) {
  try { store?.setItem(EYE_DOOR_SEEN_KEY, '1'); } catch { /* 書けない端末では、扉がもう一度出るだけ。 */ }
}
/** 「出る」・?off=1 で、自分から Eye を出た時だけ消す（次に /eye から入る時は、また扉から）。 */
export function clearEyeDoorSeen(store: SessionLike | null = session()) {
  try { store?.removeItem?.(EYE_DOOR_SEEN_KEY); } catch { /* 同上 */ }
}

/* ── 招いた人の鍵（段 2。docs/services/noah-eye.md の 5 章）。この端末にだけ置き、Eye の書き込みの時だけ送る ── */
/** 鍵の形: ek1. と、32 バイトの乱数を base64url にした 43 字。 */
export const EYE_KEY_PATTERN = /^ek1\.[A-Za-z0-9_-]{43}$/;
/** この端末に置く鍵の名前（localStorage）。 */
export const EYE_KEY_STORAGE_KEY = 'noah.eye.key';
/** 鍵を送る見出しの名前（Eye の書き込みと、自分の立場を聞く時だけ）。 */
export const EYE_KEY_HEADER = 'X-Noah-Eye-Key';
/** 公開の機能が開いている時だけ、app/noah/layout.tsx が置く印（<meta name="noah-eye-publish" content="on">）。 */
export const EYE_PUBLISH_META = 'noah-eye-publish';

/** 住所の ?key= を読む。形が違う物は捨てる（空文字を返す）。 */
export function eyeKeyFromSearch(search: URLSearchParams): string {
  const value = search.get('key') ?? '';
  return EYE_KEY_PATTERN.test(value) ? value : '';
}
/** 住所から key を外した形（同じ頁のまま、履歴を書き換えるのに使う）。 */
export function eyeUrlWithoutKey(pathname: string, search: URLSearchParams, hash = ''): string {
  const rest = new URLSearchParams(search);
  rest.delete('key');
  const query = rest.toString();
  return pathname + (query ? '?' + query : '') + hash;
}
export function readEyeKey(store: StorageLike | null = storage()): string {
  try { const value = store?.getItem(EYE_KEY_STORAGE_KEY) ?? ''; return EYE_KEY_PATTERN.test(value) ? value : ''; } catch { return ''; }
}
export function writeEyeKey(key: string, store: StorageLike | null = storage()) {
  if (!EYE_KEY_PATTERN.test(key)) return;
  try { store?.setItem(EYE_KEY_STORAGE_KEY, key); } catch { /* 置けない端末では、鍵は使えない（このブラウザだけのまま）。 */ }
}
export function clearEyeKey(store: StorageLike | null = storage()) {
  try { store?.removeItem(EYE_KEY_STORAGE_KEY); } catch { /* 同上 */ }
}

/**
 * 公開した本人のブラウザだけ、少しの間、公開の一覧を新しく読み直すための印（W-noah-eye-2）。
 * 普通の訪問者は、サーバーの付けた「30 秒持ってよい」のとおりに、持っている答えを使う。
 * Eye で公開・取り下げ・承認をした時に印を置く。印がある間は、普通の頁の門が、持っている古い答えを使わない。
 */
export const EYE_FRESH_KEY = 'noah.eye.fresh';
/** 印の長さ（候補）。サーバーの「30 秒持ってよい」より長くする。 */
export const EYE_FRESH_MS = 60_000;

export function markEyeFresh(now = Date.now(), store: StorageLike | null = storage()) {
  try { store?.setItem(EYE_FRESH_KEY, String(now)); } catch { /* 残せない端末では、30 秒までに出る。 */ }
}
/** fetch の cache: 印がある間は reload（新しく読み、持っている答えも入れ替える）。それ以外は default。 */
export function eyeFreshCache(now = Date.now(), store: StorageLike | null = storage()): 'reload' | 'default' {
  try {
    const at = Number(store?.getItem(EYE_FRESH_KEY) ?? NaN);
    return now - at >= 0 && now - at < EYE_FRESH_MS ? 'reload' : 'default';
  } catch { return 'default'; }
}
