import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from './schedule.mjs';

const ctx = (now, runId = 'test') => ({ now, runId });

test('08 creates safely, does not send, and handles mock adapter outcomes', async () => {
  const state = {};
  let out = await run('08', { action: 'create', id: 'p1', target: 'mock', publishAt: '2027-01-02T01:00:00Z', body: 'hello' }, state, ctx('2027-01-01T00:00:00Z'));
  assert.equal(out.status, 'done');
  assert.equal(state.eight.items[0].state, 'scheduled');
  out = await run('08', { action: 'tick', adapterResult: '429' }, state, ctx('2027-01-02T02:00:00Z'));
  assert.equal(out.status, 'pending');
  out = await run('08', { action: 'tick', adapterResult: 'unknown' }, state, ctx('2027-01-02T02:01:00Z'));
  assert.equal(out.status, 'partial');
  assert.equal(state.notifications.length, 0, '08 never emits a local notification for simulated X');
});

test('08 rejects duplicate schedules and cancellation prevents a late tick', async () => {
  const state = {};
  const input = { action: 'create', id: 'p1', target: 'mock', publishAt: '2027-01-02T01:00:00Z', body: 'hello' };
  await run('08', input, state, ctx('2027-01-01T00:00:00Z'));
  assert.equal((await run('08', { ...input, id: 'p2' }, state, ctx('2027-01-01T00:00:00Z'))).status, 'blocked');
  await run('08', { action: 'cancel', id: 'p1' }, state, ctx('2027-01-01T00:01:00Z'));
  await run('08', { action: 'tick', adapterResult: 'success' }, state, ctx('2027-01-02T02:00:00Z'));
  assert.equal(state.eight.items[0].state, 'canceled');
});

test('10 requires consent and deduplicates synthetic events', async () => {
  const state = {};
  assert.equal((await run('10', { action: 'event', eventId: 'e1', kind: 'no_signal', recipientId: 'a' }, state, ctx('2027-01-01T00:00:00Z'))).status, 'blocked');
  await run('10', { action: 'consent', recipientId: 'a', label: '本人' }, state, ctx('2027-01-01T00:00:00Z'));
  let out = await run('10', { action: 'event', eventId: 'e1', kind: 'no_signal', recipientId: 'a' }, state, ctx('2027-01-01T00:01:00Z'));
  assert.equal(out.status, 'done');
  assert.equal(out.notifications.length, 0, 'first missing heartbeat is observation only');
  out = await run('10', { action: 'event', eventId: 'e1b', kind: 'no_signal', recipientId: 'a' }, state, ctx('2027-01-01T00:01:30Z'));
  assert.equal(out.notifications.length, 0, 'second missing heartbeat is observation only');
  out = await run('10', { action: 'event', eventId: 'e1c', kind: 'no_signal', recipientId: 'a' }, state, ctx('2027-01-01T00:01:45Z'));
  assert.equal(out.notifications.length, 1, 'third consecutive missing heartbeat raises one warning');
  assert.match(out.notifications[0].body, /通信なし/);
  out = await run('10', { action: 'event', eventId: 'e1', kind: 'no_signal', recipientId: 'a' }, state, ctx('2027-01-01T00:02:00Z'));
  assert.equal(out.duplicate, true);
  assert.equal(state.notifications.length, 1);
  out = await run('10', { action: 'event', eventId: 'e1d', kind: 'no_signal', recipientId: 'a' }, state, ctx('2027-01-01T00:02:30Z'));
  assert.equal(out.notifications.length, 0, 'continued silence does not duplicate the warning');
  await run('10', { action: 'event', eventId: 'good-1', kind: 'motion', recipientId: 'a' }, state, ctx('2027-01-01T00:02:45Z'));
  assert.equal(state.ten.streaks.default.count, 0, 'good signal resets the silence streak');
  await run('10', { action: 'revoke', recipientId: 'a' }, state, ctx('2027-01-01T00:03:00Z'));
  assert.equal((await run('10', { action: 'event', eventId: 'e2', kind: 'motion', recipientId: 'a' }, state, ctx('2027-01-01T00:04:00Z'))).status, 'blocked');
});

test('08 holds unknown responses until explicit mock reconciliation', async () => {
  const state = {};
  await run('08', { action: 'create', id: 'p1', target: 'mock', publishAt: '2027-01-02T01:00:00Z', body: 'hello' }, state, ctx('2027-01-01T00:00:00Z'));
  let out = await run('08', { action: 'tick', adapterResult: 'unknown', target: 'mock' }, state, ctx('2027-01-02T02:00:00Z'));
  assert.equal(out.status, 'partial');
  assert.equal(state.eight.items[0].state, 'unknown');
  out = await run('08', { action: 'tick', adapterResult: 'success', target: 'mock' }, state, ctx('2027-01-02T02:01:00Z'));
  assert.equal(out.status, 'partial', 'success cannot silently resolve an unknown response');
  assert.equal(state.eight.items[0].state, 'unknown');
  assert.equal((await run('08', { action: 'reconcile', id: 'p1', mockId: 'wrong', adapterResult: 'success' }, state, ctx('2027-01-02T02:02:00Z'))).status, 'blocked');
  const mockId = state.eight.items[0].mockId;
  out = await run('08', { action: 'reconcile', id: 'p1', mockId, adapterResult: 'success' }, state, ctx('2027-01-02T02:03:00Z'));
  assert.equal(out.status, 'done');
  assert.equal(state.eight.items[0].state, 'sent');
});

test('08 waits for Retry-After, requires reauthentication, and rejects wrong target', async () => {
  const state = {};
  await run('08', { action: 'create', id: 'p1', target: 'mock', publishAt: '2027-01-02T01:00:00Z', body: 'hello' }, state, ctx('2027-01-01T00:00:00Z'));
  let out = await run('08', { action: 'tick', target: 'other', adapterResult: 'success' }, state, ctx('2027-01-02T02:00:00Z'));
  assert.equal(out.status, 'blocked');
  assert.equal(state.eight.items[0].state, 'scheduled');
  out = await run('08', { action: 'tick', target: 'mock', adapterResult: '429', retryAfter: '2027-01-02T03:00:00Z' }, state, ctx('2027-01-02T02:00:00Z'));
  assert.equal(out.status, 'pending');
  out = await run('08', { action: 'tick', target: 'mock', adapterResult: 'success' }, state, ctx('2027-01-02T02:30:00Z'));
  assert.equal(state.eight.items[0].state, 'retry_wait');
  out = await run('08', { action: 'tick', target: 'mock', adapterResult: 'expired' }, state, ctx('2027-01-02T03:00:00Z'));
  assert.equal(out.status, 'partial');
  assert.equal(state.eight.items[0].state, 'reauth_required');
  assert.equal((await run('08', { action: 'reauth', id: 'p1', target: 'other', authId: 'a' }, state, ctx('2027-01-02T03:01:00Z'))).status, 'blocked');
  assert.equal((await run('08', { action: 'reauth', id: 'p1', target: 'mock', authId: 'a' }, state, ctx('2027-01-02T03:02:00Z'))).status, 'done');
});

test('08 edits create an immutable future version and cancel refuses past items', async () => {
  const state = {};
  await run('08', { action: 'create', id: 'p1', target: 'mock', publishAt: '2027-01-02T01:00:00Z', body: 'old' }, state, ctx('2027-01-01T00:00:00Z'));
  const out = await run('08', { action: 'edit', id: 'p1', body: 'new', publishAt: '2027-01-03T01:00:00Z' }, state, ctx('2027-01-01T01:00:00Z'));
  assert.equal(out.status, 'done');
  assert.equal(state.eight.items[0].state, 'superseded');
  assert.equal(state.eight.items[1].version, 2);
  assert.equal((await run('08', { action: 'edit', id: 'p1', body: 'again' }, state, ctx('2027-01-01T01:01:00Z'))).status, 'blocked');
  assert.equal((await run('08', { action: 'cancel', id: state.eight.items[1].id }, state, ctx('2027-01-04T00:00:00Z'))).reason, 'not_future');
});

test('11 schedules Friday 09:00 JST for two weeks and never duplicates a tick', async () => {
  const state = {};
  let out = await run('11', { action: 'create', id: 'r1', text: '今週の資料を整理する' }, state, ctx('2027-01-01T00:00:00Z'));
  assert.equal(out.status, 'done');
  assert.equal(state.eleven.items[0].nextAt, '2027-01-01T00:00:00.000Z');
  out = await run('11', { action: 'tick' }, state, ctx('2027-01-01T00:00:00Z'));
  assert.equal(out.notifications.length, 1);
  assert.equal((await run('11', { action: 'tick' }, state, ctx('2027-01-01T00:00:30Z'))).notifications.length, 0);
  out = await run('11', { action: 'tick' }, state, ctx('2027-01-08T00:00:00Z'));
  assert.equal(out.notifications.length, 1);
  assert.equal(state.eleven.items[0].state, 'active');
});

test('11 edit, pause, resume, cancel and delete are persistent state transitions', async () => {
  const state = {};
  await run('11', { action: 'create', id: 'r1', text: 'old' }, state, ctx('2027-01-01T00:00:00Z'));
  await run('11', { action: 'edit', id: 'r1', text: 'new', hour: 10 }, state, ctx('2027-01-01T00:01:00Z'));
  assert.equal(state.eleven.items[0].text, 'new');
  await run('11', { action: 'pause', id: 'r1' }, state, ctx('2027-01-01T00:02:00Z'));
  assert.equal((await run('11', { action: 'tick' }, state, ctx('2027-01-08T00:00:00Z'))).notifications.length, 0);
  await run('11', { action: 'resume', id: 'r1' }, state, ctx('2027-01-01T00:03:00Z'));
  await run('11', { action: 'cancel', id: 'r1' }, state, ctx('2027-01-01T00:04:00Z'));
  await run('11', { action: 'delete', id: 'r1' }, state, ctx('2027-01-01T00:05:00Z'));
  assert.equal((await run('11', { action: 'tick' }, state, ctx('2027-01-08T00:00:00Z'))).notifications.length, 0);
  assert.equal(state.eleven.items[0].state, 'deleted');
});

test('11 pause for two weeks resumes automatically without replaying missed weeks', async () => {
  const state = {};
  await run('11', { action: 'create', id: 'r1', text: 'weekly' }, state, ctx('2027-01-01T00:00:00Z'));
  await run('11', { action: 'pause', id: 'r1', weeks: 2 }, state, ctx('2027-01-01T00:00:00Z'));
  assert.equal(state.eleven.items[0].state, 'paused');
  assert.equal((await run('11', { action: 'tick' }, state, ctx('2027-01-08T00:00:00Z'))).notifications.length, 0);
  let out = await run('11', { action: 'tick' }, state, ctx('2027-01-15T00:00:00Z'));
  assert.equal(out.notifications.length, 1, 'resume date is a new occurrence, not replay of Jan 1 or Jan 8');
  assert.equal(state.eleven.items[0].state, 'active');
  assert.equal((await run('11', { action: 'tick' }, state, ctx('2027-01-15T00:00:30Z'))).notifications.length, 0);
});
