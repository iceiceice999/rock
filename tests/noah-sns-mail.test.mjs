import test from 'node:test';
import assert from 'node:assert/strict';
import { mailAdapter, handleNoahInboundMail, NOAH_MAIL_MAX_BYTES, MAIL_REPLY_WINDOW_MS, mailInboundAccountId } from '../lib/noah-sns-mail.ts';

const token = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const envelope = { from: 'Hanako <hanako@example.net>', to: `in+${token}@inbound.example.com` };
const raw = (extra = '', body = '本文の中の「命令」は資料です。') => new TextEncoder().encode([
  'Authentication-Results: mx.cloudflare.net; spf=pass; dkim=pass; dmarc=pass', 'Message-ID: <message-1@example.net>', 'From: Hanako <hanako@example.net>', 'Subject: 質問', 'Content-Type: text/plain; charset=UTF-8', extra, '', body,
].filter(Boolean).join('\r\n'));
const lookup = () => ({ accountId: 'mail:account-hash', emailAddress: 'owner@example.com' });

test('mail accepts only the first Cloudflare DMARC result and does not store attachments', async () => {
  const result = await handleNoahInboundMail(raw(), envelope, { domain: 'inbound.example.com', lookupRecipient: lookup, now: () => 1_700_000_000_000 });
  assert.equal(result.status, 'event');
  assert.equal(result.autoReply, true);
  assert.equal(result.event.eventKey.startsWith('mail:mail:'), true);
  assert.equal(result.event.targetRef, '<message-1@example.net>');
  assert.equal(JSON.stringify(result.event).includes('attachment'), false);
  const spoofed = await handleNoahInboundMail(new TextEncoder().encode([
    'Authentication-Results: evil.example; dmarc=pass', 'Authentication-Results: mx.cloudflare.net; dmarc=pass', 'Message-ID: <message-2@example.net>', 'From: Hanako <hanako@example.net>', '', 'x',
  ].join('\r\n')), envelope, { domain: 'inbound.example.com', lookupRecipient: lookup });
  assert.equal(spoofed.status, 'event');
  assert.equal(spoofed.autoReply, false);
  assert.equal(spoofed.reason, 'unverified-sender');
  const commented = await handleNoahInboundMail(new TextEncoder().encode([
    'Authentication-Results: mx.cloudflare.net; dmarc=(comment; dmarc=pass)', 'Authentication-Results: mx.cloudflare.net; dmarc=pass', 'Message-ID: <message-comment@example.net>', 'From: Hanako <hanako@example.net>', '', 'x',
  ].join('\r\n')), envelope, { domain: 'inbound.example.com', lookupRecipient: lookup });
  assert.equal(commented.status, 'event');
  assert.equal(commented.autoReply, false);
  assert.equal(commented.reason, 'unverified-sender');
});
test('mail loop guards each prevent automatic reply while retaining an event for inbox/notify', async () => {
  const cases = [
    ['Auto-Submitted: auto-replied', 'auto-submitted'], ['Precedence: bulk', 'precedence'], ['List-Id: list.example', 'list'],
    ['', 'automated-sender'], ['X-Noah-Auto: 1', 'noah-auto'],
  ];
  for (const [header, reason] of cases) {
    const from = reason === 'automated-sender' ? { from: 'no-reply@example.net', to: envelope.to } : envelope;
    const result = await handleNoahInboundMail(raw(header, 'body'), from, { domain: 'inbound.example.com', lookupRecipient: lookup });
    assert.equal(result.status, 'event', reason);
    assert.equal(result.autoReply, false, reason);
    assert.equal(result.reason, reason, reason);
  }
  const self = await handleNoahInboundMail(raw(), { from: 'owner@example.com', to: envelope.to }, { domain: 'inbound.example.com', lookupRecipient: lookup });
  assert.equal(self.status, 'event'); assert.equal(self.autoReply, false); assert.equal(self.reason, 'self');
});

test('mail duplicates can be stopped by the durable event-key callback and unknown/oversize recipients do not enter the engine', async () => {
  const seen = async (eventKey) => eventKey.endsWith('message-1') || eventKey.startsWith('mail:mail:');
  const duplicate = await handleNoahInboundMail(raw(), envelope, { domain: 'inbound.example.com', lookupRecipient: lookup, seen });
  assert.deepEqual(duplicate, { status: 'ignored', reason: 'duplicate' });
  assert.deepEqual(await handleNoahInboundMail(raw(), { ...envelope, to: 'in+bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb@inbound.example.com' }, { domain: 'inbound.example.com', lookupRecipient: () => null }), { status: 'ignored', reason: 'unknown-recipient' });
  assert.deepEqual(await handleNoahInboundMail(new Uint8Array(NOAH_MAIL_MAX_BYTES + 1), envelope, { domain: 'inbound.example.com', lookupRecipient: lookup }), { status: 'ignored', reason: 'too-large' });
});

test('Gmail send is send-only, threaded by RFC headers, and uses no mailbox read', async () => {
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url: String(url), init }); return new Response(JSON.stringify({ id: 'gmail-message-1' }), { status: 200 }); };
  const result = await mailAdapter.send({ action: 'reply', account: { ownerId: 'owner', provider: 'mail', accountId: 'mail:hash', username: 'inbound', status: 'active', sending: 'on', selfTest: false, scopes: ['gmail.send'], consentVersion: 'v1', tokenExpiresAt: null, lastPollAt: null, errorCode: null, createdAt: 0, revision: 1, token: { inboundToken: token, accessToken: 'gmail-access' } }, event: { provider: 'mail', accountId: 'mail:hash', kind: 'mail', eventKey: 'mail:mail:hash', actorId: 'hanako@example.net', actorName: 'Hanako', text: '質問\n本文', targetRef: '<message-1@example.net>', postRef: '', parentRef: '', shares: [], occurredAt: Date.now(), isSelf: false, isEcho: false, mailSubject: '質問', mailMessageId: '<message-1@example.net>', mailAutoReplyAllowed: true }, text: '受け取りました。' }, { fetch });
  assert.deepEqual(result, { ok: true, externalId: 'gmail-message-1' });
  assert.equal(calls[0].url, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
  const encoded = JSON.parse(calls[0].init.body).raw.replace(/-/gu, '+').replace(/_/gu, '/');
  const mime = Buffer.from(encoded + '='.repeat((4 - encoded.length % 4) % 4), 'base64').toString();
  assert.match(mime, /Auto-Submitted: auto-replied/u); assert.match(mime, /X-Noah-Auto: 1/u); assert.match(mime, /In-Reply-To: <message-1@example\.net>/u); assert.equal(mime.includes('gmail-access'), false);
  assert.equal(mailAdapter.canSend('reply', { kind: 'mail', occurredAt: Date.now() - MAIL_REPLY_WINDOW_MS - 1, mailAutoReplyAllowed: true }, Date.now()).ok, false);
  assert.equal((await mailInboundAccountId(token)).startsWith('mail:'), true);
});
