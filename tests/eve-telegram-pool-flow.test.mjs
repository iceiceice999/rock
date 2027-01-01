import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { noahSnsCipher } from '../lib/noah-sns-accounts.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { telegramLinks } from '../lib/eve-telegram-link.ts';
import { eveTelegram } from '../lib/eve-telegram.ts';
import {
  CSV_POOL_AGENT,
  EVE_POOL_WORKLOAD,
  EveTelegramPoolError,
  estimateTelegramPool,
  finishTelegramPool,
  finishTelegramPoolLocally,
  readSharedPool,
  readTelegramPool,
  readTelegramPoolResult,
  runTelegramPoolLocally,
  startTelegramPool,
  submitTelegramPool,
} from '../lib/eve-telegram-pool-client.ts';
import { POOL_JOB_CONSENT } from '../lib/noah-compute-pool-store.ts';
import { poolApp, POOL_PATH } from './fixtures/noah/compute-pool.mjs';

const eveSql = readFileSync(new URL('../drizzle/0153_eve_telegram.sql', import.meta.url), 'utf8');
const EVE_ORIGIN = 'https://example.test';
const POOL_ORIGIN = 'https://noah.test';
const botId = '600001';
const telegramUser = 90807060;
const ownerUser = 'owner-A';
const secret = 'a'.repeat(48);

function telegramFixture(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec('PRAGMA foreign_keys=ON; ' + eveSql);
  const db = d1(sqlite).db;
  const sends = [], edits = [], questions = [], tasks = [];
  let update = 10;
  const now = 1_800_000_000_000;
  const bot = {
    async send(chat, text, buttons, replyTo) {
      const id = 1000 + sends.length;
      sends.push({ id, chat, text, buttons, replyTo });
      return id;
    },
    async edit(chat, id, text, buttons) {
      edits.push({ chat, id, text, buttons });
    },
    async answer() {},
  };
  const deps = {
    db,
    now: () => now,
    secret,
    botId,
    username: 'example_eve_bot',
    bot,
    allows: async owner => owner.startsWith('owner'),
    cipher: noahSnsCipher('cc'.repeat(32), 'eve-telegram-v1'),
    later: task => tasks.push(task),
    consult: async (owner, job, history, sources, question, confirmed) => {
      questions.push({ owner, job, history, sources, question, confirmed });
      return 'cloud-answer';
    },
  };
  const links = telegramLinks(deps);
  const service = eveTelegram(deps);
  const flush = async () => {
    while (tasks.length) await Promise.all(tasks.splice(0));
  };
  const linkApi = async (data, who = ownerUser, scope = who, from = EVE_ORIGIN) => {
    const response = await links.linkApi(new Request(EVE_ORIGIN + '/api/eve/telegram/link', {
      method: data ? 'POST' : 'GET',
      headers: {
        origin: from,
        'content-type': 'application/json',
        [OWNER_SCOPE_HEADER]: await ownerScopeFor(scope),
      },
      body: data ? JSON.stringify(data) : undefined,
    }), async () => who);
    return { status: response.status, body: await response.json() };
  };
  const message = (text, extra = {}, sender = telegramUser) => ({
    update_id: ++update,
    message: {
      date: Math.floor(now / 1000),
      message_id: update,
      chat: { type: 'private', id: sender },
      from: { id: sender, is_bot: false },
      text,
      ...extra,
    },
  });
  const ingress = async payload => service.webhook(new Request(EVE_ORIGIN + '/api/eve/telegram/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret },
    body: JSON.stringify(payload),
  }));
  const submitMessage = async payload => {
    const response = await ingress(payload);
    await flush();
    assert.equal(response.status, 204);
  };
  const pair = async () => {
    const pending = await linkApi({ action: 'begin' });
    assert.equal(pending.body.state, 'waiting');
    const token = new URL(pending.body.url).searchParams.get('start');
    const version = pending.body.version;
    await submitMessage(message('/start ' + token));
    const code = sends.at(-1).text.match(/\d{6}/)[0];
    const linked = await linkApi({ action: 'confirm', version, code });
    assert.equal(linked.body.state, 'linked');
    return version;
  };
  return { db, sqlite, service, message, submitMessage, pair, flush, sends, edits, questions, tasks };
}

function allTelegramText(f) {
  return [...f.sends, ...f.edits].map(row => row.text).filter(text => typeof text === 'string').join('\n');
}

function installLocalFetch(t, { app, telegram, user = ownerUser }) {
  const original = globalThis.fetch;
  const calls = [];
  let currentUser = user;
  globalThis.fetch = async (input, init = {}) => {
    const rawUrl = input instanceof Request ? input.url : String(input);
    const url = new URL(rawUrl, EVE_ORIGIN);
    const method = init.method ?? (input instanceof Request ? input.method : 'GET');
    const bodyText = typeof init.body === 'string' ? init.body : undefined;
    const body = bodyText ? JSON.parse(bodyText) : null;
    const route = url.pathname === '/api/eve/telegram/device' ? 'telegram' :
      url.pathname === new URL(POOL_PATH).pathname ? 'pool' : 'unknown';
    calls.push({ route, method, action: body?.action ?? null, body, query: url.search });
    if (route === 'unknown') return original(input, init);

    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    for (const [key, value] of new Headers(init.headers ?? {}).entries()) headers.set(key, value);
    headers.set('oai-authenticated-user-id', currentUser);
    const target = route === 'telegram' ? EVE_ORIGIN + url.pathname + url.search : POOL_ORIGIN + url.pathname + url.search;
    if (method !== 'GET') headers.set('origin', route === 'telegram' ? EVE_ORIGIN : POOL_ORIGIN);
    const request = new Request(target, { method, headers, body: bodyText });
    return route === 'telegram'
      ? telegram.service.device(request, async () => currentUser)
      : app.api(request);
  };
  t.after(() => { globalThis.fetch = original; });
  return { calls, setUser: userValue => { currentUser = userValue; } };
}

function callsAsActions(calls) {
  return calls.map(call => call.route === 'telegram' ? call.action : call.action ?? call.method);
}

void test('real Telegram pool client and shared pool API complete read → quote → consent → submit → result → Telegram', async t => {
  const app = poolApp(t, { canaryReward: 0 });
  await app.grant(ownerUser, 100);
  const bob = await app.join('pool-provider-bob');
  const cy = await app.join('pool-provider-cy');
  await bob.prove();
  await cy.prove();

  const telegram = telegramFixture(t);
  const version = await telegram.pair();
  const source = 'name,qty\npublic-item,1\npublic-item,1';
  await telegram.submitMessage(telegram.message('/pool csv\n' + source));
  const ownerScope = await ownerScopeFor(ownerUser);
  const bridge = installLocalFetch(t, { app, telegram });

  const job = await readTelegramPool(ownerScope, version);
  assert.deepEqual(job, {
    ticket: job.ticket,
    kind: 'csv',
    source,
    requestId: job.requestId,
    submitted: false,
  });
  assert.match(job.ticket, /^[0-9a-f-]{36}$/);
  assert.match(job.requestId, /^[0-9a-f-]{36}$/);
  assert.deepEqual(callsAsActions(bridge.calls), ['poolRead']);

  const board = await readSharedPool(ownerScope);
  assert.equal(board.open, true);
  assert.equal(board.accepting, true);
  assert.equal(board.ownerScope, ownerScope);
  assert.equal(board.jobConsentVersion, POOL_JOB_CONSENT);
  assert.ok(Array.isArray(board.jobs));
  assert.deepEqual(callsAsActions(bridge.calls), ['poolRead', 'GET']);

  const quote = await estimateTelegramPool(ownerScope, job);
  assert.deepEqual(quote, { lots: 1, normal: { cost: 10, surcharge: 0, total: 10 } });
  const estimate = bridge.calls.at(-1);
  assert.equal(estimate.action, 'estimate');
  assert.deepEqual(estimate.body, {
    action: 'estimate', workload: EVE_POOL_WORKLOAD,
    lots: [{ agents: [CSV_POOL_AGENT], source }],
    dataScope: 'public', placement: 'grid_allowed',
  });
  assert.deepEqual(callsAsActions(bridge.calls), ['poolRead', 'GET', 'estimate']);

  // No submission is made before the person has seen the board and estimate.
  assert.equal(bridge.calls.some(call => call.action === 'submit' || call.action === 'poolStart'), false);
  const pointsBefore = await app.points(ownerUser);
  assert.equal(pointsBefore, 100);

  await startTelegramPool(ownerScope, version, job.ticket);
  assert.deepEqual(callsAsActions(bridge.calls), ['poolRead', 'GET', 'estimate', 'poolStart']);
  const submitted = await readTelegramPool(ownerScope, version);
  assert.equal(submitted.submitted, true);

  await assert.rejects(
    () => submitTelegramPool(ownerScope, job, 'wrong-consent-version'),
    error => error?.status === 403 && /明示的な同意/u.test(error.message),
  );
  assert.equal((await app.board(ownerUser)).jobs.length, 0, 'bad consent must not create a shared job');

  const accepted = await submitTelegramPool(ownerScope, job, board.jobConsentVersion);
  assert.equal(typeof accepted.jobId, 'string');
  assert.equal(accepted.cost, 10);
  assert.equal(accepted.lots, 1);
  assert.equal(await app.points(ownerUser), 90);
  const poolSubmit = bridge.calls.at(-1);
  assert.equal(poolSubmit.route, 'pool');
  assert.deepEqual(poolSubmit.body, {
    action: 'submit', requestId: job.requestId, workload: EVE_POOL_WORKLOAD,
    lots: [{ agents: [CSV_POOL_AGENT], source }],
    consentVersion: board.jobConsentVersion, acceptThirdParty: true,
    speed: 'normal', dataScope: 'public', placement: 'grid_allowed',
  });

  assert.equal(await bob.work(), 1);
  assert.equal(await cy.work(), 1);
  const result = await readTelegramPoolResult(ownerScope, job.requestId);
  assert.equal(result.state, 'done');
  assert.equal(typeof result.reply, 'string');
  assert.ok(result.reply.length > 0);
  assert.match(result.reply, /public-item/);
  assert.equal(bridge.calls.at(-1).query, '?requestId=' + encodeURIComponent(job.requestId));

  await finishTelegramPool(ownerScope, version, job.ticket, result.reply);
  await telegram.flush();
  assert.ok(allTelegramText(telegram).includes(result.reply.trim()));
  assert.equal(await readTelegramPool(ownerScope, version), null);
  const finalBoard = await app.board(ownerUser, job.requestId);
  assert.equal(finalBoard.jobs[0].status, 'done');
  assert.equal(finalBoard.results[0].status, 'verified');
  assert.deepEqual(telegram.questions, []);

  // The account identity, not a caller-supplied scope, controls both APIs.
  bridge.setUser('owner-B');
  await assert.rejects(
    () => readTelegramPool(ownerScope, version),
    error => error instanceof EveTelegramPoolError && error.status === 409,
  );
  await assert.rejects(
    () => readSharedPool(ownerScope),
    error => error instanceof EveTelegramPoolError && error.status === 409,
  );
  bridge.setUser(ownerUser);
  const otherScope = await ownerScopeFor('owner-B');
  const scopeMismatch = await app.send(ownerUser, {
    action: 'estimate', workload: EVE_POOL_WORKLOAD,
    lots: [{ agents: [CSV_POOL_AGENT], source }], dataScope: 'public', placement: 'grid_allowed',
  }, { [OWNER_SCOPE_HEADER]: otherScope });
  assert.equal(scopeMismatch.status, 409);
});

void test('browser-local shipped Eve result can be accepted before poolStart through the real Telegram contract', async t => {
  const telegram = telegramFixture(t);
  const version = await telegram.pair();
  const source = 'https://public.example/citation\n公開引用本文';
  await telegram.submitMessage(telegram.message('/pool cite\n' + source));
  const ownerScope = await ownerScopeFor(ownerUser);
  const bridge = installLocalFetch(t, { app: { api: async () => { throw new Error('shared pool must not be called'); } }, telegram });

  const job = await readTelegramPool(ownerScope, version);
  assert.equal(job.kind, 'cite');
  const localReply = runTelegramPoolLocally(job);
  assert.ok(localReply.length > 0);
  await finishTelegramPoolLocally(ownerScope, version, job.ticket, localReply);
  await telegram.flush();
  assert.ok(allTelegramText(telegram).includes(localReply.trim()));
  assert.equal(await readTelegramPool(ownerScope, version), null);
  assert.deepEqual(callsAsActions(bridge.calls), ['poolRead', 'poolLocalFinish', 'poolRead']);
  assert.deepEqual(telegram.questions, []);
});
