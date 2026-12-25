// eSIM の利用開始の中で、本人の端末がする事（R-esim-design-06）: 鍵を作る・端末に置く・復旧コードで戻す。
// 端末の外へ出してよいのは OwnerKeyWrap だけ。復旧コードは、画面に見せる間だけ持ち、保存しない。
import { createOwnerKey, newRecoveryCode, openOwnerKey, wrapOwnerKey, type OwnerKey, type OwnerKeyWrap } from './owner-key.ts';

/** 端末の中の鍵の置き場。本人と鍵の番号ごとに 1 つ（別の画面が同時に作った鍵を、消さないため）。 */
export type OwnerKeyVault = {
  has(ownerScope: string, keyId: string): Promise<boolean>;
  put(ownerScope: string, key: OwnerKey): Promise<void>;
  remove(ownerScope: string, keyId: string): Promise<void>;
};
export type PreparedOwnerKey = { ownerScope: string; code: string; key: OwnerKey; wrap: OwnerKeyWrap };

const DB = 'rock-owner-key', STORE = 'keys';
const entry = (ownerScope: string, keyId: string) => `${ownerScope}:${keyId}`;

async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('owner_key_storage'));
    request.onblocked = () => reject(new Error('owner_key_storage'));
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode), request = run(transaction.objectStore(STORE));
      // 書き込みが終わった（transaction が閉じた）後だけ、置けたと言う。
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = transaction.onerror = () => reject(transaction.error ?? new Error('owner_key_storage'));
    });
  } finally { db.close(); }
}

/** 取り出せない形の CryptoKey のまま、IndexedDB に置く。 */
export const browserOwnerKeyVault: OwnerKeyVault = {
  has: async (ownerScope, keyId) => {
    const saved = await transact('readonly', (store) => store.get(entry(ownerScope, keyId)) as IDBRequest<OwnerKey | undefined>);
    return saved?.id === keyId;
  },
  put: async (ownerScope, key) => { await transact('readwrite', (store) => store.put(key, entry(ownerScope, key.id))); },
  remove: async (ownerScope, keyId) => { await transact('readwrite', (store) => store.delete(entry(ownerScope, keyId))); },
};

/** 鍵と復旧コードを端末の中で作る。まだどこにも保存しない。見せるコードで本当に開ける事を、ここで確かめる。 */
export async function prepareOwnerKey(ownerScope: string): Promise<PreparedOwnerKey> {
  const code = newRecoveryCode(), secret = { method: 'recovery_code' as const, code };
  const wrap = await wrapOwnerKey(ownerScope, await createOwnerKey(), secret);
  return { ownerScope, code, wrap, key: await openOwnerKey(ownerScope, wrap, secret) };
}

/**
 * 端末に置いてから、包んだ鍵を送る。
 * - no_storage: 端末に置けなかった。何も送っていない。
 * - exists: 別の鍵が先にあった。この鍵は捨てる。
 * - unknown: 送った結果が分からない。同じ prepared でもう一度呼べば、鍵は 1 つのまま。
 */
export async function savePreparedOwnerKey(
  prepared: PreparedOwnerKey, vault: OwnerKeyVault, send: (body: { ownerScope: string; wrap: OwnerKeyWrap }) => Promise<'saved' | 'exists'>,
): Promise<'saved' | 'exists' | 'no_storage' | 'unknown'> {
  const { ownerScope, key, wrap } = prepared;
  try { await vault.put(ownerScope, key); } catch { return 'no_storage'; }
  let result: 'saved' | 'exists';
  try { result = await send({ ownerScope, wrap }); } catch { return 'unknown'; }
  if (result === 'exists') await vault.remove(ownerScope, key.id).catch(() => {});
  return result;
}

/** 復旧コードで、この端末に鍵を戻す。コードが違えば OwnerKeyError。 */
export async function restoreOwnerKey(ownerScope: string, wrap: OwnerKeyWrap, code: string, vault: OwnerKeyVault): Promise<void> {
  await vault.put(ownerScope, await openOwnerKey(ownerScope, wrap, { method: 'recovery_code', code }));
}
