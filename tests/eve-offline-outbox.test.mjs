// 通信が無い間の送る箱（R-eve-local-llm-05 の受入 5）。送り先は全部、偽の相手。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNoahCloudOffline } from '../components/noah-cloud-offline.ts';
import {
  createEveOfflineOutbox, deviceEveOutboxStore, emptyEveOutboxBook, eveOfflineStep, eveOutboxKey, memoryEveOutboxStore,
  EVE_OFFLINE_OUTBOX_KEY, EVE_OFFLINE_OUTBOX_LIMITS as LIMITS,
} from '../lib/eve-offline-outbox.ts';

const START = 1_800_000_000_000, MINUTE = 60_000, HOUR = 60 * MINUTE;
const item = (target, extra = {}) => ({ ownerScope: 'owner-a', step: 'apply', destination: 'market-a', target, ref: `draft/${target}`, sha256: 'a'.repeat(64), expiresAt: START + 24 * HOUR, ...extra });
const storage = () => { const map = new Map(); return { map, getItem: key => map.get(key) ?? null, setItem: (key, value) => { map.set(key, value); } }; };
/** Web Locks の偽物: 1 つずつ順番に通す。 */
const lockManager = () => { let tail = Promise.resolve(); return { request: (_name, run) => { const mine = tail.then(run); tail = mine.catch(() => {}); return mine; } }; };

/** 偽の売り場と端末。delivered は、売り場に届いた物（番号の順）。 */
function world(options = {}) {
  const w = { online: false, at: START, delivered: [], gated: [], gate: 'allow', send: null, book: emptyEveOutboxBook() };
  w.deps = {
    store: options.store ?? memoryEveOutboxStore(w.book), online: () => w.online, now: () => w.at,
    gate: async entry => { w.gated.push(entry.target); if (w.gate instanceof Error) throw w.gate; return typeof w.gate === 'function' ? w.gate(entry) : w.gate; },
    send: async (entry, signal) => { if (w.send) { const result = await w.send(entry, signal); if (result) return result; } w.delivered.push(entry.target); return 'sent'; },
    ...(options.check ? { check: options.check } : {}),
  };
  w.box = createEveOfflineOutbox(w.deps);
  w.states = async () => Object.fromEntries((await w.box.list('owner-a')).map(entry => [entry.target, entry.state]));
  return w;
}

void test('thinking, making and checking stay on the device; only sending steps go to the box', async () => {
  for (const step of ['think', 'make', 'check']) assert.equal(eveOfflineStep(step), 'device');
  for (const step of ['apply', 'deliver', 'notify', 'something-new']) assert.equal(eveOfflineStep(step), 'send');
  await assert.rejects(world().box.add(item('1', { step: 'think' })));
});

void test('acceptance 5: saved sends go out once each, in order, after reconnecting; expired ones never do', async () => {
  const w = world();
  for (const target of ['3', '1', 'late', '2']) await w.box.add(item(target, target === 'late' ? { expiresAt: START + HOUR } : {}));
  assert.equal((await w.box.flush('owner-a')).offline, true);
  assert.deepEqual([w.delivered, w.gated], [[], []]);
  assert.equal(await w.box.waiting('owner-a'), 4);
  w.at += HOUR; w.online = true;
  await w.box.flush('owner-a'); await w.box.flush('owner-a');
  assert.deepEqual(w.delivered, ['3', '1', '2']);
  assert.deepEqual(await w.states(), { 3: 'sent', 1: 'sent', late: 'expired', 2: 'sent' });
  assert.equal(await w.box.waiting('owner-a'), 0);
});

void test('the same item is kept once, even after it was sent, and its content cannot be swapped', async () => {
  const w = world(); w.online = true;
  assert.equal(await w.box.add(item('1')), 'added');
  assert.deepEqual(await w.box.add(item('1')), { result: 'same', state: 'waiting' });
  assert.equal(await w.box.add(item('1', { sha256: 'b'.repeat(64) })), 'conflict');
  assert.equal(await w.box.add(item('1', { step: 'deliver' })), 'added', 'delivering is a different send from applying');
  await w.box.flush('owner-a');
  assert.deepEqual(await w.box.add(item('1')), { result: 'same', state: 'sent' });
  await w.box.flush('owner-a');
  assert.deepEqual(w.delivered, ['1', '1']);
});

void test('two tabs flushing at the same moment send each item once', async () => {
  const shared = storage(), locks = lockManager();
  const store = () => deviceEveOutboxStore({ storage: () => shared, locks: () => locks });
  const a = world({ store: store() }), b = world({ store: store() });
  b.delivered = a.delivered; a.online = b.online = true;
  a.send = b.send = () => new Promise(resolve => setTimeout(resolve, 2));
  for (const target of ['1', '2', '3']) await a.box.add(item(target));
  await Promise.all([a.box.flush('owner-a'), b.box.flush('owner-a'), a.box.flush('owner-a')]);
  await b.box.flush('owner-a');
  assert.deepEqual(a.delivered, ['1', '2', '3']);
});

/** 売り場に届いた後、結果を書く前に端末が落ちた形を作る（送り手が戻らない）。 */
async function crashed(check) {
  const shared = storage(), locks = lockManager(), store = deviceEveOutboxStore({ storage: () => shared, locks: () => locks });
  const before = world({ store }); before.online = true;
  await before.box.add(item('1')); await before.box.add(item('2', { expiresAt: START + 48 * HOUR }));
  let reached; const sending = new Promise(resolve => { reached = resolve; });
  let settle; before.send = entry => { before.delivered.push(entry.target); reached(); return new Promise(resolve => { settle = resolve; }); };
  const lostRun = before.box.flush('owner-a'); await sending;
  const after = world({ store, check }); after.online = true; after.delivered = before.delivered;
  return { before, after, end: async () => { before.online = false; settle('sent'); await lostRun; } };
}

void test('a crash after the send left does not send again; without an answer it holds the ones behind until its own deadline', async () => {
  const { after, end } = await crashed();
  assert.equal((await after.box.flush('owner-a')).busy, true, 'the other place may still be sending');
  after.at += LIMITS.leaseMs;
  const report = await after.box.flush('owner-a');
  assert.deepEqual(report.unknown, [eveOutboxKey(item('1'))]);
  after.at += HOUR; await after.box.flush('owner-a');
  assert.deepEqual(after.delivered, ['1'], 'item 2 does not overtake the doubtful one');
  after.at = START + 24 * HOUR; await after.box.flush('owner-a');
  assert.deepEqual(after.delivered, ['1', '2'], 'past its deadline item 1 can never be sent, so item 2 may go');
  assert.deepEqual(await after.states(), { 1: 'unknown', 2: 'sent' });
  await end();
});

void test('after a crash the destination is asked: arrived is closed, absent is sent first, no answer holds the ones behind', async () => {
  const arrived = await crashed(async () => 'sent'); arrived.after.at += LIMITS.leaseMs;
  await arrived.after.box.flush('owner-a');
  assert.deepEqual([arrived.after.delivered, await arrived.after.states()], [['1', '2'], { 1: 'sent', 2: 'sent' }]);
  await arrived.end();

  let answer = () => { throw Error('no connection'); };
  const absent = await crashed(async () => answer()); absent.after.at += LIMITS.leaseMs;
  absent.after.delivered.length = 0; // 実は届いていなかった
  await absent.after.box.flush('owner-a');
  assert.deepEqual(absent.after.delivered, [], 'nothing overtakes the doubtful one');
  answer = () => 'unknown';
  await absent.after.box.flush('owner-a');
  assert.deepEqual(absent.after.delivered, [], 'an unclear answer holds them too');
  answer = () => 'absent';
  await absent.after.box.flush('owner-a');
  assert.deepEqual(absent.after.delivered, [], 'waits before sending again');
  absent.after.at += MINUTE; await absent.after.box.flush('owner-a');
  assert.deepEqual(absent.after.delivered, ['1', '2']);
  await absent.end();
});

void test('a send that throws is unknown and ends the round, so a dropped line does not make every item unknown', async () => {
  const w = world(); w.online = true;
  await w.box.add(item('1')); await w.box.add(item('2', { destination: 'market-b' }));
  w.send = () => { throw new TypeError('Failed to fetch'); };
  await w.box.flush('owner-a');
  assert.deepEqual(await w.states(), { 1: 'unknown', 2: 'waiting' });
});

/** 「送っている」と書いた直後に、端末が ms だけ眠る保存先。 */
function sleepy(ms) {
  const w = world(), inner = w.deps.store; let slept = false;
  w.box = createEveOfflineOutbox({ ...w.deps, store: { async update(edit) {
    const result = await inner.update(edit);
    if (!slept && w.book.items.some(entry => entry.state === 'sending')) { slept = true; w.at += ms; }
    return result;
  } } });
  w.online = true; return w;
}

void test('sleeping right after the send was recorded: a passed deadline is never sent', async () => {
  const w = sleepy(48 * HOUR);
  await w.box.add(item('1'));
  const report = await w.box.flush('owner-a');
  assert.deepEqual([w.delivered, await w.states(), report.expired], [[], { 1: 'expired' }, [eveOutboxKey(item('1'))]]);
});

void test('sleeping past the lease: the gate is asked again and the item is sent once', async () => {
  const w = sleepy(LIMITS.leaseMs);
  await w.box.add(item('1'));
  await w.box.flush('owner-a');
  assert.deepEqual([w.gated, w.delivered, await w.states()], [['1', '1'], ['1'], { 1: 'sent' }]);
});

void test('sleeping past the lease does not take back an item another place has already judged', async () => {
  const w = world(), inner = w.deps.store; let slept = false;
  const box = createEveOfflineOutbox({ ...w.deps, store: { async update(edit) {
    const result = await inner.update(edit);
    if (!slept && w.book.items.some(entry => entry.state === 'sending')) { slept = true; w.at += LIMITS.leaseMs; await w.box.flush('owner-a'); }
    return result;
  } } });
  w.online = true; await box.add(item('1')); await box.flush('owner-a');
  assert.deepEqual([w.delivered, await w.states()], [[], { 1: 'unknown' }]);
});

void test('a sent item with a deadline beyond the keeping time is remembered until that deadline', async () => {
  const w = world(), DAY = 24 * HOUR, far = item('1', { expiresAt: START + 200 * DAY }); w.online = true;
  await w.box.add(far); await w.box.flush('owner-a');
  w.at = START + 199 * DAY;
  assert.deepEqual(await w.box.add(far), { result: 'same', state: 'sent' });
  w.at = START + 200 * DAY;
  assert.equal(await w.box.add(far), 'expired');
  assert.deepEqual(w.delivered, ['1']);
});

void test('adding a denied or expired item again tells the caller it will not be sent', async () => {
  const w = world(); w.online = true; w.gate = 'deny';
  await w.box.add(item('denied')); await w.box.flush('owner-a');
  assert.deepEqual(await w.box.add(item('denied')), { result: 'same', state: 'failed' });
  await w.box.add(item('late')); w.at += 24 * HOUR; await w.box.flush('owner-a');
  assert.deepEqual(await w.box.add(item('late')), { result: 'same', state: 'expired' });
});

void test('answers of absent use up the same retries as failures, then stop the destination', async () => {
  const w = world({ check: async () => 'absent' }); w.online = true;
  let tries = 0; w.send = () => { tries++; throw new TypeError('Failed to fetch'); };
  await w.box.add(item('1'));
  for (let n = 0; n < 20; n++) await w.box.flush('owner-a');
  assert.equal(tries, 1, 'no time has passed');
  const stopped = [];
  for (let n = 0; n < 200; n++) { w.at += MINUTE; stopped.push(...(await w.box.flush('owner-a')).stopped); }
  assert.equal(tries, 4); assert.deepEqual(stopped, ['market-a']);
});

void test('a temporary failure waits 1, 5 and 30 minutes, holds only its own destination, then stops it until resumed', async () => {
  const w = world(); w.online = true;
  await w.box.add(item('1')); await w.box.add(item('2')); await w.box.add(item('other', { destination: 'market-b' }));
  let tries = 0; w.send = entry => { if (entry.target === '1') { tries++; return 'retry'; } };
  await w.box.flush('owner-a');
  assert.deepEqual(w.delivered, ['other'], 'item 2 does not overtake item 1');
  for (const [wait, expected] of [[MINUTE, 2], [5 * MINUTE, 3], [30 * MINUTE, 4]]) {
    w.at += wait - 1; await w.box.flush('owner-a'); assert.equal(tries, expected - 1);
    w.at += 1; const report = await w.box.flush('owner-a'); assert.equal(tries, expected);
    assert.deepEqual(report.stopped, expected === 4 ? ['market-a'] : []);
  }
  w.at += HOUR; await w.box.flush('owner-a'); assert.equal(tries, 4);
  w.send = null; await w.box.resume('owner-a', 'market-a'); await w.box.flush('owner-a');
  assert.deepEqual(w.delivered, ['other', '1', '2']);
});

void test('losing the connection mid-way keeps the rest in order and does not use up retries', async () => {
  const w = world(); w.online = true;
  for (const target of ['1', '2', '3']) await w.box.add(item(target));
  w.send = entry => (entry.target === '2' ? 'offline' : undefined);
  for (let n = 0; n < 6; n++) await w.box.flush('owner-a');
  assert.deepEqual(w.delivered, ['1']);
  w.send = null; await w.box.flush('owner-a');
  assert.deepEqual(w.delivered, ['1', '2', '3']);
});

void test('the gate is asked right before every send: denied is closed, no answer waits, and time spent asking counts', async () => {
  const w = world(); w.online = true;
  await w.box.add(item('1')); await w.box.add(item('2', { expiresAt: START + 2 * HOUR }));
  w.gate = new Error('gate is down'); await w.box.flush('owner-a');
  assert.deepEqual([w.delivered, await w.states()], [[], { 1: 'waiting', 2: 'waiting' }]);
  w.gate = entry => { if (entry.target === '1') return 'deny'; w.at = START + 2 * HOUR; return 'allow'; };
  await w.box.flush('owner-a');
  assert.deepEqual([w.delivered, await w.states()], [[], { 1: 'failed', 2: 'expired' }]);
});

void test('the box is bounded and refuses instead of dropping; another owner is neither counted nor sent', async () => {
  const w = world(); w.online = true;
  for (let n = 0; n < LIMITS.waiting; n++) assert.equal(await w.box.add(item(`n${n}`)), 'added');
  assert.equal(await w.box.add(item('over')), 'full');
  assert.equal(await w.box.add(item('theirs', { ownerScope: 'owner-b' })), 'added');
  await w.box.flush('owner-a');
  assert.equal(w.delivered.length, LIMITS.waiting);
  assert.equal(w.delivered.includes('theirs'), false);
  assert.equal(await w.box.waiting('owner-b'), 1);
  assert.equal(await w.box.add(item('over')), 'added');
});

void test('device storage fails closed: broken records, no locks and a full disk never send or claim to have saved', async () => {
  const shared = storage(), locks = lockManager();
  const w = world({ store: deviceEveOutboxStore({ storage: () => shared, locks: () => locks }) }); w.online = true;
  await w.box.add(item('1'));
  const good = shared.map.get(EVE_OFFLINE_OUTBOX_KEY), write = shared.setItem;
  shared.setItem = () => { throw Error('QuotaExceededError'); };
  await assert.rejects(w.box.add(item('2'))); await assert.rejects(w.box.flush('owner-a'));
  shared.setItem = write; shared.map.set(EVE_OFFLINE_OUTBOX_KEY, '{broken');
  await assert.rejects(w.box.flush('owner-a'));
  assert.deepEqual(w.delivered, []);
  shared.map.set(EVE_OFFLINE_OUTBOX_KEY, good); await w.box.flush('owner-a');
  assert.deepEqual(w.delivered, ['1']);
  await assert.rejects(world({ store: deviceEveOutboxStore({ storage: () => shared, locks: () => undefined }) }).box.add(item('3')));
});

void test('the number on the screen adds this owner’s waiting requests and saved sends, without expired ones', async () => {
  const shared = storage(), locks = lockManager();
  const w = world({ store: deviceEveOutboxStore({ storage: () => shared, locks: () => locks }) });
  const book = createNoahCloudOffline({ storage: () => shared, now: () => w.at, online: () => false, locks: () => undefined, listen: () => () => {} });
  assert.equal(book.stored('owner-a'), 0);
  await w.box.add(item('1')); await w.box.add(item('2', { expiresAt: START + HOUR })); await w.box.add(item('3', { ownerScope: 'owner-b' }));
  book.put({ jobId: 'job-1', ownerScope: 'owner-a', projectId: 'p', connectionId: 'c', prompt: '依頼', confirm: false, queuedAt: START, attempts: 0, nextAt: 0, state: 'waiting', uncertain: false });
  assert.equal(book.stored('owner-a'), 3);
  w.at += HOUR; assert.equal(book.stored('owner-a'), 2);
  shared.map.set(EVE_OFFLINE_OUTBOX_KEY, '{broken'); assert.equal(book.stored('owner-a'), 1);
});

void test('W-eve-local-llm-4: a send without an answer is looked up, not sent again; only a clear absent sends it, with the same key', async () => {
  let answer = 'unknown';
  const asked = [], sends = [];
  const w = world({ check: async entry => { asked.push(entry.key); return answer; } }); w.online = true;
  const lost = entry => { sends.push(entry.key); throw new TypeError('no reply'); };
  await w.box.add(item('1')); await w.box.add(item('2'));
  const first = eveOutboxKey(item('1'));
  w.send = lost; await w.box.flush('owner-a');
  assert.deepEqual([sends, asked], [[first], []]);

  // はっきりしない答えと、決まりに無い答えの間は、何回つながっても送らない。
  w.send = entry => { sends.push(entry.key); };
  for (const unclear of ['unknown', undefined, 'retry']) { answer = unclear; w.at += HOUR; await w.box.flush('owner-a'); }
  assert.deepEqual([sends, asked, w.delivered], [[first], [first, first, first], []]);
  assert.deepEqual(await w.states(), { 1: 'unknown', 2: 'waiting' });

  answer = 'absent'; await w.box.flush('owner-a');
  w.at += MINUTE; await w.box.flush('owner-a');
  assert.deepEqual([sends, w.delivered], [[first, first, eveOutboxKey(item('2'))], ['1', '2']]);
  await w.box.flush('owner-a');
  assert.equal(asked.length, 4, 'a settled item is not looked up again');
});

void test('W-eve-local-llm-4: found at the destination closes it without another send; with no way to look up it is never sent again', async () => {
  for (const [check, state] of [[async () => 'sent', 'sent'], [undefined, 'unknown']]) {
    const w = world({ check }); w.online = true;
    let sends = 0; w.send = () => { sends++; throw new TypeError('no reply'); };
    await w.box.add(item('1'));
    for (let n = 0; n < 30; n++) { await w.box.flush('owner-a'); w.at += HOUR; }
    assert.deepEqual([sends, await w.states()], [1, { 1: state }]);
  }
});
