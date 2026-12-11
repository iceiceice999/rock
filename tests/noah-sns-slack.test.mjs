import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { slackAdapter, parseSlackWebhook, slackChallenge, slackWebhookAccountId, SLACK_MAX_CLOCK_SKEW_MS } from '../lib/noah-sns-slack.ts';
import { validateNoahSnsRule, matchNoahSnsRule } from '../lib/noah-sns-core.ts';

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
  assert.deepEqual({ provider: event.provider, accountId: event.accountId, kind: event.kind, eventKey: event.eventKey, targetRef: event.targetRef, actorId: event.actorId }, { provider: 'slack', accountId: 'T1:UBOT', kind: 'dm', eventKey: 'slack:dm:Ev-1', targetRef: 'D1:1700000000.000001', actorId: 'U2' });
  assert.equal(parseSlackWebhook({ ...JSON.parse(body), event: { ...JSON.parse(body).event, user: 'UBOT' } }).length, 0);
  assert.equal(parseSlackWebhook({ ...JSON.parse(body), event: { ...JSON.parse(body).event, bot_id: 'B1' } }).length, 0);
  assert.equal(parseSlackWebhook({ ...JSON.parse(body), event: { ...JSON.parse(body).event, subtype: 'message_changed' } }).length, 0);
  assert.deepEqual(parseSlackWebhook(JSON.parse(body)).map((item) => item.eventKey), parseSlackWebhook(JSON.parse(body)).map((item) => item.eventKey), 'Slack retries keep event_id as the idempotency key');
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
