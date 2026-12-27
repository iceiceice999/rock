/**
 * 設定 NOAH_STANDING の値を読み、「だれに開いているか」を答える（作業票 412 の D7）。通信しない。環境変数も読まない（値は引数で受ける）。
 *     （無い・空）   … 閉じる
 *     on             … 全員（この 1 語だけの時）
 *     operator       … 運営の人だけ（lib/noah-operator.ts の noahIsOperator。呼ぶ側が渡す）
 *     owner-v1:…     … その印の本人だけ（lib/owner-intent.ts の ownerScopeFor）。カンマで並べてよい。operator と混ぜてよい
 *     それ以外の語   … 1 つでも入っていれば、全体を閉じる（書き間違いで開かないため）
 * 手（NOAH_HANDS）と Dove（NOAH_DOVE）は、続けて任せる仕組みの上でしか動かないので、この答えの範囲の中だけで開く。
 */
import { ownerScopeFor, readOwnerScope } from './owner-intent.ts';

export type NoahSetting = { everyone: true } | { everyone: false; operator: boolean; scopes: readonly string[] };

/** 値を読む。閉じている時は null。 */
export function readNoahSetting(value: string | undefined): NoahSetting | null {
  if (value === 'on') return { everyone: true };
  const words = (value ?? '').split(',').map((word) => word.trim()).filter(Boolean);
  if (!words.length || !words.every((word) => word === 'operator' || readOwnerScope(word) !== null)) return null;
  return { everyone: false, operator: words.includes('operator'), scopes: words.filter((word) => word !== 'operator') };
}

/** その人に開いているか。運営の人の確かめが読めない時は、開いていない。 */
export async function noahSettingAllows(setting: NoahSetting | null, owner: string | null, operator: (owner: string) => Promise<boolean>): Promise<boolean> {
  if (!setting) return false;
  if (setting.everyone) return true;
  if (!owner) return false;
  if (setting.scopes.length && setting.scopes.includes(await ownerScopeFor(owner))) return true;
  return setting.operator && await operator(owner).catch(() => false);
}

/**
 * 人を限った時の入口。本人を確かめて、開いている人だけを open へ通す。
 * 開いていない人・サインインの無い人・本人を確かめられない時は、設定が閉じている時と同じ返事（closed）になる。
 */
export function noahScopedEntry(input: {
  authenticate: (request: Request) => Promise<string>;
  allows: (owner: string) => Promise<boolean>;
  closed: (request: Request) => Promise<Response>;
  open: (owner: string) => (request: Request) => Promise<Response>;
}) {
  return async (request: Request): Promise<Response> => {
    let owner: string | null = null;
    try {
      const signed = await input.authenticate(request);
      if (await input.allows(signed)) owner = signed;
    } catch { owner = null; }
    return owner === null ? input.closed(request) : input.open(owner)(request);
  };
}
