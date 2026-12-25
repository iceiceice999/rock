'use client';
// 番号を預けた端末だけに置く、本人の鍵（W-noah-registration-agent-10）。封 1 つに鍵 1 つ。秘密の半分は取り出せない形で、このブラウザの IndexedDB に置く。
// サーバーへは送らない。ブラウザのデータを消した時・別の端末では、署名できない（番号を預け直す）。
import { createPermitKey, signPermit, type NoahPermitScope, type NoahSealPermit } from './noah-identity-permit.ts';

const NAME = 'noah-identity-signer', STORE = 'keys';
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('signer_store'));
  });
}
async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode), request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('signer_store'));
    });
  } finally { db.close(); }
}
const id = (ownerScope: string, sealId: string) => `${ownerScope}\0${sealId}`;

/** 預ける前に鍵を作って置く。置けない端末では例外（預からない）。返すのは公開の半分だけ。 */
export async function createSealSigner(ownerScope: string, sealId: string): Promise<string> {
  const { key, signer } = await createPermitKey();
  await run('readwrite', store => store.put(key, id(ownerScope, sealId)));
  return signer;
}
/** この端末で署名できる封だけを返す。 */
export async function signableSeals(ownerScope: string, sealIds: readonly string[]): Promise<string[]> {
  try {
    const keys = new Set(await run('readonly', store => store.getAllKeys()) as string[]);
    return sealIds.filter(sealId => keys.has(id(ownerScope, sealId)));
  } catch { return []; }
}
/** 本人が押した時にだけ呼ぶ。鍵がこの端末に無い時は null。 */
export async function signSealPermit(scope: NoahPermitScope, lifeMs: number): Promise<NoahSealPermit | null> {
  try {
    const key = await run<CryptoKey | undefined>('readonly', store => store.get(id(scope.ownerScope, scope.sealId)));
    return key ? await signPermit(key, scope, Date.now() + lifeMs) : null;
  } catch { return null; }
}
export async function forgetSealSigner(ownerScope: string, sealId: string): Promise<void> {
  try { await run('readwrite', store => store.delete(id(ownerScope, sealId))); } catch { /* 封が消えれば、残った鍵では何も出せない。 */ }
}
