// 封（投函口の箱）を開けてよいという、本人の署名（W-noah-registration-agent-10。R-noah-registration-agent-10 の (2)）。
// 署名はブラウザが作り、登録を実行する Worker が確かめる。画面のサーバーは運ぶだけで、署名の鍵の秘密の方を持たない。
// 鍵は封 1 つに 1 組。秘密の方は取り出せない形で、預けたブラウザの IndexedDB にだけ置く。公開の方は封筒に入り、封と結び付く（lib/noah-identity-seal.ts）。
import { sealBase64, sealFromBase64, sealSignKeyValid } from './noah-identity-seal.ts';

export const NOAH_SEAL_SIGN_VERSION = 'noah-seal-sign/1';
/** 署名の寿命（候補）。登録用ブラウザの 1 回（4 分）より少し長い。 */
export const NOAH_SEAL_SIGN_MS = 5 * 60 * 1000;
/** 本人の端末の時計が進んでいる時に認める幅（候補）。 */
const CLOCK_SKEW_MS = 60 * 1000;
/** 署名の鍵が無い時に、画面に出す文。 */
export const NOAH_SEAL_KEY_LOST = '預けた書類に署名する鍵が、このブラウザにありません。「登録情報」で書類を消して、このブラウザで預け直してください。';

/** 届く署名。何に署名したか（本人・封・登録先・仕事・入れる値）は入れない。確かめる側が、今の依頼から組み立て直す。 */
export type NoahSealSign = { v: typeof NOAH_SEAL_SIGN_VERSION; host: string; nonce: string; expiresAt: number; sig: string };
/** 署名が効く相手。values は、封でない欄に入れる値の全部（どのアカウントで登録するかは、これで決まる）。 */
export type NoahSealSignTarget = { ownerScope: string; sealId: string; providerId: string; revision: number; job: string; values: Record<string, string> };

const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256' } as const, SIGNING = { name: 'ECDSA', hash: 'SHA-256' } as const;
const buffer = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer as ArrayBuffer;
/** 署名する文。空の値は、欄が無いのと同じに扱う。 */
function signText(target: NoahSealSignTarget, sign: Pick<NoahSealSign, 'host' | 'nonce' | 'expiresAt'>): ArrayBuffer {
  const account = Object.entries(target.values).filter(([, value]) => value !== '').sort(([a], [b]) => (a < b ? -1 : 1));
  return buffer(new TextEncoder().encode(JSON.stringify([NOAH_SEAL_SIGN_VERSION, target.ownerScope, target.sealId, target.providerId, target.revision, sign.host, target.job, account, sign.nonce, sign.expiresAt])));
}

/** 署名の形だけの検査。 */
export function sealSignValid(value: unknown): value is NoahSealSign {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const s = value as NoahSealSign;
  return Object.keys(s).sort((a, b) => a.localeCompare(b)).join(',') === 'expiresAt,host,nonce,sig,v' && s.v === NOAH_SEAL_SIGN_VERSION
    && typeof s.host === 'string' && s.host.length > 0 && s.host.length <= 253 && Number.isSafeInteger(s.expiresAt)
    && typeof s.nonce === 'string' && /^[A-Za-z0-9+/]{22}==$/.test(s.nonce) && typeof s.sig === 'string' && /^[A-Za-z0-9+/]{86}==$/.test(s.sig);
}
/** 封筒の公開鍵で確かめる（Worker）。形・期限・登録先のホスト・署名のどれかがだめなら false。1 回だけかどうかは、ここでは見ない。 */
export async function verifySealSign(signKey: unknown, sign: unknown, target: NoahSealSignTarget, hosts: readonly string[], now: number): Promise<boolean> {
  if (!sealSignKeyValid(signKey) || !sealSignValid(sign) || !hosts.includes(sign.host)) return false;
  if (sign.expiresAt <= now || sign.expiresAt > now + NOAH_SEAL_SIGN_MS + CLOCK_SKEW_MS) return false;
  try {
    const key = await crypto.subtle.importKey('raw', buffer(sealFromBase64(signKey)), ALGORITHM, false, ['verify']);
    return await crypto.subtle.verify(SIGNING, key, buffer(sealFromBase64(sign.sig)), signText(target, sign));
  } catch { return false; }
}

/** ここから下は、本人のブラウザの中だけで動く。 */
function keys<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('noah-seal-sign', 1);
    opening.onupgradeneeded = () => { opening.result.createObjectStore('keys'); };
    opening.onerror = () => reject(new Error('seal_sign_store'));
    opening.onsuccess = () => {
      const db = opening.result, transaction = db.transaction('keys', mode), request = run(transaction.objectStore('keys'));
      transaction.oncomplete = () => { db.close(); resolve(request.result); };
      transaction.onabort = () => { db.close(); reject(new Error('seal_sign_store')); };
    };
  });
}
const loadKey = (sealId: string) => keys<CryptoKey | undefined>('readonly', store => store.get(sealId) as IDBRequest<CryptoKey | undefined>);
/** 封 1 つの鍵の組を作り、秘密の方をこのブラウザに置く。返すのは、封筒に入れる公開の方。 */
export async function createSealSignKey(sealId: string): Promise<string> {
  const pair = await crypto.subtle.generateKey(ALGORITHM, false, ['sign', 'verify']);
  await keys('readwrite', store => store.put(pair.privateKey, sealId));
  return sealBase64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
}
/** この封に署名できるブラウザか。鍵が無い・読めない時は false。 */
export const hasSealSignKey = (sealId: string): Promise<boolean> => loadKey(sealId).then(Boolean, () => false);
export const dropSealSignKey = (sealId: string): Promise<void> => keys('readwrite', store => store.delete(sealId)).then(() => undefined, () => undefined);
/** 登録を押した時に 1 回だけ作る。鍵が無ければ例外（NOAH_SEAL_KEY_LOST）。 */
export async function signSeal(target: NoahSealSignTarget, host: string): Promise<NoahSealSign> {
  const key = await loadKey(target.sealId).catch(() => undefined);
  if (!key) throw new Error(NOAH_SEAL_KEY_LOST);
  const sign = { host, nonce: sealBase64(crypto.getRandomValues(new Uint8Array(16))), expiresAt: Date.now() + NOAH_SEAL_SIGN_MS };
  return { v: NOAH_SEAL_SIGN_VERSION, ...sign, sig: sealBase64(new Uint8Array(await crypto.subtle.sign(SIGNING, key, signText(target, sign)))) };
}
