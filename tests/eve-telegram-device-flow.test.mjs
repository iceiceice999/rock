import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { noahSnsCipher } from '../lib/noah-sns-accounts.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { telegramLinks } from '../lib/eve-telegram-link.ts';
import { eveTelegram } from '../lib/eve-telegram.ts';

// This fixture deliberately uses the same in-memory SQLite -> D1 adapter as
// eve-telegram.test.mjs. It keeps this test local while still exercising the
// D1 prepare/bind/run/batch surface and the real owner-bound cipher.
const sql = readFileSync(new URL('../drizzle/0153_eve_telegram.sql', import.meta.url), 'utf8');
const origin = 'https://example.test';
const botId = '600001';
const user = 90807060;
const secret = 'a'.repeat(48);

function fixture(database) {
  const sqlite = database ? null : new DatabaseSync(':memory:');
  sqlite?.exec('PRAGMA foreign_keys=ON; ' + sql);
  const db = database ?? d1(sqlite).db;
  const sends = [];
  const edits = [];
  const questions = [];
  const answers = [];
  const tasks = [];
  let update = 10;
  let now = 1_800_000_000_000;
  let allowed = true;
  const bot = {
    async send(chat, text, buttons, replyTo) {
      const id = 1000 + sends.length;
      sends.push({ id, chat, text, buttons, replyTo });
      return id;
    },
    async edit(chat, id, text, buttons) {
      edits.push({ chat, id, text, buttons });
    },
    async answer(id) {
      answers.push(id);
    },
  };
  const deps = {
    db,
    now: () => now,
    secret,
    botId,
    username: 'example_eve_bot',
    bot,
    allows: async owner => allowed && owner.startsWith('owner'),
    cipher: noahSnsCipher('cc'.repeat(32), 'eve-telegram-v1'),
    later: task => tasks.push(task),
    consult: async (owner, job, history, sources, question, confirmed) => {
      questions.push({ owner, job, history, sources, question, confirmed });
      return 'クラウド回答' + questions.length;
    },
  };
  const links = telegramLinks(deps);
  // Keep the service in a single closure, while every request still reaches
  // the same D1-backed state. This mirrors the worker instance under test.
  const service = eveTelegram(deps);
  const flush = async () => {
    while (tasks.length) await Promise.all(tasks.splice(0));
  };
  const linkApi = async (data, who = 'owner-A', scope = who, from = origin) => {
    const request = new Request(origin + '/api/eve/telegram/link', {
      method: data ? 'POST' : 'GET',
      headers: {
        origin: from,
        'content-type': 'application/json',
        [OWNER_SCOPE_HEADER]: await ownerScopeFor(scope),
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    const response = await links.linkApi(request, async () => who);
    return { status: response.status, body: await response.json() };
  };
  const device = async (data, who = 'owner-A', scope = who, from = origin) => {
    const request = new Request(origin + '/api/eve/telegram/device', {
      method: 'POST',
      headers: {
        origin: from,
        'content-type': 'application/json',
        [OWNER_SCOPE_HEADER]: await ownerScopeFor(scope),
      },
      body: JSON.stringify(data),
    });
    const response = await service.device(request, async () => who);
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  };
  const message = (text, extra = {}, sender = user) => ({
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
  const reply = id => ({
    message_id: id,
    date: Math.floor(now / 1000),
    chat: { type: 'private', id: user },
    from: { id: +botId, is_bot: true },
  });
  const callback = (id, data) => ({
    update_id: ++update,
    callback_query: {
      id: 'cb' + update,
      from: { id: user, is_bot: false },
      message: reply(id),
      data,
    },
  });
  const ingress = async (payload, key = secret) => service.webhook(new Request(origin + '/api/eve/telegram/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': key },
    body: JSON.stringify(payload),
  }));
  const submit = async (...args) => {
    const response = await ingress(...args);
    await flush();
    assert.equal(response.status, 204);
  };
  const begin = async () => {
    const pending = await linkApi({ action: 'begin' });
    assert.equal(pending.body.state, 'waiting');
    const token = new URL(pending.body.url).searchParams.get('start');
    assert.match(token, /^[a-f0-9]{32}$/);
    return { token, version: pending.body.version };
  };
  const pair = async () => {
    const { token, version } = await begin();
    await submit(message('/start ' + token));
    const code = sends.at(-1).text.match(/\d{6}/)[0];
    const done = await linkApi({ action: 'confirm', version, code });
    assert.equal(done.body.state, 'linked');
    return version;
  };
  return {
    db,
    sqlite,
    cipher: deps.cipher,
    bot,
    deps,
    service,
    linkApi,
    device,
    message,
    reply,
    callback,
    ingress,
    submit,
    begin,
    pair,
    flush,
    tasks,
    sends,
    edits,
    questions,
    answers,
    advance: ms => { now += ms; },
    disable: () => { allowed = false; },
  };
}

function allBotText(fixtureValue) {
  return [...fixtureValue.sends, ...fixtureValue.edits]
    .map(item => item.text)
    .filter(value => typeof value === 'string')
    .join('\n');
}

function assertNotOk(result) {
  assert.notEqual(result.body?.ok, true, `unexpected success: ${JSON.stringify(result)}`);
}

async function claimLocal(fixtureValue, version) {
  const result = await fixtureValue.device({ action: 'claim', version });
  assert.equal(result.status, 200);
  assert.ok(result.body?.job, 'a local request should be claimable');
  assert.equal(typeof result.body.job.ticket, 'string');
  assert.ok(Array.isArray(result.body.job.messages));
  assert.ok(result.body.job.messages.every(message =>
    (message.role === 'user' || message.role === 'assistant') && typeof message.content === 'string'));
  return result.body.job;
}

async function finishLocal(fixtureValue, version, job, reply) {
  const result = await fixtureValue.device({
    action: 'finish', version, ticket: job.ticket, reply,
  });
  await fixtureValue.flush();
  assert.deepEqual(result.body, { ok: true });
  return result;
}

void test('device API keeps local Telegram turns linked, encrypted, and D1-backed', async () => {
  const f = fixture();
  const version = await f.pair();

  // The device worker is owner-scoped and same-origin protected just like the
  // link API. A bad scope must not reveal whether a queue item exists.
  assert.equal((await f.device({ action: 'claim', version }, 'owner-A', 'owner-B')).status, 409);
  assert.equal((await f.device({ action: 'claim', version }, 'owner-A', 'owner-A', 'https://other.test')).status, 403);

  await f.submit(f.message('/local'));
  assert.equal((await f.device({ action: 'claim', version })).body.job, null);

  await f.submit(f.message('/local 最初のローカル質問'));
  const first = await claimLocal(f, version);
  assert.ok(first.messages.some(message => message.role === 'user' && message.content === '最初のローカル質問'));
  await finishLocal(f, version, first, '最初のローカル回答');
  assert.equal(f.questions.length, 0, 'local work must never call the cloud consult dependency');
  assert.match(allBotText(f), /最初のローカル回答/);

  // Ordinary text continues the local thread and carries the prior answer as
  // EveChatMessage history; it is not silently diverted to cloud inference.
  await f.submit(f.message('ローカルの続き'));
  const continuation = await claimLocal(f, version);
  const continuationText = JSON.stringify(continuation.messages);
  assert.match(continuationText, /ローカルの続き/);
  assert.match(continuationText, /最初のローカル回答/);
  await finishLocal(f, version, continuation, '続きのローカル回答');
  assert.equal(f.questions.length, 0);

  // /last is a read of the saved answer, not a new job or a cloud call.
  const beforeLast = f.sends.length + f.edits.length;
  await f.submit(f.message('/last'));
  assert.equal((await f.device({ action: 'claim', version })).body.job, null);
  assert.ok(f.sends.length + f.edits.length > beforeLast);
  assert.match(allBotText(f), /続きのローカル回答/);

  // /cancel removes a queued local request before the device claims it.
  await f.submit(f.message('/local 取り消すローカル質問'));
  await f.submit(f.message('/cancel'));
  assert.equal((await f.device({ action: 'claim', version })).body.job, null);

  // /new drops the previous context, while /local still starts a fresh local
  // request. No old local answer may leak into the new messages array.
  await f.submit(f.message('/new'));
  await f.submit(f.message('/local 新しいローカル質問'));
  const fresh = await claimLocal(f, version);
  const freshText = JSON.stringify(fresh.messages);
  assert.match(freshText, /新しいローカル質問/);
  assert.doesNotMatch(freshText, /最初のローカル回答|続きのローカル回答/);
  await finishLocal(f, version, fresh, '新しいローカル回答');

  // /cloud starts a new session. The next ordinary message is the only one
  // allowed to reach consult, and its history cannot contain local material.
  const cloudBefore = f.questions.length;
  await f.submit(f.message('/cloud'));
  await f.submit(f.message('クラウド側の新規質問'));
  assert.equal(f.questions.length, cloudBefore + 1);
  const cloud = f.questions.at(-1);
  assert.equal(cloud.question, 'クラウド側の新規質問');
  assert.equal(cloud.history.some(message => message.content.includes('ローカル')), false);

  // eve_telegram_turns is the durable D1 substitute. Inputs/results must be
  // ciphertext, never the private question or either local answer in clear.
  const raw = JSON.stringify(f.sqlite.prepare('SELECT input,result FROM eve_telegram_turns').all());
  assert.doesNotMatch(raw, /最初のローカル質問|最初のローカル回答|新しいローカル回答/);
});

void test('local batch delivery, replay deduplication, and one-shot completion', async () => {
  const f = fixture();
  const version = await f.pair();
  await f.submit(f.message('/local'));

  await f.submit(f.message('/batch まとめる一通目'));
  await f.submit(f.message('まとめる二通目'));
  const prompt = [...f.sends, ...f.edits].at(-1);
  const submitButton = prompt?.buttons?.flat().find(button => button.data.endsWith(':submit'));
  assert.ok(prompt && submitButton, 'batch state must expose a submit button');
  await f.submit(f.callback(prompt.id, submitButton.data));
  const batch = await claimLocal(f, version);
  const batchText = JSON.stringify(batch.messages);
  assert.match(batchText, /まとめる一通目/);
  assert.match(batchText, /まとめる二通目/);
  await finishLocal(f, version, batch, 'まとめたローカル回答');
  assert.equal(f.questions.length, 0);

  // Replaying the exact Telegram update is harmless. It cannot create a
  // second queue item or a second external/local delivery.
  const replay = f.message('/local 再送しても一度だけ');
  await Promise.all([f.submit(replay), f.submit(replay)]);
  const queued = await claimLocal(f, version);
  assert.equal((await f.device({ action: 'claim', version })).body.job, null);
  await finishLocal(f, version, queued, '再送の回答');
  assertNotOk(await f.device({ action: 'finish', version, ticket: queued.ticket, reply: '重複回答' }));
  assert.equal(f.questions.length, 0);
});

void test('pool CSV/citation jobs expose only direct public material and never mix chat', async () => {
  const f = fixture();
  const version = await f.pair();

  // Establish private conversation state first. Pool source must still be
  // exactly the text after /pool <kind>, with no history or hidden transcript.
  await f.submit(f.message('/local private conversation should not enter pool'));
  const privateJob = await claimLocal(f, version);
  await finishLocal(f, version, privateJob, 'private answer must not enter pool');
  const cloudCalls = f.questions.length;

  const csvPayload = f.message('/pool csv\npublic-row-1\npublic-row-2');
  await f.submit(csvPayload);
  await f.submit(csvPayload);
  const csvRead = await f.device({ action: 'poolRead', version });
  assert.equal(csvRead.status, 200);
  assert.ok(csvRead.body?.job);
  assert.equal(csvRead.body.job.kind, 'csv');
  assert.equal(csvRead.body.job.source, 'public-row-1\npublic-row-2');
  assert.equal(typeof csvRead.body.job.requestId, 'string');
  assert.equal(csvRead.body.job.submitted, false);
  assert.doesNotMatch(csvRead.body.job.source, /private|conversation|answer/);
  assert.equal(f.questions.length, cloudCalls, 'pool ingestion must not invoke cloud inference');

  assert.deepEqual((await f.device({ action: 'poolStart', version, ticket: csvRead.body.job.ticket })).body, { ok: true });
  assertNotOk(await f.device({ action: 'poolStart', version, ticket: csvRead.body.job.ticket }));
  assert.deepEqual((await f.device({
    action: 'poolFinish', version, ticket: csvRead.body.job.ticket, reply: 'CSVを受理しました',
  })).body, { ok: true });
  assertNotOk(await f.device({
    action: 'poolFinish', version, ticket: csvRead.body.job.ticket, reply: '再送のCSV回答',
  }));
  assert.equal((await f.device({ action: 'poolRead', version })).body.job, null);

  const citePayload = f.message('/pool cite\nhttps://public.example/source\n公開引用本文');
  await f.submit(citePayload);
  const citeRead = await f.device({ action: 'poolRead', version });
  assert.equal(citeRead.body.job.kind, 'cite');
  assert.equal(citeRead.body.job.source, 'https://public.example/source\n公開引用本文');
  assert.equal(citeRead.body.job.submitted, false);
  assert.deepEqual((await f.device({ action: 'poolStart', version, ticket: citeRead.body.job.ticket })).body, { ok: true });
  assert.deepEqual((await f.device({ action: 'poolFail', version, ticket: citeRead.body.job.ticket })).body, { ok: true });
  assertNotOk(await f.device({ action: 'poolFail', version, ticket: citeRead.body.job.ticket }));
  assert.equal((await f.device({ action: 'poolRead', version })).body.job, null);
  assert.equal(f.questions.length, cloudCalls);
});

void test('device tickets cannot cross owners, expiry, duplicate finish, or unlink', async () => {
  const f = fixture();
  const version = await f.pair();
  await f.submit(f.message('/local owner-bound question'));
  const job = await claimLocal(f, version);

  // The authenticated owner is authoritative even when the supplied scope is
  // syntactically valid. A different owner cannot claim or finish this ticket.
  assertNotOk(await f.device({ action: 'finish', version, ticket: job.ticket, reply: 'wrong owner' }, 'owner-B', 'owner-B'));
  const wrongClaim = await f.device({ action: 'claim', version }, 'owner-B', 'owner-B');
  assert.equal(wrongClaim.body?.job ?? null, null);
  assert.ok(wrongClaim.status >= 400 || wrongClaim.body?.job === null);

  // Revoke cascades the Telegram turn and invalidates a ticket already handed
  // to the local device. No late result may be delivered after /stop.
  await f.submit(f.message('/stop'));
  assertNotOk(await f.device({ action: 'finish', version, ticket: job.ticket, reply: 'after revoke' }));
  assert.doesNotMatch(allBotText(f), /after revoke/);

  // A fresh link demonstrates one-shot finish and TTL enforcement separately.
  const next = await f.pair();
  await f.submit(f.message('/local expiring question'));
  const expiring = await claimLocal(f, next);
  f.advance(86_400_001);
  assertNotOk(await f.device({ action: 'finish', version: next, ticket: expiring.ticket, reply: 'after expiry' }));

  await f.submit(f.message('/stop'));
  const live = await f.pair();
  await f.submit(f.message('/local one-shot question'));
  const oneShot = await claimLocal(f, live);
  await finishLocal(f, live, oneShot, 'first completion');
  assertNotOk(await f.device({ action: 'finish', version: live, ticket: oneShot.ticket, reply: 'second completion' }));
  assert.doesNotMatch(allBotText(f), /second completion/);
  assert.equal(f.questions.length, 0, 'all local-only paths must keep cloud inference at zero');
});

void test('claim and finish are single-winner races, and cancel invalidates a claimed local ticket', async () => {
  const f = fixture();
  const version = await f.pair();
  await f.submit(f.message('/local concurrent question'));

  const claims = await Promise.all([
    f.device({ action: 'claim', version }),
    f.device({ action: 'claim', version }),
  ]);
  const claimed = claims.filter(result => result.body?.job);
  assert.equal(claimed.length, 1, 'only one concurrent device may claim the turn');
  assert.equal(claims.filter(result => result.body?.job === null).length, 1);
  const ticket = claimed[0].body.job.ticket;

  const finishes = await Promise.all([
    f.device({ action: 'finish', version, ticket, reply: '競合完了' }),
    f.device({ action: 'finish', version, ticket, reply: '競合重複' }),
  ]);
  assert.equal(finishes.filter(result => result.body?.ok === true).length, 1);
  assert.equal(finishes.filter(result => result.status === 409).length, 1);
  await f.flush();
  const delivered = ['競合完了', '競合重複'].filter(text => allBotText(f).includes(text));
  assert.equal(delivered.length, 1, 'exactly one of the concurrent finishes may be delivered');

  // A cancel after a device has already read the ticket still wins. The
  // original ticket cannot write an answer to Telegram after cancellation.
  await f.submit(f.message('/local cancel-after-claim'));
  const cancelled = await claimLocal(f, version);
  await f.submit(f.message('/cancel'));
  const late = await f.device({ action: 'finish', version, ticket: cancelled.ticket, reply: 'cancelled late answer' });
  assertNotOk(late);
  await f.flush();
  assert.doesNotMatch(allBotText(f), /cancelled late answer/);
  assert.equal(f.questions.length, 0);
});

void test('a failed device result edit is retried without a second send or inference', async () => {
  const f = fixture();
  const version = await f.pair();
  await f.submit(f.message('/local retryable edit'));
  const job = await claimLocal(f, version);
  const goodEdit = f.bot.edit.bind(f.bot);
  let failed = false;
  f.bot.edit = async (...args) => {
    if (!failed) {
      failed = true;
      throw new Error('temporary edit failure');
    }
    return goodEdit(...args);
  };
  const beforeSends = f.sends.length;
  await finishLocal(f, version, job, 'retryable local answer');
  assert.equal(f.sends.length, beforeSends);
  assert.equal(f.edits.some(edit => edit.text.includes('retryable local answer')), false);

  f.advance(30_001);
  await f.service.sweep();
  await f.flush();
  assert.equal(f.sends.length, beforeSends, 'retry must edit the saved Telegram message, not send a new one');
  assert.equal(f.edits.filter(edit => edit.text.includes('retryable local answer')).length, 1);
  assert.equal(f.questions.length, 0);
});

void test('poolLocalFinish accepts a browser result only before shared-pool submission', async () => {
  const f = fixture();
  const version = await f.pair();
  await f.submit(f.message('/pool cite\nhttps://public.example/source\n公開引用本文'));
  const pending = await f.device({ action: 'poolRead', version });
  assert.ok(pending.body?.job);

  const local = await f.device({
    action: 'poolLocalFinish', version, ticket: pending.body.job.ticket, reply: 'ブラウザ内で整理した引用結果',
  });
  assert.deepEqual(local.body, { ok: true });
  await f.flush();
  assert.match(allBotText(f), /ブラウザ内で整理した引用結果/);
  assert.equal((await f.device({ action: 'poolRead', version })).body.job, null);
  assert.notEqual((await f.device({
    action: 'poolLocalFinish', version, ticket: pending.body.job.ticket, reply: '再送結果',
  })).body?.ok, true);
});

void test('an overlapping read-only Telegram command cannot discard the device answer', async () => {
  const f = fixture();
  const version = await f.pair();
  await f.submit(f.message('/local 読み取りと重なった質問'));
  const { body: { job } } = await f.device({ action: 'claim', version });
  let release, began;
  const started = new Promise(resolve => { began = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const original = f.bot.send.bind(f.bot);
  f.bot.send = async (...args) => { began(); await gate; return original(...args); };
  const reading = f.submit(f.message('/usage'));
  await started;
  const saving = f.device({ action: 'finish', version, ticket: job.ticket, reply: '元の回答' });
  setTimeout(() => release(), 35);
  await reading;
  assert.equal((await saving).body.ok, true);
  await f.flush();
  assert.equal(f.edits.filter(edit => edit.text === '元の回答').length, 1);
  assert.equal(f.questions.length, 0);
});

void test('only the original receipt can recover a lost claim response, and only until completion', async () => {
  const f = fixture();
  const version = await f.pair();
  await f.submit(f.message('/local 通信テスト'));
  const claim = { action: 'claim', version, receipt: crypto.randomUUID() };
  const initial = await f.device(claim);
  assert.ok(initial.body.job.ticket);
  assert.equal((await f.device({ ...claim, receipt: crypto.randomUUID() })).body.job, null);
  assert.equal((await f.device({ action: 'claim', version })).body.job, null);
  const recovered = await f.device(claim);
  assert.deepEqual(recovered.body, initial.body);
  await finishLocal(f, version, recovered.body.job, '端末の返事');
  assert.equal((await f.device(claim)).body.job, null);
  assert.equal(f.edits.filter(edit => edit.text === '端末の返事').length, 1);
  assert.equal(f.questions.length, 0);
});
