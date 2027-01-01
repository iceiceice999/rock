import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import {
  CITE_POOL_AGENT,
  CSV_POOL_AGENT,
  EVE_POOL_WORKLOAD,
  EveTelegramPoolError,
  POOL_SUBMISSION_UNKNOWN,
  finishTelegramPool,
  finishTelegramPoolLocally,
  poolLot,
  readSharedPool,
  readTelegramPool,
  readTelegramPoolJob,
  readTelegramPoolResult,
  reconcileTelegramPoolSubmission,
  runTelegramPoolLocally,
  startTelegramPool,
  submitTelegramPool,
} from '../lib/eve-telegram-pool-client.ts';

const owner = await ownerScopeFor('eve-telegram-pool-client-test');
const job = {
  ticket: 'ticket-1',
  kind: 'csv',
  source: 'name,qty\nitem , 1',
  requestId: 'request-1',
  submitted: false,
};

void test('Telegram pool input is limited to the two fixed public recipes', () => {
  assert.deepEqual(poolLot(job), {
    agents: [CSV_POOL_AGENT],
    source: job.source,
  });
  assert.deepEqual(poolLot({ ...job, kind: 'cite' }), {
    agents: [CITE_POOL_AGENT],
    source: job.source,
  });
  assert.deepEqual(readTelegramPoolJob({ job }), job);
  assert.equal(readTelegramPoolJob({ job: null }), null);
  assert.throws(
    () => readTelegramPoolJob({ job: { ...job, kind: 'chat' } }),
    /対応していない/,
  );
  assert.throws(
    () => readTelegramPoolJob({ job: { ...job, source: 'x\u0000' } }),
    /長さまたは文字/,
  );
});

void test('shared request uses the owner header, public placement, normal speed, and verified result only', async (t) => {
  const requests = [];
  const replies = [
    { job },
    {
      open: true,
      ownerScope: owner,
      accepting: true,
      jobConsentVersion: 'pool-requester-v1',
      points: { total: 10 },
    },
    { lots: 1, normal: { total: 10 } },
    { ok: true },
    { jobId: 'pool-job-1', cost: 10 },
    {
      open: true,
      ownerScope: owner,
      jobs: [{ requestId: job.requestId, status: 'done' }],
      results: [{ seq: 0, status: 'verified', result: { text: '整えたCSV' } }],
    },
    { ok: true },
  ];
  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    requests.push({
      url: String(url),
      method: init.method ?? 'GET',
      headers: init.headers ?? {},
      body: init.body ? JSON.parse(init.body) : null,
    });
    return new Response(JSON.stringify(replies.shift()), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });

  assert.deepEqual(await readTelegramPool(owner, 'link-v1'), job);
  const board = await readSharedPool(owner);
  assert.equal(board.open, true);
  const estimate = await (
    await import('../lib/eve-telegram-pool-client.ts')
  ).estimateTelegramPool(owner, job);
  assert.equal(estimate.normal.total, 10);
  await startTelegramPool(owner, 'link-v1', job.ticket);
  await submitTelegramPool(owner, job, board.jobConsentVersion);
  assert.deepEqual(await readTelegramPoolResult(owner, job.requestId), {
    state: 'done',
    reply: '整えたCSV',
  });
  await finishTelegramPool(owner, 'link-v1', job.ticket, '整えたCSV');

  assert.deepEqual(
    requests.map((request) => [
      request.method,
      new URL(request.url, 'https://noah.test').pathname,
    ]),
    [
      ['POST', '/api/eve/telegram/device'],
      ['GET', '/api/noah/shared-compute/pool'],
      ['POST', '/api/noah/shared-compute/pool'],
      ['POST', '/api/eve/telegram/device'],
      ['POST', '/api/noah/shared-compute/pool'],
      ['GET', '/api/noah/shared-compute/pool'],
      ['POST', '/api/eve/telegram/device'],
    ],
  );
  assert.equal(requests[0].headers[OWNER_SCOPE_HEADER], owner);
  assert.equal(requests[1].headers[OWNER_SCOPE_HEADER], undefined);
  assert.deepEqual(requests[2].body, {
    action: 'estimate',
    workload: EVE_POOL_WORKLOAD,
    lots: [{ agents: [CSV_POOL_AGENT], source: job.source }],
    dataScope: 'public',
    placement: 'grid_allowed',
  });
  assert.deepEqual(requests[4].body, {
    action: 'submit',
    requestId: job.requestId,
    workload: EVE_POOL_WORKLOAD,
    lots: [{ agents: [CSV_POOL_AGENT], source: job.source }],
    consentVersion: 'pool-requester-v1',
    acceptThirdParty: true,
    speed: 'normal',
    dataScope: 'public',
    placement: 'grid_allowed',
  });
  assert.equal(
    requests[5].url,
    `/api/noah/shared-compute/pool?requestId=${job.requestId}`,
  );
  assert.deepEqual(requests[6].body, {
    action: 'poolFinish',
    version: 'link-v1',
    ticket: job.ticket,
    reply: '整えたCSV',
  });
  assert.equal(replies.length, 0);
});

void test('submission reconciliation uses the same request id and separates accepted, rejected, and unknown', async (t) => {
  let mode = 'accepted';
  let observedUrl = '';
  t.mock.method(globalThis, 'fetch', async (url) => {
    observedUrl = String(url);
    if (mode === 'unknown') throw new Error('network timeout');
    const body =
      mode === 'accepted'
        ? {
            open: true,
            ownerScope: owner,
            jobs: [{ requestId: job.requestId, status: 'open' }],
          }
        : { open: true, ownerScope: owner, jobs: [] };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });

  const accepted = await reconcileTelegramPoolSubmission(
    owner,
    job,
    new Error('submit response lost'),
  );
  assert.deepEqual(accepted, {
    state: 'accepted',
    result: { state: 'pending', status: 'open' },
  });
  assert.equal(
    observedUrl,
    `/api/noah/shared-compute/pool?requestId=${job.requestId}`,
  );

  mode = 'rejected';
  const rejected = await reconcileTelegramPoolSubmission(
    owner,
    job,
    new EveTelegramPoolError('拒否', 409),
  );
  assert.deepEqual(rejected, {
    state: 'rejected',
    reason: '共有計算には受理されませんでした。',
  });

  mode = 'unknown';
  const unknown = await reconcileTelegramPoolSubmission(
    owner,
    job,
    new Error('submit response lost'),
  );
  assert.deepEqual(unknown, {
    state: 'unknown',
    reason: POOL_SUBMISSION_UNKNOWN,
  });
});

void test('local browser mode runs the fixed program and sends only text without poolStart', async (t) => {
  const localJob = {
    ...job,
    kind: 'cite',
    source: '本文（出典: [公式](https://example.com)）',
  };
  const reply = runTelegramPoolLocally(localJob);
  assert.equal(
    reply,
    '本文\n---\n\n## 出典\n\n- [公式](https://example.com)\n',
  );
  let request;
  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    request = {
      url: String(url),
      method: init.method ?? 'GET',
      headers: init.headers ?? {},
      body: init.body ? JSON.parse(init.body) : null,
    };
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  await finishTelegramPoolLocally(owner, 'link-v1', localJob.ticket, reply);
  assert.equal(request.url, '/api/eve/telegram/device');
  assert.equal(request.method, 'POST');
  assert.equal(request.headers[OWNER_SCOPE_HEADER], owner);
  assert.deepEqual(request.body, {
    action: 'poolLocalFinish',
    version: 'link-v1',
    ticket: localJob.ticket,
    reply,
  });
});

void test('Telegram pool component is collapsed until clicked and never submits twice', async () => {
  const calls = [];
  const current = { ...job };
  const client = {
    readTelegramPool: async () => ({ ...current }),
    readSharedPool: async () => ({
      open: true,
      accepting: true,
      ownerScope: owner,
      jobConsentVersion: 'pool-requester-v1',
      points: { total: 10 },
    }),
    estimateTelegramPool: async () => ({ lots: 1, normal: { total: 10 } }),
    startTelegramPool: async () => {
      calls.push('poolStart');
    },
    submitTelegramPool: async () => {
      calls.push('submit');
    },
    readTelegramPoolResult: async () => ({ state: 'done', reply: '結果本文' }),
    finishTelegramPool: async () => {
      calls.push('poolFinish');
    },
    finishTelegramPoolLocally: async () => {
      calls.push('poolLocalFinish');
    },
    failTelegramPool: async () => {
      calls.push('poolFail');
    },
    runTelegramPoolLocally: () => '結果本文',
  };
  const ui = screen({
    modules: { '@/lib/eve-telegram-pool-client': client },
    fetch: async () => ({ body: {} }),
  });
  const page = ui.mount('components/eve-telegram-pool.tsx', {
    version: 'link-v1',
    ownerScope: owner,
  });
  await page.flush();
  assert.equal(page.find('button', 'みんなの計算で依頼を確認').length, 1);
  assert.equal(calls.length, 0);
  await page.click('みんなの計算で依頼を確認');
  await page.flush();
  assert.match(page.text(), /name,qty/);
  assert.match(page.text(), /10 枠/);
  assert.match(page.text(), /共有計算ポイント/);
  assert.match(page.text(), /預けることを確認/);
  assert.match(page.text(), /枠（ポイント）は消費せず/);
  assert.equal(
    page.find('button', '標準速度で提出する')[0].props.disabled,
    true,
  );
  const consent = page
    .find('input')
    .find((node) => node.props.type === 'checkbox');
  consent.props.onChange({ target: { checked: true } });
  page.render();
  await page.flush();
  await page.click('標準速度で提出する');
  await page.flush();
  assert.deepEqual(calls, ['poolStart', 'submit', 'poolFinish']);
  assert.match(page.text(), /Telegramへ返しました/);
});

void test('an explicit shared rejection releases Telegram and asks for a new /pool request', async () => {
  const calls = [];
  const client = {
    readTelegramPool: async () => ({ ...job }),
    readSharedPool: async () => ({
      open: true,
      accepting: true,
      ownerScope: owner,
      jobConsentVersion: 'pool-requester-v1',
      points: { total: 10 },
    }),
    estimateTelegramPool: async () => ({ lots: 1, normal: { total: 10 } }),
    startTelegramPool: async () => calls.push('poolStart'),
    submitTelegramPool: async () => {
      calls.push('submit');
      throw Object.assign(new Error('受け付けられません'), { status: 409 });
    },
    reconcileTelegramPoolSubmission: async () => {
      calls.push('reconcile');
      return {
        state: 'rejected',
        reason: '共有計算には受理されませんでした。',
      };
    },
    readTelegramPoolResult: async () => ({
      state: 'unconfirmed',
      reason: '未確認',
    }),
    finishTelegramPool: async () => calls.push('poolFinish'),
    finishTelegramPoolLocally: async () => calls.push('poolLocalFinish'),
    failTelegramPool: async () => calls.push('poolFail'),
    runTelegramPoolLocally: () => '結果本文',
  };
  const ui = screen({
    modules: { '@/lib/eve-telegram-pool-client': client },
    fetch: async () => ({ body: {} }),
  });
  const page = ui.mount('components/eve-telegram-pool.tsx', {
    version: 'link-v1',
    ownerScope: owner,
  });
  await page.click('みんなの計算で依頼を確認');
  const consent = page
    .find('input')
    .find((node) => node.props.type === 'checkbox');
  consent.props.onChange({ target: { checked: true } });
  page.render();
  await page.click('標準速度で提出する');
  await page.flush();
  assert.deepEqual(calls, ['poolStart', 'submit', 'reconcile', 'poolFail']);
  assert.match(page.text(), /再依頼はTelegramで \/pool から/);
});

void test('an unknown submit result pauses without resubmitting and rechecks only by button', async () => {
  const calls = [];
  const client = {
    readTelegramPool: async () => ({ ...job }),
    readSharedPool: async () => ({
      open: true,
      accepting: true,
      ownerScope: owner,
      jobConsentVersion: 'pool-requester-v1',
      points: { total: 10 },
    }),
    estimateTelegramPool: async () => ({ lots: 1, normal: { total: 10 } }),
    startTelegramPool: async () => calls.push('poolStart'),
    submitTelegramPool: async () => {
      calls.push('submit');
      throw Object.assign(new Error('通信断'), { status: 503 });
    },
    reconcileTelegramPoolSubmission: async () => {
      calls.push('reconcile');
      return { state: 'unknown', reason: POOL_SUBMISSION_UNKNOWN };
    },
    readTelegramPoolResult: async () => {
      calls.push('readResult');
      return { state: 'done', reply: '照合済みの結果' };
    },
    finishTelegramPool: async () => calls.push('poolFinish'),
    finishTelegramPoolLocally: async () => calls.push('poolLocalFinish'),
    failTelegramPool: async () => calls.push('poolFail'),
    runTelegramPoolLocally: () => '結果本文',
  };
  const ui = screen({
    modules: { '@/lib/eve-telegram-pool-client': client },
    fetch: async () => ({ body: {} }),
  });
  const page = ui.mount('components/eve-telegram-pool.tsx', {
    version: 'link-v1',
    ownerScope: owner,
  });
  await page.click('みんなの計算で依頼を確認');
  const consent = page
    .find('input')
    .find((node) => node.props.type === 'checkbox');
  consent.props.onChange({ target: { checked: true } });
  page.render();
  await page.click('標準速度で提出する');
  await page.flush();
  assert.deepEqual(calls, ['poolStart', 'submit', 'reconcile']);
  assert.match(page.text(), /再提出はしません/);
  assert.equal(page.find('button', '状態をもう一度確認').length, 1);

  await page.tick(10_000);
  assert.deepEqual(calls, ['poolStart', 'submit', 'reconcile']);

  await page.click('状態をもう一度確認');
  assert.deepEqual(calls, [
    'poolStart',
    'submit',
    'reconcile',
    'readResult',
    'poolFinish',
  ]);
  assert.match(page.text(), /Telegramへ返しました/);
});
