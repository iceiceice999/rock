/**
 * 登録の 1 ボタン自動入力（指示書 160 の 4.14。ノエル「登録するときに自動入力させたい」チャット 212・218）。
 *
 * Apple と Google の OpenID Connect で、登録の入力欄に「名前」と「メール」だけを入れる。
 * - ログインには使わない。アカウントの守りは今のパスキーのまま。入った値は、本人が確かめてから保存する。
 * - アクセストークンと更新のトークンは、受け取らない。Google は response_type=id_token、
 *   Apple は code id_token の code を交換しない。ID トークンは確かめて名前とメールを取り出したら捨てる。
 * - ID トークンは、署名（公開鍵の一覧）・発行者・宛先・期限・発行の時刻・nonce を確かめる。
 * - state と nonce は、封をした Cookie（10 分。戻りの道だけに送る）に置く。戻りの POST は
 *   Apple・Google の画面からの外からの POST なので、本人のセッションは見ず、この Cookie で確かめる。
 * - 取り出した名前とメールは、封をした Cookie（5 分）に置き、同じ本人の画面が 1 回だけ読んで消す。
 * - 鍵（環境変数のクライアント ID と NOAH_PROFILE_KEYS）が無い提供元は、一覧に出さない（画面にボタンが出ない）。
 */
import { NOAH_PROFILE_DATA_HREF } from './noah-management-routes.ts';
import type { ProfileKeys } from './noah-profile-store.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';

export type IdentityProviderId = 'apple' | 'google';
export type IdentityProvider = {
  id: IdentityProviderId;
  clientId: string;
  authorizationUrl: string;
  /** ID トークンの iss として受け付ける値。最初の値は、戻りの iss の引数とも照合する。 */
  issuers: readonly string[];
  jwksUrl: string;
  /** 提供元ごとに決まった引数（response_type・response_mode・scope など）。 */
  parameters: Readonly<Record<string, string>>;
};
export type IdentityFillStatus = 'filled' | 'cancelled' | 'failed';
/** 画面へ返す結果。名前とメール以外の本人の情報（sub・トークン）は含めない。 */
export type IdentityFillResult = {
  status: IdentityFillStatus;
  provider?: IdentityProviderId;
  name?: string;
  email?: string;
  /** Apple の「メールを非公開」の中継の住所。 */
  privateRelay?: boolean;
  /** 提供元が確かめていないメールなので、入れなかった。 */
  emailUnverified?: boolean;
  /** Apple は、2 回目からは名前を送らない。 */
  nameMissing?: boolean;
};

/** Apple の公開の設定（https://appleid.apple.com/.well-known/openid-configuration、2026-12-04 に確認）。 */
export const APPLE_IDENTITY = {
  authorizationUrl: 'https://appleid.apple.com/auth/authorize',
  issuers: ['https://appleid.apple.com'],
  jwksUrl: 'https://appleid.apple.com/auth/keys',
  // 名前とメールを頼む時は form_post が要る。code は交換しない（更新のトークンを受け取らない）。
  parameters: { response_type: 'code id_token', response_mode: 'form_post', scope: 'name email' },
} as const;
/** Google の公開の設定（https://accounts.google.com/.well-known/openid-configuration、2026-12-04 に確認）。 */
export const GOOGLE_IDENTITY = {
  authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  issuers: ['https://accounts.google.com', 'accounts.google.com'],
  jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs',
  // id_token だけを頼むので、アクセストークンは発行されない。nonce が必須。
  parameters: { response_type: 'id_token', response_mode: 'form_post', scope: 'openid email profile', prompt: 'select_account' },
} as const;

export const IDENTITY_FILL_PATH = '/api/noah/identity-fill';
export const IDENTITY_FILL_CALLBACK_PATH = `${IDENTITY_FILL_PATH}/callback`;
/** 戻った画面が、結果を 1 回だけ読むための印（値は持たない）。 */
export const IDENTITY_FILL_MARKER = 'noah-identity';
export const IDENTITY_FLOW_COOKIE = '__Secure-noah-identity-flow';
export const IDENTITY_RESULT_COOKIE = '__Secure-noah-identity-result';
const FLOW_SECONDS = 600;
const RESULT_SECONDS = 300;
/** 時計のずれとして許す幅。 */
const CLOCK_SKEW_MS = 60_000;
const JWKS_FRESH_MS = 60 * 60 * 1000;
const JWKS_RETRY_MS = 60 * 1000;
const JWKS_MAX_BYTES = 64 * 1024;
const CALLBACK_MAX_BYTES = 16 * 1024;
const TOKEN_MAX_LENGTH = 8192;

const encoder = new TextEncoder();
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** 環境変数のクライアント ID から、使える提供元を決める。形の合わない値は「無い」と同じに扱う。 */
export function configuredIdentityProviders(env: { NOAH_IDENTITY_APPLE_CLIENT_ID?: string; NOAH_IDENTITY_GOOGLE_CLIENT_ID?: string }): IdentityProvider[] {
  const providers: IdentityProvider[] = [];
  const apple = env.NOAH_IDENTITY_APPLE_CLIENT_ID?.trim();
  // Apple の Services ID は、逆順のドメインの形（例 si.avoado.noah.web）。
  if (apple && /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(apple) && apple.length <= 155)
    providers.push({ id: 'apple', clientId: apple, ...APPLE_IDENTITY });
  const google = env.NOAH_IDENTITY_GOOGLE_CLIENT_ID?.trim();
  if (google && /^[0-9]{6,30}-[a-z0-9]{8,64}\.apps\.googleusercontent\.com$/.test(google))
    providers.push({ id: 'google', clientId: google, ...GOOGLE_IDENTITY });
  return providers;
}

/** 戻り先は、登録情報と Agent ごとの登録の画面だけ。ほかは登録情報へ戻す（開いた転送にしない）。 */
export function identityFillReturnPath(value: unknown): string {
  // 登録情報の画面は、2026-12-05 にプロフィール（/noah/profile）から「端末・接続」の保存済み情報へ移った（task 140）。
  const fallback = NOAH_PROFILE_DATA_HREF;
  if (typeof value !== 'string' || !value.startsWith('/') || value.length > 400 || /[\\\r\n]/.test(value)) return fallback;
  let url: URL;
  try { url = new URL(value, 'https://avoado.si'); } catch { return fallback; }
  if (url.origin !== 'https://avoado.si' || url.hash) return fallback;
  // 前の場所（/noah/profile）から始まった流れも、今の登録情報の画面へ戻す（結果は、そこで読む）。
  if (`${url.pathname}${url.search}` === NOAH_PROFILE_DATA_HREF || (url.pathname === '/noah/profile' && !url.search)) return NOAH_PROFILE_DATA_HREF;
  if (url.pathname !== '/noah/registration') return fallback;
  const keys = [...url.searchParams.keys()];
  if (!keys.length) return '/noah/registration';
  const agent = url.searchParams.get('agent');
  if (keys.length === 1 && keys[0] === 'agent' && agent && agent.length <= 200 && /^[\x21-\x7e]+$/.test(agent))
    return `/noah/registration?${new URLSearchParams({ agent })}`;
  return fallback;
}
export function withIdentityFillMarker(path: string): string {
  return `${path}${path.includes('?') ? '&' : '?'}${IDENTITY_FILL_MARKER}=1`;
}

// ---- 符号の小さな道具 ----
const base64url = (bytes: Uint8Array): string => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
};
function fromBase64url(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(value) || value.length % 4 === 1) throw new IdentityTokenError('format');
  const binary = atob(value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (value.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
const randomToken = (): string => base64url(crypto.getRandomValues(new Uint8Array(32)));
const hexBytes = (hex: string): Uint8Array<ArrayBuffer> => Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
/** 長さの同じ秘密の文字列を、時間の差を出さずに比べる。 */
function sameSecret(a: unknown, b: string): boolean {
  if (typeof a !== 'string' || a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}
async function boundedText(stream: ReadableStream<Uint8Array> | null, max: number): Promise<string> {
  if (!stream) return '';
  const reader = stream.getReader(), decoder = new TextDecoder();
  let size = 0, text = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) throw new IdentityTokenError('format');
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

// ---- ID トークンの確かめ ----
export type IdentityTokenErrorCode = 'format' | 'algorithm' | 'key' | 'signature' | 'issuer' | 'audience' | 'expired' | 'issued' | 'nonce' | 'subject' | 'jwks';
/** ID トークンを受け付けなかった理由。画面には出さず、試験と記録の区別にだけ使う。 */
export class IdentityTokenError extends Error {
  code: IdentityTokenErrorCode;
  constructor(code: IdentityTokenErrorCode) {
    super(`IDENTITY_TOKEN_${code.toUpperCase()}`);
    this.code = code;
  }
}
type JsonWebKeySet = { keys: Record<string, unknown>[]; fetchedAt: number };
export type IdentityJwksCache = Map<string, JsonWebKeySet>;
/** 公開鍵の一覧は、同じ isolate の中で 1 時間まで使い回す。知らない kid の時だけ、1 分に 1 回まで取り直す。 */
const sharedJwksCache: IdentityJwksCache = new Map();

async function jwk(url: string, kid: string, fetcher: typeof fetch, now: number, cache: IdentityJwksCache): Promise<Record<string, unknown> | null> {
  const cached = cache.get(url);
  const find = (set: JsonWebKeySet) => set.keys.find((key) => key.kid === kid) ?? null;
  if (cached && now - cached.fetchedAt < JWKS_FRESH_MS) {
    const key = find(cached);
    if (key || now - cached.fetchedAt < JWKS_RETRY_MS) return key;
  }
  let body: unknown;
  try {
    const response = await fetcher(url, { headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (!response.ok) { await response.body?.cancel().catch(() => undefined); throw new IdentityTokenError('jwks'); }
    body = JSON.parse(await boundedText(response.body, JWKS_MAX_BYTES));
  } catch (error) {
    if (error instanceof IdentityTokenError && error.code === 'jwks') throw error;
    throw new IdentityTokenError('jwks');
  }
  if (!isObject(body) || !Array.isArray(body.keys) || body.keys.length > 32) throw new IdentityTokenError('jwks');
  const set = { keys: body.keys.filter(isObject), fetchedAt: now };
  cache.set(url, set);
  return find(set);
}

function decodeSegment(segment: string): Record<string, unknown> {
  let value: unknown;
  try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(fromBase64url(segment))); }
  catch { throw new IdentityTokenError('format'); }
  if (!isObject(value)) throw new IdentityTokenError('format');
  return value;
}

/**
 * ID トークン（JWS、RS256）を確かめて、中身を返す。どれか 1 つでも合わなければ IdentityTokenError。
 * Apple・Google とも、公開の設定の id_token_signing_alg_values_supported は RS256 だけ（2026-12-04 に確認）。
 */
export async function verifyIdentityToken(token: unknown, options: {
  provider: IdentityProvider; nonce: string; now: number; fetcher: typeof fetch; jwksCache?: IdentityJwksCache;
}): Promise<Record<string, unknown>> {
  if (typeof token !== 'string' || token.length > TOKEN_MAX_LENGTH) throw new IdentityTokenError('format');
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => !part)) throw new IdentityTokenError('format');
  const [headerPart, payloadPart, signaturePart] = parts;
  const header = decodeSegment(headerPart), claims = decodeSegment(payloadPart);
  // alg を値で決める（none・HS256 などを受け付けない）。crit の拡張は扱わない。
  if (header.alg !== 'RS256' || header.crit !== undefined || (header.typ !== undefined && header.typ !== 'JWT')) throw new IdentityTokenError('algorithm');
  if (typeof header.kid !== 'string' || !header.kid || header.kid.length > 200) throw new IdentityTokenError('key');
  const signature = fromBase64url(signaturePart);
  const key = await jwk(options.provider.jwksUrl, header.kid, options.fetcher, options.now, options.jwksCache ?? sharedJwksCache);
  if (!key || key.kty !== 'RSA' || typeof key.n !== 'string' || typeof key.e !== 'string' || (key.use !== undefined && key.use !== 'sig') || (key.alg !== undefined && key.alg !== 'RS256'))
    throw new IdentityTokenError('key');
  // 2048 bit より短い鍵は受け付けない。
  if (fromBase64url(key.n).length < 256) throw new IdentityTokenError('key');
  let verified = false;
  try {
    const publicKey = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: key.n, e: key.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    verified = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', publicKey, signature, encoder.encode(`${headerPart}.${payloadPart}`));
  } catch { throw new IdentityTokenError('key'); }
  if (!verified) throw new IdentityTokenError('signature');
  if (typeof claims.iss !== 'string' || !options.provider.issuers.includes(claims.iss)) throw new IdentityTokenError('issuer');
  const audience = claims.aud;
  const audiences = typeof audience === 'string' ? [audience] : Array.isArray(audience) && audience.every((value) => typeof value === 'string') ? audience as string[] : [];
  if (!audiences.includes(options.provider.clientId)) throw new IdentityTokenError('audience');
  // 宛先が複数の時、または azp がある時は、azp もこのクライアントでなければならない（OpenID Connect Core 3.1.3.7）。
  if ((audiences.length > 1 || claims.azp !== undefined) && claims.azp !== options.provider.clientId) throw new IdentityTokenError('audience');
  if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp) || options.now >= claims.exp * 1000 + CLOCK_SKEW_MS) throw new IdentityTokenError('expired');
  // この流れ（10 分）の中で発行された物だけ。未来の発行も受け付けない。
  if (typeof claims.iat !== 'number' || !Number.isFinite(claims.iat) || claims.iat * 1000 > options.now + CLOCK_SKEW_MS || claims.iat * 1000 < options.now - FLOW_SECONDS * 1000 - CLOCK_SKEW_MS)
    throw new IdentityTokenError('issued');
  if (claims.nbf !== undefined && (typeof claims.nbf !== 'number' || claims.nbf * 1000 > options.now + CLOCK_SKEW_MS)) throw new IdentityTokenError('issued');
  if (!sameSecret(claims.nonce, options.nonce)) throw new IdentityTokenError('nonce');
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) throw new IdentityTokenError('subject');
  return claims;
}

// ---- 取り出し ----
const CONTROL = /[\p{Cc}\p{Zl}\p{Zp}]/gu;
function cleanName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const name = value.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
  return name && name.length <= 120 ? name : undefined;
}
const EAST_ASIAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
/** 姓と名を 1 つの「氏名」にする。漢字・かな・ハングルなら姓を先に置く。 */
export function joinIdentityName(given: unknown, family: unknown): string | undefined {
  const first = cleanName(given), last = cleanName(family);
  if (!first || !last) return first ?? last;
  return cleanName(EAST_ASIAN.test(first + last) ? `${last} ${first}` : `${first} ${last}`);
}
function appleUserName(raw: string | null): string | undefined {
  // Apple は、最初の 1 回だけ user（名前）を送る。署名の無い値なので、名前の候補にだけ使い、メールは ID トークンの値を使う。
  if (!raw || raw.length > 2048) return undefined;
  try {
    const user: unknown = JSON.parse(raw);
    if (!isObject(user) || !isObject(user.name)) return undefined;
    return joinIdentityName(user.name.firstName, user.name.lastName);
  } catch { return undefined; }
}
const truthy = (value: unknown) => value === true || value === 'true';
/** 確かめた ID トークンから、画面に入れる値だけを取り出す。 */
export function identityFillValues(provider: IdentityProviderId, claims: Record<string, unknown>, appleUser: string | null = null): IdentityFillResult {
  const result: IdentityFillResult = { status: 'filled', provider };
  const name = provider === 'apple' ? appleUserName(appleUser) : cleanName(claims.name) ?? joinIdentityName(claims.given_name, claims.family_name);
  if (name) result.name = name;
  else if (provider === 'apple') result.nameMissing = true;
  const email = typeof claims.email === 'string' ? claims.email.trim() : '';
  if (email && email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    if (truthy(claims.email_verified)) {
      result.email = email;
      // Apple の中継の住所は、そのまま入れる（書き換えない）。印は is_private_email と、中継だけに使われる 2 つのドメインで見る。
      if (provider === 'apple' && (truthy(claims.is_private_email) || /@(?:privaterelay\.appleid\.com|private\.icloud\.com)$/i.test(email))) result.privateRelay = true;
    } else result.emailUnverified = true;
  }
  return result;
}

// ---- 封をした Cookie ----
type SealPurpose = 'flow' | 'result';
type FlowState = { v: 1; p: IdentityProviderId; s: string; n: string; o: string; r: string; e: number };
type StoredResult = { v: 1; o?: string; e: number; r: IdentityFillResult };
async function sealingKey(secret: string, purpose: SealPurpose): Promise<CryptoKey> {
  const master = await crypto.subtle.importKey('raw', hexBytes(secret), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: encoder.encode('noah-identity-fill-v1'), info: encoder.encode(`cookie-seal:${purpose}`) }, master, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const additionalData = (purpose: SealPurpose, origin: string, kid: string) => encoder.encode(`noah-identity-fill/1\0${purpose}\0${origin}\0${kid}`);
async function seal(keys: ProfileKeys, purpose: SealPurpose, origin: string, value: unknown): Promise<string> {
  const kid = keys.active, iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: additionalData(purpose, origin, kid) }, await sealingKey(keys.keys[kid], purpose), encoder.encode(JSON.stringify(value)));
  return `v1.${kid}.${base64url(iv)}.${base64url(new Uint8Array(ciphertext))}`;
}
async function unseal(keys: ProfileKeys, purpose: SealPurpose, origin: string, token: string | null): Promise<unknown> {
  if (!token) return null;
  const match = /^v1\.([a-z0-9_-]{1,24})\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{24,3800})$/.exec(token);
  if (!match || !Object.hasOwn(keys.keys, match[1])) return null;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64url(match[2]), additionalData: additionalData(purpose, origin, match[1]) }, await sealingKey(keys.keys[match[1]], purpose), fromBase64url(match[3]));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch { return null; }
}
/** 同じ名前の Cookie が 2 つある時は、どちらも信じない。 */
function cookieValue(request: Request, name: string): string | null {
  const values = (request.headers.get('cookie') ?? '').split(';').map((part) => part.trim()).filter((part) => part.startsWith(`${name}=`));
  return values.length === 1 ? values[0].slice(name.length + 1) : null;
}
const flowCookie = (value: string, maxAge = FLOW_SECONDS) => `${IDENTITY_FLOW_COOKIE}=${value}; Path=${IDENTITY_FILL_CALLBACK_PATH}; Secure; HttpOnly; SameSite=None; Max-Age=${maxAge}`;
const resultCookie = (value: string, maxAge = RESULT_SECONDS) => `${IDENTITY_RESULT_COOKIE}=${value}; Path=${IDENTITY_FILL_PATH}; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
const clearedFlowCookie = () => flowCookie('', 0);
const clearedResultCookie = () => resultCookie('', 0);
const isProvider = (value: unknown): value is IdentityProviderId => value === 'apple' || value === 'google';
function readFlow(value: unknown): FlowState | null {
  if (!isObject(value) || value.v !== 1 || !isProvider(value.p) || typeof value.s !== 'string' || typeof value.n !== 'string' || typeof value.o !== 'string' || typeof value.r !== 'string' || typeof value.e !== 'number') return null;
  return value as FlowState;
}
function readStored(value: unknown): StoredResult | null {
  if (!isObject(value) || value.v !== 1 || typeof value.e !== 'number' || !isObject(value.r) || !['filled', 'cancelled', 'failed'].includes(String(value.r.status))) return null;
  if (value.o !== undefined && typeof value.o !== 'string') return null;
  return value as StoredResult;
}

// ---- 入口 ----
class IdentityFillRequestError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}
const HEADERS = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie' };
function json(body: unknown, status = 200, cookies: string[] = []): Response {
  const headers = new Headers(HEADERS);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(JSON.stringify(body), { status, headers });
}
function redirect(location: string, cookies: string[]): Response {
  const headers = new Headers(HEADERS);
  headers.set('Location', location);
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
}
/** 外の流れの戻り先（redirect_uri）は、https の本番か、手元の確かめ（loopback の http）だけ。 */
function callbackOrigin(request: Request): string | null {
  const url = new URL(request.url);
  if (url.protocol === 'https:') return url.origin;
  return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ? url.origin : null;
}

export function createNoahIdentityFill(deps: {
  providers: IdentityProvider[];
  keys: ProfileKeys | null;
  authenticate: (request: Request) => Promise<string>;
  fetcher?: typeof fetch;
  now?: () => number;
  jwksCache?: IdentityJwksCache;
}) {
  const now = deps.now ?? Date.now, fetcher = deps.fetcher ?? fetch;
  // 封をする鍵が無い時は、どの提供元も使えない（ボタンを出さない）。
  const providers = deps.keys ? deps.providers : [];
  const keys = deps.keys;
  const provider = (id: unknown) => providers.find((item) => item.id === id) ?? null;

  async function owner(request: Request): Promise<string> {
    const url = new URL(request.url);
    if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') throw new IdentityFillRequestError('Noahの画面から操作してください。', 403);
    let user: string;
    try { user = await deps.authenticate(request); }
    catch { throw new IdentityFillRequestError('接続を確認してから、もう一度お試しください。', 401); }
    const scope = await ownerScopeFor(user);
    if (request.headers.get(OWNER_SCOPE_HEADER) !== scope) throw new IdentityFillRequestError('アカウントが変わりました。画面を開き直してください。', 409);
    return scope;
  }

  async function start(request: Request, input: Record<string, unknown>): Promise<Response> {
    const chosen = provider(input.provider);
    if (!chosen || !keys) throw new IdentityFillRequestError('この自動入力は準備中です。手で入力してください。', 404);
    const ownerScope = await owner(request);
    const origin = callbackOrigin(request);
    if (!origin) throw new IdentityFillRequestError('この自動入力は準備中です。手で入力してください。', 503);
    const flow: FlowState = { v: 1, p: chosen.id, s: randomToken(), n: randomToken(), o: ownerScope, r: identityFillReturnPath(input.returnTo), e: now() + FLOW_SECONDS * 1000 };
    const url = new URL(chosen.authorizationUrl);
    url.searchParams.set('client_id', chosen.clientId);
    url.searchParams.set('redirect_uri', `${origin}${IDENTITY_FILL_CALLBACK_PATH}/${chosen.id}`);
    for (const [name, value] of Object.entries(chosen.parameters)) url.searchParams.set(name, value);
    url.searchParams.set('state', flow.s);
    url.searchParams.set('nonce', flow.n);
    return json({ authorizationUrl: url.href }, 200, [flowCookie(await seal(keys, 'flow', new URL(request.url).origin, flow))]);
  }

  async function read(request: Request): Promise<Response> {
    const ownerScope = await owner(request);
    if (!keys) return json({ result: null }, 200, [clearedResultCookie()]);
    const stored = readStored(await unseal(keys, 'result', new URL(request.url).origin, cookieValue(request, IDENTITY_RESULT_COOKIE)));
    if (!stored || stored.e <= now()) return json({ result: null }, 200, [clearedResultCookie()]);
    // 名前とメールは、流れを始めた本人だけが読める。別の本人なら捨てる。
    if (stored.o !== undefined && stored.o !== ownerScope) return json({ error: 'アカウントが変わりました。もう一度お試しください。' }, 409, [clearedResultCookie()]);
    return json({ result: stored.r }, 200, [clearedResultCookie()]);
  }

  return {
    /** 使える提供元（鍵がある物だけ）。 */
    providerIds: (): IdentityProviderId[] => providers.map((item) => item.id),
    /** GET: 使える提供元の一覧。POST: start（外の画面の URL を返す）・read（戻った結果を 1 回だけ返す）。 */
    async handle(request: Request): Promise<Response> {
      try {
        if (request.method === 'GET') return json({ providers: providers.map((item) => item.id) });
        if (request.method !== 'POST') return json({ error: '対応しない操作です。' }, 405);
        if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') throw new IdentityFillRequestError('入力の形式を確認してください。', 415);
        let input: unknown;
        try { input = JSON.parse(await boundedText(request.body, 2000)); }
        catch { throw new IdentityFillRequestError('入力を確認してください。', 400); }
        if (!isObject(input)) throw new IdentityFillRequestError('入力を確認してください。', 400);
        if (input.action === 'start' && Object.keys(input).every((key) => ['action', 'provider', 'returnTo'].includes(key))) return await start(request, input);
        if (input.action === 'read' && Object.keys(input).length === 1) return await read(request);
        throw new IdentityFillRequestError('操作を確認してください。', 400);
      } catch (error) {
        if (error instanceof IdentityFillRequestError) return json({ error: error.message }, error.status);
        return json({ error: '自動入力を準備できませんでした。手で入力してください。' }, 503);
      }
    },
    /**
     * Apple・Google の画面からの戻り（form_post）。本人のセッションは見ず、封をした流れの Cookie で確かめる。
     * どの結果でも、流れの Cookie は消し、登録の画面へ 303 で戻す。
     */
    async callback(request: Request, providerId: string): Promise<Response> {
      const cookies = [clearedFlowCookie()];
      const origin = new URL(request.url).origin;
      let returnTo = NOAH_PROFILE_DATA_HREF, ownerScope: string | undefined, chosen: IdentityProvider | null = null;
      const finish = async (result: IdentityFillResult) => {
        if (keys) {
          const stored: StoredResult = { v: 1, e: now() + RESULT_SECONDS * 1000, r: result, ...(ownerScope ? { o: ownerScope } : {}) };
          cookies.push(resultCookie(await seal(keys, 'result', origin, stored)));
        }
        return redirect(withIdentityFillMarker(returnTo), cookies);
      };
      try {
        chosen = provider(providerId);
        if (!chosen || !keys) return await finish({ status: 'failed' });
        const flow = readFlow(await unseal(keys, 'flow', origin, cookieValue(request, IDENTITY_FLOW_COOKIE)));
        if (!flow) return await finish({ status: 'failed', provider: chosen.id });
        returnTo = identityFillReturnPath(flow.r);
        ownerScope = flow.o;
        if (flow.p !== chosen.id || flow.e <= now() || request.method !== 'POST') return await finish({ status: 'failed', provider: chosen.id });
        if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/x-www-form-urlencoded') return await finish({ status: 'failed', provider: chosen.id });
        const form = new URLSearchParams(await boundedText(request.body, CALLBACK_MAX_BYTES));
        // 同じ名前の値が 2 つある戻りは、どちらも信じない。
        if ([...new Set(form.keys())].some((name) => form.getAll(name).length !== 1)) return await finish({ status: 'failed', provider: chosen.id });
        if (!sameSecret(form.get('state'), flow.s)) return await finish({ status: 'failed', provider: chosen.id });
        if (form.has('error')) return await finish({ status: ['user_cancelled_authorize', 'access_denied'].includes(form.get('error') ?? '') ? 'cancelled' : 'failed', provider: chosen.id });
        // 戻りの iss（RFC 9207）がある時は、提供元の発行者と同じでなければならない。
        if (form.has('iss') && form.get('iss') !== chosen.issuers[0]) return await finish({ status: 'failed', provider: chosen.id });
        const claims = await verifyIdentityToken(form.get('id_token'), { provider: chosen, nonce: flow.n, now: now(), fetcher, jwksCache: deps.jwksCache });
        return await finish(identityFillValues(chosen.id, claims, chosen.id === 'apple' ? form.get('user') : null));
      } catch {
        // 中身（トークン・名前・メール）は記録に残さない。
        try { return await finish({ status: 'failed', ...(chosen ? { provider: chosen.id } : {}) }); }
        catch { return redirect(withIdentityFillMarker(returnTo), cookies); }
      }
    },
  };
}
