/**
 * Eye（共通の管理者画面）の入口の印。docs/services/noah-eye.md。
 * この file は、Noah のどの頁でも読み込まれる部品（components/eye-gate.tsx）から import する。
 * 小さく保つ: 管理者画面の本体（lib/eye/start.ts 以下）は import しない。DOM・通信・React も使わない。
 */

/** 入口の住所。https://avoado.si/eye。中身は Noah のホームと同じ（next.config.ts と services/sky-web/noah-page-routes.mjs が /noah へ向ける）。 */
export const EYE_PATH = '/eye';
/** この端末の印の名前（localStorage）。値は EyeState の JSON。 */
export const EYE_STORAGE_KEY = 'noah.eye.on';
/** Eye の時に html に付ける印（頁の CSS が、帯の分だけ下げるのに使う）。 */
export const EYE_ROOT_ATTRIBUTE = 'data-eye';

/** 見る人。avokado（開発者。日本語。作業票の道具あり）、salon（オンラインサロン。日本語）、guest（招いた人。英語）。 */
export type EyeAudience = 'avokado' | 'salon' | 'guest';
export const EYE_AUDIENCES: readonly EyeAudience[] = ['avokado', 'salon', 'guest'];

export type EyeState = { audience: EyeAudience; since: number };

/** 何をするか。none: 何もしない。off: 印を消して普通のサイトへ。enter: 扉から入る。resume: 扉なしで、帯だけ出す。 */
export type EyeDecision =
  | { kind: 'none' }
  | { kind: 'off' }
  | { kind: 'enter'; audience: EyeAudience }
  | { kind: 'resume'; audience: EyeAudience };

/** ?for= の値を、見る人に直す。知らない値・無い時は avokado。 */
export function eyeAudience(value: string | null | undefined): EyeAudience {
  return EYE_AUDIENCES.find(audience => audience === value) ?? 'avokado';
}

/** /eye と /eye/ を同じにする。 */
export function isEyePath(pathname: string | null | undefined): boolean {
  return (pathname ?? '').replace(/\/+$/, '') === EYE_PATH;
}

/** 保存した印を読む。壊れた値・読めない端末は、無い物として扱う。 */
export function parseEyeState(raw: string | null | undefined): EyeState | null {
  if (!raw || raw.length > 200) return null;
  try {
    const value = JSON.parse(raw) as Partial<EyeState> | null;
    if (!value || typeof value !== 'object' || !EYE_AUDIENCES.includes(value.audience as EyeAudience)) return null;
    return { audience: value.audience as EyeAudience, since: typeof value.since === 'number' && Number.isFinite(value.since) ? value.since : 0 };
  } catch { return null; }
}

/** 住所と保存した印から、何をするかを決める。通信も DOM も使わない（試験: tests/noah-eye.test.mjs）。 */
export function eyeDecision(pathname: string | null | undefined, search: URLSearchParams, stored: EyeState | null): EyeDecision {
  if (isEyePath(pathname)) {
    if (search.get('off') === '1') return { kind: 'off' };
    return { kind: 'enter', audience: search.has('for') ? eyeAudience(search.get('for')) : stored?.audience ?? 'avokado' };
  }
  return stored ? { kind: 'resume', audience: stored.audience } : { kind: 'none' };
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
function storage(): StorageLike | null {
  try { return typeof window === 'undefined' ? null : window.localStorage ?? null; } catch { return null; }
}
export function readEyeState(store: StorageLike | null = storage()): EyeState | null {
  try { return parseEyeState(store?.getItem(EYE_STORAGE_KEY)); } catch { return null; }
}
export function writeEyeState(audience: EyeAudience, store: StorageLike | null = storage(), now = Date.now()) {
  try { store?.setItem(EYE_STORAGE_KEY, JSON.stringify({ audience, since: now } satisfies EyeState)); } catch { /* 書けない端末では、この頁の間だけ Eye になる。 */ }
}
export function clearEyeState(store: StorageLike | null = storage()) {
  try { store?.removeItem(EYE_STORAGE_KEY); } catch { /* 同上 */ }
}

/* ── 扉は、1 つのタブで 1 回だけ（2026-12-14。戻る・読み込み直しで扉をもう一度出さない） ── */
/** このタブで扉を見た印（sessionStorage）。タブを閉じると消える。 */
export const EYE_DOOR_SEEN_KEY = 'noah.eye.door';
type SessionLike = Pick<Storage, 'getItem' | 'setItem'>;
function session(): SessionLike | null {
  try { return typeof window === 'undefined' ? null : window.sessionStorage ?? null; } catch { return null; }
}
export function eyeDoorSeen(store: SessionLike | null = session()): boolean {
  try { return store?.getItem(EYE_DOOR_SEEN_KEY) === '1'; } catch { return false; }
}
export function markEyeDoorSeen(store: SessionLike | null = session()) {
  try { store?.setItem(EYE_DOOR_SEEN_KEY, '1'); } catch { /* 書けない端末では、扉がもう一度出るだけ。 */ }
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
