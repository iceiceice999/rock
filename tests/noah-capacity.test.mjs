import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { world, familyId, hostOf, uuid, rpcs } from './fixtures/noah/connect-world.mjs';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { NOAH_CONNECT_MENU_HEADER } from '../lib/noah-connect-menu.ts';
import { NOAH_CAPACITY_RETRY, noahCapacityHint, withNoahCapacityRetry } from '../lib/noah-capacity.ts';
import { NOAH_ASK_LIMITS } from '../lib/noah-limits.ts';
import { createNoahAskService } from '../lib/noah-ask.ts';
import { NOAH_BROWSER_DAILY, NOAH_BROWSER_QUOTA_MESSAGE } from '../lib/noah-browser-quota.ts';

const definition = tool('lookup', true, { inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string' } } } });
const headers = { [NOAH_CONNECT_MENU_HEADER]: '1' };

void test('only a pre-dispatch refusal for the current owner schedules a retry', async () => {
  const refused = { status: 429, body: { ownerScope: 'owner', ...noahCapacityHint(0, 59_900) } };
  const signal = new AbortController().signal;
  let attempts = 0, now = 0;
  const waits = [];
  const accepted = { status: 202, body: { ownerScope: 'owner', state: 'queued' } };
  const options = {
    signal, ownerScope: 'owner', now: () => now, random: () => 0.5,
    wait: async (ms) => { waits.push(ms); now += ms; },
  };
  assert.equal(await withNoahCapacityRetry(async () => ++attempts === 1 ? refused : accepted, options), accepted);
  assert.deepEqual(waits, [60_500]);
  for (const reply of [
    { ...refused, status: 503 },
    { ...refused, body: { ...refused.body, ownerScope: 'another' } },
    { ...refused, body: { ownerScope: 'owner', retryAfterSeconds: 60 } },
    { status: 409, body: { ownerScope: 'owner', error: 'stale' } },
    { status: 200, body: { ownerScope: 'owner', state: 'unknown' } },
    { ...refused, body: { ...refused.body, retryAfterSeconds: 86_400 } },
  ]) {
    attempts = 0;
    assert.equal(await withNoahCapacityRetry(async () => { attempts++; return reply; }, options), reply);
    assert.equal(attempts, 1);
  }
  attempts = 0;
  await assert.rejects(withNoahCapacityRetry(async () => { attempts++; throw new Error('connection lost'); }, options), /connection lost/);
  assert.equal(attempts, 1);
  attempts = 0;
  const controller = new AbortController();
  await assert.rejects(withNoahCapacityRetry(async () => { attempts++; return refused; }, {
    ...options, signal: controller.signal, onWait: () => controller.abort(),
    wait: async (_ms, signal) => signal.throwIfAborted(),
  }), { name: 'AbortError' });
  assert.equal(attempts, 1);
});

void test('a hidden tab defers the retry and aborting it prevents any further submission', async () => {
  const page = Object.assign(new EventTarget(), { visibilityState: 'hidden' });
  const blocked = { status: 429, body: { ownerScope: 'owner', ...noahCapacityHint(0, 1_000) } };
  const done = { status: 202, body: { ownerScope: 'owner' } };
  const options = { ownerScope: 'owner', page, wait: async () => {} };
  let sends = 0;
  const pending = withNoahCapacityRetry(async () => ++sends === 1 ? blocked : done, { ...options, signal: new AbortController().signal });
  await setImmediate();
  assert.equal(sends, 1);
  page.visibilityState = 'visible';
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(await pending, done);
  assert.equal(sends, 2);

  sends = 0;
  page.visibilityState = 'hidden';
  const controller = new AbortController();
  const canceled = withNoahCapacityRetry(async () => { sends++; return blocked; }, { ...options, signal: controller.signal });
  const rejected = assert.rejects(canceled, { name: 'AbortError' });
  await setImmediate();
  controller.abort();
  page.visibilityState = 'visible';
  page.dispatchEvent(new Event('visibilitychange'));
  await rejected;
  assert.equal(sends, 1);
});

function serializeBatches(db) {
  const batch = db.batch.bind(db);
  let previous = Promise.resolve();
  db.batch = statements => {
    const next = previous.then(() => batch(statements));
    previous = next.catch(() => {});
    return next;
  };
}

void test('connect returns tool menus from the requesting owner’s handshake only', async t => {
  const first = mcpServer({ tools: [tool('first_tool')] });
  const second = mcpServer({ tools: [tool('second_tool')] });
  const w = await world(t, { [hostOf(1)]: mcpServer({ tools: [definition] }) }, {
    extra: { ownerFetch: async owner => owner === 'owner-a' ? first.fetch : second.fetch },
  });
  const a = w.as('owner-a'), b = w.as('owner-b');
  const [x, y] = await Promise.all([
    a.connect(familyId(1), uuid(1), undefined, headers), b.connect(familyId(1), uuid(2), undefined, headers),
  ]);
  assert.deepEqual(x.body.toolMenu.tools.map(item => item.name), ['first_tool']);
  assert.deepEqual(y.body.toolMenu.tools.map(item => item.name), ['second_tool']);
  assert.equal((await b.get(uuid(1))).status, 404);
  assert.equal((await b.tools(uuid(1))).status, 404);
  const replay = await a.connect(familyId(1), uuid(1), undefined, headers);
  assert.equal(replay.body.state, 'connected');
  assert.equal(replay.body.toolMenu, undefined);
  for (const endpoint of [first, second]) assert.equal(rpcs(endpoint).filter(op => op === 'initialize').length, 1);
});

void test('racing admissions remain within the host limit and publish a before-dispatch retry time', async t => {
  const server = mcpServer({ tools: [definition] });
  const w = await world(t, { [hostOf(1)]: server });
  serializeBatches(w.f.db);
  w.f.sql.exec('CREATE TABLE rockstar_account_rate_limits (request_key TEXT, window INTEGER, attempts INTEGER, PRIMARY KEY(request_key, window))');
  const participants = Array.from({ length: 60 }, (_, index) => ({
    user: w.as(`noah-browser:race-${index}`), agent: familyId(1), connection: uuid(index + 1), job: uuid(index + 61),
  }));
  for (const p of participants) {
    const response = await p.user.connect(p.agent, p.connection, undefined, headers);
    assert.equal(response.body.state, 'connected');
    p.form = { tool: definition.name, toolSha256: response.body.toolMenu.tools[0].sha256, input: { query: 'q' } };
  }
  assert.equal(rpcs(server).filter(op => op === 'initialize').length, 60);
  w.f.advance(60_000);
  const accepted = await Promise.all(participants.map(p => p.user.ask({ id: p.job, connectionId: p.connection, form: p.form })));
  assert.equal(accepted.filter(r => r.status === 202).length, NOAH_ASK_LIMITS.hostPerMinute);
  const refused = accepted.map((result, index) => ({ ...result, index })).filter(r => r.status === 429);
  assert.equal(refused.length, participants.length - NOAH_ASK_LIMITS.hostPerMinute);
  for (const r of refused) {
    assert.equal(r.body.retry, NOAH_CAPACITY_RETRY);
    assert.equal(r.body.retryAfterSeconds, 60);
    assert.equal(r.headers.get('Retry-After'), '60');
    assert.equal((await participants[r.index].user.askGet(participants[r.index].job)).status, 404);
  }
  assert.equal(w.asked().length, NOAH_ASK_LIMITS.hostPerMinute);
  assert.equal(w.f.sql.prepare("SELECT attempts FROM rockstar_account_rate_limits WHERE request_key='noah-quota:asks'").get().attempts, NOAH_ASK_LIMITS.hostPerMinute);
  assert.equal(w.f.sql.prepare('SELECT user_count FROM noah_probe_hosts WHERE host=?').get(hostOf(1)).user_count, NOAH_ASK_LIMITS.hostPerMinute);
  assert.equal(rpcs(server).filter(op => op === 'tools/call').length, NOAH_ASK_LIMITS.hostPerMinute);
  const index = refused[0].index, p = participants[index];
  const connection = await p.user.get(p.connection);
  await p.user.act(p.connection, 'disconnect', connection.body.revision);
  w.f.advance(60_000);
  assert.equal((await p.user.ask({ id: p.job, connectionId: p.connection, form: p.form })).status, 409);
  assert.equal(rpcs(server).filter(op => op === 'tools/call').length, NOAH_ASK_LIMITS.hostPerMinute);
});

void test('100 simultaneous replays debit one browser ask and one provider handshake; a quota loser debits neither', async t => {
  const server = mcpServer({ tools: [definition] });
  const w = await world(t, { [hostOf(1)]: server });
  serializeBatches(w.f.db);
  w.f.sql.exec('CREATE TABLE rockstar_account_rate_limits (request_key TEXT, window INTEGER, attempts INTEGER, PRIMARY KEY(request_key, window))');
  const quota = () => w.f.sql.prepare("SELECT attempts FROM rockstar_account_rate_limits WHERE request_key='noah-quota:asks'").get()?.attempts;
  const host = () => w.f.sql.prepare('SELECT user_count FROM noah_probe_hosts WHERE host=?').get(hostOf(1)).user_count;
  const owner = w.as('noah-browser:replay-owner'), connection = uuid(1);
  const connected = await owner.connect(familyId(1), connection, undefined, headers);
  const request = { id: uuid(2), connectionId: connection, form: {
    tool: definition.name, toolSha256: connected.body.toolMenu.tools[0].sha256, input: { query: 'value' },
  } };
  assert.equal(host(), 1);
  const replies = await Promise.all(Array.from({ length: 100 }, () => owner.ask(request)));
  assert.equal(replies.filter(r => r.status === 202).length, 1);
  assert.equal(replies.filter(r => r.status === 200).length, 99);
  assert.equal(quota(), 1);
  assert.equal(host(), 2);
  assert.equal(w.asked().length, 1);
  assert.equal(rpcs(server).filter(op => op === 'tools/call').length, 1);
  assert.equal(w.f.sql.prepare('SELECT COUNT(*) AS n FROM work_jobs').get().n, 1);

  // Any failure after the Ask insert must roll back the Work, Ask and both ledgers.
  w.f.hooks.fail = sql => sql.includes('INSERT INTO noah_probe_hosts');
  const interrupted = await owner.ask({ ...request, id: uuid(99) });
  delete w.f.hooks.fail;
  assert.equal(interrupted.status, 503);
  assert.equal(interrupted.body.retry, undefined);
  assert.equal(w.asked().length, 1);
  assert.equal(w.f.sql.prepare('SELECT COUNT(*) AS n FROM work_jobs').get().n, 1);
  assert.equal(quota(), 1);
  assert.equal(host(), 2);

  w.f.sql.prepare("UPDATE rockstar_account_rate_limits SET attempts=? WHERE request_key='noah-quota:asks'").run(NOAH_BROWSER_DAILY.asks - 1);
  const racers = await Promise.all([owner.ask({ ...request, id: uuid(3) }), owner.ask({ ...request, id: uuid(4) })]);
  assert.equal(racers.filter(r => r.status === 202).length, 1);
  const refused = racers.find(r => r.status === 429);
  assert.equal(refused.body.error, NOAH_BROWSER_QUOTA_MESSAGE);
  assert.equal(refused.body.retry, undefined);
  assert.equal(quota(), NOAH_BROWSER_DAILY.asks);
  assert.equal(host(), 3);
  assert.equal(w.asked().length, 2);
  assert.equal(rpcs(server).filter(op => op === 'tools/call').length, 2);
  assert.equal(w.f.sql.prepare('SELECT COUNT(*) AS n FROM work_jobs').get().n, 2);
});

void test('resuming an accepted device wait uses the current provider window and preserves a pre-tool Retry-After', async t => {
  const owner = 'capacity-owner';
  let reachFirst, releaseFirst;
  const firstReached = new Promise(resolve => { reachFirst = resolve; });
  const holdFirst = new Promise(resolve => { releaseFirst = resolve; });
  const first = mcpServer({ tools: [definition], before: async request => {
    if (request?.method === 'tools/call') { reachFirst(); await holdFirst; }
  } });
  const next = mcpServer({ tools: [definition] });
  const w = await world(t, { [hostOf(1)]: first, [hostOf(2)]: next }, { planLimits: { open: true, source: null, deviceActive: { phone: 1, maicon: 1 } } });
  serializeBatches(w.f.db);
  const user = w.as(owner), service = createNoahAskService(user.deps);
  const a = await user.connect(familyId(1), uuid(1), undefined, headers);
  const b = await user.connect(familyId(2), uuid(2), undefined, headers);
  assert.equal(a.body.state, 'connected', JSON.stringify(a.body));
  assert.equal(b.body.state, 'connected', JSON.stringify(b.body));
  const form = (id, connection) => ({
    id: uuid(id), connectionId: connection.body.id, tool: definition.name, toolSha256: connection.body.toolMenu.tools[0].sha256,
    input: { query: 'value' }, confirm: false, screen: 'narrow',
  });
  const provider = () => w.f.sql.prepare('SELECT not_before,user_count FROM noah_probe_hosts WHERE host=?').get(hostOf(2));
  const opened = await service.ask(owner, false, form(3, a));
  const running = opened.run();
  try {
    await firstReached;
    const waiting = await service.ask(owner, false, form(4, b));
    assert.equal(waiting.status, 202);
    assert.equal(waiting.body.waiting, true);
    await waiting.run();
    assert.equal(provider().user_count, 1, 'only the connection handshake has been counted for the waiting provider');
    w.f.sql.prepare('UPDATE noah_probe_hosts SET not_before=? WHERE host=?').run(w.f.time() + 30_000, hostOf(2));
  } finally {
    releaseFirst();
    await running;
  }
  const getRow = () => w.asked('id=?', uuid(4))[0];
  assert.equal(getRow().state, 'queued');
  assert.equal(provider().user_count, 1);
  assert.equal(rpcs(next).filter(op => op === 'initialize').length, 1);

  w.f.advance(30_000);
  Object.assign(next.options, { status: 429, statusHeaders: { 'retry-after': '30' } });
  await service.resume(owner);
  assert.equal(getRow().state, 'queued');
  assert.equal(getRow().tool_calls, 0);
  assert.ok(w.work(getRow().work_id).noahRemote.waiting);
  assert.equal(provider().not_before, w.f.time() + 30_000);
  assert.equal(provider().user_count, 2);

  w.f.advance(30_000);
  delete next.options.status;
  await Promise.all([service.resume(owner), service.resume(owner)]);
  assert.equal(getRow().state, 'succeeded');
  assert.equal(rpcs(next).filter(op => op === 'tools/call').length, 1);
  assert.equal(provider().user_count, 1, 'the successful claim spends only one slot in the new minute');
  assert.equal(w.work(getRow().work_id).noahRemote.waiting, undefined);
});

void test('the ready provider uses the device while an older provider is in Retry-After', async t => {
  const owner = 'capacity-owner';
  let reachReady, releaseReady;
  const readyReached = new Promise(resolve => { reachReady = resolve; });
  const holdReady = new Promise(resolve => { releaseReady = resolve; });
  const blocked = mcpServer({ tools: [definition] });
  const ready = mcpServer({ tools: [definition], before: async request => {
    if (request?.method === 'tools/call') { reachReady(); await holdReady; }
  } });
  const options = { planLimits: { open: true, source: null, deviceActive: { phone: 1, maicon: 1 } } };
  const w = await world(t, { [hostOf(1)]: blocked, [hostOf(2)]: ready }, options);
  serializeBatches(w.f.db);
  const user = w.as(owner), service = createNoahAskService(user.deps);
  const a = await user.connect(familyId(1), uuid(1), undefined, headers);
  const b = await user.connect(familyId(2), uuid(2), undefined, headers);
  const submit = (id, connection) => service.ask(owner, false, {
    id: uuid(id), connectionId: connection.body.id, tool: definition.name,
    toolSha256: connection.body.toolMenu.tools[0].sha256, input: { query: 'value' }, confirm: false, screen: 'narrow',
  });
  const [olderId, laterId] = [uuid(3), uuid(4)];
  const askRow = id => w.asked('id=?', id)[0];
  const older = await submit(3, a);
  Object.assign(blocked.options, { status: 429, statusHeaders: { 'retry-after': '8' } });
  await older.run();
  assert.equal(askRow(olderId).state, 'queued');
  assert.equal(askRow(olderId).tool_calls, 0);

  const later = await submit(4, b);
  assert.equal(later.status, 202);
  assert.equal(later.body.waiting, undefined);
  const running = later.run();
  try {
    await readyReached;
    assert.equal(askRow(laterId).state, 'running');
    assert.equal(askRow(olderId).state, 'queued');
    assert.equal(rpcs(blocked).filter(op => op === 'initialize').length, 2);

    w.f.advance(8_000);
    delete blocked.options.status;
    await service.resume(owner);
    assert.equal(askRow(olderId).state, 'queued', 'the now-ready older request does not overtake the running job');
  } finally {
    releaseReady();
    await running;
  }
  assert.equal(askRow(laterId).state, 'succeeded');
  assert.equal(askRow(olderId).state, 'succeeded');
  for (const server of [blocked, ready]) assert.equal(rpcs(server).filter(op => op === 'tools/call').length, 1);
});

async function cohort(t, hostCount) {
  const people = 1_000;
  const servers = Object.fromEntries(Array.from({ length: hostCount }, (_, index) => [hostOf(index + 1), mcpServer({
    tools: [definition],
    call: params => ({ content: [{ type: 'text', text: `result:${params.arguments.query}` }] }),
  })]));
  const w = await world(t, servers);
  serializeBatches(w.f.db);
  const start = w.f.time(), timers = [], background = [];
  let settled = 0, autoRetries = 0, menuReads = 0, inFlight = 0;
  t.mock.method(globalThis, 'fetch', async () => { throw Error('Real network requests disabled'); });
  const send = async action => {
    inFlight++;
    try { return await action(); } finally { inFlight--; }
  };
  const participants = Array.from({ length: people }, (_, index) => {
    const owner = `cohort-${index}`;
    return { index, owner, person: w.as(owner, { waitUntil: p => background.push(p) }), agent: familyId(index % hostCount + 1), connection: uuid(index + 1), job: uuid(index + people + 1) };
  });
  const runs = participants.map(async p => {
    const ownerScope = await send(() => ownerScopeFor(p.owner)), signal = new AbortController().signal;
    // Reproducible jitter varies between participants and retries. Advance only the shared synthetic clock.
    let seed = p.index + 1;
    const options = {
      ownerScope, signal, now: w.f.time,
      random: () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 0x1_0000_0000),
      wait: (ms) => new Promise(resolve => { timers.push({ at: w.f.time() + ms, resolve }); autoRetries++; }),
    };
    const connected = await withNoahCapacityRetry(previous => send(() => previous
      ? p.person.act(p.connection, 'retry', previous.body.revision ?? previous.body.connection.revision, headers)
      : p.person.connect(p.agent, p.connection, undefined, headers)), { ...options, connection: true });
    assert.equal(connected.body.state, 'connected', JSON.stringify(connected.body));
    assert.ok(connected.body.pass?.number);
    const menu = connected.body.toolMenu ?? await withNoahCapacityRetry(async () => {
      menuReads++;
      return send(() => p.person.tools(p.connection, 'lookup'));
    }, options).then(r => r.body);
    const item = menu.tools[0];
    assert.ok(item?.usable);
    const request = { id: p.job, connectionId: p.connection, form: { tool: item.name, toolSha256: item.sha256, input: { query: `person-${p.index}` } }, screen: 'narrow' };
    const result = await withNoahCapacityRetry(() => send(() => p.person.ask(request)), options);
    assert.equal(result.status, 202, JSON.stringify(result.body));
  }).map(run => run.finally(() => { settled++; }));
  const results = Promise.allSettled(runs);
  while (settled < people) {
    await setImmediate();
    while (background.length) await Promise.all(background.splice(0));
    assert.ok(w.f.sql.prepare('SELECT MAX(user_count) AS n FROM noah_probe_hosts').get().n <= NOAH_ASK_LIMITS.hostHandshakes);
    if (inFlight || !timers.length) continue;
    const next = Math.min(...timers.map(timer => timer.at));
    w.f.advance(next - w.f.time());
    for (let index = timers.length - 1; index >= 0; index--) {
      if (timers[index].at <= next) timers.splice(index, 1)[0].resolve();
    }
  }
  while (background.length) await Promise.all(background.splice(0));
  const errors = (await results).filter(result => result.status === 'rejected');
  assert.deepEqual(errors.slice(0, 5).map(error => String(error.reason)), []);
  const rows = w.asked();
  assert.equal(rows.length, people);
  for (const host of Object.keys(servers)) {
    const times = rows.filter(row => row.host === host).map(row => row.created_at);
    for (let index = NOAH_ASK_LIMITS.hostPerMinute; index < times.length; index++) {
      assert.ok(times[index] - times[index - NOAH_ASK_LIMITS.hostPerMinute] >= 60_000, 'each provider stays within the rolling ask cap');
    }
  }
  const firstMinute = rows.filter(row => row.created_at - start < 60_000).length;
  const calls = Object.values(servers).flatMap(rpcs);
  const toolCalls = calls.filter(op => op === 'tools/call').length;
  assert.equal(toolCalls, people);
  assert.equal(menuReads, 0);
  for (const p of participants) {
    const expected = `result:person-${p.index}`, before = await p.person.askGet(p.job);
    assert.equal(before.body.state, 'succeeded');
    assert.equal(before.body.result.text, expected);
    const foreign = await participants[(p.index + 1) % people].person.askGet(p.job);
    assert.equal(foreign.status, 404);
    assert.equal(foreign.body.result, undefined);
    const current = await p.person.get(p.connection);
    assert.equal((await p.person.act(p.connection, 'disconnect', current.body.revision)).body.state, 'disconnected');
    assert.equal((await p.person.askGet(p.job)).body.result.text, expected);
  }
  t.diagnostic(JSON.stringify({ people, hosts: hostCount, firstMinute, autoRetries, menuReads, toolCalls, exactResults: people, foreign404: people,
    retainedAfterDisconnect: people, manualRetries: 0, simulatedSeconds: (w.f.time() - start) / 1_000 }));
  return firstMinute;
}

void test('1000 simultaneous participants across 20 providers complete without manual retries', async t => {
  assert.ok(await cohort(t, 20) >= 200);
});

// Run the concentrated case explicitly when evaluating host pacing.
void test('1000 participants concentrated on one provider respect the existing limits', { skip: process.env.NOAH_CAPACITY_STRESS !== '1' }, async t => {
  await cohort(t, 1);
});
