import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { slackAdapter, parseSlackWebhook, slackChallenge, slackWebhookAccountId, SLACK_MAX_CLOCK_SKEW_MS } from '../lib/noah-sns-slack.ts';
import { validateNoahSnsRule, matchNoahSnsRule } from '../lib/noah-sns-core.ts';
import { createNoahSnsEngine } from '../lib/noah-sns-engine.ts';
import { noahSnsTokenAad } from '../lib/noah-sns-accounts.ts';
import { snsFixture, fixedSpec, OWNER } from './fixtures/noah/sns.mjs';

const config = { NOAH_SLACK_CLIENT_ID: 'client', NOAH_SLACK_CLIENT_SECRET: 'secret', NOAH_SLACK_SIGNING_SECRET: 'signing' };
const body = JSON.stringify({ type: 'event_callback', event_id: 'Ev-1', team_id: 'T1', authorizations: [{ user_id: 'UBOT' }], event: { type: 'message', channel: 'D1', channel_type: 'im', user: 'U2', ts: '1700000000.000001', text: '戻る日は？' } });
const signed = (raw, timestamp = Math.floor(Date.now() / 1000), secret = config.NOAH_SLACK_SIGNING_SECRET) => new Headers({ 'x-slack-request-timestamp': String(timestamp), 'x-slack-signature': `v0=${createHmac('sha256', secret).update(`v0:${timestamp}:${raw}`).digest('hex')}` });

void test('Slack raw HMAC, timestamp window, and url_verification', async () => {
  const raw = new TextEncoder().encode(body);
  assert.equal(await slackAdapter.verifySignature(raw, signed(body), config), true);
  assert.equal(await slackAdapter.verifySignature(raw, signed(body, Math.floor((Date.now() - SLACK_MAX_CLOCK_SKEW_MS - 1) / 1000)), config), false);
  assert.equal(await slackAdapter.verifySignature(raw, new Headers({ ...Object.fromEntries(signed(body)), 'x-slack-signature': 'v0=bad' }), config), false);
  assert.equal(slackChallenge({ type: 'url_verification', challenge: 'safe_challenge' }), 'safe_challenge');
  assert.equal(slackChallenge({ type: 'url_verification', challenge: '<script>' }), null);
});
void test('Slack events use the same thread target and drop self, bot, and subtype messages', () => {
  const [event] = parseSlackWebhook(JSON.parse(body));
  assert.deepEqual({ provider: event.provider, accountId: event.accountId, kind: event.kind, eventKey: event.eventKey, targetRef: event.targetRef, actorId: event.actorId }, { provider: 'slack', accountId: 'T1:UBOT', kind: 'dm', eventKey: 'slack:post:T1:UBOT:D1:1700000000.000001', targetRef: 'D1:1700000000.000001', actorId: 'U2' });
  assert.equal(parseSlackWebhook({ ...JSON.parse(body), event: { ...JSON.parse(body).event, user: 'UBOT' } }).length, 0);
  assert.equal(parseSlackWebhook({ ...JSON.parse(body), event: { ...JSON.parse(body).event, bot_id: 'B1' } }).length, 0);
  assert.equal(parseSlackWebhook({ ...JSON.parse(body), event: { ...JSON.parse(body).event, subtype: 'message_changed' } }).length, 0);
  assert.deepEqual(parseSlackWebhook(JSON.parse(body)).map((item) => item.eventKey), parseSlackWebhook(JSON.parse(body)).map((item) => item.eventKey), 'Slack retries keep the same idempotency key');
  const installer = { accountId: 'T1:UBOT', token: { accessToken: 'bot-token', botUserId: 'UBOT', installerUserId: 'UINSTALLER' } };
  assert.equal(parseSlackWebhook({ ...JSON.parse(body), event: { ...JSON.parse(body).event, user: 'UINSTALLER' } }, installer).length, 0);
  assert.equal(slackWebhookAccountId(new TextEncoder().encode(body)), 'T1:UBOT');
});

void test('Slack send uses chat.postMessage with thread_ts and no broadcast', async () => {
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url: String(url), init }); return new Response(JSON.stringify({ ok: true, ts: '1700000000.000002' }), { status: 200 }); };
  const event = parseSlackWebhook(JSON.parse(body))[0];
  const account = { ownerId: 'owner', provider: 'slack', accountId: 'T1:UBOT', username: 'workspace', status: 'active', sending: 'on', selfTest: false, scopes: [], consentVersion: 'v1', tokenExpiresAt: null, lastPollAt: null, errorCode: null, createdAt: 0, revision: 1, token: { accessToken: 'synthetic' } };
  assert.deepEqual(await slackAdapter.send({ action: 'dm', account, event, text: '自動の返事です' }, { fetch }), { ok: true, externalId: '1700000000.000002' });
  assert.equal(calls[0].url, 'https://slack.com/api/chat.postMessage');
  assert.deepEqual(JSON.parse(calls[0].init.body), { channel: 'D1', text: '自動の返事です', thread_ts: '1700000000.000001', reply_broadcast: false });
  assert.equal(new Headers(calls[0].init.headers).get('authorization'), 'Bearer synthetic');
  assert.equal(slackAdapter.ready({}).ok, false);
});

void test('Slack OAuth keeps installer and bot identities separate, parses comma scopes, and preserves signed thread target', async () => {
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url: String(url), init }); return new Response(JSON.stringify({ ok: true, access_token: 'xoxb-bot', bot_user_id: 'UBOT', scope: 'chat:write,app_mentions:read channels:history', team: { id: 'T1', name: 'workspace' }, authed_user: { id: 'UINSTALLER' } }), { status: 200 }); };
  const connected = await slackAdapter.finishConnect('one-time-code', config, { fetch }, 'https://avoado.si/api/noah/sns/slack/callback');
  assert.equal(connected.accountId, 'T1:UBOT');
  assert.deepEqual(connected.scopes, ['chat:write', 'app_mentions:read', 'channels:history']);
  assert.deepEqual(connected.token, { accessToken: 'xoxb-bot', teamId: 'T1', botUserId: 'UBOT', installerUserId: 'UINSTALLER' });
  const threadBody = JSON.stringify({ type: 'event_callback', event_id: 'Ev-thread', team_id: 'T1', authorizations: [{ user_id: 'UBOT' }], event: { type: 'message', channel: 'C123', channel_type: 'channel', user: 'UOTHER', ts: '1700000001.000001', thread_ts: '1700000000.000001', text: '資料です' } });
  const raw = new TextEncoder().encode(threadBody);
  assert.equal(await slackAdapter.verifySignature(raw, signed(threadBody), config), true);
  const [event] = parseSlackWebhook(JSON.parse(threadBody), { accountId: connected.accountId, token: connected.token, ownerId: 'owner', provider: 'slack', username: 'workspace', status: 'active', sending: 'on', selfTest: false, scopes: connected.scopes, consentVersion: 'v1', tokenExpiresAt: null, lastPollAt: null, errorCode: null, createdAt: 0, revision: 1 });
  assert.deepEqual({ accountId: event.accountId, actorId: event.actorId, targetRef: event.targetRef, parentRef: event.parentRef }, { accountId: 'T1:UBOT', actorId: 'UOTHER', targetRef: 'C123:1700000000.000001', parentRef: '1700000000.000001' });
  assert.equal(parseSlackWebhook(JSON.parse(threadBody), { accountId: connected.accountId, token: { ...connected.token, botUserId: 'UOTHER' }, ownerId: 'owner', provider: 'slack', username: 'workspace', status: 'active', sending: 'on', selfTest: false, scopes: connected.scopes, consentVersion: 'v1', tokenExpiresAt: null, lastPollAt: null, errorCode: null, createdAt: 0, revision: 1 }).length, 0);
  assert.equal(calls[0].url, 'https://slack.com/api/oauth.v2.access');
});

void test('Slack message rules require an explicit channel set and match only that set', () => {
  const base = { name: '選んだチャンネルだけ', trigger: { kinds: ['message'], posts: 'all' }, condition: { keywords: [], match: 'any', from: 'anyone', hours: null }, action: 'dm', writing: { mode: 'fixed', replyTexts: [], dmTexts: ['受け取りました。'], ai: null, links: [], disclose: true }, limits: { daily: 5, perActorHours: 1 }, expiresInDays: 30 };
  assert.equal(validateNoahSnsRule(base, slackAdapter).ok, false);
  const selected = validateNoahSnsRule({ ...base, trigger: { kinds: ['message'], posts: ['C123'] } }, slackAdapter);
  assert.equal(selected.ok, true);
  const [event] = parseSlackWebhook({ ...JSON.parse(body), event: { ...JSON.parse(body).event, channel: 'C123', channel_type: 'channel' } });
  assert.equal(matchNoahSnsRule(selected.spec, { ...event, postRef: 'C123' }, Date.now()), true);
  assert.equal(matchNoahSnsRule(selected.spec, { ...event, postRef: 'C999' }, Date.now()), false);
});

// @ された 1 つの文は、app_mention と message の 2 つの知らせ（別の event_id）で届く。どの順でも返事は 1 通で、当たるルールも同じ。
const POST_TS = `${Math.floor(Date.now() / 1000)}.000001`;
const delivery = (type, eventId, over = {}) => ({ type: 'event_callback', event_id: eventId, team_id: 'T1', authorizations: [{ user_id: 'UBOT' }],
  event: { type, channel: 'C123', ...(type === 'message' ? { channel_type: 'channel' } : {}), user: 'U2', ts: POST_TS, text: '<@UBOT> 料金を教えて', ...over } });
const slackRule = (name, kinds, posts, text) => fixedSpec({ name, action: 'dm', trigger: { kinds, posts }, writing: { mode: 'fixed', replyTexts: [], dmTexts: [text], ai: null, links: [], disclose: true } });
const MENTION_RULE = slackRule('@ のルール', ['mention'], 'all', '@ への返事です。');
const CHANNEL_RULE = slackRule('チャンネルのルール', ['message'], ['C123'], 'チャンネルの返事です。');
async function slackEngine(t, specs) {
  const f = snsFixture(t, { provider: 'slack', now: Date.now() }), sent = [];
  const fetch = async (_url, init) => { sent.push(JSON.parse(init.body)); return Response.json({ ok: true, ts: '1700000000.000009' }); };
  const engine = createNoahSnsEngine({ store: f.store, adapters: { slack: slackAdapter }, cipher: f.cipher, fetch, now: f.time, log: () => {} });
  const token = { accessToken: 'synthetic', teamId: 'T1', botUserId: 'UBOT', installerUserId: 'UINSTALLER' };
  await f.connect({ accountId: 'T1:UBOT', tokenCipher: await f.cipher.seal(OWNER, noahSnsTokenAad('slack', 'T1:UBOT'), token) });
  const rules = [];
  for (const spec of specs) {
    assert.equal(validateNoahSnsRule(spec, slackAdapter).ok, true);
    rules.push(await f.rule(spec, { accountId: 'T1:UBOT' }));
  }
  return { f, rules, sent, deliver: (body) => engine.receive('slack', parseSlackWebhook(body)) };
}
const DELIVERIES = {
  'app_mention → message': [delivery('app_mention', 'Ev-a'), delivery('message', 'Ev-b')],
  'message → app_mention': [delivery('message', 'Ev-b'), delivery('app_mention', 'Ev-a')],
  '同じ event_id の送り直し': [delivery('app_mention', 'Ev-a'), delivery('app_mention', 'Ev-a')],
};
for (const [order, [first, second]] of Object.entries(DELIVERIES)) {
  void test(`Slack の @ 1 つに返事 1 通、当たるルールは同じ: ${order}`, async (t) => {
    // 両方のルール（作った順の両方）・@ だけ・チャンネルだけ。いつも、先に作った合うルールが 1 回だけ返す。
    for (const specs of [[MENTION_RULE, CHANNEL_RULE], [CHANNEL_RULE, MENTION_RULE], [MENTION_RULE], [CHANNEL_RULE]]) {
      const { f, rules, sent, deliver } = await slackEngine(t, specs);
      assert.equal((await deliver(first)).received, 1);
      assert.deepEqual(await deliver(second), { received: 0, duplicates: 1, ignored: 0 });
      assert.equal(sent.length, 1);
      assert.ok(sent[0].text.includes(specs[0].writing.dmTexts[0]), sent[0].text);
      assert.deepEqual(f.events().map((event) => [event.status, event.rule_id]), [['sent', rules[0].id]]);
    }
  });
}

void test('Slack の別の文は別の出来事。@ の無い投稿と、ほかの人への @ は、@ のルールに当たらない', async (t) => {
  const { f, rules, sent, deliver } = await slackEngine(t, [MENTION_RULE, CHANNEL_RULE]);
  const [mentionRule, channelRule] = rules;
  await deliver(delivery('message', 'Ev-1', { text: '料金を教えて', user: 'U3', ts: POST_TS.replace('000001', '000002') }));
  await deliver(delivery('message', 'Ev-2', { text: '<@UBOTTOM> 料金を教えて', user: 'U4', ts: POST_TS.replace('000001', '000003') }));
  await deliver(delivery('message', 'Ev-3', { user: 'U5', ts: POST_TS.replace('000001', '000004') }));
  // 選んでいないチャンネルでは、@ だけに返す。
  await deliver(delivery('message', 'Ev-4', { text: '料金を教えて', channel: 'C999', user: 'U6' }));
  await deliver(delivery('message', 'Ev-5', { channel: 'C999', user: 'U7', ts: POST_TS.replace('000001', '000005') }));
  const byActor = Object.fromEntries(f.events().map((event) => [event.actor_id, event.rule_id]));
  assert.deepEqual(byActor, { U3: channelRule.id, U4: channelRule.id, U5: mentionRule.id, U6: null, U7: mentionRule.id });
  assert.equal(sent.length, 4);
  // DM の中の @ は DM のまま。
  assert.equal(parseSlackWebhook(delivery('message', 'Ev-6', { channel: 'D1', channel_type: 'im' }))[0].kind, 'dm');
});
