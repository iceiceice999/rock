import assert from 'node:assert/strict';
import test from 'node:test';
import { allowPoolRejoin, clearPoolBrowserDevice, createPoolEmbed } from '../lib/noah-compute-pool-embed.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { poolWorkload } from '../lib/noah-compute-pool-workloads.ts';
import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';
import { POOL_PATH, poolApp } from './fixtures/noah/compute-pool.mjs';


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
  await embed.stop();
  assert.equal(embed.state().phase, 'signedOut');
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments[1].method ?? 'GET'), ['GET', 'GET']);
});

const ORIGIN = 'https://noah.test';
const POOL_ROUTE = new URL(POOL_PATH).pathname;
const WORKLOADS = ['eve-agent-chain-v1', 'public-text-signature-v1'];

function testEmbed({ publish, search = '', ...options }) {
  return createPoolEmbed(publish, search, options);
}

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

function programs() {
  return Object.fromEntries(
    WORKLOADS.map((workload) => [
      workload,
      {
        workload,
        sha256: poolWorkload(workload).artifactSha256,
      },
    ]),
  );
}

function installFetch(t, app, { user = 'ann', afterResponse } = {}) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const source = input instanceof Request ? input.url : String(input);
    const url = new URL(source, ORIGIN);
    const method =
      init.method ?? (input instanceof Request ? input.method : 'GET');
    assert.equal(url.pathname, POOL_ROUTE, `unexpected fetch: ${url}`);
    const headers = new Headers(
      input instanceof Request ? input.headers : undefined,
    );
    for (const [key, value] of new Headers(init.headers ?? {}).entries())
      headers.set(key, value);
    if (user !== null) {
      headers.set('oai-authenticated-user-id', user);
      if (method !== 'GET') headers.set('origin', ORIGIN);
      if (method !== 'GET' && !headers.has(OWNER_SCOPE_HEADER))
        headers.set(OWNER_SCOPE_HEADER, await ownerScopeFor(user));
    }
    const body = method === 'GET' || method === 'HEAD' ? undefined : init.body;
    const request = new Request(url, { method, headers, body });
    const response = await app.api(request);
    let action;
    if (typeof body === 'string') {
      try {
        action = JSON.parse(body).action;
      } catch {
        /* The API reports malformed JSON. */
      }
    }
    const row = { action, method, path: url.pathname, status: response.status };
    if (action === 'enroll') {
      const data = await response.clone().json();
      row.deviceToken = data.deviceToken;
    }
    calls.push(row);
    if (afterResponse) await afterResponse(action);
    return response;
  };
  t.after(() => {
    globalThis.fetch = original;
  });
  return calls;
}

function trackTimeouts(t) {
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  const active = new Set();
  globalThis.setTimeout = (callback, delay, ...args) => {
    const handle = realSetTimeout(() => {
      active.delete(handle);
      callback(...args);
    }, delay);
    active.add(handle);
    return handle;
  };
  globalThis.clearTimeout = (handle) => {
    active.delete(handle);
    return realClearTimeout(handle);
  };
  t.after(() => {
    globalThis.setTimeout = realSetTimeout;
    globalThis.clearTimeout = realClearTimeout;
  });
  return active;
}

async function eventually(predicate, message) {
  const deadline = Date.now() + 3_000;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail(message);
}

function assertSafeBridgeMessages(messages, token) {
  for (const message of messages) {
    assert.doesNotMatch(message, /deviceToken|deviceId|"token"/);
    if (token) assert.equal(message.includes(token), false);
  }
}

function safeCalls(calls) {
  return calls.map((call) =>
    Object.fromEntries(
      Object.entries(call).filter(([key]) => key !== 'deviceToken'),
    ),
  );
}

void test('starts one Android pool loop, releases work on stop, and reuses its device', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  await app.grant('requester', 100);
  // Prove replacement devices before opening the real job. This keeps the
  // re-assignment assertion about the released lot, not their canary setup.
  const bob = await app.join('bob');
  await bob.prove();
  const cy = await app.join('cy');
  await cy.prove();
  const job = await app.request('requester', [app.eveLot(1)]);
  const calls = installFetch(t, app);
  const activeTimers = trackTimeouts(t);
  const storage = memoryStorage();
  const bridgeMessages = [];
  let loadCount = 0;
  let releaseCount = 0;
  let computeCount = 0;
  let blockRealWork = true;
  const runtime = {
    loadPrograms: async () => {
      loadCount++;
      return programs();
    },
    releasePrograms: () => {
      releaseCount++;
    },
    compute: async (program, input, { signal }) => {
      computeCount++;
      const answer = () => poolWorkload(program.workload).reference(input);
      // The first two lots are the server's known-answer canaries. Hold the first
      // real lease so stop() must return it through workLoop's abort path.
      if (computeCount <= 2 || !blockRealWork) return answer();
      await new Promise((resolve, reject) => {
        if (signal.aborted) return reject(signal.reason);
        signal.addEventListener('abort', () => reject(signal.reason), {
          once: true,
        });
      });
      return null;
    },
  };
  const embed = testEmbed({
    search: '?app=android&v=0.4.0',
    publish: (state) => bridgeMessages.push(JSON.stringify(state)),
    storage,
    runtime,
    online: () => true,
  });

  // The second call sees the existing session and must not start another loop.
  await Promise.all([
    embed.start({ workers: 1, kind: 'android' }),
    embed.start({ workers: 1, kind: 'android' }),
  ]);
  assert.equal(embed.state().phase, 'sharing');
  await eventually(
    () => computeCount >= 3,
    'the real lease was not claimed: ' +
      JSON.stringify({
        computeCount,
        calls: safeCalls(calls),
        state: embed.state(),
      }),
  );
  await eventually(
    () => embed.state().passedTotal >= 2,
    'the two canary lots did not update the embed state: ' +
      JSON.stringify({
        computeCount,
        calls: safeCalls(calls),
        state: embed.state(),
      }),
  );
  assert.equal(calls.filter((call) => call.action === 'enroll').length, 1);
  assert.equal(embed.state().activeLots, 1, 'Android keeps its wake lock while a lot is active');
  assert.equal(loadCount, 1);
  const token = calls.find((call) => call.action === 'enroll')?.deviceToken;
  assert.equal(typeof token, 'string');

  await embed.stop();
  assert.equal(embed.state().phase, 'idle');
  assert.equal(embed.state().activeLots, 0);
  assert.equal(releaseCount, 1);
  const released = app.f.sql
    .prepare('SELECT status FROM noah_compute_pool_runs WHERE job_id=?')
    .all(job.jobId);
  assert.ok(
    released.some((row) => row.status === 'released'),
    JSON.stringify(released),
  );
  assertSafeBridgeMessages(bridgeMessages, token);
  assert.equal(activeTimers.size, 0, 'workLoop left a timer after stop()');

  // A different owner can receive the released lot again. The first device's
  // record remains, so the next embed start should reuse it without enrolling.
  assert.equal(
    await bob.work(),
    1,
    JSON.stringify({
      calls: safeCalls(calls),
      board: await app.board('requester', job.requestId),
      runs: app.f.sql
        .prepare('SELECT status FROM noah_compute_pool_runs WHERE job_id=?')
        .all(job.jobId),
    }),
  );
  assert.equal(await cy.work(), 1);
  assert.equal(
    (await app.board('requester', job.requestId)).jobs[0].status,
    'done',
  );

  blockRealWork = false;
  await embed.start({ workers: 1, kind: 'android' });
  assert.equal(embed.state().phase, 'sharing');
  assert.equal(calls.filter((call) => call.action === 'enroll').length, 1);
  assert.equal(loadCount, 2);
  await embed.stop();
  assert.equal(embed.state().phase, 'idle');
  assert.equal(releaseCount, 2);
  assertSafeBridgeMessages(bridgeMessages, token);
  assert.equal(
    activeTimers.size,
    0,
    'workLoop left a timer after reused stop()',
  );
  embed.dispose();
});

void test('starts while the host page is hidden because visibility is not an embed gate', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  const calls = installFetch(t, app);
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { visibilityState: 'hidden' },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  });
  const embed = testEmbed({
    publish: () => {},
    storage: memoryStorage(),
    runtime: {
      loadPrograms: async () => programs(),
      releasePrograms: () => {},
      compute: async (program, input) =>
        poolWorkload(program.workload).reference(input),
    },
    online: () => true,
  });

  await embed.start({ workers: 1, kind: 'browser' });
  await eventually(
    () => embed.state().passedTotal >= 2,
    'hidden embed did not process both canaries: ' +
      JSON.stringify({ calls: safeCalls(calls), state: embed.state() }),
  );
  assert.equal(calls.filter((call) => call.action === 'enroll').length, 1);
  assert.ok(
    calls.filter((call) => call.action === 'claim').length >= 2,
    JSON.stringify({ calls: safeCalls(calls), state: embed.state() }),
  );
  await embed.stop();
  assert.equal(embed.state().phase, 'idle');
  embed.dispose();
});

void test('stop releases a claim whose response arrives after abort', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  let claimCommitted;
  const claimReady = new Promise((resolve) => { claimCommitted = resolve; });
  let releaseClaimResponse;
  const claimGate = new Promise((resolve) => { releaseClaimResponse = resolve; });
  const calls = installFetch(t, app, {
    afterResponse: async (action) => {
      if (action === 'claim') {
        claimCommitted();
        await claimGate;
      }
    },
  });
  let computeCount = 0;
  const embed = testEmbed({
    publish: () => {},
    storage: memoryStorage(),
    runtime: {
      loadPrograms: async () => programs(),
      releasePrograms: () => {},
      compute: async () => { computeCount++; return null; },
    },
    online: () => true,
  });

  const started = embed.start({ workers: 1, kind: 'browser' });
  await claimReady;
  assert.equal(computeCount, 0);
  const stopped = embed.stop();
  releaseClaimResponse();
  await Promise.all([started, stopped]);

  assert.equal(computeCount, 0);
  assert.equal(calls.filter((call) => call.action === 'release').length, 1);
  assert.equal(calls.filter((call) => call.action === 'complete').length, 0);
  assert.equal(embed.state().phase, 'idle');
  embed.dispose();
});

void test('reports a closed pool and a signed-out viewer without enrolling', async (t) => {
  const closedApp = poolApp(t, {}, { closed: true });
  const closedCalls = installFetch(t, closedApp);
  const closed = testEmbed({
    publish: () => {},
    storage: memoryStorage(),
    online: () => true,
  });
  await closed.refresh();
  assert.equal(closed.state().phase, 'closed');
  await closed.start({ workers: 1, kind: 'browser' });
  assert.equal(closed.state().phase, 'closed');
  assert.equal(
    closedCalls.filter((call) => call.action === 'enroll').length,
    0,
  );
  closed.dispose();

  const signedOutApp = poolApp(t);
  const signedOutCalls = installFetch(t, signedOutApp, { user: null });
  const signedOut = testEmbed({
    publish: () => {},
    storage: memoryStorage(),
    online: () => true,
  });
  await signedOut.refresh();
  assert.equal(signedOut.state().phase, 'signedOut');
  await signedOut.start({ workers: 1, kind: 'browser' });
  assert.equal(signedOut.state().phase, 'signedOut');
  assert.equal(
    signedOutCalls.filter((call) => call.action === 'enroll').length,
    0,
  );
  signedOut.dispose();
});

// A phone or a computer shares while nobody watches it. One failed read, a closed pool or
// a lost connection must not leave it stopped until a person opens the app again.
function workingRuntime() {
  return {
    loadPrograms: async () => programs(),
    releasePrograms: () => {},
    compute: async (program, input) => poolWorkload(program.workload).reference(input),
  };
}

void test('a failed status read keeps the session; repeated failures end it and the embed recovers by itself', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  const calls = installFetch(t, app);
  const routed = globalThis.fetch;
  let readsFail = false;
  globalThis.fetch = async (input, init = {}) => {
    // Task 190: a registered device reads its own `status`, so that is the read that fails here.
    const deviceRead = typeof init.body === 'string' && JSON.parse(init.body).action === 'status';
    if (readsFail && ((init.method ?? 'GET') === 'GET' || deviceRead)) throw new TypeError('network down');
    return routed(input, init);
  };
  const embed = testEmbed({
    publish: () => {},
    storage: memoryStorage(),
    runtime: workingRuntime(),
    online: () => true,
    recoveryMs: 20,
  });

  await embed.start({ workers: 1, kind: 'browser' });
  await eventually(
    () => embed.state().passedTotal >= 2,
    'the embed did not pass both canaries: ' + JSON.stringify({ calls: safeCalls(calls), state: embed.state() }),
  );

  readsFail = true;
  await embed.refresh();
  assert.equal(embed.state().phase, 'sharing', 'one failed status read ended a working session');

  for (let read = 0; read < 5 && embed.state().phase !== 'error'; read++) await embed.refresh();
  await eventually(
    () => embed.state().phase === 'error' && embed.state().workers === 0,
    'repeated failed reads did not end the session: ' + JSON.stringify(embed.state()),
  );

  readsFail = false;
  await eventually(
    () => embed.state().phase === 'idle',
    'the embed stayed stopped after the network came back: ' + JSON.stringify(embed.state()),
  );
  await embed.start({ workers: 1, kind: 'browser' });
  assert.equal(embed.state().phase, 'sharing');
  assert.equal(calls.filter((call) => call.action === 'enroll').length, 1, 'recovery registered the device again');
  await embed.stop();
  assert.equal(embed.state().phase, 'idle');
  embed.dispose();
});

void test('a closed pool that opens again and a restored connection bring the embed back to idle', async (t) => {
  const closedApp = poolApp(t, {}, { closed: true });
  const openApp = poolApp(t, { canaryReward: 0 });
  let current = closedApp;
  const calls = installFetch(t, { api: (request) => current.api(request) });
  const routed = globalThis.fetch;
  let connected = true;
  globalThis.fetch = async (input, init = {}) =>
    connected ? routed(input, init) : new Response(null, { status: 401 });
  const embed = testEmbed({
    publish: () => {},
    storage: memoryStorage(),
    runtime: workingRuntime(),
    online: () => true,
    recoveryMs: 20,
  });

  await embed.refresh();
  assert.equal(embed.state().phase, 'closed');
  current = openApp;
  await eventually(
    () => embed.state().phase === 'idle',
    'the embed did not notice that the pool opened: ' + JSON.stringify(embed.state()),
  );

  connected = false;
  await embed.refresh();
  assert.equal(embed.state().phase, 'signedOut');
  connected = true;
  await eventually(
    () => embed.state().phase === 'idle',
    'the embed did not notice the restored connection: ' + JSON.stringify(embed.state()),
  );
  assert.equal(calls.filter((call) => call.action === 'enroll').length, 0, 'reading the board must not register a device');

  // After dispose, no read is sent any more.
  embed.dispose();
  const reads = calls.length;
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(calls.length, reads, 'a disposed embed kept reading the board');
});

void test('an idle embed leaves no timer behind and an outdated app version is never retried', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  const calls = installFetch(t, app);
  const activeTimers = trackTimeouts(t);
  const idle = testEmbed({ publish: () => {}, storage: memoryStorage(), online: () => true, recoveryMs: 20 });
  await idle.refresh();
  assert.equal(idle.state().phase, 'idle');
  assert.equal(activeTimers.size, 0, 'an idle embed scheduled a read');

  const outdated = testEmbed({ publish: () => {}, search: '?app=android&v=0.0.9', storage: memoryStorage(), online: () => true, recoveryMs: 20 });
  await outdated.refresh();
  assert.equal(outdated.state().phase, 'updateRequired');
  assert.equal(activeTimers.size, 0, 'an outdated app scheduled a read');
  const reads = calls.length;
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(calls.length, reads);
  idle.dispose();
  outdated.dispose();
});

void test('routes the embed page exactly and rejects deeper paths', () => {
  assert.equal(mainPageStatus('/noah/shared-compute/embed'), 200);
  assert.equal(mainPageStatus('/noah/shared-compute/embed/x'), 404);
});

// ---- task 190: sharing continues on the device token alone ----
const reads = (calls) => calls.filter((call) => call.method === 'GET').length;
const actions = (calls, action) => calls.filter((call) => call.action === action).length;

/** Requests with a device token go through; the person's own endpoint answers 401 when `signedOut()`. */
function signOutWhen(signedOut) {
  const routed = globalThis.fetch;
  let refused = 0;
  globalThis.fetch = async (input, init = {}) => {
    const deviceCall = typeof init.body === 'string' && JSON.parse(init.body).deviceToken;
    if (!deviceCall && signedOut()) { refused++; return new Response(null, { status: 401 }); }
    return routed(input, init);
  };
  return () => refused;
}

void test('a saved device shares and passes its test lots while the account answers 401', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  const joined = await app.join('ann', 'browser');
  const calls = installFetch(t, app);
  const refused = signOutWhen(() => true);
  const storage = memoryStorage();
  storage.setItem('noah.pool.browser-device.v1', JSON.stringify({
    owner: await ownerScopeFor('ann'), id: joined.deviceId, token: joined.deviceToken,
  }));
  const embed = testEmbed({ publish: () => {}, storage, runtime: workingRuntime(), online: () => true });
  await embed.start({ workers: 1, kind: 'browser' });
  assert.equal(embed.state().phase, 'sharing', JSON.stringify(embed.state()));
  await eventually(() => embed.state().passedTotal >= 2, 'the saved device did not work: ' + JSON.stringify(embed.state()));
  await eventually(() => refused() === 1, 'the points were not asked for once');
  assert.equal(embed.state().phase, 'sharing');
  assert.equal(embed.state().balance, null, 'points that were never read must not look like zero');
  assert.equal(actions(calls, 'enroll'), 0);
  await embed.stop();
  assert.equal(embed.state().phase, 'idle');
  embed.dispose();
});

void test('signing out while sharing keeps the session and the last points that could be read', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  await app.grant('ann', 70);
  installFetch(t, app);
  let out = false;
  const refused = signOutWhen(() => out);
  const embed = testEmbed({ publish: () => {}, storage: memoryStorage(), runtime: workingRuntime(), online: () => true, accountMs: 15, statusMs: 15 });
  await embed.start({ workers: 1, kind: 'browser' });
  await eventually(() => embed.state().passedTotal >= 2 && embed.state().balance === 70, JSON.stringify(embed.state()));
  out = true;
  await eventually(() => refused() >= 3, 'the account was not read again');
  await embed.refresh();
  assert.equal(embed.state().phase, 'sharing');
  assert.equal(embed.state().balance, 70);
  await embed.stop();
  embed.dispose();
});

void test('a device handed in by an app never reads the account or writes to the page', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  const joined = await app.join('ann', 'node');
  const calls = installFetch(t, app);
  const writes = [];
  const storage = { getItem: () => null, setItem: (key) => writes.push(key), removeItem: (key) => writes.push(key) };
  const embed = testEmbed({ publish: () => {}, storage, runtime: workingRuntime(), online: () => true, accountMs: 10, statusMs: 10, recoveryMs: 20 });
  const device = { id: joined.deviceId, token: joined.deviceToken };
  await embed.start({ workers: 1, device });
  await eventually(() => embed.state().passedTotal >= 2, JSON.stringify(embed.state()));
  assert.equal(reads(calls), 0);
  // Stopped from the person's screen: the app is told, and still nothing is registered or stored.
  await app.ok('ann', { action: 'revoke', deviceId: joined.deviceId });
  await eventually(() => embed.state().phase === 'signedOut' && embed.state().workers === 0, JSON.stringify(embed.state()));
  await embed.start({ workers: 1, device });
  assert.equal(embed.state().phase, 'signedOut');
  assert.equal(reads(calls), 0);
  assert.equal(actions(calls, 'enroll'), 0);
  assert.deepEqual(writes, []);
  embed.dispose();
});

void test('a stopped device is not registered again until the person agrees again', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  const calls = installFetch(t, app);
  const storage = memoryStorage();
  const options = { publish: () => {}, search: '?app=android&v=0.4.0', storage, runtime: workingRuntime(), online: () => true, recoveryMs: 15, statusMs: 15 };
  const embed = testEmbed(options);
  await embed.start({ workers: 1, kind: 'android' });
  await eventually(() => embed.state().passedTotal >= 2, JSON.stringify(embed.state()));
  const [{ id }] = app.f.sql.prepare('SELECT id FROM noah_compute_devices').all();
  await app.ok('ann', { action: 'revoke', deviceId: id });
  await eventually(() => embed.state().phase === 'signedOut' && embed.state().workers === 0, JSON.stringify(embed.state()));
  assert.equal(storage.getItem('noah.pool.embed-device.android'), null, 'the refused token stayed on the device');
  // The Android shell starts again by itself; so does a reloaded page. Neither may register.
  for (let i = 0; i < 3; i++) await embed.start({ workers: 1, kind: 'android' });
  await new Promise((resolve) => setTimeout(resolve, 60));
  embed.dispose();
  const reloaded = testEmbed(options);
  await reloaded.refresh();
  await reloaded.start({ workers: 1, kind: 'android' });
  assert.equal(reloaded.state().phase, 'signedOut');
  assert.match(reloaded.state().message, /同意して参加する/);
  assert.equal(actions(calls, 'enroll'), 1);
  // 「同意して参加する」 on the Noah screen removes the mark; the page notices by itself.
  allowPoolRejoin('android', storage);
  await eventually(() => reloaded.state().phase === 'idle', JSON.stringify(reloaded.state()));
  assert.equal(actions(calls, 'enroll'), 1, 'only a start registers');
  await reloaded.start({ workers: 1, kind: 'android' });
  assert.equal(reloaded.state().phase, 'sharing');
  assert.equal(actions(calls, 'enroll'), 2);
  await reloaded.stop();
  reloaded.dispose();
});

void test('one account read is enough to register and finish both test lots', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  const calls = installFetch(t, app);
  const embed = testEmbed({ publish: () => {}, storage: memoryStorage(), runtime: workingRuntime(), online: () => true });
  await embed.start({ workers: 1, kind: 'browser' });
  await eventually(() => embed.state().passedTotal >= 2, JSON.stringify(embed.state()));
  assert.equal(reads(calls), 1);
  assert.equal(actions(calls, 'status'), 0, 'a status read is not needed for each result');
  await embed.stop();
  embed.dispose();
});

void test('another person signing in on the page stops the first person\'s device', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  const joined = await app.join('bob', 'browser');
  const calls = installFetch(t, app, { user: 'ann' });
  const storage = memoryStorage();
  storage.setItem('noah.pool.browser-device.v1', JSON.stringify({
    owner: await ownerScopeFor('bob'), id: joined.deviceId, token: joined.deviceToken,
  }));
  const embed = testEmbed({ publish: () => {}, storage, runtime: workingRuntime(), online: () => true });
  await embed.start({ workers: 1, kind: 'browser' });
  await eventually(() => embed.state().phase === 'signedOut' && embed.state().workers === 0, JSON.stringify(embed.state()));
  assert.equal(storage.getItem('noah.pool.browser-device.v1'), null);
  // The app shell starts again by itself; the new person has not agreed to anything.
  await embed.start({ workers: 1, kind: 'browser' });
  assert.equal(embed.state().phase, 'signedOut');
  assert.equal(actions(calls, 'enroll'), 0);
  allowPoolRejoin('browser', storage);
  await embed.start({ workers: 1, kind: 'browser' });
  assert.equal(embed.state().phase, 'sharing');
  assert.equal(actions(calls, 'enroll'), 1);
  await embed.stop();
  embed.dispose();
});

void test('stopping this browser from the device list also waits for the person to agree again', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  const calls = installFetch(t, app);
  const storage = memoryStorage();
  clearPoolBrowserDevice(storage);
  const embed = testEmbed({ publish: () => {}, storage, runtime: workingRuntime(), online: () => true });
  await embed.start({ workers: 1, kind: 'browser' });
  assert.equal(embed.state().phase, 'signedOut');
  assert.equal(calls.length, 0);
  allowPoolRejoin('browser', storage);
  await embed.start({ workers: 1, kind: 'browser' });
  assert.equal(embed.state().phase, 'sharing');
  assert.equal(actions(calls, 'enroll'), 1);
  await embed.stop();
  embed.dispose();
});
