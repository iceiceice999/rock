import assert from 'node:assert/strict';
import test from 'node:test';
import { OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import {
  createEveTelegramDeviceClient,
  EVE_TELEGRAM_DEVICE_ENDPOINT,
  readEveTelegramDeviceResponse,
} from '../lib/eve-telegram-device-client.ts';

const scope = 'owner-scope-device-test';
const version = 'link-v1';
const messages = [
  { role: 'assistant', content: '前の相談' },
  { role: 'user', content: 'この端末で答えて' },
];

function response(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function clock() {
  const timers = [];
  const setTimeout = fn => { timers.push(fn); return timers.length; };
  const clearTimeout = () => {};
  return {
    timers,
    setTimeout,
    clearTimeout,
  };
}

async function settle() {
  for (let i = 0; i < 8; i++) {
    await Promise.resolve();
    await new Promise(resolve => setImmediate(resolve));
  }
}

void test('claims one owner-scoped job, sends only the reply body, and finishes once', async () => {
  const calls = [], time = clock();
  const client = createEveTelegramDeviceClient({
    ownerScope: scope,
    version,
    setTimeout: time.setTimeout,
    clearTimeout: time.clearTimeout,
    fetch: async (url, init) => {
      calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
      return init.body.includes('"claim"')
        ? response({ job: { ticket: 'ticket-1', messages } })
        : response({ ok: true });
    },
    talk: async (received, options) => {
      assert.deepEqual(received, messages);
      assert.equal(options.signal.aborted, false);
      return { reply: '端末内の返答', plan: { mustNotBeSent: true } };
    },
  });
  await settle();
  client.stop();
  assert.match(calls[0].body.receipt, /^[a-f0-9-]{36}$/u);
  assert.deepEqual(calls, [
    { url: EVE_TELEGRAM_DEVICE_ENDPOINT, headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: { action: 'claim', version, receipt: calls[0].body.receipt } },
    { url: EVE_TELEGRAM_DEVICE_ENDPOINT, headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: { action: 'finish', version, ticket: 'ticket-1', reply: '端末内の返答' } },
  ]);
  assert.equal(time.timers.length, 1);
});

void test('does not overlap claims with an in-flight local generation', async () => {
  const calls = [], time = clock();
  let resolveTalk;
  const client = createEveTelegramDeviceClient({
    ownerScope: scope,
    version,
    setTimeout: time.setTimeout,
    clearTimeout: time.clearTimeout,
    fetch: async (_url, init) => {
      calls.push(JSON.parse(init.body));
      return response({ job: { ticket: 'ticket-serial', messages } });
    },
    talk: async () => new Promise(resolve => { resolveTalk = resolve; }),
  });
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(time.timers.length, 0);
  resolveTalk({ reply: '完了' });
  await settle();
  client.stop();
  assert.equal(calls.filter(call => call.action === 'claim').length, 1);
  assert.equal(calls.filter(call => call.action === 'finish').length, 1);
});

void test('reports a generation failure and never sends a reply', async () => {
  const calls = [], time = clock(), errors = [];
  const client = createEveTelegramDeviceClient({
    ownerScope: scope,
    version,
    setTimeout: time.setTimeout,
    clearTimeout: time.clearTimeout,
    onError: () => errors.push(true),
    fetch: async (_url, init) => {
      const body = JSON.parse(init.body);
      calls.push(body);
      return response(body.action === 'claim' ? { job: { ticket: 'ticket-fail', messages } } : { ok: true });
    },
    talk: async () => { throw Error('local model failed'); },
  });
  await settle();
  client.stop();
  assert.deepEqual(calls.map(call => call.action), ['claim', 'fail']);
  assert.deepEqual(calls[1], { action: 'fail', version, ticket: 'ticket-fail' });
  assert.deepEqual(errors, [true]);
});

void test('does not fail or retry when the finish response is unknown', async () => {
  const calls = [], time = clock();
  let finishReceived;
  const finishDone = new Promise(resolve => { finishReceived = resolve; });
  const client = createEveTelegramDeviceClient({
    ownerScope: scope,
    version,
    setTimeout: time.setTimeout,
    clearTimeout: time.clearTimeout,
    fetch: async (_url, init) => {
      const body = JSON.parse(init.body);
      calls.push(body);
      return body.action === 'claim'
        ? response({ job: { ticket: 'ticket-unknown', messages } })
        : (() => {
          const failed = response({}, 503);
          return { ...failed, json: async () => { const data = await failed.json(); finishReceived(); return data; } };
        })();
    },
    talk: async () => ({ reply: '返答' }),
  });
  const timeout = setTimeout(() => finishReceived(), 2_000);
  await finishDone;
  clearTimeout(timeout);
  client.stop();
  assert.deepEqual(calls.map(call => call.action), ['claim', 'finish']);
});

void test('accepts only a null job or a bounded valid job response', () => {
  assert.deepEqual(readEveTelegramDeviceResponse({ job: null }), { job: null });
  assert.deepEqual(readEveTelegramDeviceResponse({ job: { ticket: 't', messages } }), { job: { ticket: 't', messages } });
  assert.equal(readEveTelegramDeviceResponse({ job: { ticket: '', messages } }), null);
  assert.equal(readEveTelegramDeviceResponse({ job: { ticket: 't', messages: [{ role: 'assistant', content: '最後が質問ではない' }] } }), null);
  assert.equal(readEveTelegramDeviceResponse({}), null);
});

void test('a dropped claim response reuses the receipt on the next poll before one local inference', async () => {
  const time = clock(), receipts = [];
  let talks = 0;
  const client = createEveTelegramDeviceClient({
    ownerScope: scope, version, setTimeout: time.setTimeout, clearTimeout: time.clearTimeout,
    fetch: async (_url, init) => {
      const body = JSON.parse(init.body);
      if (body.action !== 'claim') return response({ ok: true });
      receipts.push(body.receipt);
      if (receipts.length === 1) throw Error('lost');
      return response({ job: receipts.length === 2 ? { ticket: 't', messages } : null });
    },
    talk: async () => { talks++; return { reply: '一度だけ' }; },
  });
  await settle();
  time.timers.shift()();
  await settle();
  time.timers.shift()();
  await settle();
  client.stop();
  assert.equal(talks, 1);
  assert.equal(receipts[0], receipts[1]);
  assert.notEqual(receipts[2], receipts[1]);
});

void test('a Web request racing the claim defers delivery and uses the same receipt', async () => {
  const time = clock(), claims = [], statuses = [];
  let free = true, replies = 0;
  const client = createEveTelegramDeviceClient({
    ownerScope: scope, version, canClaim: () => free,
    setTimeout: time.setTimeout, clearTimeout: time.clearTimeout,
    onStatus: value => statuses.push(value),
    fetch: async (_url, init) => {
      const body = JSON.parse(init.body);
      if (body.action === 'finish') return response({ ok: true });
      claims.push(body.receipt);
      if (claims.length === 1) free = false;
      return response({ job: { ticket: 'unchanged', messages } });
    },
    talk: async () => { replies++; return { reply: '一度だけ' }; },
  });
  await settle();
  assert.equal(replies, 0);
  time.timers.shift()();
  await settle();
  assert.equal(claims.length, 1);
  free = true;
  time.timers.shift()();
  await settle();
  client.stop();
  assert.equal(claims.length, 2);
  assert.equal(claims[0], claims[1]);
  assert.equal(replies, 1);
  assert.deepEqual(statuses, ['generating', 'saved']);
});

void test('claim failures back off, recover automatically, then stop on stale identity', async () => {
  for (const invalid of [401, 403, 409]) {
    const time = clock(), delays = [], statuses = [];
    const states = [503, 503, 503, 503, 200, invalid];
    const client = createEveTelegramDeviceClient({
      ownerScope: scope, version,
      setTimeout(fn, ms) { delays.push(ms); return time.setTimeout(fn); },
      clearTimeout: time.clearTimeout,
      fetch: async () => response({ job: null }, states.shift()),
      onStatus: value => statuses.push(value),
      talk: () => assert.fail('no generation'),
    });
    await settle();
    for (let n = 0; n < 5; n++) { time.timers.shift()(); await settle(); }
    assert.deepEqual(delays, [14000, 28000, 56000, 60000, 7000]);
    assert.deepEqual(statuses.slice(-2), ['waiting', 'disconnected']);
    assert.equal(time.timers.length, 0);
    client.stop();
  }
});

void test('a lost finish is distinguished from a failed local answer', async () => {
  for (const empty of [true, false]) {
    const time = clock(), actions = [], statuses = [];
    const client = createEveTelegramDeviceClient({
      ownerScope: scope, version, setTimeout: time.setTimeout, clearTimeout: time.clearTimeout,
      fetch: async (_url, init) => {
        const { action } = JSON.parse(init.body);
        actions.push(action);
        if (action === 'finish') throw Error('lost');
        return response({ job: { ticket: 'one', messages } });
      },
      talk: async () => ({ reply: empty ? ' ' : '回答' }),
      onStatus: state => statuses.push(state),
    });
    await settle();
    client.stop();
    assert.deepEqual(actions, ['claim', empty ? 'fail' : 'finish']);
    assert.deepEqual(statuses, ['generating', empty ? 'failed' : 'unconfirmed']);
  }
});
