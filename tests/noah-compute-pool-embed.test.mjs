import assert from 'node:assert/strict';
import test from 'node:test';
import { createPoolEmbed } from '../lib/noah-compute-pool-embed.ts';

void test('unsupported Android version cannot start or enroll', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected request'); });
  const updates = [];
  const embed = createPoolEmbed(state => updates.push(state.phase), '?app=android&v=0.0.9');
  await embed.refresh();
  await embed.start({ kind: 'android' });
  assert.equal(embed.state().phase, 'updateRequired');
  assert.deepEqual(updates, ['updateRequired']);
  assert.equal(fetch.mock.callCount(), 0);
});

void test('Android embed waits for sign-in and does not enroll a signed-out device', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }));
  const embed = createPoolEmbed(() => {}, '?app=android&v=0.4.0');
  await embed.refresh();
  assert.equal(embed.state().phase, 'signedOut');
  await embed.start({ kind: 'android' });
  embed.stop();
  assert.equal(embed.state().phase, 'signedOut');
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments[1].method ?? 'GET'), ['GET', 'GET']);
});
