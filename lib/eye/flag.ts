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
