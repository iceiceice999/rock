// インスタのつなぎ役（task 231 の手順 5・8）。通信は全部偽物。本物のインスタへは 1 件も送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { instagramAdapter, parseInstagramWebhook, igTimeMs, IG_GRAPH_VERSION } from '../lib/noah-sns-instagram.ts';
import { noahSnsAdapters, noahSnsProviderViews } from '../lib/noah-sns-adapters.ts';
import { NOAH_SNS_PROVIDERS } from '../lib/noah-sns-core.ts';
import { createNoahSnsEngine } from '../lib/noah-sns-engine.ts';
import { snsFixture, fixedSpec, NOW, OWNER } from './fixtures/noah/sns.mjs';

const config = { NOAH_IG_APP_ID: '123', NOAH_IG_APP_SECRET: 'synthetic-app-secret', NOAH_IG_VERIFY_TOKEN: 'synthetic-verify' };
const sign = (body, secret = config.NOAH_IG_APP_SECRET) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
const commentValue = { id: 'c100', from: { id: 'u7', username: 'hanako' }, text: '料金は？', media: { id: 'm9', media_product_type: 'FEED' } };

void test('知らせの確かめ: 合言葉が合えば hub.challenge を返し、違えば null', () => {
  const url = (token, mode = 'subscribe', challenge = '1158201444') => new URL(`https://avoado.si/api/noah/sns/instagram/webhook?hub.mode=${mode}&hub.verify_token=${token}&hub.challenge=${challenge}`);
  assert.equal(instagramAdapter.verifyChallenge(url('synthetic-verify'), config), '1158201444');
  assert.equal(instagramAdapter.verifyChallenge(url('wrong'), config), null);
  assert.equal(instagramAdapter.verifyChallenge(url('synthetic-verify', 'unsubscribe'), config), null);
  assert.equal(instagramAdapter.verifyChallenge(url('synthetic-verify', 'subscribe', '<script>'), config), null);
  assert.equal(instagramAdapter.verifyChallenge(url('synthetic-verify'), { ...config, NOAH_IG_VERIFY_TOKEN: undefined }), null);
});

void test('署名: 生の本文の HMAC-SHA256 が合う時だけ真。ヘッダーが無い・形が違う時は偽', async () => {
  const body = JSON.stringify({ object: 'instagram', entry: [] }), raw = new TextEncoder().encode(body);
  assert.equal(await instagramAdapter.verifySignature(raw, new Headers({ 'X-Hub-Signature-256': sign(body) }), config), true);
  assert.equal(await instagramAdapter.verifySignature(raw, new Headers({ 'X-Hub-Signature-256': sign(body, 'other') }), config), false);
  assert.equal(await instagramAdapter.verifySignature(raw, new Headers({ 'X-Hub-Signature-256': sign(`${body} `) }), config), false);
  assert.equal(await instagramAdapter.verifySignature(raw, new Headers(), config), false);
  assert.equal(await instagramAdapter.verifySignature(raw, new Headers({ 'X-Hub-Signature-256': 'sha1=abc' }), config), false);
  assert.equal(await instagramAdapter.verifySignature(raw, new Headers({ 'X-Hub-Signature-256': sign(body) }), { ...config, NOAH_IG_APP_SECRET: undefined }), false);
});

void test('コメントの知らせの 2 つの形を、同じ出来事として読む。形が違う本文で例外が出ない', () => {
  const flat = parseInstagramWebhook({ object: 'instagram', entry: [{ id: 'acct1', time: 1765422000, field: 'comments', value: commentValue }] });
  const nested = parseInstagramWebhook({ object: 'instagram', entry: [{ id: 'acct1', time: 1765422000, changes: [{ field: 'comments', value: commentValue }] }] });
  assert.equal(flat.length, 1);
  assert.deepEqual(flat, nested);
  assert.deepEqual({ ...flat[0], text: undefined }, { provider: 'instagram', accountId: 'acct1', kind: 'comment', eventKey: 'instagram:comment:c100', actorId: 'u7', actorName: 'hanako', text: undefined, targetRef: 'c100', postRef: 'm9', parentRef: '', shares: [], occurredAt: 1765422000000, isSelf: false, isEcho: false });
  const reply = parseInstagramWebhook({ object: 'instagram', entry: [{ id: 'acct1', time: 1765422000, field: 'comments', value: { ...commentValue, id: 'c101', parent_id: 'c100' } }] });
  assert.equal(reply[0].parentRef, 'c100');
  for (const junk of [null, 1, 'x', [], {}, { object: 'page', entry: [] }, { object: 'instagram', entry: 'x' }, { object: 'instagram', entry: [null, 1, { id: {} }, { id: 'a', changes: [null, { field: 'comments' }, { field: 'comments', value: { id: 'x' } }] }, { id: 'a', messaging: [null, { sender: {} }, { read: { mid: 'x' } }] }] }]) {
    assert.doesNotThrow(() => parseInstagramWebhook(junk));
    assert.deepEqual(parseInstagramWebhook(junk), []);
  }
});

void test('DM の知らせ: 送った人が相手。is_echo と is_self。共有された投稿は種類・ID・説明だけで、payload.url は入らない', () => {
  const body = { object: 'instagram', entry: [{ id: 'acct1', time: 1765422000, messaging: [
    { sender: { id: 'u8' }, recipient: { id: 'acct1' }, timestamp: 1765422000123, message: { mid: 'mid-1', text: 'こんにちは', attachments: [
      { type: 'ig_post', payload: { ig_post_media_id: 'media5', title: 'ジムのメニュー', url: 'https://cdn.example/secret.jpg' } },
      { type: 'story_mention', payload: { url: 'https://cdn.example/story.jpg' } },
      { type: 'ig_reel', payload: { reel_video_id: 'reel3', title: '', url: 'https://cdn.example/r.mp4' } },
    ] } },
    { sender: { id: 'acct1' }, recipient: { id: 'u8' }, timestamp: 1765422001, message: { mid: 'mid-2', text: '自動の返事', is_echo: true } },
    { sender: { id: 'acct1' }, recipient: { id: 'acct1' }, timestamp: 1765422002, is_self: true, message: { mid: 'mid-3', text: 'メモ' } },
  ] }] };
  const [first, echo, self] = parseInstagramWebhook(body);
  assert.deepEqual([first.kind, first.eventKey, first.actorId, first.targetRef, first.occurredAt], ['dm', 'instagram:dm:mid-1', 'u8', 'u8', 1765422000123]);
  assert.deepEqual(first.shares, [{ type: 'ig_post', ref: 'media5', title: 'ジムのメニュー' }, { type: 'ig_reel', ref: 'reel3', title: '' }]);
  assert.ok(!JSON.stringify(first).includes('cdn.example'), 'payload.url は入らない');
  assert.equal(echo.isEcho, true);
  assert.equal(echo.occurredAt, 1765422001000, '10 桁は秒');
  assert.equal(self.isSelf, true);
  assert.equal(igTimeMs('2017-05-19T23:27:28+0000'), Date.UTC(2017, 4, 19, 23, 27, 28));
  assert.equal(igTimeMs('nope'), 0);
});

void test('時間の窓: コメントへの返事はいつでも、コメントした人への DM は 7 日、DM への返事は 24 時間', () => {
  const c = (age) => ({ kind: 'comment', occurredAt: NOW - age }), d = (age) => ({ kind: 'dm', occurredAt: NOW - age });
  assert.equal(instagramAdapter.canSend('reply', c(400 * 86400000), NOW).ok, true);
  assert.equal(instagramAdapter.canSend('dm', c(6 * 86400000), NOW).ok, true);
  assert.equal(instagramAdapter.canSend('dm', c(8 * 86400000), NOW).ok, false);
  assert.equal(instagramAdapter.canSend('dm', d(23 * 3600000), NOW).ok, true);
  assert.equal(instagramAdapter.canSend('dm', d(25 * 3600000), NOW).ok, false);
  assert.equal(instagramAdapter.canSend('reply', d(60000), NOW).ok, false);
});

function fakeFetch(routes) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? 'GET', body: init.body ?? null, headers: new Headers(init.headers ?? {}) });
    for (const [pattern, reply] of routes) if (pattern.test(String(url))) { const [status, body] = typeof reply === 'function' ? reply(String(url), init) : reply; return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }); }
    return new Response('{}', { status: 404 });
  };
  return { fetch, calls };
}
const account = { ownerId: OWNER, provider: 'instagram', accountId: 'acct1', username: 'shop', status: 'active', sending: 'on', selfTest: false, scopes: [], consentVersion: 'v1', tokenExpiresAt: null, lastPollAt: null, errorCode: null, createdAt: NOW, revision: 1, token: { accessToken: 'synthetic-token' } };

void test('送る: 返事は /<コメント>/replies、コメントへの DM は Private Reply、DM への返事は recipient.id', async () => {
  const { fetch, calls } = fakeFetch([[/\/replies$/u, [200, { id: 'reply-1' }]], [/\/messages$/u, [200, { recipient_id: 'u7', message_id: 'msg-1' }]]]);
  const comment = parseInstagramWebhook({ object: 'instagram', entry: [{ id: 'acct1', time: 1765422000, field: 'comments', value: commentValue }] })[0];
  assert.deepEqual(await instagramAdapter.send({ action: 'reply', account, event: comment, text: 'ありがとう' }, { fetch }), { ok: true, externalId: 'reply-1' });
  assert.deepEqual(await instagramAdapter.send({ action: 'dm', account, event: comment, text: 'DM です' }, { fetch }), { ok: true, externalId: 'msg-1' });
  const dm = { ...comment, kind: 'dm', targetRef: 'u7', eventKey: 'instagram:dm:m' };
  await instagramAdapter.send({ action: 'dm', account, event: dm, text: 'DM の返事' }, { fetch });
  assert.equal(calls[0].url, `https://graph.instagram.com/${IG_GRAPH_VERSION}/c100/replies`);
  assert.deepEqual(JSON.parse(calls[0].body), { message: 'ありがとう' });
  assert.equal(calls[1].url, `https://graph.instagram.com/${IG_GRAPH_VERSION}/acct1/messages`);
  assert.deepEqual(JSON.parse(calls[1].body), { recipient: { comment_id: 'c100' }, message: { text: 'DM です' } });
  assert.deepEqual(JSON.parse(calls[2].body), { recipient: { id: 'u7' }, message: { text: 'DM の返事' } });
  assert.ok(calls.every((c) => c.headers.get('authorization') === 'Bearer synthetic-token' && c.method === 'POST'));
  const failing = fakeFetch([[/./u, [400, { error: { code: 10, message: 'outside window' } }]]]);
  assert.deepEqual(await instagramAdapter.send({ action: 'reply', account, event: comment, text: 'x' }, { fetch: failing.fetch }), { ok: false, status: 400, code: 'ig-10' });
  assert.deepEqual(await instagramAdapter.send({ action: 'reply', account: { ...account, token: null }, event: comment, text: 'x' }, { fetch }), { ok: false, status: 401, code: 'no-token' });
});

void test('読みに行く: 投稿 5 件のコメントを知らせと同じ形の出来事にする', async () => {
  const { fetch, calls } = fakeFetch([
    [/\/acct1\/media\?/u, [200, { data: [{ id: 'm1' }, { id: 'm2' }] }]],
    [/\/m1\/comments\?/u, [200, { data: [{ id: 'c1', text: '料金は', timestamp: '2026-12-11T02:59:00+0000', from: { id: 'u1', username: 'hanako' } }, { id: 'c0', text: '古い', timestamp: '2026-12-01T00:00:00+0000', from: { id: 'u2', username: 'x' } }] }]],
    [/\/m2\/comments\?/u, [500, {}]],
  ]);
  const events = await instagramAdapter.poll(account, { fetch }, NOW - 3600000);
  assert.deepEqual(events.map((e) => [e.eventKey, e.postRef, e.actorName]), [['instagram:comment:c1', 'm1', 'hanako']]);
  assert.match(calls[0].url, /media\?fields=id,timestamp&limit=5$/u);
  assert.ok(calls.every((c) => c.method === 'GET'));
});

void test('同意: URL の形と、トークンの交換（短い → 長い → 自分の ID）。知らせの有効化の失敗は接続を壊さない', async () => {
  const url = new URL(instagramAdapter.connectUrl('state-1', config, 'https://avoado.si/api/noah/sns/instagram/callback'));
  assert.equal(url.origin + url.pathname, 'https://www.instagram.com/oauth/authorize');
  assert.deepEqual(Object.fromEntries(url.searchParams), { client_id: '123', redirect_uri: 'https://avoado.si/api/noah/sns/instagram/callback', response_type: 'code', scope: 'instagram_business_basic,instagram_business_manage_comments,instagram_business_manage_messages', state: 'state-1' });
  const { fetch, calls } = fakeFetch([
    [/api\.instagram\.com\/oauth\/access_token$/u, [200, { data: [{ access_token: 'short', user_id: '999', permissions: 'instagram_business_basic,instagram_business_manage_comments' }] }]],
    [/graph\.instagram\.com\/access_token\?/u, [200, { access_token: 'long', token_type: 'bearer', expires_in: 5183944 }]],
    [/\/me\?fields=user_id,username$/u, [200, { user_id: '1784', username: 'shop' }]],
    [/subscribed_apps/u, [400, { error: { code: 200 } }]],
  ]);
  const done = await instagramAdapter.finishConnect('code-1', config, { fetch }, 'https://avoado.si/api/noah/sns/instagram/callback');
  assert.equal(done.accountId, '1784'); assert.equal(done.username, 'shop'); assert.deepEqual(done.token, { accessToken: 'long' });
  assert.deepEqual(done.scopes, ['instagram_business_basic', 'instagram_business_manage_comments']);
  assert.ok(done.expiresAt > Date.now());
  assert.equal(calls[0].method, 'POST');
  assert.equal(new URLSearchParams(calls[0].body).get('grant_type'), 'authorization_code');
  assert.match(calls[1].url, /grant_type=ig_exchange_token/u);
  assert.equal(await instagramAdapter.afterConnect({ ...account, token: { accessToken: 'long' } }, config, { fetch }), 'subscribe-ig-200');
});

void test('鍵が無い時は「準備中」。他の 7 つの SNS は札だけ', () => {
  assert.deepEqual(instagramAdapter.ready({}), { ok: false, reason: 'setup-required' });
  assert.deepEqual(instagramAdapter.ready(config), { ok: true });
  assert.match(instagramAdapter.setupNote(config), /審査の前/u);
  assert.equal(instagramAdapter.setupNote({ ...config, NOAH_IG_REVIEWED: '1' }), null);
  const views = noahSnsProviderViews({});
  assert.deepEqual(views.map((v) => v.provider), [...NOAH_SNS_PROVIDERS]);
  assert.equal(views[0].status, 'setup');
  assert.equal(views.find((v) => v.provider === 'line').status, 'ready');
  assert.equal(views.find((v) => v.provider === 'mail').status, 'setup');
  assert.equal(views.find((v) => v.provider === 'slack').status, 'setup');
  assert.ok(views.filter((v) => ['threads', 'x', 'youtube', 'tiktok'].includes(v.provider)).every((v) => v.status === 'coming' && v.waiting));
  assert.equal(noahSnsProviderViews(config)[0].status, 'ready');
  assert.deepEqual(Object.keys(noahSnsAdapters()), ['instagram', 'slack', 'line', 'mail']);
});

void test('本体とつなげた時: payload.url を取りに行く通信が 0 回。送る通信は公式の口だけ', async (t) => {
  const f = snsFixture(t);
  const { fetch, calls } = fakeFetch([[/\/messages$/u, [200, { message_id: 'msg-9' }]], [/\/replies$/u, [200, { id: 'r-9' }]]]);
  const engine = createNoahSnsEngine({ store: f.store, adapters: { instagram: instagramAdapter }, cipher: f.cipher, fetch, now: () => NOW, log: () => {} });
  await f.connect();
  await f.rule(fixedSpec({ action: 'dm', trigger: { kinds: ['dm'], posts: 'all' }, condition: { keywords: [], match: 'any', from: 'anyone', hours: null }, writing: { mode: 'fixed', replyTexts: [], dmTexts: ['受け取りました。'], ai: null, links: [], disclose: true } }));
  const body = { object: 'instagram', entry: [{ id: 'acct1', time: 1765422000, messaging: [{ sender: { id: 'u8' }, recipient: { id: 'acct1' }, timestamp: NOW - 1000, message: { mid: 'mid-x', attachments: [{ type: 'ig_post', payload: { ig_post_media_id: 'media5', title: 't', url: 'https://cdn.example/secret.jpg' } }] } }] }] };
  await engine.receive('instagram', instagramAdapter.parseWebhook(body));
  assert.equal(calls.filter((c) => c.url.includes('cdn.example')).length, 0);
  assert.deepEqual(calls.map((c) => c.url), [`https://graph.instagram.com/${IG_GRAPH_VERSION}/acct1/messages`]);
  assert.equal(f.events()[0].dm_external_id, 'msg-9');
});
