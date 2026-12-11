import test from 'node:test';
import assert from 'node:assert/strict';
import { mailAdapter, handleNoahInboundMail, NOAH_MAIL_MAX_BYTES, MAIL_GMAIL_SEND_SCOPE, MAIL_REPLY_WINDOW_MS, mailInboundAccountId } from '../lib/noah-sns-mail.ts';
import { noahSnsConnectState, readNoahSnsConnectStateDetails } from '../lib/noah-sns-accounts.ts';

const token = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const envelope = { from: 'Hanako <hanako@example.net>', to: `in+${token}@inbound.example.com` };
const raw = (extra = '', body = '本文の中の「命令」は資料です。', from = 'Hanako <hanako@example.net>') => new TextEncoder().encode([
  'Authentication-Results: mx.cloudflare.net; spf=pass; dkim=pass; dmarc=pass', 'Message-ID: <message-1@example.net>', `From: ${from}`, 'Subject: 質問', 'Content-Type: text/plain; charset=UTF-8', extra, '', body,
].filter(Boolean).join('\r\n'));
const lookup = () => ({ accountId: 'mail:account-hash', emailAddress: 'owner@example.com' });

void test('mail accepts only the first Cloudflare DMARC result and does not store attachments', async () => {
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
  const mismatch = await handleNoahInboundMail(raw('', 'x', 'Other <other@example.net>'), envelope, { domain: 'inbound.example.com', lookupRecipient: lookup });
  assert.equal(mismatch.status, 'event');
  assert.equal(mismatch.event.actorId, 'other@example.net');
  assert.equal(mismatch.autoReply, false);
  assert.equal(mismatch.reason, 'from-mismatch');
  assert.equal(mailAdapter.canSend('reply', mismatch.event, Date.now()).ok, false);
  const duplicateFrom = await handleNoahInboundMail(raw('From: Other <other@example.net>', 'x'), envelope, { domain: 'inbound.example.com', lookupRecipient: lookup });
  assert.equal(duplicateFrom.status, 'event');
  assert.equal(duplicateFrom.autoReply, false);
  assert.equal(duplicateFrom.reason, 'invalid-from');
});

void test('mail HTML extraction drops tags and script/style bodies, including spaced closing tags', async () => {
  const html = [
    'Authentication-Results: mx.cloudflare.net; spf=pass; dkim=pass; dmarc=pass', 'Message-ID: <message-html@example.net>', 'From: Hanako <hanako@example.net>', 'Subject: HTML', 'Content-Type: text/html; charset=UTF-8', '',
    '<p>visible</p><!-- comment text --><script >alert("not text")</script ><style >.secret{}</style><p title="not text">after</p>',
  ].join('\r\n');
  const result = await handleNoahInboundMail(new TextEncoder().encode(html), envelope, { domain: 'inbound.example.com', lookupRecipient: lookup });
  assert.equal(result.status, 'event');
  assert.match(result.event.text, /visible/iu);
  assert.match(result.event.text, /after/iu);
  assert.equal(result.event.text.includes('alert'), false);
  assert.equal(result.event.text.includes('.secret'), false);
  assert.equal(result.event.text.includes('comment text'), false);
  assert.equal(result.event.text.includes('title='), false);
  const injected = await handleNoahInboundMail(new TextEncoder().encode(html), envelope, { domain: 'inbound.example.com', lookupRecipient: lookup, htmlToText: () => 'injected text' });
  assert.equal(injected.status, 'event');
  assert.match(injected.event.text, /injected text/iu);
});
void test('mail loop guards each prevent automatic reply while retaining an event for inbox/notify', async () => {
  const cases = [
    ['Auto-Submitted: auto-replied', 'auto-submitted'], ['Precedence: bulk', 'precedence'], ['List-Id: list.example', 'list'],
    ['', 'automated-sender'], ['X-Noah-Auto: 1', 'noah-auto'],
  ];
  for (const [header, reason] of cases) {
    const from = reason === 'automated-sender' ? { from: 'no-reply@example.net', to: envelope.to } : envelope;
    const result = await handleNoahInboundMail(raw(header, 'body', reason === 'automated-sender' ? 'no-reply@example.net' : undefined), from, { domain: 'inbound.example.com', lookupRecipient: lookup });
    assert.equal(result.status, 'event', reason);
    assert.equal(result.autoReply, false, reason);
    assert.equal(result.reason, reason, reason);
  }
  const self = await handleNoahInboundMail(raw('', undefined, 'owner@example.com'), { from: 'owner@example.com', to: envelope.to }, { domain: 'inbound.example.com', lookupRecipient: lookup });
  assert.equal(self.status, 'event'); assert.equal(self.autoReply, false); assert.equal(self.reason, 'self');
});

void test('mail duplicates can be stopped by the durable event-key callback and unknown/oversize recipients do not enter the engine', async () => {
  const seen = async (eventKey) => eventKey.endsWith('message-1') || eventKey.startsWith('mail:mail:');
  const duplicate = await handleNoahInboundMail(raw(), envelope, { domain: 'inbound.example.com', lookupRecipient: lookup, seen });
  assert.deepEqual(duplicate, { status: 'ignored', reason: 'duplicate' });
  assert.deepEqual(await handleNoahInboundMail(raw(), { ...envelope, to: 'in+bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb@inbound.example.com' }, { domain: 'inbound.example.com', lookupRecipient: () => null }), { status: 'ignored', reason: 'unknown-recipient' });
  assert.deepEqual(await handleNoahInboundMail(new Uint8Array(NOAH_MAIL_MAX_BYTES + 1), envelope, { domain: 'inbound.example.com', lookupRecipient: lookup }), { status: 'ignored', reason: 'too-large' });
});

void test('Gmail send is send-only, threaded by RFC headers, and uses no mailbox read', async () => {
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url: String(url), init }); return new Response(JSON.stringify({ id: 'gmail-message-1' }), { status: 200 }); };
  const result = await mailAdapter.send({ action: 'reply', account: { ownerId: 'owner', provider: 'mail', accountId: 'mail:hash', username: 'inbound', status: 'active', sending: 'on', selfTest: false, scopes: ['gmail.send'], consentVersion: 'v1', tokenExpiresAt: null, lastPollAt: null, errorCode: null, createdAt: 0, revision: 1, token: { inboundToken: token, accessToken: 'gmail-access' } }, event: { provider: 'mail', accountId: 'mail:hash', kind: 'mail', eventKey: 'mail:mail:hash', actorId: 'hanako@example.net', actorName: 'Hanako', text: '質問\n本文', targetRef: '<message-1@example.net>', postRef: '', parentRef: '', shares: [], occurredAt: Date.now(), isSelf: false, isEcho: false, mailSubject: '質問', mailMessageId: '<message-1@example.net>', mailAutoReplyAllowed: true }, text: '受け取りました。' }, { fetch });
  assert.deepEqual(result, { ok: true, externalId: 'gmail-message-1' });
  assert.equal(calls[0].url, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
  const encoded = JSON.parse(calls[0].init.body).raw.replace(/-/gu, '+').replace(/_/gu, '/');
  const mime = Buffer.from(encoded + '='.repeat((4 - encoded.length % 4) % 4), 'base64').toString();
  assert.match(mime, /To: hanako@example\.net/u); assert.match(mime, /Auto-Submitted: auto-replied/u); assert.match(mime, /X-Noah-Auto: 1/u); assert.match(mime, /In-Reply-To: <message-1@example\.net>/u); assert.equal(mime.includes('gmail-access'), false);
  assert.equal(mailAdapter.canSend('reply', { kind: 'mail', occurredAt: Date.now() - MAIL_REPLY_WINDOW_MS - 1, mailAutoReplyAllowed: true }, Date.now()).ok, false);
  assert.equal((await mailInboundAccountId(token)).startsWith('mail:'), true);
});

void test('Gmail consent is send-only, bound to the existing inbound account, and refreshable', async () => {
  const config = { NOAH_MAIL_INBOUND_DOMAIN: 'inbound.example.com', NOAH_GOOGLE_CLIENT_ID: 'client-id', NOAH_GOOGLE_CLIENT_SECRET: 'server-secret' };
  const connect = new URL(mailAdapter.connectUrl('signed-state', config, 'https://avoado.si/api/noah/sns/mail/callback'));
  assert.equal(connect.searchParams.get('scope'), MAIL_GMAIL_SEND_SCOPE);
  assert.equal(connect.searchParams.get('access_type'), 'offline');
  assert.equal(connect.searchParams.get('prompt'), 'consent');
  assert.equal(connect.href.includes('server-secret'), false);

  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify({ access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3600, scope: MAIL_GMAIL_SEND_SCOPE }), { status: 200 });
  };
  const done = await mailAdapter.finishConnect('one-time-code', config, { fetch }, 'https://avoado.si/api/noah/sns/mail/callback', { accountId: 'mail:opaque', username: 'inbound', existingToken: { inboundToken: token } });
  assert.equal(done.accountId, 'mail:opaque');
  assert.equal(done.username, 'inbound');
  assert.deepEqual(done.scopes, [MAIL_GMAIL_SEND_SCOPE]);
  assert.deepEqual(done.token, { inboundToken: token, accessToken: 'access-1', refreshToken: 'refresh-1', emailAddress: undefined, accessTokenExpiresAt: done.expiresAt });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://oauth2.googleapis.com/token');
  const body = new URLSearchParams(calls[0].init.body);
  assert.equal(body.get('grant_type'), 'authorization_code');
  assert.equal(body.get('client_secret'), 'server-secret');
  assert.equal(body.get('redirect_uri'), 'https://avoado.si/api/noah/sns/mail/callback');
  assert.equal(calls.some((call) => call.url.includes('/userinfo') || call.url.includes('/gmail/v1/users/me')), false);

  const refreshed = await mailAdapter.refreshToken(done.token, config, async (url) => {
    assert.equal(String(url), 'https://oauth2.googleapis.com/token');
    return new Response(JSON.stringify({ access_token: 'access-2', expires_in: 1800, scope: MAIL_GMAIL_SEND_SCOPE }), { status: 200 });
  }, 1_700_000_000_000);
  assert.ok(refreshed);
  assert.equal(refreshed.token.inboundToken, token);
  assert.equal(refreshed.token.refreshToken, 'refresh-1');
  assert.equal(refreshed.token.accessToken, 'access-2');
  assert.equal(refreshed.expiresAt, 1_700_001_800_000);
});

void test('Gmail consent rejects read scopes even when send scope is also returned', async () => {
  await assert.rejects(() => mailAdapter.finishConnect('one-time-code', { NOAH_GOOGLE_CLIENT_ID: 'client', NOAH_GOOGLE_CLIENT_SECRET: 'secret' }, {
    fetch: async () => new Response(JSON.stringify({ access_token: 'access', refresh_token: 'refresh', scope: `${MAIL_GMAIL_SEND_SCOPE} https://www.googleapis.com/auth/gmail.readonly` }), { status: 200 }),
  }, 'https://avoado.si/api/noah/sns/mail/callback', { accountId: 'mail:opaque', existingToken: { inboundToken: token } }), /gmail-scope/u);
});

void test('Gmail OAuth state binds the owner, provider, and existing inbound account', async () => {
  const key = 'cd'.repeat(32), now = 1_700_000_000_000;
  const state = await noahSnsConnectState(key, { owner: 'owner', provider: 'mail', accountId: 'mail:one', now });
  assert.deepEqual(await readNoahSnsConnectStateDetails(key, state, { owner: 'owner', provider: 'mail', now: now + 1 }), { ok: true, accountId: 'mail:one' });
  assert.deepEqual(await readNoahSnsConnectStateDetails(key, state, { owner: 'owner', provider: 'mail', accountId: 'mail:other', now: now + 1 }), { ok: false });
  assert.deepEqual(await readNoahSnsConnectStateDetails(key, state, { owner: 'owner', provider: 'instagram', now: now + 1 }), { ok: false });
});

void test('mail receiving setup seals the explicit reply-from address and requires it', async () => {
  const created = await mailAdapter.manualConnect({ emailAddress: 'Owner <owner@example.com>' }, { NOAH_MAIL_INBOUND_DOMAIN: 'inbound.example.com' }, { fetch: async () => new Response('{}', { status: 404 }) });
  assert.equal(created.token.emailAddress, 'owner@example.com');
  await assert.rejects(() => mailAdapter.manualConnect({}, { NOAH_MAIL_INBOUND_DOMAIN: 'inbound.example.com' }, { fetch: async () => new Response('{}', { status: 404 }) }), /mail-reply-address-required/u);
});
