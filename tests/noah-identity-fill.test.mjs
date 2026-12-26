// 登録の 1 ボタン自動入力（指示書 160 の 4.14）。模擬の発行者（この試験の中で作る RSA の鍵と公開鍵の一覧）で、
// Apple・Google の OpenID Connect の確かめと、登録情報・Agent ごとの登録の画面への入り方を確かめる。外へは通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import {
  APPLE_IDENTITY, GOOGLE_IDENTITY, IDENTITY_FLOW_COOKIE, IDENTITY_RESULT_COOKIE,
  configuredIdentityProviders, createNoahIdentityFill, identityFillReturnPath, identityFillValues, joinIdentityName, verifyIdentityToken,
} from '../lib/noah-identity-fill.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { createNoahProfileStore } from '../lib/noah-profile-store.ts';
import { createNoahProfileApi } from '../lib/noah-profile-api.ts';
import * as profileContract from '../lib/noah-profile-contract.ts';
import { registrationCompanionLine } from '../lib/noah-companion-registration.ts';
import { NOAH_COMPANION_SLOT } from '../lib/noah-worn-character.ts';
import { noahEsimAccessHref } from '../lib/noah-navigation.ts';
import { NOAH_LOCALES, NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';
import { noahBrowserRequestAllowed } from '../lib/noah-browser-session.ts';
import { NOAH_PROFILE_DATA_HREF } from '../lib/noah-management-routes.ts';
import { screen } from './fixtures/noah/screen.mjs';

/** 登録情報の画面（2026-12-05 にプロフィールから「端末・接続」の保存済み情報へ移った。task 140）。 */
const PROFILE = NOAH_PROFILE_DATA_HREF;

const ORIGIN = 'https://noah.test';
const ISSUER = 'https://issuer.test';
const GOOGLE_CLIENT = '1234567890-fixtureclient.apps.googleusercontent.com';
const APPLE_CLIENT = 'test.noah.identity.web';
const NOW = Date.UTC(2026, 11, 4, 3, 0, 0);
const seconds = (ms) => Math.floor(ms / 1000);
const b64 = (value) => Buffer.from(value).toString('base64url');

async function rsaKey(kid) {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const { kty, n, e } = await crypto.subtle.exportKey('jwk', pair.publicKey);
  return { privateKey: pair.privateKey, jwk: { kty, n, e, kid, use: 'sig', alg: 'RS256' } };
}
// 模擬の発行者の鍵と、同じ kid を名乗る別の鍵（偽の署名を作る）。
const issuerKey = await rsaKey('fixture-key-1');
const attackerKey = await rsaKey('fixture-key-1');
async function sign(claims, { key = issuerKey, header = { alg: 'RS256', kid: key.jwk.kid, typ: 'JWT' } } = {}) {
  const head = b64(JSON.stringify(header)), body = b64(JSON.stringify(claims));
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key.privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64(new Uint8Array(signature))}`;
}
const mockProviders = () => [
  { ...GOOGLE_IDENTITY, id: 'google', clientId: GOOGLE_CLIENT, authorizationUrl: `${ISSUER}/google/authorize`, issuers: [`${ISSUER}/google`], jwksUrl: `${ISSUER}/google/keys` },
  { ...APPLE_IDENTITY, id: 'apple', clientId: APPLE_CLIENT, authorizationUrl: `${ISSUER}/apple/authorize`, issuers: [`${ISSUER}/apple`], jwksUrl: `${ISSUER}/apple/keys` },
];
const googleClaims = (nonce, extra = {}) => ({ iss: `${ISSUER}/google`, aud: GOOGLE_CLIENT, azp: GOOGLE_CLIENT, sub: '109876543210', email: 'synthetic.user@example.test', email_verified: true, name: 'Synthetic User', given_name: 'Synthetic', family_name: 'User', iat: seconds(NOW) - 5, exp: seconds(NOW) + 3600, nonce, ...extra });
const appleClaims = (nonce, extra = {}) => ({ iss: `${ISSUER}/apple`, aud: APPLE_CLIENT, sub: '001234.fixture.0001', email: 'x7fixture@privaterelay.appleid.com', email_verified: 'true', is_private_email: 'true', nonce_supported: true, iat: seconds(NOW) - 5, exp: seconds(NOW) + 600, nonce, ...extra });
const profileKeys = () => ({ active: 'v1', keys: { v1: randomBytes(32).toString('hex') } });

function fixture({ providers = mockProviders(), keys = profileKeys() } = {}) {
  const clock = { now: NOW }, jwksCalls = [];
  const fetcher = async (url) => {
    jwksCalls.push(String(url));
    if (String(url).startsWith(`${ISSUER}/`)) return Response.json({ keys: [issuerKey.jwk] });
    throw Error(`unexpected fetch ${url}`);
  };
  const authenticate = async (request) => { const user = request.headers.get('X-Test-User'); if (!user) throw Error('UNAUTHORIZED'); return user; };
  const api = createNoahIdentityFill({ providers, keys, authenticate, fetcher, now: () => clock.now, jwksCache: new Map() });
  return { api, clock, jwksCalls };
}
async function post(api, body, { user = 'alice', origin = ORIGIN, scopeUser = user, cookie, headers = {} } = {}) {
  return api.handle(new Request(`${ORIGIN}/api/noah/identity-fill`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), ...(user ? { 'X-Test-User': user } : {}), 'X-Rock-Owner-Scope': await ownerScopeFor(scopeUser), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: JSON.stringify(body),
  }));
}
const pair = (setCookie) => setCookie.split(';')[0];
async function start(api, provider = 'google', options = {}) {
  const response = await post(api, { action: 'start', provider, returnTo: options.returnTo ?? PROFILE }, options);
  assert.equal(response.status, 200);
  const { authorizationUrl } = await response.json();
  const url = new URL(authorizationUrl), [setCookie] = response.headers.getSetCookie();
  return { url, state: url.searchParams.get('state'), nonce: url.searchParams.get('nonce'), setCookie, flow: pair(setCookie) };
}
/** 模擬の発行者が、本人のブラウザを通して戻りを POST する（外のサイトからの form_post）。 */
async function returnFrom(api, provider, fields, flowCookie, { method = 'POST' } = {}) {
  const response = await api.callback(new Request(`${ORIGIN}/api/noah/identity-fill/callback/${provider}`, {
    method,
    headers: { ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), Origin: ISSUER, 'Sec-Fetch-Site': 'cross-site', ...(flowCookie ? { Cookie: flowCookie } : {}) },
    ...(method === 'POST' ? { body: new URLSearchParams(fields).toString() } : {}),
  }), provider);
  const cookies = response.headers.getSetCookie(), result = cookies.find((cookie) => cookie.startsWith(`${IDENTITY_RESULT_COOKIE}=v1.`));
  return { response, cookies, location: response.headers.get('location'), result: result ? pair(result) : null };
}
async function read(api, resultCookie, user = 'alice') {
  const response = await post(api, { action: 'read' }, { user, cookie: resultCookie });
  return { status: response.status, body: await response.json(), cookies: response.headers.getSetCookie() };
}

void test('鍵が無い時は、提供元を一覧に出さない（画面にボタンが出ない）', async () => {
  assert.deepEqual(configuredIdentityProviders({}), []);
  assert.deepEqual(configuredIdentityProviders({ NOAH_IDENTITY_APPLE_CLIENT_ID: '', NOAH_IDENTITY_GOOGLE_CLIENT_ID: ' ' }), []);
  assert.deepEqual(configuredIdentityProviders({ NOAH_IDENTITY_APPLE_CLIENT_ID: 'no dots or spaces', NOAH_IDENTITY_GOOGLE_CLIENT_ID: 'not-a-google-client-id' }), []);
  const both = configuredIdentityProviders({ NOAH_IDENTITY_APPLE_CLIENT_ID: 'si.avoado.noah.web', NOAH_IDENTITY_GOOGLE_CLIENT_ID: GOOGLE_CLIENT });
  assert.deepEqual(both.map((p) => [p.id, p.clientId, p.issuers[0], p.jwksUrl, p.authorizationUrl]), [
    ['apple', 'si.avoado.noah.web', 'https://appleid.apple.com', 'https://appleid.apple.com/auth/keys', 'https://appleid.apple.com/auth/authorize'],
    ['google', GOOGLE_CLIENT, 'https://accounts.google.com', 'https://www.googleapis.com/oauth2/v3/certs', 'https://accounts.google.com/o/oauth2/v2/auth'],
  ]);
  // クライアント ID が無い、または封をする鍵（NOAH_PROFILE_KEYS）が無い時は、一覧も開始も無い。
  for (const [providers, keys] of [[[], profileKeys()], [both, null]]) {
    const api = createNoahIdentityFill({ providers, keys, authenticate: async () => 'alice' });
    const listed = await api.handle(new Request(`${ORIGIN}/api/noah/identity-fill`));
    assert.deepEqual(await listed.json(), { providers: [] });
    assert.equal(listed.headers.get('cache-control'), 'private, no-store');
    const refused = await post(api, { action: 'start', provider: 'google' });
    assert.equal(refused.status, 404);
    assert.equal(refused.headers.get('set-cookie'), null);
  }
});

void test('模擬の発行者（Google）: 名前とメールが入り、トークンは残らない', async () => {
  const f = fixture();
  const flow = await start(f.api, 'google');
  assert.equal(`${flow.url.origin}${flow.url.pathname}`, `${ISSUER}/google/authorize`);
  assert.equal(flow.url.searchParams.get('client_id'), GOOGLE_CLIENT);
  assert.equal(flow.url.searchParams.get('redirect_uri'), `${ORIGIN}/api/noah/identity-fill/callback/google`);
  // id_token だけを頼む（アクセストークンも更新のトークンも発行されない）。
  assert.equal(flow.url.searchParams.get('response_type'), 'id_token');
  assert.equal(flow.url.searchParams.get('response_mode'), 'form_post');
  assert.equal(flow.url.searchParams.get('scope'), 'openid email profile');
  assert.match(flow.state, /^[A-Za-z0-9_-]{43}$/);
  assert.match(flow.nonce, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(flow.state, flow.nonce);
  assert.match(flow.setCookie, /^__Secure-noah-identity-flow=v1\./);
  for (const part of ['Path=/api/noah/identity-fill/callback', 'Secure', 'HttpOnly', 'SameSite=None', 'Max-Age=600']) assert.ok(flow.setCookie.includes(part), part);
  assert.ok(!flow.setCookie.includes(flow.state) && !flow.setCookie.includes(flow.nonce), 'state と nonce は封をして置く');

  const token = await sign(googleClaims(flow.nonce));
  const back = await returnFrom(f.api, 'google', { state: flow.state, id_token: token, iss: `${ISSUER}/google` }, flow.flow);
  assert.equal(back.response.status, 303);
  assert.equal(back.location, `${PROFILE}&noah-identity=1`);
  assert.equal(back.response.headers.get('cache-control'), 'private, no-store');
  assert.ok(back.cookies.some((cookie) => cookie.startsWith(`${IDENTITY_FLOW_COOKIE}=;`) && cookie.includes('Max-Age=0')), '流れの Cookie を消す');
  assert.ok(back.result);
  for (const part of ['Path=/api/noah/identity-fill', 'Secure', 'HttpOnly', 'SameSite=Lax', 'Max-Age=300']) assert.ok(back.cookies.find((cookie) => cookie.startsWith(`${IDENTITY_RESULT_COOKIE}=v1.`)).includes(part), part);
  const raw = back.cookies.join('\n');
  for (const secret of [token, token.split('.')[2], 'synthetic.user@example.test', 'Synthetic User', '109876543210']) assert.ok(!raw.includes(secret), 'トークン・名前・メールを平文で Cookie に置かない');

  const first = await read(f.api, back.result);
  assert.equal(first.status, 200);
  assert.deepEqual(first.body.result, { status: 'filled', provider: 'google', name: 'Synthetic User', email: 'synthetic.user@example.test' });
  assert.ok(!JSON.stringify(first.body).includes(token.slice(0, 40)), 'ID トークンは画面へ返さない');
  assert.ok(first.cookies.some((cookie) => cookie.startsWith(`${IDENTITY_RESULT_COOKIE}=;`) && cookie.includes('Max-Age=0')), '1 回読んだら消す');
  assert.equal(f.jwksCalls.length, 1);
  // 流れの Cookie が消えた後に同じ戻りを送っても、名前もメールも入らない。
  const replay = await returnFrom(f.api, 'google', { state: flow.state, id_token: token }, null);
  assert.deepEqual((await read(f.api, replay.result)).body.result, { status: 'failed', provider: 'google' });
});

void test('偽の署名・違う宛先・期限切れのトークン・state の不一致を拒む', async () => {
  const cases = [
    ['偽の署名', async (flow) => ({ state: flow.state, id_token: await sign(googleClaims(flow.nonce), { key: attackerKey }) }), 'signature'],
    ['違う宛先', async (flow) => ({ state: flow.state, id_token: await sign(googleClaims(flow.nonce, { aud: 'someone-else.apps.googleusercontent.com', azp: 'someone-else.apps.googleusercontent.com' })) }), 'audience'],
    ['宛先は同じでも azp が違う', async (flow) => ({ state: flow.state, id_token: await sign(googleClaims(flow.nonce, { aud: [GOOGLE_CLIENT, 'other-client'], azp: 'other-client' })) }), 'audience'],
    ['期限切れ', async (flow) => ({ state: flow.state, id_token: await sign(googleClaims(flow.nonce, { iat: seconds(NOW) - 400, exp: seconds(NOW) - 120 })) }), 'expired'],
    ['state の不一致', async (flow) => ({ state: `${flow.state.slice(0, -1)}${flow.state.endsWith('A') ? 'B' : 'A'}`, id_token: await sign(googleClaims(flow.nonce)) }), null],
    ['nonce の不一致', async (flow) => ({ state: flow.state, id_token: await sign(googleClaims('x'.repeat(43))) }), 'nonce'],
    ['発行者の不一致', async (flow) => ({ state: flow.state, id_token: await sign(googleClaims(flow.nonce, { iss: 'https://accounts.example.test' })) }), 'issuer'],
    ['署名の方式が none', async (flow) => ({ state: flow.state, id_token: `${b64(JSON.stringify({ alg: 'none', kid: 'fixture-key-1' }))}.${b64(JSON.stringify(googleClaims(flow.nonce)))}.AA` }), 'algorithm'],
    ['古い発行の時刻', async (flow) => ({ state: flow.state, id_token: await sign(googleClaims(flow.nonce, { iat: seconds(NOW) - 3600 })) }), 'issued'],
  ];
  for (const [label, fields, code] of cases) {
    const f = fixture(), flow = await start(f.api, 'google');
    const form = await fields(flow);
    const back = await returnFrom(f.api, 'google', form, flow.flow);
    assert.equal(back.response.status, 303, label);
    assert.equal(back.location, `${PROFILE}&noah-identity=1`, label);
    const result = await read(f.api, back.result);
    assert.deepEqual(result.body.result, { status: 'failed', provider: 'google' }, label);
    if (code) await assert.rejects(() => verifyIdentityToken(form.id_token, { provider: mockProviders()[0], nonce: flow.nonce, now: NOW, fetcher: async () => Response.json({ keys: [issuerKey.jwk] }), jwksCache: new Map() }), { code }, label);
  }
  // 戻りの iss（RFC 9207）が違う、同じ値が 2 つある、流れが 10 分を過ぎた、別の提供元の戻り、GET の戻りも、名前とメールを入れない。
  const f = fixture();
  for (const [label, run] of [
    ['戻りの iss の不一致', async (flow) => returnFrom(f.api, 'google', { state: flow.state, id_token: await sign(googleClaims(flow.nonce)), iss: 'https://accounts.example.test' }, flow.flow)],
    ['state が 2 つ', async (flow) => returnFrom(f.api, 'google', [['state', flow.state], ['state', flow.state], ['id_token', await sign(googleClaims(flow.nonce))]], flow.flow)],
    ['10 分を過ぎた', async (flow) => { f.clock.now = NOW + 11 * 60 * 1000; try { return await returnFrom(f.api, 'google', { state: flow.state, id_token: await sign(googleClaims(flow.nonce)) }, flow.flow); } finally { f.clock.now = NOW; } }],
    ['別の提供元への戻り', async (flow) => returnFrom(f.api, 'apple', { state: flow.state, id_token: await sign(googleClaims(flow.nonce)) }, flow.flow)],
    ['GET の戻り', async (flow) => returnFrom(f.api, 'google', {}, flow.flow, { method: 'GET' })],
  ]) {
    const flow = await start(f.api, 'google');
    const back = await run(flow);
    assert.equal(back.response.status, 303, label);
    const result = (await read(f.api, back.result)).body.result;
    assert.equal(result.status, 'failed', label);
    assert.equal(result.name, undefined, label);
    assert.equal(result.email, undefined, label);
  }
  const missing = await returnFrom(f.api, 'google', { state: 'x', id_token: 'y' }, null);
  assert.equal((await read(f.api, missing.result)).body.result.status, 'failed', '流れの Cookie が無い戻り');
});

void test('Apple: 非公開の中継の住所はそのまま入れ、名前は最初の 1 回だけ。取り消しも伝える', async () => {
  const f = fixture();
  const flow = await start(f.api, 'apple', { returnTo: '/noah/registration?agent=mcp-registry:ai.agentboard/agentboard' });
  assert.equal(flow.url.searchParams.get('response_type'), 'code id_token');
  assert.equal(flow.url.searchParams.get('response_mode'), 'form_post');
  assert.equal(flow.url.searchParams.get('scope'), 'name email');
  // user は署名が無いので名前の候補にだけ使い、メールは ID トークンの値を使う。code は交換しない。
  const back = await returnFrom(f.api, 'apple', { state: flow.state, code: 'c'.repeat(64), id_token: await sign(appleClaims(flow.nonce)), user: JSON.stringify({ name: { firstName: '太郎', lastName: '山田' }, email: 'spoofed@example.test' }) }, flow.flow);
  assert.equal(back.location, '/noah/registration?agent=mcp-registry%3Aai.agentboard%2Fagentboard&noah-identity=1');
  assert.deepEqual((await read(f.api, back.result)).body.result, { status: 'filled', provider: 'apple', name: '山田 太郎', email: 'x7fixture@privaterelay.appleid.com', privateRelay: true });
  assert.deepEqual(f.jwksCalls, [`${ISSUER}/apple/keys`], 'code を交換しない（公開鍵の一覧のほかに通信しない）');

  const again = await start(f.api, 'apple');
  const second = await returnFrom(f.api, 'apple', { state: again.state, code: 'c'.repeat(64), id_token: await sign(appleClaims(again.nonce, { email: 'person@example.test', is_private_email: false })) }, again.flow);
  assert.deepEqual((await read(f.api, second.result)).body.result, { status: 'filled', provider: 'apple', email: 'person@example.test', nameMissing: true });

  const cancel = await start(f.api, 'apple');
  const cancelled = await returnFrom(f.api, 'apple', { state: cancel.state, error: 'user_cancelled_authorize' }, cancel.flow);
  assert.deepEqual((await read(f.api, cancelled.result)).body.result, { status: 'cancelled', provider: 'apple' });

  // 中継の住所の印は、is_private_email が無くても、中継だけに使われるドメインで付ける。
  assert.equal(identityFillValues('apple', { email: 'abc@private.icloud.com', email_verified: true }).privateRelay, true);
  assert.equal(identityFillValues('apple', { email: 'person@icloud.com', email_verified: true }).privateRelay, undefined);
  // 確かめられていないメールは入れない。
  assert.deepEqual(identityFillValues('google', { name: 'Synthetic', email: 'unverified@example.test', email_verified: false }), { status: 'filled', provider: 'google', name: 'Synthetic', emailUnverified: true });
  assert.equal(joinIdentityName('Taro', 'Yamada'), 'Taro Yamada');
  assert.equal(joinIdentityName('太郎', '山田'), '山田 太郎');
  assert.equal(joinIdentityName(' Ann\u0000 ', ''), 'Ann');
});

void test('結果は流れを始めた本人だけが読める。外からの操作と別の本人を断る', async () => {
  const f = fixture();
  const flow = await start(f.api, 'google');
  const back = await returnFrom(f.api, 'google', { state: flow.state, id_token: await sign(googleClaims(flow.nonce)) }, flow.flow);
  const other = await read(f.api, back.result, 'bob');
  assert.equal(other.status, 409);
  assert.ok(!JSON.stringify(other.body).includes('synthetic'));
  assert.ok(other.cookies.some((cookie) => cookie.includes('Max-Age=0')), '別の本人が開いたら捨てる');
  assert.equal((await post(f.api, { action: 'start', provider: 'google' }, { origin: 'https://attacker.test' })).status, 403);
  assert.equal((await post(f.api, { action: 'start', provider: 'google' }, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await post(f.api, { action: 'start', provider: 'google' }, { scopeUser: 'bob' })).status, 409);
  assert.equal((await post(f.api, { action: 'start', provider: 'google' }, { user: null })).status, 401);
  assert.equal((await post(f.api, { action: 'start', provider: 'github' })).status, 404);
  assert.equal((await post(f.api, { action: 'start', provider: 'google', extra: true })).status, 400);
  assert.equal((await post(f.api, { action: 'read', provider: 'google' })).status, 400);
  assert.deepEqual((await read(f.api, null)).body, { result: null });
  // ブラウザだけの本人も使える（戻りの道は本人を見ないので、許可の一覧に入れない）。
  for (const method of ['GET', 'POST']) assert.equal(noahBrowserRequestAllowed(new Request('https://avoado.si/api/noah/identity-fill', { method })), true);
  assert.equal(noahBrowserRequestAllowed(new Request('https://avoado.si/api/noah/identity-fill/callback/google', { method: 'POST' })), false);
});

void test('戻り先は、登録情報と Agent ごとの登録の画面だけ（開いた転送にしない）', () => {
  assert.equal(PROFILE, '/noah/preferences?view=profile-data');
  for (const [input, expected] of [
    [PROFILE, PROFILE],
    ['/noah/manage/connections?view=profile-data', PROFILE],
    // 前の場所（/noah/profile）から始まった流れも、今の登録情報の画面へ戻す。
    ['/noah/profile', PROFILE],
    ['/noah/registration', '/noah/registration'],
    ['/noah/registration?agent=agent-1', '/noah/registration?agent=agent-1'],
    ['https://evil.test/noah/profile', PROFILE],
    ['//evil.test/noah/profile', PROFILE],
    ['/\\evil.test', PROFILE],
    ['/noah/profile?next=https://evil.test', PROFILE],
    [`${PROFILE}&next=https://evil.test`, PROFILE],
    ['/noah/manage/connections?view=devices', PROFILE],
    ['/noah/registration?agent=a&next=/x', PROFILE],
    ['/noah/explore', PROFILE],
    ['/noah/profile#top', PROFILE],
    [undefined, PROFILE],
  ]) assert.equal(identityFillReturnPath(input), expected, String(input));
});

void test('公開鍵の一覧は使い回し、知らない kid の時だけ 1 分に 1 回まで取り直す', async () => {
  const calls = [], cache = new Map(), provider = mockProviders()[0];
  let keys = [issuerKey.jwk];
  const fetcher = async (url) => { calls.push(String(url)); return Response.json({ keys }); };
  const token = await sign(googleClaims('n'.repeat(43)));
  await verifyIdentityToken(token, { provider, nonce: 'n'.repeat(43), now: NOW, fetcher, jwksCache: cache });
  await verifyIdentityToken(token, { provider, nonce: 'n'.repeat(43), now: NOW + 1000, fetcher, jwksCache: cache });
  assert.equal(calls.length, 1);
  const rotated = await rsaKey('fixture-key-2');
  const next = await sign(googleClaims('n'.repeat(43)), { key: rotated });
  keys = [issuerKey.jwk, rotated.jwk];
  // 最後に取ってから 1 分の間は、知らない kid でも取り直さない（知らない kid の嵐で外へ通信しない）。
  await assert.rejects(() => verifyIdentityToken(next, { provider, nonce: 'n'.repeat(43), now: NOW + 2000, fetcher, jwksCache: cache }), { code: 'key' });
  await assert.rejects(() => verifyIdentityToken(next, { provider, nonce: 'n'.repeat(43), now: NOW + 30_000, fetcher, jwksCache: cache }), { code: 'key' });
  assert.equal(calls.length, 1);
  // 1 分を過ぎたら、知らない kid の時に 1 回だけ取り直す（鍵の入れ替え）。
  await verifyIdentityToken(next, { provider, nonce: 'n'.repeat(43), now: NOW + 125_000, fetcher, jwksCache: cache });
  assert.equal(calls.length, 2);
  await assert.rejects(() => verifyIdentityToken(token, { provider, nonce: 'n'.repeat(43), now: NOW, fetcher: async () => new Response('down', { status: 503 }), jwksCache: new Map() }), { code: 'jwks' });
});

// ---- 画面 ----
function profileFixture() {
  const objects = new Map(); let etag = 0;
  const bucket = {
    async get(key) { const item = objects.get(key); return item ? { size: item.text.length, etag: item.etag, text: async () => item.text } : null; },
    async put(key, text, options) { const old = objects.get(key); if (options?.onlyIf?.etagMatches && old?.etag !== options.onlyIf.etagMatches) return null; if (options?.onlyIf?.etagDoesNotMatch === '*' && old) return null; const item = { text, etag: String(++etag) }; objects.set(key, item); return item; },
    async delete(key) { objects.delete(key); },
  };
  const store = createNoahProfileStore(bucket, profileKeys());
  const authenticate = async (request) => { const user = request.headers.get('X-Test-User'); if (!user) throw Error('UNAUTHORIZED'); return user; };
  const api = createNoahProfileApi({ store, authenticate });
  const request = async (body, user = 'alice') => new Request(`${ORIGIN}/api/noah/profile`, { method: body ? 'POST' : 'GET', headers: { 'X-Test-User': user, Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(user) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { store, api, request };
}
/** ブラウザの Cookie の代わり（道の前方一致と、Max-Age=0 での削除だけ）。 */
function cookieJar() {
  const cookies = new Map();
  return {
    header(path) { return [...cookies].filter(([, cookie]) => path === cookie.path || path.startsWith(`${cookie.path}/`)).map(([name, cookie]) => `${name}=${cookie.value}`).join('; '); },
    take(response) {
      for (const line of response.headers.getSetCookie()) {
        const [first, ...attributes] = line.split(';').map((part) => part.trim()), at = first.indexOf('=');
        const name = first.slice(0, at), value = first.slice(at + 1), path = attributes.find((part) => part.startsWith('Path='))?.slice(5) ?? '/';
        if (!value || attributes.includes('Max-Age=0')) cookies.delete(name); else cookies.set(name, { value, path });
      }
    },
    names: () => [...cookies.keys()],
  };
}
/** 画面の fetch を、本物の登録情報の API と自動入力の API へつなぐ。 */
function server({ profile, identity, jar }) {
  return async (r) => {
    if (r.url === '/api/noah/profile') { const response = await profile.api.collection(await profile.request(r.body)); return { status: response.status, body: await response.json() }; }
    if (r.url === '/api/noah/identity-fill') {
      const response = await identity.api.handle(new Request(`${ORIGIN}${r.url}`, { method: r.method, headers: { ...r.headers, Origin: ORIGIN, 'X-Test-User': 'alice', Cookie: jar.header(r.url) }, ...(r.body ? { body: JSON.stringify(r.body) } : {}) }));
      jar.take(response);
      return { status: response.status, body: await response.json() };
    }
    if (r.url.startsWith('/api/noah/intake')) return { body: { items: [] } };
    if (r.url.startsWith('/api/noah/registration')) return { body: { providers: [] } };
    throw Error(`Unexpected request ${r.url}`);
  };
}
const input = (page, name) => page.find('input').find((node) => node.props.name === name);
const ownerIntentModule = await import('../lib/owner-intent.ts');

void test('登録情報: 鍵が無い時はボタンが出ず、手入力だけで保存まで通る', async () => {
  const profile = profileFixture(), identity = fixture({ providers: [] }), jar = cookieJar();
  const ui = screen({ modules: { '@/lib/owner-intent': ownerIntentModule }, fetch: server({ profile, identity, jar }) });
  const page = ui.mount('components/noah-profile.tsx#NoahProfileRegistrationSettings'); await page.flush();
  assert.doesNotMatch(page.text(), /Appleで続ける|Google で続ける|AppleかGoogle/);
  assert.equal(page.find('button').filter((node) => /Apple|Google/.test(page.text(node))).length, 0);
  // 入力欄は値を持たない（task 136。保存の時に、入力欄の今の値を FormData で読む）。手で打った値を、送る時の値として渡す。
  assert.deepEqual([input(page, 'name').props.autoComplete, input(page, 'email').props.autoComplete], ['name', 'email']);
  await page.submit(page.find('form')[0], { name: 'Manual Person', email: 'manual@example.test' });
  assert.match(page.text(), /保存済み/);
  const saved = (await profile.store.load('alice')).profile;
  assert.deepEqual([saved.fields.name, saved.fields.email], ['Manual Person', 'manual@example.test']);
  assert.equal(saved.consents.length, 1);
  assert.ok(ui.calls.filter((call) => call.url === '/api/noah/identity-fill').every((call) => call.method === 'GET'), '鍵が無い時は、外への流れを始めない');
});

void test('登録情報: 「Google で続ける」から模擬の発行者を通って、氏名とメールが入り、確かめてから保存できる', async () => {
  const profile = profileFixture(), identity = fixture(), jar = cookieJar();
  const ui = screen({ modules: { '@/lib/owner-intent': ownerIntentModule }, fetch: server({ profile, identity, jar }) });
  const page = ui.mount('components/noah-profile.tsx#NoahProfileRegistrationSettings'); await page.flush();
  assert.match(page.text(), /名前とメールは、AppleかGoogleから入れられます。/);
  assert.match(page.text(), /ログインには使いません。/);
  const labels = page.find('button').map((node) => page.text(node)).filter((label) => label.endsWith('で続ける'));
  assert.deepEqual(labels, ['Appleで続ける', 'Google で続ける'], '2 つのボタン（Apple が先）');
  await page.click('Google で続ける');
  const startCall = ui.calls.find((call) => call.body?.action === 'start');
  assert.deepEqual(startCall.body, { action: 'start', provider: 'google', returnTo: PROFILE });
  assert.equal(startCall.headers['X-Rock-Owner-Scope'], await ownerScopeFor('alice'));
  assert.equal(ui.visits.length, 1);
  assert.deepEqual(jar.names(), [IDENTITY_FLOW_COOKIE]);

  // 模擬の発行者: 本人が許可したので、ID トークンを form_post で戻す。
  const visited = new URL(ui.visits[0]);
  const callback = await identity.api.callback(new Request(visited.searchParams.get('redirect_uri'), {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: ISSUER, Cookie: jar.header('/api/noah/identity-fill/callback/google') },
    body: new URLSearchParams({ state: visited.searchParams.get('state'), id_token: await sign(googleClaims(visited.searchParams.get('nonce'), { name: 'Google Person', email: 'google.person@example.test' })) }).toString(),
  }), 'google');
  jar.take(callback);
  assert.equal(callback.headers.get('location'), `${PROFILE}&noah-identity=1`);
  assert.deepEqual(jar.names(), [IDENTITY_RESULT_COOKIE]);

  // 戻った画面（印つき）: 結果を 1 回だけ読み、入力欄に入れる。保存はまだしない。
  const back = screen({ search: '?view=profile-data&noah-identity=1', modules: { '@/lib/owner-intent': ownerIntentModule }, fetch: server({ profile, identity, jar }) });
  const returned = back.mount('components/noah-profile.tsx#NoahProfileRegistrationSettings'); await returned.flush();
  assert.equal(back.calls.filter((call) => call.body?.action === 'read').length, 1);
  // 入った値は、入力欄の最初の値になる（ブラウザでは、そのまま入力欄の今の値として、保存の時に読まれる）。
  assert.equal(input(returned, 'name').props.defaultValue, 'Google Person');
  assert.equal(input(returned, 'email').props.defaultValue, 'google.person@example.test');
  assert.match(returned.text(), /Googleから氏名とメールを入れました。内容を確かめてから続けてください。/);
  const basic = returned.find('details').find((node) => returned.text(node).startsWith('基本情報'));
  assert.equal(basic.props.open, true, '基本情報を開いて見せる');
  assert.equal((await profile.store.load('alice')).profile.revision, 0, '確かめる前に保存しない');
  assert.deepEqual(jar.names(), [], '結果の Cookie は読んだら消える');
  // 本人が氏名を直してから保存する。メールは入った値のまま（入力欄の今の値を渡す。ブラウザの FormData と同じ）。
  await returned.submit(returned.find('form')[0], { name: 'Google Person Edited', email: input(returned, 'email').props.defaultValue });
  const saved = (await profile.store.load('alice')).profile;
  assert.deepEqual([saved.fields.name, saved.fields.email], ['Google Person Edited', 'google.person@example.test']);
  assert.deepEqual(saved.consents.at(-1).fields.sort(), ['email', 'name']);
});

void test('登録情報: Apple の中継の住所はそのまま入れて説明を出し、取り消しや失敗は手入力に戻す', async () => {
  for (const [result, expectText, filled] of [
    [{ status: 'filled', provider: 'apple', name: '山田 太郎', email: 'x7fixture@privaterelay.appleid.com', privateRelay: true }, /Appleから氏名とメールを入れました。[\s\S]*「メールを非公開」の中継の住所です/, ['山田 太郎', 'x7fixture@privaterelay.appleid.com']],
    [{ status: 'filled', provider: 'apple', email: 'person@example.test', nameMissing: true }, /Appleからメールを入れました。[\s\S]*2回目からは名前を送りません/, ['', 'person@example.test']],
    [{ status: 'cancelled', provider: 'apple' }, /Appleでの確認をやめました。手で入力しても続けられます。/, ['', '']],
    [{ status: 'failed', provider: 'google' }, /Googleから受け取れませんでした。もう一度押すか、手で入力してください。/, ['', '']],
  ]) {
    const profile = profileFixture();
    const ui = screen({ search: '?view=profile-data&noah-identity=1', modules: { '@/lib/owner-intent': ownerIntentModule }, fetch: async (r) => {
      if (r.url === '/api/noah/identity-fill') return { body: r.method === 'GET' ? { providers: ['apple', 'google'] } : { result } };
      return server({ profile, identity: fixture(), jar: cookieJar() })(r);
    } });
    const page = ui.mount('components/noah-profile.tsx#NoahProfileRegistrationSettings'); await page.flush();
    assert.match(page.text(), expectText, result.status);
    assert.deepEqual([input(page, 'name').props.defaultValue, input(page, 'email').props.defaultValue], filled, result.status);
  }
});

// Agent ごとの登録の画面（noah-registration.tsx）。この部品は自動入力の部品を import せず、描く関数を受け取る。
const registrationCode = ts.transpileModule(readFileSync(new URL('../components/noah-registration.tsx', import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
function registration({ fields, identityFill }) {
  const provider = { id: 'example', name: 'Example', agentIds: ['agent'], revision: 1, providerOrigin: 'https://provider.example.com', executorOrigin: 'https://executor.example.com', executorName: 'Registration Agent', termsUrl: 'https://provider.example.com/terms', termsVersion: '1', fields };
  const profile = { ...profileContract.emptyNoahProfile(), available: true, ownerScope: 'scope-a', revision: 1 };
  const slots = [], effects = [], exports = {}, calls = [], storage = new Map(); let cursor = 0, tree;
  const jsx = (type, props) => ({ type, props });
  runInNewContext(registrationCode, {
    exports, URLSearchParams, Error, Date, crypto, Uint8Array, AbortController, AbortSignal, queueMicrotask,
    document: { hidden: false, addEventListener() {}, removeEventListener() {} },
    setTimeout: () => 0, clearTimeout() {},
    sessionStorage: { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) },
    fetch: async (url, options = {}) => { calls.push({ url, options }); return options.method === 'POST' ? Response.json({ job: { id: 'job', providerName: 'Example', providerOrigin: provider.providerOrigin, state: 'running', expiresAt: NOW + 86400000, verificationUrl: null, returnTo: '/noah' } }) : Response.json({ providers: [provider] }); },
    require(id) {
      if (id === './noah-locale') return { useNoahLocale: () => ({ t: (source, values) => noahTranslate('ja', source, values), locale: 'ja' }) };
      if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (id === 'react') return {
        useState(value) { const i = cursor++; slots[i] ??= { value: typeof value === 'function' ? value() : value }; return [slots[i].value, (next) => { slots[i].value = typeof next === 'function' ? next(slots[i].value) : next; }]; },
        useRef(value) { const i = cursor++; return slots[i] ??= { current: value }; },
        useEffect(fn, deps) { const i = cursor++, old = slots[i]; if (!old || deps.some((value, n) => value !== old.deps[n])) { slots[i] = { deps }; effects.push(() => { old?.cleanup?.(); slots[i].cleanup = fn(); }); } },
      };
      if (id === './use-noah-profile') return { useNoahProfile: () => ({ profile, guest: false, error: '', busy: false, reload: async () => {}, save: async () => profile }) };
      if (id === '@/lib/noah-profile-contract') return profileContract;
      if (id === '@/lib/noah-navigation') return { noahEsimAccessHref };
      if (id === '@/lib/noah-management-routes') return { NOAH_PROFILE_DATA_HREF };
      if (id === '@/lib/owner-intent') return { OWNER_SCOPE_HEADER: 'X-Rock-Owner-Scope' };
      if (id === '@/lib/noah-haptics') return { noahHaptic: () => false };
      if (id === './noah-loading') return { default: 'noah-loading' };
      if (id === '@/lib/noah-companion-registration') return { registrationCompanionLine };
      if (id === '@/lib/noah-worn-character') return { NOAH_COMPANION_SLOT };
      if (id === './noah-character-line') return { default: 'noah-character-line' };
      if (id === './noah-registration-seal') return { default: 'noah-registration-seal' };
      if (id === 'next/link') return { default: 'a' };
      if (id === 'lucide-react') return new Proxy({}, { get: (_, key) => String(key) });
      if (id.endsWith('.module.css')) return { default: {} };
      throw Error(`登録の画面が、知らない部品 ${id} を読んだ`);
    },
  });
  const render = () => {
    cursor = 0;
    const panel = exports.default({ agentId: 'agent', identityFill });
    tree = panel.type(panel.props);
    effects.splice(0).forEach((fn) => fn());
  };
  const walk = (value) => (Array.isArray(value) ? value.flatMap(walk) : value && typeof value === 'object' ? [value, ...walk(value.props?.children)] : []);
  render();
  return {
    calls, nodes: () => walk(tree),
    async flush() { for (let n = 0; n < 4; n++) { await new Promise(setImmediate); render(); } },
    input(name, value) { const node = walk(tree).find((n) => n.type === 'input' && n.props.name === name); assert.ok(node, name); node.props.onChange({ target: { value } }); render(); },
    value: (name) => walk(tree).find((n) => n.type === 'input' && n.props.name === name)?.props.value,
    submit() { walk(tree).find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} }); render(); },
    render,
  };
}
const nameAndEmail = [
  { key: 'fullName', label: '氏名', type: 'text', profileField: 'name', required: true, maxLength: 20 },
  { key: 'contact', label: 'メール', type: 'email', profileField: 'email', required: true, maxLength: 320 },
  { key: 'password', label: 'パスワード', type: 'password', required: true, maxLength: 100 },
];

void test('Agent ごとの登録: 氏名とメールの欄がある時だけ描き、入った値は確かめてから送る。鍵が無ければ手入力だけで最後まで通る', async () => {
  const seen = [];
  const h = registration({ fields: nameAndEmail, identityFill: (slot) => { seen.push(slot); return { type: 'identity-fill-slot', props: {} }; } });
  await h.flush();
  assert.ok(h.nodes().some((node) => node.type === 'identity-fill-slot'));
  const slot = seen.at(-1);
  assert.equal(slot.ownerScope, 'scope-a');
  assert.equal(slot.returnTo, '/noah/registration?agent=agent');
  // 長すぎる名前（この登録先は 20 文字まで）は入れず、メールだけ入れる。
  slot.apply({ name: 'A name that is far too long for this field', email: 'filled@example.test' });
  h.render();
  assert.equal(h.value('fullName') ?? '', '');
  assert.equal(h.value('contact'), 'filled@example.test');
  seen.at(-1).apply({ name: 'Short Name' });
  h.render();
  assert.equal(h.value('fullName'), 'Short Name');
  assert.equal(h.calls.filter((call) => call.options.method === 'POST').length, 0, '入れただけでは送らない');
  h.input('password', 'synthetic-private-value');
  h.submit(); await h.flush();
  const post = h.calls.find((call) => call.options.method === 'POST');
  assert.deepEqual(JSON.parse(post.options.body).values, { fullName: 'Short Name', contact: 'filled@example.test', password: 'synthetic-private-value' });

  // 鍵が無い時（描く関数が何も返さない）: 手入力だけで登録の依頼まで通る。
  const manual = registration({ fields: nameAndEmail, identityFill: () => null });
  await manual.flush();
  manual.input('fullName', 'Manual Name'); manual.input('contact', 'manual@example.test'); manual.input('password', 'synthetic-private-value');
  manual.submit(); await manual.flush();
  assert.deepEqual(JSON.parse(manual.calls.find((call) => call.options.method === 'POST').options.body).values, { fullName: 'Manual Name', contact: 'manual@example.test', password: 'synthetic-private-value' });

  // 表示名だけを聞く登録先（Agentboard など）には描かない。
  const shown = [];
  const nickname = registration({ fields: [{ key: 'name', label: 'Agentboardで使う名前', type: 'text', profileField: 'displayName', required: true, maxLength: 80 }], identityFill: (value) => { shown.push(value); return null; } });
  await nickname.flush();
  assert.equal(shown.length, 0);
});

void test('6 言語の辞書・公式のロゴのファイル', () => {
  const source = ts.createSourceFile('noah-identity-fill.tsx', readFileSync(new URL('../components/noah-identity-fill.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const texts = [];
  (function visit(node) { if (ts.isCallExpression(node) && node.expression.getText(source) === 't' && ts.isStringLiteral(node.arguments[0])) texts.push(node.arguments[0].text); ts.forEachChild(node, visit); })(source);
  assert.ok(texts.length >= 15, String(texts.length));
  for (const text of texts) assert.equal(NOAH_MESSAGES[text]?.length, 5, text);
  assert.deepEqual(NOAH_LOCALES.map((locale) => noahTranslate(locale, 'Appleで続ける')), ['Appleで続ける', 'Continue with Apple', '通过 Apple 继续', 'Apple로 계속하기', 'Continuar con Apple', 'المتابعة باستخدام Apple']);
  assert.equal(noahTranslate('en', '{provider}から氏名とメールを入れました。内容を確かめてから続けてください。', { provider: 'Google' }), 'Your name and email were filled in from Google. Check them before you continue.');
  // Apple のロゴは Apple Design Resources の配布物のまま（作り直さない・切らない）。
  const sha = (path) => createHash('sha256').update(readFileSync(new URL(`../public/brand/sign-in/${path}`, import.meta.url))).digest('hex');
  assert.equal(sha('apple-siwa-left-black-medium.svg'), '8df3c3c384efe6b30a2aabc6da5eb1bd637ce7163fbea363b1b42da7bb710e89');
  assert.equal(sha('apple-siwa-left-white-medium.svg'), '17e77deafaa7b57553cb60dc37b895bba2340e167c47c21715a9d522786c117d');
  // Google の G は、公式の配布物から枠だけを外して G の所に絞った物（色と形は変えない）。
  const google = readFileSync(new URL('../public/brand/sign-in/google-g.svg', import.meta.url), 'utf8');
  assert.match(google, /^<svg width="20" height="20" viewBox="10 10 20 20"/);
  assert.doesNotMatch(google, /#747775/);
  assert.match(google, /fill="#3186FF"/);
});
