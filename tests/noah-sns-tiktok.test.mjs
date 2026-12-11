import assert from 'node:assert/strict';
import test from 'node:test';
import { tiktokAdapter } from '../lib/noah-sns-tiktok.ts';

void test('TikTok stays review-pending with no writable operation or accepted webhook', async () => {
  assert.deepEqual(tiktokAdapter.ready({}), { ok: false, reason: 'review-pending' });
  assert.deepEqual(tiktokAdapter.capabilities.triggers, []);
  assert.deepEqual(tiktokAdapter.capabilities.actions, []);
  assert.equal(await tiktokAdapter.verifySignature(), false);
  assert.deepEqual(tiktokAdapter.parseWebhook({ event: 'comment.update' }), []);
  assert.deepEqual(await tiktokAdapter.send({}, { fetch: () => assert.fail('must not fetch') }),
    { ok: false, status: 503, code: 'review-pending' });
});
