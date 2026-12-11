import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import test from 'node:test';
import { parseXActivity, verifyXActivitySignature, xActivityChallenge, xAdapter, xConnectUrl, xFinishConnect, xPostLength, xRequestsStop } from '../lib/noah-sns-x.ts';

const config = { NOAH_X_SNS_CLIENT_ID: 'fixture-client', NOAH_X_SNS_CLIENT_SECRET: 'fixture-signing', NOAH_X_SNS_LEGACY_SIGNING_SECRET: 'fixture-v1' };
const sign = (raw, secret = config.NOAH_X_SNS_CLIENT_SECRET) => `sha256=${createHmac('sha256', secret).update(raw).digest('base64')}`;
const sha = (value) => createHash('sha256').update(value).digest('base64url');
const oauth2 = 'X-Twitter-Webhooks-Signature-OAuth2';

void test('X checks the signed CRC request and rejects failed OAuth2 even if legacy passes', async () => {
  const crc = 'a'.repeat(48);
  const nonce = 'fixture-nonce';
  const query = `crc_token=${crc}&nonce=${nonce}`;
  const url = `https://example.test/webhook?${query}`;
  const response = await xActivityChallenge(new Request(url, { headers: { [oauth2]: sign(query) } }), config);
  assert.deepEqual(await response.json(), { response_token: sign(crc) });
  assert.equal(await xActivityChallenge(new Request(url), config), null);
  assert.equal(await xActivityChallenge(new Request(`${url}&nonce=twice`, { headers: { [oauth2]: sign(query) } }), config), null);
  const raw = new TextEncoder().encode('fixture-event');
  assert.equal(await verifyXActivitySignature(raw, new Headers({ [oauth2]: 'invalid', 'X-Twitter-Webhooks-Signature': sign(raw, config.NOAH_X_SNS_LEGACY_SIGNING_SECRET) }), config), false);
});

void test('X reply and DM events require the intended recipient and exclude encrypted events', () => {
  const common = { filter: { user_id: '10' } };
  const payload = { author_id: '20', id: '30', created_at: '2026-12-12T01:00:00Z', in_reply_to_tweet_id: '40', in_reply_to_user_id: '10', text: 'fixture' };
  const dm = { type: 'message_create', id: '50', created_timestamp: '1784928224372', message_create: { sender_id: '20', target: { recipient_id: '10' }, message_data: { text: 'STOP' } } };
  const out = parseXActivity({ data: [
    { ...common, event_type: 'post.reply.create', payload },
    { ...common, event_type: 'post.reply.create', payload: { ...payload, in_reply_to_user_id: '15' } },
    { ...common, event_type: 'dm.received', payload: { direct_message_events: [dm] } },
    { ...common, event_type: 'chat.received', payload: { sender_id: '20', conversation_id: 'fixture' } },
  ] });
  assert.deepEqual(out.map(event => [event.kind, event.targetRef, event.postRef]), [['reply', '30', '40'], ['dm', '20', '']]);
  assert.equal(xRequestsStop(out[1].text), true);
  assert.equal(xRequestsStop('stop by next week'), false);
  assert.equal(xPostLength('漢'.repeat(140)), 280);
  assert.equal(xPostLength('漢'.repeat(140) + 'a'), 281);
  assert.equal(xPostLength('👩‍💻 https://example.test/path'), 26);
  assert.equal(xAdapter.capabilities.pricing, 'metered');
});

void test('X gives a direct reply and its explicit mention the same deduplication key', () => {
  const filter = { user_id: '10' };
  const payload = { author_id: '20', id: '30', created_at: '2026-12-12T01:00:00Z',
    in_reply_to_tweet_id: '40', in_reply_to_user_id: '10', text: 'fixture', entities: { mentions: [{ id: '10' }] } };
  const [reply, mention] = parseXActivity({ data: [
    { filter, payload, event_type: 'post.reply.create' }, { filter, payload, event_type: 'post.mention.create' },
  ] });
  assert.equal(reply.eventKey, mention.eventKey);
  assert.equal(mention.kind, 'reply');
});

void test('X OAuth uses an S256 verifier that belongs to the signed state', async () => {
  const redirect = 'https://example.test/api/noah/sns/x/callback';
  const first = new URL(await xConnectUrl('fixture-state-one', config, redirect));
  const second = new URL(await xConnectUrl('fixture-state-two', config, redirect));
  assert.equal(first.searchParams.get('code_challenge_method'), 'S256');
  assert.notEqual(first.searchParams.get('code_challenge'), second.searchParams.get('code_challenge'));
  let exchange;
  const connected = await xFinishConnect('fixture-code', 'fixture-state-one', config, async (url, init) => {
    if (url.endsWith('/token')) {
      exchange = init.body.get('code_verifier');
      return Response.json({ access_token: 'fixture-access', refresh_token: 'fixture-refresh',
        expires_in: 3600, scope: first.searchParams.get('scope') });
    }
    return Response.json({ data: { id: '77', username: 'owner' } });
  }, redirect);
  assert.equal(sha(exchange), first.searchParams.get('code_challenge'));
  assert.equal(connected.accountId, '77');
});
