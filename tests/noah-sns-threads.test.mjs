import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { parseThreadsWebhook, threadsAdapter, threadsTextLength } from '../lib/noah-sns-threads.ts';

const config = { NOAH_THREADS_APP_ID: 'fixture-app', NOAH_THREADS_APP_SECRET: 'fixture-signing', NOAH_THREADS_VERIFY_TOKEN: 'fixture-verify', NOAH_THREADS_REVIEWED: '1' };
const timestamp = '2026-12-12T01:00:00+0900';
const webhook = {
  target_id: '9988',
  values: { field: 'replies', value: { id: '42', username: 'another_user', text: 'message', timestamp,
    replied_to: { id: '2345' }, root_post: { id: '1234', owner_id: '77', username: 'owner' } } },
};
const event = parseThreadsWebhook(webhook)[0];
const account = { accountId: '77', username: 'owner', token: { accessToken: 'fixture-access' } };

void test('Threads checks the raw-body Meta signature and maps replies by root owner', async () => {
  const body = new TextEncoder().encode(JSON.stringify(webhook));
  const digest = createHmac('sha256', config.NOAH_THREADS_APP_SECRET).update(body).digest('hex');
  assert.equal(await threadsAdapter.verifySignature(body, new Headers({ 'X-Hub-Signature-256': `sha256=${digest}` }), config), true);
  assert.equal(await threadsAdapter.verifySignature(body, new Headers({ 'X-Hub-Signature-256': 'sha256=invalid' }), config), false);
  assert.equal(event.accountId, '77');
  assert.equal(event.kind, 'reply');
  assert.equal(event.targetRef, '42');
  assert.equal(event.postRef, '1234');
  assert.deepEqual(parseThreadsWebhook({ ...webhook, target_id: '' }), []);
});

void test('Threads uses app-scoped recipient identifiers for mentions and counts emoji bytes', () => {
  assert.equal(parseThreadsWebhook({ target_id: '77', values: { field: 'mentions', value: { id: '42', username: 'other', text: 'hello', timestamp } } })[0].accountId, '77');
  assert.equal(threadsTextLength('漢😀'), 5);
  assert.equal(threadsTextLength('漢'.repeat(500)), 500);
  assert.deepEqual(threadsAdapter.ready({ ...config, NOAH_THREADS_REVIEWED: undefined }), { ok: false, reason: 'review-pending' });
});

void test('Threads does not repeat publishing when creation succeeds and publication fails', async () => {
  const calls = [];
  const send = (text) => threadsAdapter.send({ action: 'reply', account, event, text }, {
    async fetch(url, init) {
      calls.push({ url, body: Object.fromEntries(init.body) });
      return calls.length === 1 ? Response.json({ id: '123' }) : Response.json({}, { status: 503 });
    },
  });
  assert.deepEqual(await send('漢'.repeat(501)), { ok: false, status: 422, code: 'unsupported' });
  assert.equal(calls.length, 0);
  assert.deepEqual(await send('漢'.repeat(500)), { ok: false, status: 503, code: 'threads-publish' });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.reply_to_id, event.targetRef);
  assert.deepEqual(calls[1].body, { creation_id: '123' });
});
