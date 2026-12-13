/**
 * SNS の拡張の、トークンと処理前の出来事の暗号（task 231 の手順 3）。
 * 作りは lib/sky-x-account.ts の xAccountCipher と同じ（HKDF → AES-GCM。持ち主を塩に入れ、持ち主と用途を追加の認証データに入れる）。
 * 鍵は環境変数 NOAH_SNS_TOKEN_KEY（16 進 64 字）。無い時は null（つなぐ口が 503 setup-required を返す）。
 * トークンを、ログ・返り値・画面に出さない。
 */
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (value: Uint8Array) => btoa(String.fromCharCode(...value));
const bytes = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
const buffer = (value: Uint8Array) => value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) as ArrayBuffer;
export const NOAH_SNS_CIPHER_INFO = 'noah-sns-account-v1';

export type NoahSnsCipher = {
  /** 追加の認証データは `持ち主\0provider\0account_id`（出来事は、その後ろに `\0event:<event_key>`）。 */
  seal(owner: string, aad: string, value: unknown): Promise<string>;
  open<T>(owner: string, aad: string, text: string): Promise<T>;
};
export const noahSnsTokenAad = (provider: string, accountId: string) => `${provider}\0${accountId}`;
export const noahSnsEventAad = (provider: string, accountId: string, eventKey: string) => `${provider}\0${accountId}\0event:${eventKey}`;

export class NoahSnsCipherError extends Error {
  code: 'setup-required' | 'key-unavailable';
  constructor(code: 'setup-required' | 'key-unavailable') { super(code); this.code = code; }
}

/**
 * info は鍵を作る時の用途の名前。省いた時は今と同じ NOAH_SNS_CIPHER_INFO（SNS の動きは変わらない）。
 * 続けて任せる Agent は 'noah-standing-v1'（lib/noah-standing-contract.ts の NOAH_STANDING_CIPHER_INFO）で作る。
 */
export function noahSnsCipher(hex: string | undefined | null, info: string = NOAH_SNS_CIPHER_INFO): NoahSnsCipher | null {
  if (!hex || !/^[a-f0-9]{64}$/iu.test(hex)) return null;
  const raw = Uint8Array.from(hex.match(/../gu)!, (v) => parseInt(v, 16));
  const base = crypto.subtle.importKey('raw', buffer(raw), 'HKDF', false, ['deriveKey']);
  const keys = new Map<string, Promise<CryptoKey>>();
  const keyFor = (owner: string) => {
    let key = keys.get(owner);
    if (!key) {
      key = base.then((k) => crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode(owner), info: enc.encode(info) }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']));
      keys.set(owner, key);
    }
    return key;
  };
  return {
    async seal(owner, aad, value) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(`${owner}\0${aad}`) }, await keyFor(owner), enc.encode(JSON.stringify(value)));
      return JSON.stringify({ v: 1, iv: b64(iv), cipher: b64(new Uint8Array(cipher)) });
    },
    async open(owner, aad, text) {
      try {
        const v = JSON.parse(text) as { v?: number; iv?: string; cipher?: string };
        if (v.v !== 1 || typeof v.iv !== 'string' || typeof v.cipher !== 'string') throw Error();
        return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buffer(bytes(v.iv)), additionalData: enc.encode(`${owner}\0${aad}`) }, await keyFor(owner), buffer(bytes(v.cipher)))));
      } catch { throw new NoahSnsCipherError('key-unavailable'); }
    },
  };
}

/** 同意の画面へ送る state（本人と 10 分の期限を入れた、HMAC の署名つきの値）。 */
const STATE_TTL_MS = 10 * 60 * 1000;
export const NOAH_SNS_STATE_INFO = 'noah-sns-state-v1';
/** state の署名の鍵は、NOAH_SNS_TOKEN_KEY から HKDF（情報 noah-sns-state-v1）で作った別の鍵（トークンの暗号の鍵とは用途を分ける）。 */
async function stateKey(key: string) {
  const raw = /^[a-f0-9]{64}$/iu.test(key) ? Uint8Array.from(key.match(/../gu)!, (v) => parseInt(v, 16)) : enc.encode(key);
  const base = await crypto.subtle.importKey('raw', buffer(raw), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(NOAH_SNS_STATE_INFO) }, base, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']);
}
async function hmac(key: string, text: string) {
  const k = await stateKey(key);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(text))), (b) => b.toString(16).padStart(2, '0')).join('');
}
const urlB64 = (text: string) => btoa(String.fromCharCode(...enc.encode(text))).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
const fromUrlB64 = (text: string) => dec.decode(Uint8Array.from(atob(text.replace(/-/gu, '+').replace(/_/gu, '/')), (c) => c.charCodeAt(0)));
export type NoahSnsConnectStateInput = { owner: string; provider: string; now: number; accountId?: string };
export type NoahSnsConnectStateRead = { ok: true; accountId?: string } | { ok: false };
export async function noahSnsConnectState(key: string, input: NoahSnsConnectStateInput): Promise<string> {
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  const body = urlB64(JSON.stringify({ o: input.owner, p: input.provider, e: input.now + STATE_TTL_MS, n: nonce, ...(input.accountId ? { a: input.accountId } : {}) }));
  return `${body}.${await hmac(key, body)}`;
}
export async function readNoahSnsConnectStateDetails(key: string, state: string, input: NoahSnsConnectStateInput): Promise<NoahSnsConnectStateRead> {
  try {
    const [body, signature] = state.split('.');
    if (!body || !signature || state.length > 1024) return { ok: false };
    const expected = await hmac(key, body);
    if (expected.length !== signature.length) return { ok: false };
    let diff = 0;
    for (let i = 0; i < expected.length; i += 1) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
    if (diff !== 0) return { ok: false };
    const value = JSON.parse(fromUrlB64(body)) as { o?: string; p?: string; e?: number; a?: string };
    if (value.o !== input.owner || value.p !== input.provider || typeof value.e !== 'number' || value.e <= input.now) return { ok: false };
    if (input.accountId !== undefined && value.a !== input.accountId) return { ok: false };
    if (value.a !== undefined && (typeof value.a !== 'string' || value.a.length > 120)) return { ok: false };
    return { ok: true, ...(value.a ? { accountId: value.a } : {}) };
  } catch { return { ok: false }; }
}
export async function readNoahSnsConnectState(key: string, state: string, input: NoahSnsConnectStateInput): Promise<boolean> {
  return (await readNoahSnsConnectStateDetails(key, state, input)).ok;
}
