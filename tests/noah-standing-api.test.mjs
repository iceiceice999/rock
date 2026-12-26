// 続けて任せる Agent の本人の入口（作業票 290・仕様書 7 章・9.3）。手元の記憶の中の D1 と、偽のクラウドだけで確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { standingFixture, OWNER, OTHER, AGENT, AGENT2, NOW, MIN, HOUR, DAY, CONN, DIGEST, PLAN } from './fixtures/noah/standing.mjs';
import { createNoahStandingApi } from '../lib/noah-standing-api.ts';
import { createNoahStandingStore } from '../lib/noah-standing-store.ts';
import { NoahAgentError } from '../lib/noah-agent-upload.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { NOAH_STANDING_CONFIRM, NOAH_STANDING_LIMITS } from '../lib/noah-standing-contract.ts';

const ORIGIN = 'https://noah.test', URL_ = `${ORIGIN}/api/noah/standing`;
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function world(t, over = {}) {
  const f = standingFixture(t, over);
  let owner = OWNER, confirmRequired = false, authenticated = 0;
  const api = createNoahStandingApi({
    open: true, store: f.store, engine: f.engine, cipher: f.cipher, now: f.time, uuid: f.uuid,
    authenticate: async () => { authenticated += 1; return owner; },
    agents: { get: async (o, i) => f.agents.get(`${o}:${i}`) ?? null },
    inspect: async () => ({ ...f.rt.inspect }),
    authorize: async () => { if (confirmRequired) throw new NoahAgentError('この操作は毎回の確認が必要です。内容を確認して実行してください。', 409); },
    closedRuns: async (o) => f.closed.has(o),
  });
  const get = async (query = '') => { const r = await api(new Request(URL_ + query)); return { status: r.status, body: await r.json(), headers: r.headers }; };
  const post = async (body, headers = {}) => {
    const r = await api(new Request(URL_, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
    return { status: r.status, body: await r.json() };
  };
  const enableBody = (over2 = {}) => ({ action: 'enable', agentId: AGENT, confirm: NOAH_STANDING_CONFIRM, connectionId: CONN, request: '今日の献立を考えて', firstAt: f.time() + HOUR, everyMs: DAY, untilAt: null, dailyRuns: 4, timeZone: 'Asia/Tokyo', ...over2 });
  const snapshot = () => JSON.stringify(['noah_standing_agents', 'noah_standing_events', 'noah_standing_timers', 'noah_standing_memory', 'noah_standing_messages'].map((table) => f.rows(table)));
  return { f, api, get, post, enableBody, snapshot, as: (o) => { owner = o; }, requireConfirmation: (v = true) => { confirmRequired = v; }, authenticated: () => authenticated };
}

void test('開いていない時: GET は { open: false }、POST は 404。本人の確かめも D1 も触らない', async () => {
  let touched = 0;
  const db = new Proxy({}, { get() { touched += 1; throw new Error('D1'); } });
  const api = createNoahStandingApi({ open: false, store: createNoahStandingStore({ db }), engine: null, cipher: null, agents: null, inspect: null, authorize: null, closedRuns: null, authenticate: async () => { touched += 1; return OWNER; } });
  const got = await api(new Request(URL_));
  assert.equal(got.status, 200);
  assert.deepEqual(await got.json(), { open: false });
  assert.equal(got.headers.get('cache-control'), 'private, no-store');
  const posted = await api(new Request(URL_, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body: '{"action":"pump"}' }));
  assert.equal(posted.status, 404);
  assert.equal(touched, 0);
});

void test('enable: 確かめ・数・接続・任せ方。同じ body の 2 回目は 409 で、害にならない', async (t) => {
  const w = world(t);
  assert.equal((await w.post(w.enableBody({ confirm: 'yes' }))).status, 400);
  assert.equal((await w.post(w.enableBody({ firstAt: w.f.time() + 30_000 }))).status, 400);
  assert.equal((await w.post(w.enableBody({ firstAt: w.f.time() + 31 * DAY }))).status, 400);
  assert.equal((await w.post(w.enableBody({ everyMs: 1234 }))).status, 400);
  assert.equal((await w.post(w.enableBody({ untilAt: w.f.time() }))).status, 400);
  assert.equal((await w.post(w.enableBody({ dailyRuns: 13 }))).status, 400);
  assert.equal((await w.post(w.enableBody({ timeZone: 'Mars/Base' }))).status, 400);
  assert.equal((await w.post(w.enableBody({ request: '' }))).status, 400);
  assert.equal((await w.post(w.enableBody({ request: 'あ'.repeat(2001) }))).status, 400);
  assert.equal((await w.post(w.enableBody({ unknown: 1 }))).status, 400, '知らない鍵は 400');
  assert.equal((await w.post(w.enableBody({ agentId: id(999) }))).status, 404, '本人の物でない自分用 Agent');
  assert.equal((await w.post(w.enableBody({ connectionId: id(998) }))).status, 409, '接続が違う');
  w.requireConfirmation();
  const confirm = await w.post(w.enableBody());
  assert.deepEqual([confirm.status, confirm.body.confirmationRequired], [409, true]);
  w.requireConfirmation(false);
  assert.equal(w.f.count('noah_standing_agents'), 0);
  const created = await w.post(w.enableBody());
  assert.equal(created.status, 201);
  assert.equal(created.body.open, true);
  const agent = created.body.agents[0];
  assert.deepEqual([agent.agentId, agent.name, agent.state, agent.dailyRuns, agent.timeZone, agent.schedule.request, agent.schedule.everyMs], [AGENT, '献立係', 'on', 4, 'Asia/Tokyo', '今日の献立を考えて', DAY]);
  assert.equal((await w.post(w.enableBody())).status, 409);
  assert.equal(w.f.count('noah_standing_timers'), 1);
  // 依頼は暗号の中だけ。
  assert.ok(!JSON.stringify(w.f.rows('noah_standing_timers')).includes('今日の献立'));
});

void test('enable: 1 人が続けて任せられるのは 5 つまで', async (t) => {
  const w = world(t);
  for (let i = 0; i < 6; i += 1) w.f.agents.set(`${OWNER}:${id(500 + i)}`, { name: `係${i}`, revision: 1, plan: PLAN });
  for (let i = 0; i < 5; i += 1) assert.equal((await w.post(w.enableBody({ agentId: id(500 + i) }))).status, 201);
  const personalLimit = await w.post(w.enableBody({ agentId: id(505) }));
  assert.deepEqual(personalLimit, { status: 409, body: { error: '続けて任せられる Agent は 5 つまでです。' } });
  // やめた物は数えない。
  const row = w.f.agentRow(OWNER, id(500));
  assert.equal((await w.post({ action: 'stop', agentId: id(500), revision: row.revision })).status, 200);
  assert.equal((await w.post(w.enableBody({ agentId: id(505) }))).status, 201);
});

void test('POST は同じ Noah から・本人の印・JSON だけ。body は 12,000 バイトまで', async (t) => {
  const w = world(t);
  assert.equal((await w.post(w.enableBody(), { Origin: 'https://other.test' })).status, 403);
  assert.equal((await w.post(w.enableBody(), { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await w.post(w.enableBody(), { [OWNER_SCOPE_HEADER]: 'wrong' })).status, 409);
  assert.equal((await w.post(w.enableBody(), { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await w.post({ ...w.enableBody(), request: 'a'.repeat(12_001) })).status, 413);
  assert.equal((await w.post('{')).status, 400);
  assert.equal((await w.post({ action: 'nothing' })).status, 400);
  assert.equal((await w.post([])).status, 400);
  assert.equal(w.f.count('noah_standing_agents'), 0);
});

void test('GET は何も変えない。仕事を始めない。「読んだ」印も付けない', async (t) => {
  const w = world(t);
  await w.post(w.enableBody({ firstAt: w.f.time() + MIN }));
  await w.f.message();
  await w.f.engine.tick();
  w.f.finish('知らせ\n@@noah\nremember: progress/kondate || 月曜は魚');
  await w.f.engine.tick();
  await w.f.message();
  const before = w.snapshot(), starts = w.f.rt.starts.length;
  w.f.advance(10 * MIN); // 予定の時刻も過ぎている
  const all = await w.get();
  const one = await w.get(`?personalAgentId=${AGENT}&memory=1`);
  assert.equal(w.snapshot(), before);
  assert.equal(w.f.rt.starts.length, starts);
  assert.equal(all.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(Object.keys(all.body), ['open', 'ownerScope', 'closedRuns', 'limits', 'agents', 'messages']);
  assert.equal(all.body.closedRuns, true);
  assert.deepEqual(all.body.limits, { dailyRunsDefault: 4, dailyRunsMax: 12, agentsPerOwner: 5, requestChars: 2000, ownerNotesChars: 2000, answerChars: 500 });
  const report = all.body.messages.find((m) => m.kind === 'report');
  assert.deepEqual([report.title, report.body, report.state, report.question, report.choices], ['知らせ', '知らせ', 'new', null, []]);
  assert.equal(all.body.agents[0].unread, 1);
  assert.equal(all.body.agents[0].runsToday, 1);
  assert.deepEqual(one.body.memory.map((m) => m.path).sort(), ['last-result', 'progress/kondate', 'reported']);
  assert.deepEqual(one.body.memory.find((m) => m.path === 'reported').items.map((i) => i.title), ['知らせ']);
  assert.equal(one.body.memory.find((m) => m.path === 'progress/kondate').text, '月曜は魚');
  assert.equal((await w.get('?memory=1')).body.memory, undefined, 'memory=1 は agent がある時だけ');
  assert.equal((await w.get('?personalAgentId=bad')).status, 400);
  // 開けられない行は、題名と本文を空にして返す（行は隠さない）。
  w.f.sql.prepare("UPDATE noah_standing_messages SET content_cipher = '{\"v\":1,\"iv\":\"AAAA\",\"cipher\":\"AAAA\"}' WHERE kind = 'report'").run();
  const broken = (await w.get()).body.messages.find((m) => m.kind === 'report');
  assert.deepEqual([broken.title, broken.body], ['', '']);
});

void test('update・pause・resume・stop: revision と、同じ body の 2 回目', async (t) => {
  const w = world(t);
  await w.post(w.enableBody());
  let row = w.f.agentRow();
  const update = { ...w.enableBody({ request: '新しい依頼', dailyRuns: 2 }), action: 'update', revision: row.revision };
  delete update.connectionId;
  assert.equal((await w.post({ ...update, revision: row.revision + 5 })).status, 409);
  const updated = await w.post(update);
  assert.equal(updated.status, 200);
  assert.deepEqual([updated.body.agents[0].schedule.request, updated.body.agents[0].dailyRuns], ['新しい依頼', 2]);
  assert.equal((await w.post(update)).status, 409, '2 回目は版が合わない');
  assert.equal(w.f.count('noah_standing_timers', "state <> 'done'"), 1);
  row = w.f.agentRow();
  const paused = await w.post({ action: 'pause', agentId: AGENT, revision: row.revision });
  assert.deepEqual([paused.body.agents[0].state, paused.body.agents[0].reason], ['paused', 'owner']);
  assert.equal(w.f.count('noah_standing_timers', "state = 'active'"), 1, '止めても予定は残す');
  assert.equal((await w.post({ action: 'pause', agentId: AGENT, revision: row.revision })).status, 409);
  row = w.f.agentRow();
  assert.equal((await w.post({ action: 'resume', agentId: AGENT, revision: row.revision })).status, 400, '確かめが要る');
  w.f.rt.inspect.connected = false;
  assert.equal((await w.post({ action: 'resume', agentId: AGENT, revision: row.revision, confirm: NOAH_STANDING_CONFIRM })).status, 409);
  w.f.rt.inspect.connected = true;
  w.f.agents.get(`${OWNER}:${AGENT}`).revision = 3;
  const resumed = await w.post({ action: 'resume', agentId: AGENT, revision: row.revision, confirm: NOAH_STANDING_CONFIRM });
  assert.equal(resumed.body.agents[0].state, 'on');
  assert.deepEqual([w.f.agentRow().agent_revision, w.f.agentRow().fail_streak], [3, 0], '版は今の値で取り直す');
  await w.f.message();
  row = w.f.agentRow();
  const stopped = await w.post({ action: 'stop', agentId: AGENT, revision: row.revision });
  assert.deepEqual([stopped.body.agents[0].state, stopped.body.agents[0].reason], ['paused', 'stopped']);
  assert.equal(w.f.count('noah_standing_timers', "state <> 'done'"), 0);
  assert.deepEqual(w.f.rows('noah_standing_events').map((e) => [e.status, e.reason]), [['skipped', 'stopped']]);
  row = w.f.agentRow();
  assert.equal((await w.post({ action: 'resume', agentId: AGENT, revision: row.revision, confirm: NOAH_STANDING_CONFIRM })).status, 409);
  // やめた後は、enable で始め直せる。
  assert.equal((await w.post(w.enableBody())).status, 201);
});

void test('runNow: on の時だけ。同じ commandId の 2 回目は 1 行のまま', async (t) => {
  const w = world(t);
  await w.post(w.enableBody());
  const body = { action: 'runNow', agentId: AGENT, commandId: id(700), text: '卵がある' };
  const first = await w.post(body);
  assert.equal(first.status, 200);
  assert.deepEqual(first.body.result, { accepted: true });
  const again = await w.post(body);
  assert.deepEqual(again.body.result, { accepted: true, duplicate: true });
  assert.equal(w.f.count('noah_standing_events'), 1);
  assert.equal(w.f.rt.starts.length, 0, 'POST は出来事を足すだけ。始めるのは合図と pump');
  assert.equal((await w.post({ ...body, commandId: 'x' })).status, 400);
  assert.equal((await w.post({ ...body, text: 'あ'.repeat(2001) })).status, 400);
  const row = w.f.agentRow();
  await w.post({ action: 'pause', agentId: AGENT, revision: row.revision });
  assert.equal((await w.post({ ...body, commandId: id(701) })).status, 409);
});

void test('answer・read・ownerNotes・confirmNote・forget・cancelTimer・pump', async (t) => {
  const w = world(t);
  await w.post(w.enableBody());
  await w.f.message();
  await w.f.engine.tick();
  w.f.finish('質問です\n@@noah\nask: 何人分？ || 2人 || 4人\nremember: notes/like || 甘い物\nremember: progress/a || 進み\nnext: 60 || あとで');
  await w.f.engine.tick();
  const ask = w.f.rows('noah_standing_messages', "kind = 'ask'")[0];
  // answer
  assert.equal((await w.post({ action: 'answer', messageId: ask.id, revision: ask.revision, answer: '' })).status, 400);
  assert.equal((await w.post({ action: 'answer', messageId: ask.id, revision: ask.revision, answer: 'あ'.repeat(501) })).status, 400);
  const answered = await w.post({ action: 'answer', messageId: ask.id, revision: ask.revision, answer: '2人' });
  assert.equal(answered.status, 200);
  const shown = answered.body.messages.find((m) => m.kind === 'ask');
  assert.deepEqual([shown.state, shown.answer, shown.question, shown.choices], ['answered', '2人', '何人分？', ['2人', '4人']]);
  assert.equal(w.f.count('noah_standing_events', "source = 'owner_reply' AND event_key = ?", 'answer:' + String(ask.id)), 1);
  assert.equal((await w.post({ action: 'answer', messageId: ask.id, revision: ask.revision, answer: '2人' })).status, 409, '答え済み');
  // read
  assert.equal(w.f.count('noah_standing_messages', "kind = 'report' AND state = 'new'"), 1);
  w.f.advance(5 * MIN);
  const read = await w.post({ action: 'read', agentId: AGENT });
  assert.equal(read.status, 200);
  assert.equal(w.f.count('noah_standing_messages', "kind = 'report' AND state = 'new'"), 0);
  assert.equal(w.f.agentRow().last_opened_at, w.f.time());
  // ownerNotes
  assert.equal((await w.post({ action: 'ownerNotes', agentId: AGENT, text: 'あ'.repeat(2001) })).status, 400);
  await w.post({ action: 'ownerNotes', agentId: AGENT, text: '辛い物は避ける' });
  const memory = (await w.get(`?personalAgentId=${AGENT}&memory=1`)).body.memory;
  assert.deepEqual(memory.find((m) => m.path === 'owner-notes'), { path: 'owner-notes', text: '辛い物は避ける', writtenBy: 'owner', confirmed: true, updatedAt: w.f.time() });
  await w.post({ action: 'ownerNotes', agentId: AGENT, text: '' });
  assert.equal(w.f.count('noah_standing_memory', "path = 'owner-notes'"), 0);
  // confirmNote
  assert.equal((await w.post({ action: 'confirmNote', agentId: AGENT, path: 'progress/a' })).status, 400);
  assert.equal((await w.post({ action: 'confirmNote', agentId: AGENT, path: 'notes/none' })).status, 404);
  assert.equal((await w.post({ action: 'confirmNote', agentId: AGENT, path: 'notes/like' })).status, 200);
  assert.equal(w.f.rows('noah_standing_memory', "path = 'notes/like'")[0].confirmed, 1);
  // forget
  assert.equal((await w.post({ action: 'forget', agentId: AGENT, path: 'bad path' })).status, 400);
  await w.post({ action: 'forget', agentId: AGENT, path: 'notes/like' });
  assert.equal(w.f.count('noah_standing_memory', "path = 'notes/like'"), 0);
  assert.ok(w.f.count('noah_standing_memory') > 0);
  await w.post({ action: 'forget', agentId: AGENT });
  assert.equal(w.f.count('noah_standing_memory'), 0);
  // cancelTimer
  const timer = w.f.rows('noah_standing_timers', "set_by = 'agent'")[0];
  assert.equal((await w.post({ action: 'cancelTimer', timerId: timer.id, revision: timer.revision + 1 })).status, 409);
  const ownerTimer = w.f.rows('noah_standing_timers', "set_by = 'owner'")[0];
  assert.equal((await w.post({ action: 'cancelTimer', timerId: ownerTimer.id, revision: ownerTimer.revision })).status, 404, '本人が決めた予定は取り消せない（pause か stop）');
  assert.equal((await w.post({ action: 'cancelTimer', timerId: timer.id, revision: timer.revision })).status, 200);
  assert.equal(w.f.rows('noah_standing_timers', 'id = ?', timer.id)[0].state, 'done');
  // pump: GET と同じ形。20 秒以内の 2 回目は何もしない。
  const pumped = await w.post({ action: 'pump' });
  assert.equal(pumped.status, 200);
  assert.deepEqual(pumped.body.result, { ran: true });
  assert.ok(Array.isArray(pumped.body.agents) && Array.isArray(pumped.body.messages));
  assert.equal(w.f.rt.starts.length, 2, '答えの出来事で始まった');
  assert.deepEqual((await w.post({ action: 'pump' })).body.result, { ran: false });
  assert.equal((await w.post({ action: 'pump', extra: 1 })).status, 400);
});

void test('別の本人: 読めない・変えられない（404）', async (t) => {
  const w = world(t);
  await w.post(w.enableBody());
  await w.f.message();
  await w.f.engine.tick();
  w.f.finish('私の知らせ\n@@noah\nask: 何人分？\nremember: notes/like || 甘い物\nnext: 60 || あとで');
  await w.f.engine.tick();
  const row = w.f.agentRow(), ask = w.f.rows('noah_standing_messages', "kind = 'ask'")[0], timer = w.f.rows('noah_standing_timers', "set_by = 'agent'")[0];
  const before = w.snapshot();
  w.as(OTHER);
  const view = await w.get();
  assert.deepEqual([view.body.agents, view.body.messages], [[], []]);
  assert.deepEqual((await w.get(`?personalAgentId=${AGENT}&memory=1`)).body.memory, []);
  for (const body of [
    { action: 'pause', agentId: AGENT, revision: row.revision },
    { action: 'stop', agentId: AGENT, revision: row.revision },
    { action: 'resume', agentId: AGENT, revision: row.revision, confirm: NOAH_STANDING_CONFIRM },
    { action: 'runNow', agentId: AGENT, commandId: id(800) },
    { action: 'answer', messageId: ask.id, revision: ask.revision, answer: 'x' },
    { action: 'read', agentId: AGENT },
    { action: 'ownerNotes', agentId: AGENT, text: 'x' },
    { action: 'confirmNote', agentId: AGENT, path: 'notes/like' },
    { action: 'forget', agentId: AGENT },
    { action: 'cancelTimer', timerId: timer.id, revision: timer.revision },
    { ...w.enableBody(), agentId: AGENT2 },
  ]) assert.equal((await w.post(body)).status, 404, body.action);
  assert.equal(w.snapshot(), before);
  void NOW;
});

void test('続ける設定は、予定 INSERT または目標 INSERT が失敗しても一部だけ保存されない', async (t) => {
  const w = world(t), { f } = w;
  const enable = w.enableBody({ goal: '献立の整理' });
  for (const table of ['noah_standing_timers', 'noah_standing_memory']) {
    const before = w.snapshot();
    f.sql.exec(`CREATE TRIGGER fail_plan BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT, 'fixture failure'); END`);
    assert.equal((await w.post(enable)).status, 503);
    assert.equal(w.snapshot(), before);
    f.sql.exec('DROP TRIGGER fail_plan');
  }
  const added = await w.post(enable);
  assert.equal(added.status, 201);
  const { connectionId: _connectionId, ...change } = enable;
  const update = { ...change, action: 'update', revision: added.body.agents[0].revision, firstAt: f.time() + 2 * HOUR, goal: '明日の献立', dailyRuns: 2 };
  const before = w.snapshot();
  f.sql.exec("CREATE TRIGGER fail_activation BEFORE UPDATE ON noah_standing_timers WHEN new.state = 'active' BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
  assert.equal((await w.post(update)).status, 503);
  assert.equal(w.snapshot(), before);
  f.sql.exec('DROP TRIGGER fail_activation');
  const retried = await w.post(update);
  assert.equal(retried.status, 200);
  const read = (await w.get()).body.agents[0];
  assert.deepEqual([read.revision, read.dailyRuns, read.schedule.dueAt, read.goal], [update.revision + 1, 2, update.firstAt, update.goal]);
  assert.equal((await w.post({ ...update, revision: read.revision, goal: '' })).status, 200);
  assert.equal((await w.get()).body.agents[0].goal, undefined);
});

void test('同時の開始・更新・停止では、有効な版の組だけを保存する', async (t) => {
  const w = world(t);
  const original = w.enableBody({ goal: '献立の整理' });
  const saved = await Promise.all([w.post(original), w.post({ ...original, goal: '別の献立', dailyRuns: 1 })]);
  assert.deepEqual(saved.map(result => result.status).sort((left, right) => left - right), [201, 409]);
  const before = (await w.get()).body.agents[0];
  assert.deepEqual([before.dailyRuns, before.goal], saved[0].status === 201 ? [4, '献立の整理'] : [1, '別の献立']);
  const { connectionId: _connectionId, ...change } = original;
  const updated = { ...change, action: 'update', revision: before.revision, dailyRuns: 2, goal: '新しい献立', firstAt: w.f.time() + 2 * HOUR };
  const race = await Promise.all([w.post(updated), w.post({ action: 'stop', agentId: original.agentId, revision: before.revision })]);
  assert.deepEqual(race.map(result => result.status).sort((left, right) => left - right), [200, 409]);
  const current = (await w.get()).body.agents[0];
  assert.deepEqual([current.dailyRuns, current.goal, current.schedule?.dueAt], race[0].status === 200
    ? [2, updated.goal, updated.firstAt] : [before.dailyRuns, before.goal, undefined]);
});

void test('1,000 人からの同時登録で、既定枠の全件に予定が 1 件ずつ保存される', async (t) => {
  const f = standingFixture(t);
  const create = async (index) => {
    const owner = `fixture-${index}`, agentId = f.uuid();
    f.agents.set(`${owner}:${agentId}`, { name: '献立係', revision: 1, plan: PLAN });
    const api = createNoahStandingApi({
      open: true, store: f.store, engine: f.engine, cipher: f.cipher, now: f.time, uuid: f.uuid,
      authenticate: async () => owner, agents: { get: async (o, i) => f.agents.get(`${o}:${i}`) ?? null },
      inspect: async () => f.rt.inspect, authorize: async () => {}, closedRuns: async () => false,
    });
    return api(new Request(URL_, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) },
      body: JSON.stringify({ action: 'enable', agentId, connectionId: CONN, confirm: NOAH_STANDING_CONFIRM,
        request: '献立を考えて', firstAt: f.time() + HOUR, everyMs: DAY, dailyRuns: 4, timeZone: 'Asia/Tokyo' }),
    }));
  };
  const responses = await Promise.all(Array.from({ length: 1_000 }, (_, index) => create(index)));
  const saved = responses.filter(response => response.status === 201);
  const crowded = responses.filter(response => response.status === 409);
  assert.equal(saved.length, NOAH_STANDING_LIMITS.ownersOpen);
  assert.equal(crowded.length + saved.length, 1_000);
  await Promise.all(responses.map(async (response, index) => {
    if (response.status !== 409) return;
    assert.deepEqual(await response.json(), {
      error: '今は、続けて任せられる人の数がいっぱいです。',
      code: 'standing_capacity', accepted: false, retryAt: null, ownerScope: await ownerScopeFor(`fixture-${index}`),
    });
    assert.equal(response.headers.has('retry-after'), false);
  }));
  const keys = table => f.rows(table).map(row => `${String(row.owner_id)}:${String(row.agent_id)}`).sort((left, right) => left.localeCompare(right));
  assert.deepEqual(keys('noah_standing_agents'), keys('noah_standing_timers'));
  assert.equal(new Set(keys('noah_standing_timers')).size, saved.length);
  assert.equal(f.rt.starts.length, 0);
});

void test('enable: 初めの確かめと保存時の満員だけが、未受付を返す', async (t) => {
  const w = world(t), { f } = w;
  const expected = { status: 409, body: {
    error: '今は、続けて任せられる人の数がいっぱいです。',
    code: 'standing_capacity', accepted: false, retryAt: null, ownerScope: await ownerScopeFor(OWNER),
  } };
  const save = f.store.saveOwnerPlan.bind(f.store);
  let attempts = 0;
  f.store.saveOwnerPlan = async () => { attempts += 1; return false; };
  assert.deepEqual(await w.post(w.enableBody()), { status: 409, body: { error: '他の所で変わりました。読み直してください。' } });
  assert.equal(attempts, 1);

  f.store.saveOwnerPlan = async input => {
    attempts += 1;
    for (let i = 0; i < NOAH_STANDING_LIMITS.ownersOpen; i += 1) {
      await f.store.enableAgent({ ownerId: `other-${i}`, agentId: AGENT, connectionId: CONN, profileDigest: DIGEST,
        agentRevision: 1, timeZone: 'Asia/Tokyo', dailyRuns: 1, now: f.time() });
    }
    return save(input);
  };
  assert.deepEqual(await w.post(w.enableBody({ goal: '献立を作る' })), expected, '保存時に枠が埋まった');
  assert.equal(attempts, 2);
  assert.equal(f.agentRow(OWNER, AGENT), undefined);
  assert.equal(f.count('noah_standing_timers'), 0);
  assert.equal(f.count('noah_standing_events'), 0);
  assert.equal(f.count('noah_standing_memory'), 0);
  assert.deepEqual(await w.post(w.enableBody()), expected, 'すでに枠が埋まっている');
  assert.equal(attempts, 2, '書き込みを試さない');
});

void test('enable: 定員の確認に必要な表が無い時は、満員と返さない', async (t) => {
  const w = world(t);
  w.f.sql.exec('DROP TABLE noah_standing_agents');
  const unavailable = await w.post(w.enableBody());
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.body.accepted, undefined);
  assert.equal(unavailable.body.code, undefined);
  assert.equal(w.f.count('noah_standing_timers'), 0);
});

void test('予定が更新されてから古い合図が届いても、古い時刻と依頼では始まらない', async (t) => {
  const w = world(t), { f } = w;
  const original = w.enableBody({ firstAt: f.time() + MIN });
  const enabled = await w.post(original);
  const { connectionId: _connectionId, ...change } = original;
  f.advance(MIN);
  const dueTimers = f.store.dueTimers.bind(f.store);
  f.store.dueTimers = async (...args) => {
    const stale = await dueTimers(...args);
    assert.equal(stale.length, 1);
    const updated = await w.post({ ...change, action: 'update', revision: enabled.body.agents[0].revision,
      firstAt: f.time() + HOUR, request: '新しい依頼' });
    assert.equal(updated.status, 200);
    return stale;
  };
  await f.engine.tick();
  f.store.dueTimers = dueTimers;
  assert.equal(f.rows('noah_standing_events').length, 0);
  assert.equal(f.rt.starts.length, 0);
  f.advance(HOUR);
  await f.engine.tick();
  assert.equal(f.rt.starts.length, 1);
  assert.equal(f.context().request, '新しい依頼');
});

void test('一度きりの予定を変更すると、終わった旧予定の待ちも消す', async (t) => {
  const w = world(t), { f } = w;
  const original = w.enableBody({ firstAt: f.time() + MIN, everyMs: 0 });
  assert.equal((await w.post(original)).status, 201);
  f.advance(MIN);
  f.rt.outcomes.push({ kind: 'not-started', why: 'full' });
  await f.engine.tick();
  assert.equal(f.rt.starts.length, 1);
  assert.equal((await w.get()).body.agents[0].schedule, null);
  assert.equal(f.rows('noah_standing_events')[0].status, 'pending');
  const { connectionId: _connectionId, ...change } = original;
  const updated = await w.post({ ...change, action: 'update', revision: f.agentRow().revision, firstAt: f.time() + HOUR, request: '新しい依頼' });
  assert.equal(updated.status, 200);
  assert.deepEqual(f.rows('noah_standing_events').map(row => [row.status, row.reason, row.payload_cipher]), [['skipped', 'schedule-changed', null]]);
  f.advance(MIN);
  await f.engine.tick();
  assert.equal(f.rt.starts.length, 1);
  f.advance(HOUR);
  await f.engine.tick();
  assert.equal(f.rt.starts.length, 2);
  assert.equal(f.context().request, '新しい依頼');
});

void test('停止後に不受理が届いても待ちに戻さない。再登録の時刻までは開始しない', async (t) => {
  for (const why of ['full', 'other']) {
    const stop = async () => {
      const stopped = await w.post({ action: 'stop', agentId: AGENT, revision: w.f.agentRow().revision });
      assert.equal(stopped.status, 200);
      return { kind: 'not-started', why };
    };
    const w = world(t, { onStart: () => w.f.rt.starts.length === 1 ? stop() : null });
    const { f } = w;
    assert.equal((await w.post(w.enableBody({ firstAt: f.time() + MIN }))).status, 201);
    if (why === 'other') {
      f.sql.exec("ALTER TABLE noah_standing_agents ADD COLUMN purpose TEXT; UPDATE noah_standing_agents SET purpose = 'earn'");
    }
    f.advance(MIN);
    await f.engine.tick();
    assert.equal(f.rt.starts.length, 1);
    assert.deepEqual(f.rows('noah_standing_events').map(row => [row.status, row.reason, row.payload_cipher, row.attempts]), [['skipped', 'stopped', null, 0]]);
    assert.equal((await w.post(w.enableBody({ firstAt: f.time() + HOUR, request: '新しい依頼' }))).status, 201);
    f.advance(MIN);
    await f.engine.tick();
    assert.equal(f.rt.starts.length, 1);
    f.advance(HOUR);
    await f.engine.tick();
    assert.equal(f.rt.starts.length, 2);
    assert.equal(f.context().request, '新しい依頼');
  }
});

void test('3 版に更新してから 2 版と同じ予定番号・引数を受けても、設定を変更しない', async (t) => {
  const w = world(t), { f } = w;
  const save = f.store.saveOwnerPlan.bind(f.store);
  const writes = [];
  f.store.saveOwnerPlan = input => { writes.push(input); return save(input); };
  const original = w.enableBody({ goal: '最初の目標' });
  const enabled = await w.post(original);
  const { connectionId: _connectionId, ...change } = original;
  const second = await w.post({ ...change, action: 'update', revision: enabled.body.agents[0].revision, firstAt: f.time() + 2 * HOUR, dailyRuns: 2, goal: '二つ目の目標' });
  const third = await w.post({ ...change, action: 'update', revision: second.body.agents[0].revision, firstAt: f.time() + 3 * HOUR, dailyRuns: 3, goal: '三つ目の目標' });
  assert.deepEqual([enabled.status, second.status, third.status], [201, 200, 200]);
  const before = w.snapshot();
  for (const replay of writes) {
    assert.equal(await save(replay), false);
    assert.equal(w.snapshot(), before);
  }
  const [current] = (await w.get()).body.agents;
  assert.deepEqual([current.revision, current.dailyRuns, current.goal, current.schedule.dueAt], [3, 3, '三つ目の目標', f.time() + 3 * HOUR]);
  assert.ok(f.rows('noah_standing_timers').every(row => row.note === ''));
});
