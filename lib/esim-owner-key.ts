// eSIM の利用開始の中で、本人の端末が作った鍵の、サーバー側（R-esim-design-06）。
// 受け取るのは、復旧コードで包んだ鍵だけ。鍵そのもの・復旧コード・prf の値を受け取る口は無い。
import { ownerScopeFor } from './owner-intent.ts';
import { ownerKeyStore } from './owner-key-store.ts';
import { ownerKeyWrapValid, type OwnerKeyWrap } from './owner-key.ts';

type Database = Pick<D1Database, 'prepare'>;
export class EsimOwnerKeyError extends Error {
  readonly status: number;
  constructor(code: string, status: number) { super(code); this.name = 'EsimOwnerKeyError'; this.status = status; }
}
export type EsimOwnerKeyView =
  | { state: 'none'; ownerScope: string }
  | { state: 'ready'; ownerScope: string; keyId: string; recovery: OwnerKeyWrap | null }
  | { state: 'unavailable' };

/**
 * 既定は閉。開ける前に要る物: 作業票 104 の残り（Memory と成果を暗号文だけで保存する）。
 * それまでは、この鍵が守る物が無いので、復旧コードを見せると誤った安心になる。
 */
export const esimOwnerKeyEnabled = (env: { ESIM_OWNER_KEY_ENABLED?: string }) => env.ESIM_OWNER_KEY_ENABLED === 'true';

/** 鍵の状態を読めない時も、利用開始は止めない。 */
export async function esimOwnerKeyView(db: Database, owner: string): Promise<EsimOwnerKeyView> {
  try {
    const ownerScope = await ownerScopeFor(owner), wraps = (await ownerKeyStore(db).list(owner)).map((item) => item.wrap);
    if (!wraps.length) return { state: 'none', ownerScope };
    return { state: 'ready', ownerScope, keyId: wraps[0].keyId, recovery: wraps.find((wrap) => wrap.method === 'recovery_code') ?? null };
  } catch { return { state: 'unavailable' }; }
}

/**
 * 包んだ鍵を 1 つ置く。同じ物を 2 回送っても 1 つ。別の鍵がもうある時は、置き換えずに exists を返す。
 * その注文の持ち主で、利用権が有効な人（eligible）だけが置ける。
 */
export async function saveEsimOwnerKey(db: Database, owner: string, input: unknown, eligible: boolean): Promise<'saved' | 'exists'> {
  if (!eligible) throw new EsimOwnerKeyError('entitlement_required', 403);
  const value = input as { ownerScope?: unknown; wrap?: unknown } | null;
  // 知らない欄がある物は受け取らない（復旧コードなどを、間違って送る画面を作れないようにする）。
  if (!value || typeof value !== 'object' || Object.keys(value).some((name) => !['ownerScope', 'wrap'].includes(name))
    || !ownerKeyWrapValid(value.wrap) || value.wrap.method !== 'recovery_code')
    throw new EsimOwnerKeyError('owner_key_invalid', 400);
  if (value.ownerScope !== await ownerScopeFor(owner))
    throw new EsimOwnerKeyError('owner_changed', 409);
  const result = await ownerKeyStore(db).save(owner, value.wrap, 0);
  return result.state === 'saved' ? 'saved' : 'exists';
}
