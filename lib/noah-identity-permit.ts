// 本人だけが持つ鍵の署名（R-noah-registration-agent-10 の (2)、W-noah-registration-agent-10）。
// 「この登録先に、このアカウントで、1 回だけ出してよい」に、番号を預けた端末の鍵で署名する。鍵の公開の半分（signer）は、封の中身に結び付けてある
// （lib/noah-identity-seal.ts の AAD）。登録を実行する Worker は、署名を確かめてから封を開ける。画面のサーバーは、署名を作れず、signer も差し替えられない。
// ブラウザ（署名する）と Worker（確かめる）の両方で動く。WebCrypto だけを使う。画面のサーバーは、形を見て運ぶだけ。
import { sealBase64, sealFromBase64, type NoahSealEnvelope } from './noah-identity-seal.ts';

export const NOAH_PERMIT_VERSION = 'noah-seal-permit/1';
/** 本人が画面で登録・「確認できた」を押した時の許可の寿命。 */
export const NOAH_PERMIT_PRESS_MS = 10 * 60_000;
/** Agent のために、先に出しておく許可の寿命（候補。登録先の根拠を確かめ直す 90 日と同じ）。 */
export const NOAH_PERMIT_AGENT_MS = 90 * 86_400_000;
const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIGN = { name: 'ECDSA', hash: 'SHA-256' } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const buffer = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer as ArrayBuffer;

export type NoahSealPermit = { nonce: string; expiresAt: number; signature: string };
/** 許可が指す事。job は、本人が人の工程を終えて「確認できた」を押した時だけ（その仕事だけに効く）。values は、一緒に出す登録情報（登録先の項目の名前 → 値）。 */
export type NoahPermitScope = { ownerScope: string; sealId: string; destination: string; revision: number; job?: string; values?: Record<string, string> };

/** 「このアカウント」の印。空の項目は数えない。値そのものは、署名の文にも入れない（SHA-256 だけ）。 */
async function accountDigest(values: Record<string, string> = {}): Promise<string> {
  const rows = Object.entries(values).filter(([, value]) => value.trim()).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(rows)));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
export async function permitMessage(scope: NoahPermitScope, permit: Pick<NoahSealPermit, 'nonce' | 'expiresAt'>): Promise<Uint8Array> {
  return new TextEncoder().encode([NOAH_PERMIT_VERSION, scope.ownerScope, scope.sealId, scope.destination, scope.revision, scope.job ?? '', permit.nonce, permit.expiresAt, await accountDigest(scope.values)].join('\0'));
}
export const permitShape = (value: unknown): value is NoahSealPermit => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const p = value as NoahSealPermit;
  return Object.keys(p).sort((a, b) => a.localeCompare(b)).join(',') === 'expiresAt,nonce,signature' && typeof p.nonce === 'string' && UUID.test(p.nonce)
    && Number.isSafeInteger(p.expiresAt) && p.expiresAt > 0 && typeof p.signature === 'string' && /^[A-Za-z0-9+/]{86}==$/.test(p.signature);
};
/** 預ける時に、この端末で作る鍵。秘密の半分は取り出せない。 */
export async function createPermitKey(): Promise<{ key: CryptoKey; signer: string }> {
  const pair = await crypto.subtle.generateKey(ALGORITHM, false, ['sign', 'verify']) as CryptoKeyPair;
  return { key: pair.privateKey, signer: sealBase64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer)) };
}
export async function signPermit(key: CryptoKey, scope: NoahPermitScope, expiresAt: number): Promise<NoahSealPermit> {
  const permit = { nonce: crypto.randomUUID(), expiresAt };
  return { ...permit, signature: sealBase64(new Uint8Array(await crypto.subtle.sign(SIGN, key, buffer(await permitMessage(scope, permit))))) };
}
/** Worker が、封を開ける前に確かめる。形が違う・期限が切れた・先すぎる・別の本人・別の封・別の登録先・別のアカウントの署名は、false。 */
export async function permitValid(envelope: Pick<NoahSealEnvelope, 'signer'>, scope: NoahPermitScope, permit: unknown, now: number): Promise<boolean> {
  try {
    if (!permitShape(permit) || permit.expiresAt <= now || permit.expiresAt > now + (scope.job ? NOAH_PERMIT_PRESS_MS : NOAH_PERMIT_AGENT_MS) + 60_000) return false;
    const key = await crypto.subtle.importKey('raw', buffer(sealFromBase64(envelope.signer)), ALGORITHM, false, ['verify']);
    return await crypto.subtle.verify(SIGN, key, buffer(sealFromBase64(permit.signature)), buffer(await permitMessage(scope, permit)));
  } catch { return false; }
}
