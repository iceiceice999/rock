// 本人の鍵（作業票 104。設計は docs/compute-placement.md 0.4）。Memory と成果のファイルを、本人の端末の中で暗号にする。
// ブラウザで動く純関数だけ。WebCrypto を使い、通信・保存・画面を持たない。
//
// - データの鍵（DEK、AES-256-GCM）は本人ごとに 1 つ。端末で作る。
// - サーバーに置いてよいのは、OwnerKeyWrap（包んだ DEK）と、暗号にした Memory・ファイルだけ。
//   DEK・PRF の値・復旧コードは、送らない・記録しない。
// - PRF は「あれば使う」。値が返らない環境では、復旧コードだけで包み、開く。
// - 復旧コードとパスキーを全部無くすと、中身は戻せない（運営も開けない）。
import { sealBase64, sealFromBase64 } from './noah-identity-seal.ts';

/** 包んだ DEK の形の版。 */
export const OWNER_KEY_VERSION = 1;
/** 暗号にした Memory・ファイルの形の版。 */
export const OWNER_DATA_VERSION = 1;
export const OWNER_KEY_METHODS = ['passkey_prf', 'recovery_code'] as const;
export type OwnerKeyMethod = (typeof OWNER_KEY_METHODS)[number];
export type OwnerDataKind = 'memory' | 'file';

/** DEK。id は秘密ではない（どの DEK で暗号にしたかを見分ける、その場で作った番号）。 */
export type OwnerKey = { id: string; key: CryptoKey };
/** 包む・開くための秘密。端末の中だけで使う。credentialId は、どのパスキーの PRF の値か（秘密ではない）。 */
export type OwnerKeySecret =
  | { method: 'recovery_code'; code: string }
  | { method: 'passkey_prf'; credentialId: string; output: Uint8Array };
/** サーバーに置く、包んだ DEK。credentialId は、復旧コードの時は空。 */
export type OwnerKeyWrap = {
  version: typeof OWNER_KEY_VERSION; method: OwnerKeyMethod; credentialId: string; keyId: string;
  salt: string; nonce: string; wrappedKey: string;
};
/** 暗号にした物の置き場。別の人・別の種類・別の置き場へ移した暗号文は、開かない。 */
export type OwnerDataPlace = { ownerScope: string; kind: OwnerDataKind; itemId: string };
export type OwnerSealed = { version: typeof OWNER_DATA_VERSION; keyId: string; nonce: string; ciphertext: Uint8Array };

export class OwnerKeyError extends Error {
  readonly code: 'invalid' | 'open_failed';
  constructor(code: 'invalid' | 'open_failed') {
    // 秘密の値や、開けなかった理由の細かい違いは、文に入れない。
    super(code === 'invalid' ? 'owner_key_invalid' : 'owner_key_open_failed');
    this.name = 'OwnerKeyError';
    this.code = code;
  }
}

const SALT = 32, NONCE = 12, SECRET = 32, WRAPPED = 32 + 16;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const OWNER_SCOPE = /^owner-v1:[a-f0-9]{64}$/;
const CREDENTIAL_ID = /^[A-Za-z0-9_-]{16,1366}$/;
const WRAP_FIELDS = 'credentialId,keyId,method,nonce,salt,version,wrappedKey';
const encoder = new TextEncoder();
const invalid = (): never => { throw new OwnerKeyError('invalid'); };
const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));
// WebCrypto の型は ArrayBuffer の Uint8Array を求める。渡された配列は変えない。
const own = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => Uint8Array.from(bytes);

/** 決まった長さの base64 だけを読む。同じ中身の、別の書き方は受け取らない。 */
function decode(value: unknown, length: number): Uint8Array<ArrayBuffer> | null {
  if (typeof value !== 'string' || value.length !== Math.ceil(length / 3) * 4) return null;
  try {
    const bytes = own(sealFromBase64(value));
    return bytes.length === length && sealBase64(bytes) === value ? bytes : null;
  } catch { return null; }
}

// ---- 復旧コード（128 ビットの乱数）。書き写しで間違えやすい I・L・O・U を使わない 32 文字で、26 文字。

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** 新しい復旧コード。画面に 1 回だけ見せる。4 文字ごとに - で区切る。 */
export function newRecoveryCode(): string {
  // 128 ビットの後ろに 0 を 2 つ足して、上から 5 ビットずつ 26 文字にする（tsconfig の target では BigInt の字が使えない）。
  const bytes = random(16);
  let text = '', held = 0, bits = 0;
  for (const byte of [...bytes, 0]) {
    held = (held << 8) | byte; bits += 8;
    while (bits >= 5 && text.length < 26) { bits -= 5; text += ALPHABET[(held >> bits) & 31]; }
    held &= (1 << bits) - 1;
  }
  return text.match(/.{1,4}/g)!.join('-');
}

/** 書き写したコードを読む。区切り・空白・小文字・全角と、O と 0、I・L と 1 の違いは直す。形が違えば null。 */
export function readRecoveryCode(input: string): Uint8Array<ArrayBuffer> | null {
  if (typeof input !== 'string' || input.length > 200) return null;
  const text = input.normalize('NFKC').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (text.length !== 26) return null;
  const bytes = new Uint8Array(16);
  let held = 0, bits = 0, at = 0;
  for (const letter of text) {
    const digit = ALPHABET.indexOf(letter);
    if (digit < 0) return null;
    held = (held << 5) | digit; bits += 5;
    if (bits >= 8) { bits -= 8; bytes[at++] = held >> bits; held &= (1 << bits) - 1; }
  }
  // 残りの 2 ビットは、必ず 0。
  if (held) return null;
  return bytes;
}

// ---- パスキーの PRF

/** WebAuthn の PRF 拡張の入力（eval.first）。秘密ではない。変えると、前に包んだ DEK が開かなくなる。 */
export const ownerKeyPrfInput = (): Uint8Array<ArrayBuffer> => own(encoder.encode('rock-owner-key/1/prf'));

/** getClientExtensionResults() から PRF の値を取り出す。返らない環境では null（復旧コードだけで続ける）。 */
export function readPrfOutput(results: unknown): Uint8Array<ArrayBuffer> | null {
  const first = (results as { prf?: { results?: { first?: unknown } } } | null | undefined)?.prf?.results?.first;
  const bytes = first instanceof ArrayBuffer ? new Uint8Array(first.slice(0))
    : ArrayBuffer.isView(first) ? own(new Uint8Array(first.buffer, first.byteOffset, first.byteLength)) : null;
  return bytes?.length === SECRET ? bytes : null;
}

// ---- DEK

/** 本人の DEK を作る。包むために取り出せる形なので、包み終えたら openOwnerKey で開いた物に替える。 */
export async function createOwnerKey(): Promise<OwnerKey> {
  // 型: AES では鍵は 1 つ（鍵の組にはならない）。
  return { id: crypto.randomUUID(), key: await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']) as CryptoKey };
}

const wrapContext = (ownerScope: string, wrap: Pick<OwnerKeyWrap, 'method' | 'credentialId' | 'keyId'>) =>
  own(encoder.encode(`rock-owner-key/${OWNER_KEY_VERSION}\0${ownerScope}\0${wrap.method}\0${wrap.credentialId}\0${wrap.keyId}`));

/** 秘密から、DEK を包む鍵を HKDF-SHA256 で作る。取り出せない鍵にする。 */
async function wrappingKey(secret: OwnerKeySecret, salt: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, usage: 'wrapKey' | 'unwrapKey') {
  const input = secret.method === 'recovery_code' ? readRecoveryCode(secret.code)
    : secret.output instanceof Uint8Array && secret.output.length === SECRET ? own(secret.output) : null;
  if (!input) return invalid();
  const material = await crypto.subtle.importKey('raw', input, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info }, material, { name: 'AES-GCM', length: 256 }, false, [usage]);
}

/** 包んだ DEK の形の検査。サーバーも使う（中身は見ない）。知らない欄が 1 つでもあれば、受け取らない。 */
export function ownerKeyWrapValid(value: unknown): value is OwnerKeyWrap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const wrap = value as OwnerKeyWrap;
  if (Object.keys(wrap).sort((a, b) => a.localeCompare(b)).join(',') !== WRAP_FIELDS || wrap.version !== OWNER_KEY_VERSION) return false;
  if (typeof wrap.credentialId !== 'string' || typeof wrap.keyId !== 'string' || !UUID.test(wrap.keyId)) return false;
  if (wrap.method === 'recovery_code' ? wrap.credentialId !== '' : wrap.method !== 'passkey_prf' || !CREDENTIAL_ID.test(wrap.credentialId)) return false;
  return !!decode(wrap.salt, SALT) && !!decode(wrap.nonce, NONCE) && !!decode(wrap.wrappedKey, WRAPPED);
}

/** DEK を、復旧コードか PRF の値で包む。返す物だけをサーバーへ送る。 */
export async function wrapOwnerKey(ownerScope: string, ownerKey: OwnerKey, secret: OwnerKeySecret): Promise<OwnerKeyWrap> {
  const credentialId = secret.method === 'passkey_prf' ? secret.credentialId : '';
  if (!OWNER_SCOPE.test(ownerScope) || !UUID.test(ownerKey.id) || !ownerKey.key.extractable
    || (secret.method === 'passkey_prf' && !CREDENTIAL_ID.test(credentialId))) return invalid();
  const salt = random(SALT), nonce = random(NONCE);
  const info = wrapContext(ownerScope, { method: secret.method, credentialId, keyId: ownerKey.id });
  const wrapped = await crypto.subtle.wrapKey('raw', ownerKey.key, await wrappingKey(secret, salt, info, 'wrapKey'), { name: 'AES-GCM', iv: nonce, additionalData: info });
  return {
    version: OWNER_KEY_VERSION, method: secret.method, credentialId, keyId: ownerKey.id,
    salt: sealBase64(salt), nonce: sealBase64(nonce), wrappedKey: sealBase64(new Uint8Array(wrapped)),
  };
}

/** 包んだ DEK を開く。ほかの包み方を足す時だけ rewrap を付ける（付けなければ、取り出せない鍵になる）。 */
export async function openOwnerKey(ownerScope: string, wrap: OwnerKeyWrap, secret: OwnerKeySecret, options: { rewrap?: boolean } = {}): Promise<OwnerKey> {
  if (!OWNER_SCOPE.test(ownerScope) || !ownerKeyWrapValid(wrap) || wrap.method !== secret.method
    || (secret.method === 'passkey_prf' && wrap.credentialId !== secret.credentialId)) return invalid();
  const info = wrapContext(ownerScope, wrap);
  const unwrapping = await wrappingKey(secret, decode(wrap.salt, SALT)!, info, 'unwrapKey');
  try {
    const key = await crypto.subtle.unwrapKey('raw', decode(wrap.wrappedKey, WRAPPED)!, unwrapping,
      { name: 'AES-GCM', iv: decode(wrap.nonce, NONCE)!, additionalData: info }, { name: 'AES-GCM', length: 256 }, options.rewrap === true, ['encrypt', 'decrypt']);
    return { id: wrap.keyId, key };
  } catch { throw new OwnerKeyError('open_failed'); }
}

// ---- Memory とファイル

function dataContext(place: OwnerDataPlace, keyId: string) {
  if (!OWNER_SCOPE.test(place.ownerScope) || (place.kind !== 'memory' && place.kind !== 'file')
    || typeof place.itemId !== 'string' || !place.itemId || place.itemId.length > 512 || place.itemId.includes('\0')) return invalid();
  return own(encoder.encode(`rock-owner-data/${OWNER_DATA_VERSION}\0${place.ownerScope}\0${keyId}\0${place.kind}\0${place.itemId}`));
}

/** 暗号にする。nonce（96 ビット）は、呼ぶたびに新しい乱数。同じ中身を保存し直す時も使い回さない。 */
export async function sealOwnerBytes(ownerKey: OwnerKey, place: OwnerDataPlace, bytes: Uint8Array): Promise<OwnerSealed> {
  const additionalData = dataContext(place, ownerKey.id), nonce = random(NONCE);
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData }, ownerKey.key, own(bytes));
  return { version: OWNER_DATA_VERSION, keyId: ownerKey.id, nonce: sealBase64(nonce), ciphertext: new Uint8Array(ciphertext) };
}

/** 開く。書き換えられた物・別の人の物・別の置き場の物は、中身を返さずに断る。 */
export async function openOwnerBytes(ownerKey: OwnerKey, place: OwnerDataPlace, sealed: OwnerSealed): Promise<Uint8Array<ArrayBuffer>> {
  const nonce = decode(sealed?.nonce, NONCE);
  if (!nonce || sealed.version !== OWNER_DATA_VERSION || !(sealed.ciphertext instanceof Uint8Array)) return invalid();
  const additionalData = dataContext(place, ownerKey.id);
  if (sealed.keyId !== ownerKey.id) throw new OwnerKeyError('open_failed');
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData }, ownerKey.key, own(sealed.ciphertext)));
  } catch { throw new OwnerKeyError('open_failed'); }
}

/** Memory の文を暗号にする。 */
export const sealOwnerText = (ownerKey: OwnerKey, place: OwnerDataPlace, text: string) => sealOwnerBytes(ownerKey, place, encoder.encode(text));
/** Memory の文を開く。 */
export const openOwnerText = async (ownerKey: OwnerKey, place: OwnerDataPlace, sealed: OwnerSealed) =>
  new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await openOwnerBytes(ownerKey, place, sealed));
