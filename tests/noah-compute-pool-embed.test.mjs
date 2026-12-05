import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { createNoahPoolEmbed } from '../lib/noah-compute-pool-embed.ts';
import { poolWorkload } from '../lib/noah-compute-pool-workloads.ts';
import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';
import { POOL_PATH, poolApp } from './fixtures/noah/compute-pool.mjs';

const ORIGIN = 'https://noah.test';
const POOL_ROUTE = new URL(POOL_PATH).pathname;
const RULES_ROUTE = '/noah-shared-compute/sharing-rules.json';
const sharingRules = JSON.parse(
  readFileSync(
    new URL(
      '../public/noah-shared-compute/sharing-rules.json',
      import.meta.url,
    ),
    'utf8',
  ),
);
const WORKLOADS = ['eve-agent-chain-v1', 'public-text-signature-v1'];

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

function installFetch(t, app, { user = 'ann', rules = sharingRules, afterResponse } = {}) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const source = input instanceof Request ? input.url : String(input);
    const url = new URL(source, ORIGIN);
    const method =
      init.method ?? (input instanceof Request ? input.method : 'GET');
    if (url.pathname === RULES_ROUTE) {
      const value = typeof rules === 'function' ? rules() : rules;
      return new Response(JSON.stringify(value), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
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

void test('starts one real pool loop, releases work on stop, and reuses its device', async (t) => {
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
  const embed = createNoahPoolEmbed({
    t: (message) => message,
    publish: (state) => bridgeMessages.push(JSON.stringify(state)),
    storage,
    runtime,
    online: () => true,
  });

  // The second call sees the existing session and must not start another loop.
  await Promise.all([
    embed.bridge.start({ workers: 1, kind: 'browser' }),
    embed.bridge.start({ workers: 1, kind: 'browser' }),
  ]);
  assert.equal(embed.bridge.state().phase, 'sharing');
  await eventually(
    () => computeCount >= 3,
    'the real lease was not claimed: ' +
      JSON.stringify({
        computeCount,
        calls: safeCalls(calls),
        state: embed.bridge.state(),
      }),
  );
  await eventually(
    () => embed.bridge.state().passedTotal >= 2,
    'the two canary lots did not update the embed state: ' +
      JSON.stringify({
        computeCount,
        calls: safeCalls(calls),
        state: embed.bridge.state(),
      }),
  );
  assert.equal(calls.filter((call) => call.action === 'enroll').length, 1);
  assert.equal(loadCount, 1);
  const token = calls.find((call) => call.action === 'enroll')?.deviceToken;
  assert.equal(typeof token, 'string');

  await embed.bridge.stop();
  assert.equal(embed.bridge.state().phase, 'idle');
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
  await embed.bridge.start({ workers: 1, kind: 'browser' });
  assert.equal(embed.bridge.state().phase, 'sharing');
  assert.equal(calls.filter((call) => call.action === 'enroll').length, 1);
  assert.equal(loadCount, 2);
  await embed.bridge.stop();
  assert.equal(embed.bridge.state().phase, 'idle');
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
  const embed = createNoahPoolEmbed({
    t: (message) => message,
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

  await embed.bridge.start({ workers: 1, kind: 'browser' });
  await eventually(
    () => embed.bridge.state().passedTotal >= 2,
    'hidden embed did not process both canaries: ' +
      JSON.stringify({ calls: safeCalls(calls), state: embed.bridge.state() }),
  );
  assert.equal(calls.filter((call) => call.action === 'enroll').length, 1);
  assert.ok(
    calls.filter((call) => call.action === 'claim').length >= 2,
    JSON.stringify({ calls: safeCalls(calls), state: embed.bridge.state() }),
  );
  await embed.bridge.stop();
  assert.equal(embed.bridge.state().phase, 'idle');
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
  const embed = createNoahPoolEmbed({
    t: (message) => message,
    publish: () => {},
    storage: memoryStorage(),
    runtime: {
      loadPrograms: async () => programs(),
      releasePrograms: () => {},
      compute: async () => { computeCount++; return null; },
    },
    online: () => true,
  });

  const started = embed.bridge.start({ workers: 1, kind: 'browser' });
  await claimReady;
  assert.equal(computeCount, 0);
  const stopped = embed.bridge.stop();
  releaseClaimResponse();
  await Promise.all([started, stopped]);

  assert.equal(computeCount, 0);
  assert.equal(calls.filter((call) => call.action === 'release').length, 1);
  assert.equal(calls.filter((call) => call.action === 'complete').length, 0);
  assert.equal(embed.bridge.state().phase, 'idle');
  embed.dispose();
});

void test('blocks an old app version before it reads or enrolls in the pool', async (t) => {
  const app = poolApp(t);
  const calls = installFetch(t, app);
  const messages = [];
  const embed = createNoahPoolEmbed({
    app: 'android',
    version: '0.0.1',
    t: (message) => `translated:${message}`,
    publish: (state) => messages.push(state),
    storage: memoryStorage(),
    online: () => true,
  });

  await embed.refresh();
  assert.equal(embed.bridge.state().phase, 'updateRequired');
  await embed.bridge.start({ workers: 1, kind: 'android' });
  assert.equal(embed.bridge.state().phase, 'updateRequired');
  assert.equal(calls.filter((call) => call.path === POOL_ROUTE).length, 0);
  assert.ok(messages.at(-1).message.startsWith('translated:'));
  embed.dispose();
});

void test('rechecks the app minimum before a second start', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  let ruleReads = 0;
  const updatedRules = {
    ...sharingRules,
    apps: { ...sharingRules.apps, android: { min: '0.2.0' } },
  };
  const calls = installFetch(t, app, {
    rules: () => (++ruleReads <= 2 ? sharingRules : updatedRules),
  });
  const embed = createNoahPoolEmbed({
    app: 'android',
    version: '0.1.0',
    t: (message) => message,
    publish: () => {},
    storage: memoryStorage(),
    runtime: {
      loadPrograms: async () => programs(),
      releasePrograms: () => {},
      compute: async (program, input) => poolWorkload(program.workload).reference(input),
    },
    online: () => true,
  });

  await embed.bridge.start({ workers: 1, kind: 'android' });
  assert.equal(embed.bridge.state().phase, 'sharing');
  const enrollments = calls.filter((call) => call.action === 'enroll').length;
  await embed.bridge.stop();
  const poolReads = calls.filter((call) => call.path === POOL_ROUTE).length;

  await embed.bridge.start({ workers: 1, kind: 'android' });
  assert.equal(embed.bridge.state().phase, 'updateRequired');
  assert.equal(calls.filter((call) => call.action === 'enroll').length, enrollments);
  assert.equal(calls.filter((call) => call.path === POOL_ROUTE).length, poolReads);
  embed.dispose();
});

void test('reports a closed pool and a signed-out viewer without enrolling', async (t) => {
  const closedApp = poolApp(t, {}, { closed: true });
  const closedCalls = installFetch(t, closedApp);
  const closed = createNoahPoolEmbed({
    t: (message) => message,
    publish: () => {},
    storage: memoryStorage(),
    online: () => true,
  });
  await closed.refresh();
  assert.equal(closed.bridge.state().phase, 'closed');
  await closed.bridge.start({ workers: 1, kind: 'browser' });
  assert.equal(closed.bridge.state().phase, 'closed');
  assert.equal(
    closedCalls.filter((call) => call.action === 'enroll').length,
    0,
  );
  closed.dispose();

  const signedOutApp = poolApp(t);
  const signedOutCalls = installFetch(t, signedOutApp, { user: null });
  const signedOut = createNoahPoolEmbed({
    t: (message) => message,
    publish: () => {},
    storage: memoryStorage(),
    online: () => true,
  });
  await signedOut.refresh();
  assert.equal(signedOut.bridge.state().phase, 'signedOut');
  await signedOut.bridge.start({ workers: 1, kind: 'browser' });
  assert.equal(signedOut.bridge.state().phase, 'signedOut');
  assert.equal(
    signedOutCalls.filter((call) => call.action === 'enroll').length,
    0,
  );
  signedOut.dispose();
});

void test('routes the embed page exactly and rejects deeper paths', () => {
  assert.equal(mainPageStatus('/noah/shared-compute/embed'), 200);
  assert.equal(mainPageStatus('/noah/shared-compute/embed/x'), 404);
});
