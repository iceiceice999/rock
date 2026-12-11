import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { lineAdapter, parseLineWebhook, lineWebhookAccountId, LINE_REPLY_WINDOW_MS } from '../lib/noah-sns-line.ts';

const secret = 'synthetic-line-channel-secret';
const access = 'synthetic-line-channel-token';
const payload = { destination: 'Ubot', events: [{ type: 'message', webhookEventId: 'line-event-1', replyToken: 'reply-secret', timestamp: Date.now(), source: { userId: 'Uperson' }, message: { id: 'm1', type: 'text', text: '営業時間は？' } }] };
const raw = JSON.stringify(payload);
const account = { ownerId: 'owner', provider: 'line', accountId: 'Ubot', username: '公式', status: 'active', sending: 'on', selfTest: false, scopes: [], consentVersion: 'v1', tokenExpiresAt: null, lastPollAt: null, errorCode: null, createdAt: 0, revision: 1, token: { channelSecret: secret, channelAccessToken: access } };
const signed = (value) => new Headers({ 'x-line-signature': createHmac('sha256', value).update(raw).digest('base64') });

void test('LINE destination selects the account and raw body signature is required', async () => {
  assert.equal(lineWebhookAccountId(new TextEncoder().encode(raw)), 'Ubot');
  assert.equal(await lineAdapter.verifySignature(new TextEncoder().encode(raw), signed(secret), {}, account), true);
  assert.equal(await lineAdapter.verifySignature(new TextEncoder().encode(raw), signed('other-secret'), {}, account), false);
  assert.equal(await lineAdapter.verifySignature(new TextEncoder().encode(raw), new Headers(), {}, account), false);
  assert.equal(await lineAdapter.verifySignature(new TextEncoder().encode(raw), signed(secret), {}, { ...account, token: { channelSecret: 'wrong', channelAccessToken: access } }), false);
});
void test('LINE message keeps reply token only on the sealed event and never uses push', () => {
  const [event] = parseLineWebhook(payload);
  assert.deepEqual({ accountId: event.accountId, kind: event.kind, eventKey: event.eventKey, actorId: event.actorId, targetRef: event.targetRef }, { accountId: 'Ubot', kind: 'dm', eventKey: 'line:dm:line-event-1', actorId: 'Uperson', targetRef: 'Uperson' });
  assert.equal(event.replyToken, 'reply-secret');
  assert.equal(lineAdapter.canSend('dm', event, event.occurredAt + LINE_REPLY_WINDOW_MS - 1).ok, true);
  assert.equal(lineAdapter.canSend('dm', event, event.occurredAt + LINE_REPLY_WINDOW_MS + 1).ok, false);
});

void test('LINE sends a one-use reply and has zero push calls', async () => {
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url: String(url), init }); return new Response(null, { status: 200 }); };
  const event = parseLineWebhook(payload)[0];
  assert.deepEqual(await lineAdapter.send({ action: 'dm', account, event, text: '受け取りました。' }, { fetch }), { ok: true, externalId: 'line-reply:line:dm:line-event-1' });
  assert.deepEqual(calls.map((item) => item.url), ['https://api.line.me/v2/bot/message/reply']);
  assert.equal(calls.some((item) => item.url.endsWith('/message/push')), false);
  assert.deepEqual(JSON.parse(calls[0].init.body), { replyToken: 'reply-secret', messages: [{ type: 'text', text: '受け取りました。' }] });
  assert.equal(JSON.stringify(calls).includes(access), true);
});
