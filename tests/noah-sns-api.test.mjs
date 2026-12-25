// SNS の拡張の口（task 231 の手順 6・8）。本人の確かめ・知らせの署名・ルールの命令。通信は全部偽物。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createNoahSnsApi } from '../lib/noah-sns-api.ts';
import { createNoahSnsEngine } from '../lib/noah-sns-engine.ts';
import { instagramAdapter, IG_GRAPH_VERSION } from '../lib/noah-sns-instagram.ts';
import { threadsAdapter } from '../lib/noah-sns-threads.ts';
import { tiktokAdapter } from '../lib/noah-sns-tiktok.ts';
import { xAdapter } from '../lib/noah-sns-x.ts';
import { noahSnsConnectState, noahSnsTokenAad } from '../lib/noah-sns-accounts.ts';
import { mailAdapter } from '../lib/noah-sns-mail.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { NOAH_SNS_CONFIRMATION, ruleSnapshotSha256 } from '../lib/noah-sns-core.ts';
import { snsFixture, fixedSpec, aiSpec, KEY, NOW, OWNER } from './fixtures/noah/sns.mjs';

const ORIGIN = 'https://avoado.si';
const config = { NOAH_IG_APP_ID: '123', NOAH_IG_APP_SECRET: 'synthetic-app-secret', NOAH_IG_VERIFY_TOKEN: 'synthetic-verify' };
function setup(t, { configOver = {}, migrate = true, modelAvailable, generate, limited = false, adapter = instagramAdapter } = {}) {
  const f = snsFixture(t, { migrate, provider: adapter.provider });
  const fetchCalls = [];
  const fetch = async (url, init = {}) => {
    fetchCalls.push({ url: String(url), init });
    if (limited) return Response.json({ error: { code: 4 } }, { status: 403 });
    if (String(url).endsWith('/replies')) return Response.json({ id: 'reply-1' });
    if (String(url).endsWith('/messages')) return Response.json({ message_id: 'msg-1' });
    if (String(url).endsWith('oauth/access_token')) return Response.json({ data: [{ access_token: 'short', user_id: '1', permissions: 'instagram_business_basic' }] });
    if (/graph\.instagram\.com\/access_token\?/u.test(url)) return Response.json({ access_token: 'long', expires_in: 5183944 });
    if (/\/me\?fields/u.test(url)) return Response.json({ user_id: 'acct1', username: 'shop' });
    if (/subscribed_apps/u.test(url)) return Response.json({ success: true });
    return new Response('{}', { status: 404 });
  };
  const adapters = { [adapter.provider]: adapter };
  const engine = createNoahSnsEngine({ store: f.store, adapters, cipher: f.cipher, fetch, now: () => f.time(), log: () => {}, generate });
  let id = 0;
  const api = createNoahSnsApi({
    authenticate: async (request) => { const who = request.headers.get('x-test-user'); if (!who) throw new Error('UNAUTHORIZED'); return who; },
    store: f.store, engine, adapters, cipher: f.cipher, stateKey: KEY, config: { ...config, ...configOver }, fetch, now: () => f.time(),
    uuid: () => `30000000-0000-4000-8000-${String(++id).padStart(12, '0')}`,
    ...(modelAvailable === undefined ? {} : { modelAvailable }),
  });
  return { f, api, fetchCalls };
}
async function write(path, body, { user = OWNER, method = 'POST', origin = ORIGIN, scope, type = 'application/json' } = {}) {
  const headers = { 'content-type': type, origin, 'x-test-user': user, [OWNER_SCOPE_HEADER]: scope ?? await ownerScopeFor(user) };
  const init = { method, headers };
  init.body = typeof body === 'string' ? body : JSON.stringify(body);
  return new Request(`${ORIGIN}${path}`, init);
}
const read = (path, user = OWNER) => new Request(`${ORIGIN}${path}`, { headers: user ? { 'x-test-user': user } : {} });
const webhookBody = (over = {}) => JSON.stringify({ object: 'instagram', entry: [{ id: 'acct1', time: Math.floor(NOW / 1000), field: 'comments', value: { id: 'c1', from: { id: 'u1', username: 'hanako' }, text: '料金は？', media: { id: 'm1' }, ...over } }] });
const signed = (body, secret = config.NOAH_IG_APP_SECRET) => new Request(`${ORIGIN}/api/noah/sns/instagram/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(body).digest('hex')}` }, body });

void test('知らせの口: 合言葉の確かめ、署名が違うと 401 で保存 0 件、合えば 200 で 1 回だけ反応', async (t) => {
  const { f, api, fetchCalls } = setup(t);
  await f.connect(); await f.rule();
  const challenge = await api.webhook(new Request(`${ORIGIN}/api/noah/sns/instagram/webhook?hub.mode=subscribe&hub.verify_token=synthetic-verify&hub.challenge=4242`), 'instagram');
  assert.equal(challenge.status, 200); assert.equal(await challenge.text(), '4242');
  assert.equal((await api.webhook(new Request(`${ORIGIN}/api/noah/sns/instagram/webhook?hub.mode=subscribe&hub.verify_token=no&hub.challenge=4242`), 'instagram')).status, 403);
  const bad = await api.webhook(signed(webhookBody(), 'wrong-secret'), 'instagram');
  assert.equal(bad.status, 401);
  const unsigned = await api.webhook(new Request(`${ORIGIN}/api/noah/sns/instagram/webhook`, { method: 'POST', body: webhookBody() }), 'instagram');
  assert.equal(unsigned.status, 401);
  assert.equal(f.count('noah_sns_events'), 0, '署名の合わない知らせは保存しない');
  assert.equal(fetchCalls.length, 0, '署名の合わない知らせからの反応 0 件');
  const ok = await api.webhook(signed(webhookBody()), 'instagram');
  assert.equal(ok.status, 200);
  assert.equal((await api.webhook(signed(webhookBody()), 'instagram')).status, 200);
  assert.equal(f.count('noah_sns_events'), 1);
  assert.deepEqual(fetchCalls.map((c) => c.url), [`https://graph.instagram.com/${IG_GRAPH_VERSION}/c1/replies`]);
  const huge = await api.webhook(signed(' '.repeat(256 * 1024 + 1)), 'instagram');
  assert.equal(huge.status, 413);
  assert.equal((await api.webhook(signed(webhookBody()), 'nosuch')).status, 404);
  assert.equal((await api.webhook(signed(webhookBody()), 'threads')).status, 404, 'つなぎ役の無い SNS');
});

void test('鍵が無い環境: 知らせの口は 503、一覧は開けて「準備中」、表が無くても例外を外に出さない', async (t) => {
  const { api } = setup(t, { configOver: { NOAH_IG_APP_SECRET: undefined }, migrate: false });
  assert.equal((await api.webhook(signed(webhookBody()), 'instagram')).status, 503);
  const accounts = await api.accounts(read('/api/noah/sns/accounts'));
  assert.equal(accounts.status, 200);
  const body = await accounts.json();
  assert.equal(body.available, false);
  assert.equal(body.providers[0].status, 'setup');
  assert.equal((await api.rules(read('/api/noah/sns/rules'))).status, 200);
  const created = await api.rules(await write('/api/noah/sns/rules', { provider: 'instagram', accountId: '', spec: fixedSpec() }));
  assert.equal(created.status, 503); assert.equal((await created.json()).code, 'setup-required');
  const connect = await api.connect(read('/api/noah/sns/instagram/connect'), 'instagram');
  assert.equal(connect.headers.get('location'), '/noah/sns?error=setup-required');
});

void test('書く口: サインイン・同じ origin・同じ本人・JSON・本文の上限', async (t) => {
  const { api } = setup(t);
  const body = { provider: 'instagram', accountId: '', spec: fixedSpec() };
  assert.equal((await api.rules(await write('/api/noah/sns/rules', body, { origin: 'https://evil.example' }))).status, 403);
  assert.equal((await api.rules(await write('/api/noah/sns/rules', body, { scope: `owner-v1:${'0'.repeat(64)}` }))).status, 409);
  assert.equal((await api.rules(await write('/api/noah/sns/rules', body, { type: 'text/plain' }))).status, 415);
  assert.equal((await api.rules(await write('/api/noah/sns/rules', body, { user: 'noah-browser:abc' }))).status, 401);
  assert.equal((await api.rules(read('/api/noah/sns/rules', null))).status, 401);
  assert.equal((await api.rules(await write('/api/noah/sns/rules', 'x'.repeat(40000)))).status, 413);
  assert.equal((await api.rules(await write('/api/noah/sns/rules', { ...body, extra: 1 }))).status, 400);
  const invalid = await api.rules(await write('/api/noah/sns/rules', { ...body, spec: { ...fixedSpec(), name: '' } }));
  assert.equal(invalid.status, 400); assert.equal((await invalid.json()).field, 'name');
});

void test('ルール: 下書き → 動かす（承認）→ 止める → また動かす → 続ける → 止める → 消す。確かめの印と写しが違えば 409', async (t) => {
  const { f, api } = setup(t);
  const created = await (await api.rules(await write('/api/noah/sns/rules', { provider: 'instagram', accountId: '', spec: fixedSpec() }))).json();
  let rule = created.rule;
  assert.equal(rule.state, 'draft');
  const command = async (action, extra = {}) => api.rule(await write(`/api/noah/sns/rules/${rule.id}`, { action, revision: rule.revision, ...extra }), rule.id);
  const approve = (extra = {}) => command('approve', { snapshotSha256: rule.snapshotSha256, confirmation: NOAH_SNS_CONFIRMATION, ...extra });
  assert.equal((await approve()).status, 409, 'アカウントをつなぐ前は動かせない');
  await f.connect();
  rule = (await (await api.rule(await write(`/api/noah/sns/rules/${rule.id}`, { provider: 'instagram', accountId: 'acct1', spec: fixedSpec(), revision: rule.revision }, { method: 'PUT' }), rule.id)).json()).rule;
  assert.equal((await approve({ confirmation: 'noah-sns-rule/1' })).status, 409);
  assert.equal((await approve({ snapshotSha256: 'f'.repeat(64) })).status, 409);
  const approved = await approve();
  assert.equal(approved.status, 200);
  rule = (await approved.json()).rule;
  assert.equal(rule.state, 'approved');
  assert.equal(rule.expiresAt, f.time() + 180 * 86400000);
  assert.equal(rule.renewable, false);
  assert.equal((await command('pause', { revision: rule.revision - 1 })).status, 409, '古い版');
  rule = (await (await command('pause')).json()).rule; assert.equal(rule.state, 'paused');
  rule = (await (await command('resume')).json()).rule; assert.equal(rule.state, 'approved');
  f.advance(170 * 86400000);
  rule = (await (await api.rule(read(`/api/noah/sns/rules/${rule.id}`), rule.id)).json()).rule;
  assert.equal(rule.renewable, true, '期限の 14 日前から「続ける」');
  rule = (await (await command('renew', { snapshotSha256: rule.snapshotSha256, confirmation: NOAH_SNS_CONFIRMATION })).json()).rule;
  assert.equal(rule.expiresAt, f.time() + 180 * 86400000);
  // 直すと、下書きに戻り承認が消える。
  rule = (await (await api.rule(await write(`/api/noah/sns/rules/${rule.id}`, { provider: 'instagram', accountId: 'acct1', spec: fixedSpec({ name: '直した' }), revision: rule.revision }, { method: 'PUT' }), rule.id)).json()).rule;
  assert.equal(rule.state, 'draft'); assert.equal(rule.expiresAt, null);
  rule = (await (await approve()).json()).rule;
  rule = (await (await command('stop')).json()).rule; assert.equal(rule.state, 'stopped');
  assert.equal((await command('resume')).status, 409, '止めたルールは、確かめ直さないと動かない');
  // 別の本人には見えない。
  assert.equal((await api.rule(read(`/api/noah/sns/rules/${rule.id}`, 'someone-else'), rule.id)).status, 404);
  assert.equal((await api.rule(await write(`/api/noah/sns/rules/${rule.id}`, { action: 'delete', revision: rule.revision }, { user: 'someone-else' }), rule.id)).status, 404);
  assert.equal((await command('delete')).status, 200);
  assert.equal(f.count('noah_sns_rules'), 0);
  // つないでいない・別の本人のアカウントを選べない。
  assert.equal((await api.rules(await write('/api/noah/sns/rules', { provider: 'instagram', accountId: 'acct9', spec: fixedSpec() }))).status, 409);
});

void test('試す口: 保存 0 件・送信 0 件', async (t) => {
  const { f, api, fetchCalls } = setup(t);
  const before = f.writes.length;
  const response = await api.preview(await write('/api/noah/sns/rules/preview', { provider: 'instagram', spec: fixedSpec(), sample: { kind: 'comment', text: '料金は？', name: 'hanako' } }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.matched, true); assert.equal(body.outputs.length, 3);
  assert.equal(f.writes.length, before); assert.equal(fetchCalls.length, 0);
  assert.equal((await api.preview(await write('/api/noah/sns/rules/preview', { provider: 'instagram', spec: fixedSpec(), sample: { kind: 'like', text: '', name: '' } }))).status, 400);
});

void test('アカウント: 全部を止める・また動かす・自分で試す・外す。記録は本人の物だけで、他の人の本文が無い', async (t) => {
  const { f, api } = setup(t);
  await f.connect(); await f.rule();
  const stop = await api.accounts(await write('/api/noah/sns/accounts', { action: 'stop-all' }));
  assert.equal((await stop.json()).changed, 1);
  await api.webhook(signed(webhookBody({ id: 'k1', text: '料金 ひみつの話' })), 'instagram');
  assert.equal(f.events()[0].skip_reason, 'account-off');
  await api.accounts(await write('/api/noah/sns/accounts', { action: 'resume-all' }));
  const listed = await (await api.accounts(read('/api/noah/sns/accounts'))).json();
  assert.equal(listed.accounts[0].sending, 'on');
  assert.ok(!JSON.stringify(listed).includes('synthetic-token'), 'トークンを返さない');
  assert.ok(!('tokenCipher' in listed.accounts[0]));
  const toggled = await api.accounts(await write('/api/noah/sns/accounts', { action: 'self-test', provider: 'instagram', accountId: 'acct1', value: true, revision: listed.accounts[0].revision }));
  assert.equal(toggled.status, 200);
  assert.equal((await api.accounts(await write('/api/noah/sns/accounts', { action: 'self-test', provider: 'instagram', accountId: 'acct1', value: false, revision: 1 }))).status, 409, '古い版');
  const events = await (await api.events(read('/api/noah/sns/events'))).json();
  assert.equal(events.events.length, 1);
  assert.ok(!JSON.stringify(events).includes('ひみつ'));
  assert.equal((await (await api.events(read('/api/noah/sns/events', 'someone-else'))).json()).events.length, 0);
  assert.equal((await api.events(read(`/api/noah/sns/events?id=${events.events[0].id}`, 'someone-else'))).status, 404);
  assert.equal((await api.events(read(`/api/noah/sns/events?id=${events.events[0].id}`))).status, 200);
  assert.equal((await api.accounts(await write('/api/noah/sns/accounts', { action: 'disconnect', provider: 'instagram', accountId: 'acct1' }))).status, 200);
  assert.equal((await (await api.accounts(read('/api/noah/sns/accounts'))).json()).accounts.length, 0);
});

void test('同意: state が本人と期限に合う時だけつなぎ、トークンは暗号で保存する', async (t) => {
  const { f, api, fetchCalls } = setup(t);
  const go = await api.connect(read('/api/noah/sns/instagram/connect'), 'instagram');
  assert.equal(go.status, 302);
  const location = new URL(go.headers.get('location'));
  assert.equal(location.origin, 'https://www.instagram.com');
  const state = location.searchParams.get('state');
  assert.equal((await api.callback(read(`/api/noah/sns/instagram/callback?code=abc&state=${encodeURIComponent(state)}`, 'someone-else'), 'instagram')).headers.get('location'), '/noah/sns?error=state');
  const old = await noahSnsConnectState(KEY, { owner: OWNER, provider: 'instagram', now: f.time() - 11 * 60_000 });
  assert.equal((await api.callback(read(`/api/noah/sns/instagram/callback?code=abc&state=${encodeURIComponent(old)}`), 'instagram')).headers.get('location'), '/noah/sns?error=state');
  assert.equal(fetchCalls.length, 0);
  const done = await api.callback(read(`/api/noah/sns/instagram/callback?code=abc&state=${encodeURIComponent(state)}`), 'instagram');
  assert.equal(done.headers.get('location'), '/noah/sns?connected=instagram');
  const row = f.sql.prepare('SELECT * FROM noah_sns_accounts').get();
  assert.equal(row.account_id, 'acct1'); assert.equal(row.status, 'active');
  assert.ok(!row.token_cipher.includes('long'), 'トークンは暗号');
  assert.equal((await api.callback(read('/api/noah/sns/instagram/callback?error=access_denied'), 'instagram')).headers.get('location'), '/noah/sns?error=denied');
  assert.equal((await api.connect(read('/api/noah/sns/instagram/connect', null), 'instagram')).headers.get('location'), '/noah/sns?error=signin');
  // state の署名の鍵は、トークンの鍵そのものではない（HKDF で分けた鍵。Fable の見直し 4）。
  const [body, signature] = state.split('.');
  const raw = createHmac('sha256', Buffer.from(KEY, 'hex')).update(body).digest('hex');
  const prefixed = createHmac('sha256', `noah-sns-state-v1\0${KEY}`).update(body).digest('hex');
  assert.notEqual(signature, raw); assert.notEqual(signature, prefixed);
});

void test('メール返信は Gmail の送信同意なしでは下書きの承認を通さない', async (t) => {
  const f = snsFixture(t);
  const accountId = 'mail:account-hash', inboundToken = 'a'.repeat(32);
  const tokenCipher = await f.cipher.seal(OWNER, noahSnsTokenAad('mail', accountId), { inboundToken });
  await f.store.connectAccount({ ownerId: OWNER, provider: 'mail', accountId, username: 'in+account@inbound.example.com', tokenCipher, tokenExpiresAt: null, scopes: ['inbound-forward'], consentVersion: 'v1' });
  const fetch = async (url) => String(url) === 'https://oauth2.googleapis.com/token'
    ? Response.json({ access_token: 'gmail-access', refresh_token: 'gmail-refresh', expires_in: 3600, scope: 'https://www.googleapis.com/auth/gmail.send' })
    : new Response('{}', { status: 404 });
  const engine = createNoahSnsEngine({ store: f.store, adapters: { mail: mailAdapter }, cipher: f.cipher, fetch, now: () => f.time(), log: () => {} });
  const api = createNoahSnsApi({
    authenticate: async (request) => request.headers.get('x-test-user') ?? (() => { throw new Error('UNAUTHORIZED'); })(),
    store: f.store, engine, adapters: { mail: mailAdapter }, cipher: f.cipher, stateKey: KEY,
    config: { NOAH_MAIL_INBOUND_DOMAIN: 'inbound.example.com', NOAH_GOOGLE_CLIENT_ID: 'client', NOAH_GOOGLE_CLIENT_SECRET: 'secret' },
    fetch, now: () => f.time(), uuid: () => '40000000-0000-4000-8000-000000000001',
  });
  const spec = { name: 'メールの受け取り', trigger: { kinds: ['mail'], posts: 'all' }, condition: { keywords: [], match: 'any', from: 'anyone', hours: null }, action: 'reply', writing: { mode: 'fixed', replyTexts: ['受け取りました。'], dmTexts: [], ai: null, links: [], disclose: true }, limits: { daily: 50, perActorHours: 24 }, expiresInDays: 180 };
  const snapshotSha256 = await ruleSnapshotSha256({ provider: 'mail', accountId, spec });
  const rule = await f.store.createRule({ id: '40000000-0000-4000-8000-000000000001', ownerId: OWNER, provider: 'mail', accountId, spec, snapshotSha256 });
  const response = await api.rule(await write(`/api/noah/sns/rules/${rule.id}`, { action: 'approve', revision: rule.revision, snapshotSha256, confirmation: NOAH_SNS_CONFIRMATION }), rule.id);
  assert.equal(response.status, 409);
  const connect = await api.connect(read(`/api/noah/sns/mail/connect?accountId=${encodeURIComponent(accountId)}`), 'mail');
  const connectUrl = new URL(connect.headers.get('location'));
  assert.equal(connectUrl.origin, 'https://accounts.google.com');
  assert.equal(connectUrl.searchParams.get('scope'), 'https://www.googleapis.com/auth/gmail.send');
  const callback = await api.callback(read(`/api/noah/sns/mail/callback?code=one-time&state=${encodeURIComponent(connectUrl.searchParams.get('state'))}`), 'mail');
  assert.equal(callback.headers.get('location'), '/noah/sns?connected=mail');
  const row = f.sql.prepare('SELECT * FROM noah_sns_accounts WHERE account_id = ?').get(accountId);
  assert.equal(row.account_id, accountId);
  assert.deepEqual(JSON.parse(row.scopes), ['inbound-forward', 'https://www.googleapis.com/auth/gmail.send']);
  const token = await f.cipher.open(OWNER, noahSnsTokenAad('mail', accountId), row.token_cipher);
  assert.equal(token.inboundToken, inboundToken);
  assert.equal(token.accessToken, 'gmail-access');
  assert.equal(token.refreshToken, 'gmail-refresh');
  assert.equal(typeof token.accessTokenExpiresAt, 'number');
});

void test('モデルが使えない間は「モデルが書く」形を保存も動かしもしない（引き継ぎ書 8.2 の 23）', async (t) => {
  const off = setup(t);
  const listed = await (await off.api.accounts(read('/api/noah/sns/accounts'))).json();
  assert.equal(listed.modelAvailable, false, '結び付けが無い既定では、使えないと返す');
  const refused = await off.api.rules(await write('/api/noah/sns/rules', { provider: 'instagram', accountId: '', spec: aiSpec() }));
  assert.equal(refused.status, 409);
  assert.equal((await refused.json()).field, 'writing.mode');
  assert.equal(off.f.count('noah_sns_rules'), 0, '断った時は何も保存しない');
  const fixed = await off.api.rules(await write('/api/noah/sns/rules', { provider: 'instagram', accountId: '', spec: fixedSpec() }));
  assert.equal(fixed.status, 201, '決めた文の形は、今までどおり保存できる');

  const on = setup(t, { modelAvailable: true });
  assert.equal((await (await on.api.accounts(read('/api/noah/sns/accounts'))).json()).modelAvailable, true);
  const saved = await on.api.rules(await write('/api/noah/sns/rules', { provider: 'instagram', accountId: '', spec: aiSpec() }));
  assert.equal(saved.status, 201, 'モデルが使える時は保存できる');
});

void test('Threads can validate its webhook during setup and rejects unverified deliveries after review', async t => {
  const cfg = { NOAH_THREADS_APP_ID: 'fixture-id', NOAH_THREADS_APP_SECRET: 'fixture-signing', NOAH_THREADS_VERIFY_TOKEN: 'fixture-verify' };
  const path = '/api/noah/sns/threads/webhook';
  const pending = setup(t, { adapter: threadsAdapter, configOver: cfg });
  const check = await pending.api.webhook(read(path + '?hub.mode=subscribe&hub.verify_token=fixture-verify&hub.challenge=123'), 'threads');
  assert.equal(check.status, 200);
  assert.equal(await check.text(), '123');
  const delivery = () => new Request(ORIGIN + path, { method: 'POST', body: '{}', headers: { 'x-hub-signature-256': 'sha256=invalid' } });
  assert.equal((await pending.api.webhook(delivery(), 'threads')).status, 503);
  const reviewed = setup(t, { adapter: threadsAdapter, configOver: { ...cfg, NOAH_THREADS_REVIEWED: '1' } });
  assert.equal((await reviewed.api.webhook(delivery(), 'threads')).status, 401);
  assert.equal(reviewed.f.count('noah_sns_events'), 0);
  assert.equal(reviewed.fetchCalls.length, 0);
});

void test('TikTok returns 503 on both entries without persisting anything', async t => {
  const { api, f, fetchCalls } = setup(t, { adapter: tiktokAdapter });
  assert.equal((await api.connect(read('/api/noah/sns/tiktok/connect'), 'tiktok')).status, 503);
  assert.equal((await api.webhook(new Request(ORIGIN + '/api/noah/sns/tiktok/webhook', { method: 'POST', body: '{}' }), 'tiktok')).status, 503);
  assert.equal(f.count('noah_sns_events'), 0);
  assert.equal(f.count('noah_sns_accounts'), 0);
  assert.equal(fetchCalls.length, 0);
});

void test('X approval rejects a keyword-free public rule and a two-message rule', async t => {
  const { api, f, fetchCalls } = setup(t, { adapter: xAdapter, configOver: {
    NOAH_X_SNS_CLIENT_ID: 'fixture-client', NOAH_X_SNS_CLIENT_SECRET: 'fixture-signing',
    NOAH_X_SNS_WEBHOOK_ID: 'fixture-webhook', NOAH_X_SNS_REVIEWED: '1',
  } });
  await f.connect();
  const base = fixedSpec({ trigger: { kinds: ['reply'], posts: 'all' }, condition: { keywords: [], match: 'any', from: 'anyone', hours: null } });
  for (const spec of [base, { ...base, action: 'reply+dm', writing: { ...base.writing, dmTexts: ['こんにちは。'] } }]) {
    const draft = await f.rule(spec, { approve: false });
    const response = await api.rule(await write('/api/noah/sns/rules/' + draft.id, {
      action: 'approve', revision: draft.revision, snapshotSha256: draft.snapshotSha256, confirmation: NOAH_SNS_CONFIRMATION,
    }), draft.id);
    assert.equal(response.status, 422);
    assert.equal((await f.store.rule(OWNER, draft.id)).state, 'draft');
  }
  assert.equal(fetchCalls.length, 0);
});

// 外す・止める・つなぎ直すの組み合わせ（R-eve-sns-extension-09）。つなぎ直しは、本物の同意の口（connect → callback）を通す。
const reconnect = async (api) => {
  const state = new URL((await api.connect(read('/api/noah/sns/instagram/connect'), 'instagram')).headers.get('location')).searchParams.get('state');
  const done = await api.callback(read(`/api/noah/sns/instagram/callback?code=abc&state=${encodeURIComponent(state)}`), 'instagram');
  assert.equal(done.headers.get('location'), '/noah/sns?connected=instagram');
  return (await (await api.accounts(read('/api/noah/sns/accounts'))).json()).accounts[0];
};
const replies = (fetchCalls) => fetchCalls.filter((call) => call.url.endsWith('/replies')).length;

void test('外す → つなぎ直しただけでは 0 通。本人がルールを動かすと返事が出る', async (t) => {
  const { f, api, fetchCalls } = setup(t);
  await f.connect(); const rule = await f.rule();
  await api.accounts(await write('/api/noah/sns/accounts', { action: 'disconnect', provider: 'instagram', accountId: 'acct1' }));
  const account = await reconnect(api);
  assert.deepEqual([account.status, account.sending], ['active', 'on']);
  assert.equal((await f.store.rule(OWNER, rule.id)).state, 'stopped', 'つなぎ直しても、ルールは止まったまま');
  await api.webhook(signed(webhookBody({ id: 'r1' })), 'instagram');
  assert.equal(f.events()[0].status, 'no_rule');
  assert.equal(replies(fetchCalls), 0);
  // 画面と同じ順で動かす: 下書きに戻す → 中身を確かめて動かす。
  const path = `/api/noah/sns/rules/${rule.id}`, stopped = await f.store.rule(OWNER, rule.id);
  const draft = (await (await api.rule(await write(path, { action: 'draft', revision: stopped.revision }), rule.id)).json()).rule;
  const approved = await api.rule(await write(path, { action: 'approve', revision: draft.revision, snapshotSha256: await ruleSnapshotSha256(stopped), confirmation: NOAH_SNS_CONFIRMATION }), rule.id);
  assert.equal(approved.status, 200);
  await api.webhook(signed(webhookBody({ id: 'r2' })), 'instagram');
  assert.equal(f.events().find((event) => event.event_key.endsWith('r2')).status, 'sent');
  assert.equal(replies(fetchCalls), 1);
});

void test('「全部を止める」 → 外さずにつなぎ直しても、止まったまま 0 通', async (t) => {
  const { f, api, fetchCalls } = setup(t);
  await f.connect(); await f.rule();
  await api.accounts(await write('/api/noah/sns/accounts', { action: 'stop-all' }));
  const account = await reconnect(api);
  assert.deepEqual([account.status, account.sending], ['active', 'off']);
  await api.webhook(signed(webhookBody({ id: 'k1' })), 'instagram');
  assert.equal(f.events()[0].skip_reason, 'account-off');
  assert.equal(replies(fetchCalls), 0);
});

void test('モデルが書くルール: 保存 → 動かす → 知らせ → 送信まで、押すのは「動かす」の 1 回だけ（本物のつなぎ役・偽の通信）', async (t) => {
  const { f, api, fetchCalls } = setup(t, { modelAvailable: true, generate: async () => '料金は、お店の案内をご覧ください。' });
  await f.connect();
  const spec = aiSpec({ action: 'reply', trigger: { kinds: ['comment'], posts: 'all' }, writing: { ...aiSpec().writing, ai: { ...aiSpec().writing.ai, fallbackDm: '' }, links: [] } });
  const saved = await (await api.rules(await write('/api/noah/sns/rules', { provider: 'instagram', accountId: 'acct1', spec }))).json();
  const approved = await api.rule(await write(`/api/noah/sns/rules/${saved.rule.id}`, { action: 'approve', revision: saved.rule.revision, snapshotSha256: saved.rule.snapshotSha256, confirmation: NOAH_SNS_CONFIRMATION }), saved.rule.id);
  assert.equal(approved.status, 200);
  for (const [i, id] of ['c1', 'c2', 'c3'].entries()) assert.equal((await api.webhook(signed(webhookBody({ id, from: { id: `u${i}`, username: 'guest' } })), 'instagram')).status, 200);
  assert.equal(fetchCalls.filter((call) => call.url.endsWith('/replies')).length, 3);
  assert.deepEqual(f.events().map((event) => event.status), ['sent', 'sent', 'sent']);
});

void test('記録の口: 相手の会社の上限で待っている、残りの人数を返す', async (t) => {
  const { f, api } = setup(t, { limited: true });
  await f.connect(); await f.rule();
  for (const [i, id] of ['c1', 'c2'].entries()) await api.webhook(signed(webhookBody({ id, from: { id: `u${i}`, username: 'guest' } })), 'instagram');
  const waiting = async (user) => (await (await api.events(read('/api/noah/sns/events', user))).json()).waiting;
  assert.equal(await waiting(), 2);
  assert.equal(await waiting('someone-else'), 0);
  assert.equal((await f.store.account(OWNER, 'instagram', 'acct1')).status, 'active', '上限では、アカウントを止めない');
});
