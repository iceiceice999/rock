// 本人確認の書類の「投函口の箱」の封（作業票 292。docs/services/noah-identity-seal.md）。
// ブラウザ（封をする）と、登録を実行する Worker（開ける）の両方で動く。WebCrypto だけを使う。
// 画面のサーバー（Noah の Sites）は、封筒の形を確かめるだけで、開ける鍵を持たない・unsealIdentity を呼ばない
// （tests/noah-identity-seal.test.mjs が import の向きを確かめる）。
/** 2: 署名の公開鍵（signKey）を封筒に入れ、封と結び付けた形。鍵の無い前の形は受けない（W-noah-registration-agent-10）。 */
export const NOAH_SEAL_VERSION = 'noah-seal/2';
export const NOAH_SEAL_KINDS = ['passport', 'drivers_license'] as const;
/** 封に入れる部品。番号だけ。書類や顔の画像の部品は作らない・受けない（R-noah-registration-agent-02）。 */
export const NOAH_SEAL_PARTS = ['number'] as const;
/** 番号は、この長さまで \0 で埋めてから封をする。封筒の大きさから桁数が分からないように。 */
export const NOAH_SEAL_NUMBER_PAD = 32;
const TAG = 16;
export const NOAH_SEAL_NUMBER_BYTES = NOAH_SEAL_NUMBER_PAD + TAG;
/** 1 人が生きた封を持てる数。 */
export const NOAH_SEAL_LIMIT = 2;
/** 同意の文の版。押した時刻と一緒に、封筒の横（R2 の consent.json）に残す。 */
export const NOAH_SEAL_CONSENT_VERSION = '2026-12-25.1';
export const NOAH_SEAL_CONSENT_TEXT = 'この端末の中で封をしてから預けます。預かるのは、番号・種類・発行国・有効期限だけです。入れた番号は、Noah の画面にも、あなたにも、もう表示しません。登録を実行する時だけ開きます。いつでも消せます。';
/** 根拠の文がこれより古い登録先には、封を渡さない。 */
export const NOAH_SEAL_BASIS_MAX_DAYS = 90;

export type NoahSealKind = (typeof NOAH_SEAL_KINDS)[number];
export type NoahSealPart = (typeof NOAH_SEAL_PARTS)[number];
/** 封筒。平文で持ってよい物だけ。番号の桁や、番号から作った値（ハッシュ）は入れない。 */
export type NoahSealEnvelope = {
  v: typeof NOAH_SEAL_VERSION; kid: string; sealId: string; kind: NoahSealKind; country: string;
  expiresOn: string; createdAt: number; wrappedKey: string;
  /** 本人の署名を確かめる公開鍵（ECDSA P-256。65 バイトの点の base64）。秘密の方は、本人のブラウザの外に出ない（lib/noah-identity-sign.ts）。 */
  signKey: string;
  parts: { name: NoahSealPart; iv: string; bytes: number }[];
};
export type NoahSealPublicKey = { kid: string; jwk: JsonWebKey; addedOn: string };
export type NoahSealInput = {
  ownerScope: string; sealId: string; kind: NoahSealKind; country: string; number: string; expiresOn: string;
  createdAt: number; signKey: string;
};
export type NoahUnsealed = { kind: NoahSealKind; country: string; number: string };

const encoder = new TextEncoder();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const KID = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const B64 = /^[A-Za-z0-9+/]*={0,2}$/;
const OWNER_SCOPE = /^owner-v1:[a-f0-9]{64}$/;

export const sealBase64 = (bytes: Uint8Array): string => {
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 32768) chunks.push(String.fromCharCode(...bytes.subarray(i, i + 32768)));
  return btoa(chunks.join(''));
};
export const sealFromBase64 = (text: string): Uint8Array => {
  if (typeof text !== 'string' || text.length % 4 !== 0 || !B64.test(text)) throw new Error('seal_base64');
  return Uint8Array.from(atob(text), c => c.charCodeAt(0));
};
const buffer = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer as ArrayBuffer;

/** 結び付け: 別の本人・別の書類・別の部品・別の種類や国・別の署名の鍵に差し替えたら、開かない。 */
export const sealAad = (ownerScope: string, sealId: string, part: string, kind: string, country: string, signKey: string): Uint8Array =>
  encoder.encode(`${NOAH_SEAL_VERSION}\0${ownerScope}\0${sealId}\0${part}\0${kind}\0${country}\0${signKey}`);
/** 中身の鍵を包む時の OAEP の label。包んだ鍵を別の封に移しても開かない。 */
const wrapLabel = (ownerScope: string, sealId: string, kind: string, country: string, signKey: string) => sealAad(ownerScope, sealId, 'key', kind, country, signKey);
/** 署名の公開鍵の形。曲線の上の点かどうかは、確かめる時に WebCrypto が見る。 */
export const sealSignKeyValid = (value: unknown): value is string => typeof value === 'string' && value.length === 88 && B64.test(value) && value.endsWith('=') && value.startsWith('B');

const validDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export const sealKind = (value: unknown): value is NoahSealKind => typeof value === 'string' && (NOAH_SEAL_KINDS as readonly string[]).includes(value);
export const sealCountry = (value: unknown): value is string => typeof value === 'string' && /^[A-Z]{2}$/.test(value);

/** 番号の形。英大文字と数字だけ・6〜12 文字。日本のパスポートは英字 2 字＋数字 7 字。日本の運転免許証は数字 12 字。 */
export function sealNumberValid(kind: NoahSealKind, country: string, number: string): boolean {
  if (typeof number !== 'string' || !/^[A-Z0-9]{6,12}$/.test(number)) return false;
  if (country === 'JP' && kind === 'passport') return /^[A-Z]{2}\d{7}$/.test(number);
  if (country === 'JP' && kind === 'drivers_license') return /^\d{12}$/.test(number);
  return true;
}

/** 入力の検査（ブラウザ側。使い勝手のため。決まりは開けた後の検査と同じ）。合わない時は、理由の日本語の文。 */
export function checkIdentityInput(input: { kind: unknown; country: unknown; number: unknown; expiresOn: unknown }, today: string): string | null {
  if (!sealKind(input.kind)) return '書類の種類を選んでください。';
  if (!sealCountry(input.country)) return '発行国を、英字 2 字（例: JP）で入れてください。';
  if (typeof input.number !== 'string' || !sealNumberValid(input.kind, input.country, input.number)) return '番号の形を確かめてください（英大文字と数字だけ）。';
  if (!validDate(input.expiresOn)) return '有効期限を入れてください。';
  if (input.expiresOn < today) return '有効期限が過ぎた書類は預かれません。';
  return null;
}

/** 開けた後の検査（Worker）。種類・国・番号の形が合わなければ、使わずに失敗にする。 */
export function checkUnsealed(kind: NoahSealKind, country: string, number: string): boolean {
  return sealKind(kind) && sealCountry(country) && sealNumberValid(kind, country, number);
}

/** 公開鍵の JWK の検査。RSA-OAEP（SHA-256）・3072 bit 以上・秘密の部分を持たない。 */
export function sealPublicJwkValid(jwk: unknown): jwk is JsonWebKey {
  if (!jwk || typeof jwk !== 'object' || Array.isArray(jwk)) return false;
  const key = jwk as Record<string, unknown>;
  if (key.kty !== 'RSA' || typeof key.n !== 'string' || typeof key.e !== 'string') return false;
  if (key.alg !== undefined && key.alg !== 'RSA-OAEP-256') return false;
  if (['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k'].some(name => Object.hasOwn(key, name))) return false;
  try {
    const n = sealFromBase64(key.n.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(key.n.length / 4) * 4, '='));
    return n.length >= 384 && n[0] !== 0;
  } catch { return false; }
}
/** リポジトリのファイル data/noah-identity-seal-keys.json を読む。形が 1 つでも違えば、全部を捨てる（閉じる）。 */
export function parseSealPublicKeys(raw: unknown): NoahSealPublicKey[] {
  try {
    const value = (typeof raw === 'string' ? JSON.parse(raw) : raw) as { keys?: unknown };
    if (!value || typeof value !== 'object' || !Array.isArray(value.keys) || value.keys.length > 3) return [];
    const seen = new Set<string>();
    const keys = value.keys.map((item: unknown) => {
      const k = item as NoahSealPublicKey;
      if (!k || typeof k !== 'object' || !KID.test(k.kid) || seen.has(k.kid) || !validDate(k.addedOn) || !sealPublicJwkValid(k.jwk)) throw new Error('seal_key');
      seen.add(k.kid);
      return { kid: k.kid, jwk: { kty: 'RSA', n: k.jwk.n, e: k.jwk.e, alg: 'RSA-OAEP-256' } as JsonWebKey, addedOn: k.addedOn };
    });
    return keys.sort((a, b) => a.addedOn.localeCompare(b.addedOn) || a.kid.localeCompare(b.kid));
  } catch { return []; }
}
/** いちばん新しい公開鍵（封はこれで作る）。 */
export const latestSealKey = (keys: NoahSealPublicKey[]): NoahSealPublicKey | null => keys.at(-1) ?? null;

/**
 * 封筒の形の検査（平文の部分だけ。画面のサーバーと Worker の両方が使う。中身は見ない）。
 * 部品は番号 1 つだけ。画像など、ほかの部品を持つ封筒は受けない。
 */
export function sealEnvelopeValid(value: unknown): value is NoahSealEnvelope {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const e = value as NoahSealEnvelope;
  const keys = Object.keys(e).sort((a, b) => a.localeCompare(b));
  if (keys.join(',') !== 'country,createdAt,expiresOn,kid,kind,parts,sealId,signKey,v,wrappedKey') return false;
  if (e.v !== NOAH_SEAL_VERSION || !KID.test(e.kid) || !UUID.test(e.sealId) || !sealKind(e.kind) || !sealCountry(e.country) || !validDate(e.expiresOn) || !sealSignKeyValid(e.signKey)) return false;
  if (!Number.isSafeInteger(e.createdAt) || e.createdAt <= 0 || typeof e.wrappedKey !== 'string' || e.wrappedKey.length > 1100 || !B64.test(e.wrappedKey)) return false;
  if (!Array.isArray(e.parts) || e.parts.length !== NOAH_SEAL_PARTS.length) return false;
  return e.parts.every((p, i) => {
    if (!p || typeof p !== 'object' || p.name !== NOAH_SEAL_PARTS[i] || Object.keys(p).sort((a, b) => a.localeCompare(b)).join(',') !== 'bytes,iv,name') return false;
    return typeof p.iv === 'string' && p.iv.length === 16 && B64.test(p.iv) && p.bytes === NOAH_SEAL_NUMBER_BYTES;
  });
}
/** 封筒の大きさの合計（部品の暗号文の合計）。表の bytes に入れる。 */
export const sealTotalBytes = (envelope: NoahSealEnvelope) => envelope.parts.reduce((sum, part) => sum + part.bytes, 0);

/** ブラウザで封をする。返すのは封筒と、封をした部品（暗号文）だけ。 */
export async function sealIdentity(publicKey: Pick<NoahSealPublicKey, 'kid' | 'jwk'>, input: NoahSealInput): Promise<{ envelope: NoahSealEnvelope; blobs: Partial<Record<NoahSealPart, Uint8Array>> }> {
  if (!OWNER_SCOPE.test(input.ownerScope) || !UUID.test(input.sealId) || !sealSignKeyValid(input.signKey)) throw new Error('seal_input');
  const today = new Date(input.createdAt).toISOString().slice(0, 10);
  if (checkIdentityInput(input, today)) throw new Error('seal_input');
  if (!sealPublicJwkValid(publicKey.jwk) || !KID.test(publicKey.kid)) throw new Error('seal_key');
  const rsa = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: publicKey.jwk.n, e: publicKey.jwk.e, alg: 'RSA-OAEP-256' }, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const raw = crypto.getRandomValues(new Uint8Array(32));
  try {
    const aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
    const wrapped = new Uint8Array(await crypto.subtle.encrypt({ name: 'RSA-OAEP', label: buffer(wrapLabel(input.ownerScope, input.sealId, input.kind, input.country, input.signKey)) }, rsa, raw));
    const number = new Uint8Array(NOAH_SEAL_NUMBER_PAD);
    number.set(encoder.encode(input.number));
    const plain: [NoahSealPart, Uint8Array][] = [['number', number]];
    const blobs: Partial<Record<NoahSealPart, Uint8Array>> = {};
    const parts: NoahSealEnvelope['parts'] = [];
    for (const [name, bytes] of plain) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: buffer(sealAad(input.ownerScope, input.sealId, name, input.kind, input.country, input.signKey)) }, aes, buffer(bytes)));
      blobs[name] = sealed;
      parts.push({ name, iv: sealBase64(iv), bytes: sealed.length });
    }
    number.fill(0);
    const envelope: NoahSealEnvelope = { v: NOAH_SEAL_VERSION, kid: publicKey.kid, sealId: input.sealId, kind: input.kind, country: input.country, expiresOn: input.expiresOn, createdAt: input.createdAt, wrappedKey: sealBase64(wrapped), signKey: input.signKey, parts };
    return { envelope, blobs };
  } finally { raw.fill(0); }
}

/**
 * Worker で開ける。知らない kid・別の本人・入れ替えた部品・すり替えた署名の鍵・1 バイトでも変えた物は、例外にする（開かない）。
 * 開けた後に checkUnsealed で形を確かめ、合わなければ例外。呼んだ側は、使い終わったら中身を捨てる。
 */
export async function unsealIdentity(privateKeys: Record<string, JsonWebKey>, envelope: unknown, blobs: Partial<Record<NoahSealPart, Uint8Array>>, ownerScope: string): Promise<NoahUnsealed> {
  if (!sealEnvelopeValid(envelope) || !OWNER_SCOPE.test(ownerScope)) throw new Error('seal_envelope');
  if (!Object.hasOwn(privateKeys, envelope.kid)) throw new Error('seal_unknown_kid');
  const rsa = await crypto.subtle.importKey('jwk', privateKeys[envelope.kid], { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt']);
  const raw = new Uint8Array(await crypto.subtle.decrypt({ name: 'RSA-OAEP', label: buffer(wrapLabel(ownerScope, envelope.sealId, envelope.kind, envelope.country, envelope.signKey)) }, rsa, buffer(sealFromBase64(envelope.wrappedKey))));
  try {
    if (raw.length !== 32) throw new Error('seal_key');
    const aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const opened: Partial<Record<NoahSealPart, Uint8Array>> = {};
    for (const part of envelope.parts) {
      const blob = blobs[part.name];
      if (!(blob instanceof Uint8Array) || blob.length !== part.bytes) throw new Error('seal_part');
      opened[part.name] = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buffer(sealFromBase64(part.iv)), additionalData: buffer(sealAad(ownerScope, envelope.sealId, part.name, envelope.kind, envelope.country, envelope.signKey)) }, aes, buffer(blob)));
    }
    if (Object.keys(blobs).some(name => !envelope.parts.some(part => part.name === name))) throw new Error('seal_part');
    const padded = opened.number!;
    const end = padded.indexOf(0);
    if (padded.subarray(end === -1 ? padded.length : end).some(byte => byte !== 0)) throw new Error('seal_number');
    const number = new TextDecoder('utf-8', { fatal: true }).decode(padded.subarray(0, end === -1 ? padded.length : end));
    padded.fill(0);
    if (!checkUnsealed(envelope.kind, envelope.country, number)) throw new Error('seal_check');
    return { kind: envelope.kind, country: envelope.country, number };
  } finally { raw.fill(0); }
}

/** 登録先の「本人確認の書類が要る」根拠の文が、今も使えるか（無い・90 日より古い・未来の日付は使えない）。 */
export function sealBasisFresh(basis: { checkedOn?: unknown } | undefined, now: number): boolean {
  if (!basis || !validDate(basis.checkedOn)) return false;
  const checked = Date.parse(basis.checkedOn);
  return checked <= now && now - checked <= NOAH_SEAL_BASIS_MAX_DAYS * 86_400_000;
}
