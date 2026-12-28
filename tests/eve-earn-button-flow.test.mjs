// 作業票 415 束 3。本人の紙・ボタン・返事を、手元の SQLite と暗号で通す。
// クラウド・手・委任状は偽物。本番や外部へは一切送らない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buttonPromise,
  createEveButtonFlow,
  eveButtonConsents,
} from '../lib/eve-earn-button-flow.ts';
import { createEveEarnAgent, eveEarnAgentId } from '../lib/eve-earn-agent.ts';
import { noahBlueprints } from '../lib/noah-business.ts';
import { NOAH_STANDING_LIMITS, standingTimerAad } from '../lib/noah-standing-contract.ts';
import { standingFixture, OWNER, CONN, DIGEST, PLAN, NOW, DAY } from './fixtures/noah/standing.mjs';

const migration = (f, name) => f.sql.exec(readFileSync(new URL(`../drizzle/${name}.sql`, import.meta.url), 'utf8'));

function mandateSpy({ open = true, permitted = true, missing = [], status = {} } = {}) {
  const calls = [];
  const state = {
    open,
    permitted,
    missing: [...missing],
    status: { active: true, until: NOW + 31 * DAY, sent: 0, waiting: 0, ...status },
  };
  return {
    calls,
    state,
    async open(owner) { calls.push({ op: 'open', owner }); return state.open; },
    async missing(owner) { calls.push({ op: 'missing', owner }); return [...state.missing]; },
    async permitted(owner) { calls.push({ op: 'permitted', owner }); return state.permitted; },
    async status(owner, agentId) { calls.push({ op: 'status', owner, agentId }); return { ...state.status }; },
    async agree(owner, agentId) { calls.push({ op: 'agree', owner, agentId }); return true; },
    async revoke(owner, agentId) { calls.push({ op: 'revoke', owner, agentId }); return true; },
  };
}

function fakeRecords() {
  const rows = new Map();
  const key = (owner, id) => `${owner}:${id}`;
  const put = (owner, id, plan) => {
    const found = rows.get(key(owner, id));
    if (found) return found;
    const row = { revision: 1, plan };
    rows.set(key(owner, id), row);
    return row;
  };
  return {
    rows,
    async get(owner, id) { return rows.get(key(owner, id)) ?? null; },
    async create(owner, id, plan) { return put(owner, id, plan); },
    async install(owner, id, plan) { return put(owner, id, plan); },
    async capacity() { return true; },
  };
}

/** standingFixture の SQLite・暗号・本体 Agent を、外部のクラウドだけ偽物で組む。 */
async function world(t, {
  open = true,
  consents = true,
  facts: suppliedFacts = { reuse: 'ok', accounts: [] },
  history: suppliedHistory = async () => [],
  mandate: suppliedMandate,
  agent: suppliedAgent,
  submit: suppliedSubmit,
} = {}) {
  const f = standingFixture(t);
  migration(f, '0142_noah_standing_purpose');
  if (consents) migration(f, '0147_eve_earn_consents');

  const fixed = await eveEarnAgentId(OWNER);
  // standing engine の実行器も偽物。実行器が読む設計だけを台帳へ置く。
  f.agents.set(`${OWNER}:${fixed}`, { name: '稼ぐ Agent', revision: 1, plan: PLAN });
  const records = fakeRecords();
  const cloud = [];
  const realAgent = createEveEarnAgent({
    store: f.store,
    engine: f.engine,
    cipher: f.cipher,
    records,
    inspect: async (owner, agentId) => {
      cloud.push({ op: 'inspect', owner, agentId });
      return { connectionId: CONN, connected: true, digest: DIGEST };
    },
    connect: async (owner, agentId) => { cloud.push({ op: 'connect', owner, agentId }); },
    authorize: async (owner, digest) => { cloud.push({ op: 'authorize', owner, digest }); },
    staff: async () => false,
    now: f.time,
    uuid: f.uuid,
  });
  const agentCalls = [];
  const agent = suppliedAgent ?? {
    ...realAgent,
    async button(owner, input) {
      agentCalls.push({ owner, input });
      return realAgent.button(owner, input);
    },
  };
  const mandate = suppliedMandate ?? mandateSpy();
  const factsCalls = [];
  const facts = typeof suppliedFacts === 'function'
    ? async owner => { factsCalls.push(owner); return suppliedFacts(owner); }
    : async owner => { factsCalls.push(owner); return suppliedFacts; };
  const historyCalls = [];
  const history = async (owner, agentId) => {
    historyCalls.push({ owner, agentId });
    return typeof suppliedHistory === 'function' ? suppliedHistory(owner, agentId) : suppliedHistory;
  };
  const submitCalls = [];
  const submit = suppliedSubmit ?? (async (...args) => { submitCalls.push(args); return true; });
  const flow = createEveButtonFlow({
    db: f.db,
    store: f.store,
    agent,
    mandate,
    open: async () => open,
    facts,
    history,
    submit,
    now: f.time,
  });
  return { f, flow, agent, realAgent, agentCalls, mandate, cloud, records, factsCalls, historyCalls, submitCalls, fixed };
}

const startBody = (sheetVersion, sendId = 'button:start') => ({
  op: 'button-start', sendId, sheetVersion, timeZone: 'Asia/Tokyo', agreed: true,
});

async function seedOldEarnSchedule(w) {
  const { f, fixed } = w;
  const oldId = '00000000-0000-4000-8000-000000000099';
  const requestCipher = await f.cipher.seal(OWNER, standingTimerAad(fixed, oldId), {
    text: '以前から任せている依頼', trigger: { kind: 'every', firstAt: f.time() + DAY, everyMs: DAY },
  });
  const result = await f.store.enableEarnAgent({
    ownerId: OWNER, agentId: fixed, connectionId: CONN, profileDigest: DIGEST, agentRevision: 1,
    timeZone: 'Asia/Tokyo', dailyRuns: 4, now: f.time(),
    goal: { id: oldId, dueAt: f.time() + DAY, everyMs: DAY, untilAt: null, requestCipher },
  });
  assert.equal(result, 'enabled');
  return f.store.earnAgent(OWNER, fixed);
}

await test('入口・同意・紙の版: 閉じた入口、同意表なし、同意前、版違いは読み書きしない', async (t) => {
  const closed = await world(t, { open: false });
  const closedWrites = closed.f.writes.length;
  assert.equal(await closed.flow.view(OWNER), null);
  assert.equal(await closed.flow.act(OWNER, startBody('0'.repeat(64), 'button:closed')), null);
  assert.equal(closed.f.writes.length, closedWrites);

  const missingTable = await world(t, { consents: false });
  const missingWrites = missingTable.f.writes.length;
  assert.equal(await missingTable.flow.view(OWNER), null, '同意表が無ければ閉じたまま');
  assert.equal(await missingTable.flow.act(OWNER, startBody('0'.repeat(64), 'button:no-consents')), null);
  assert.equal(missingTable.f.writes.length, missingWrites);

  const w = await world(t);
  const setup = await w.flow.view(OWNER);
  assert.equal(setup?.open, true);
  assert.equal(setup?.state, 'setup');
  const before = w.f.writes.length;
  assert.equal(await w.flow.act(OWNER, { ...startBody(setup.sheet.version, 'button:ask'), agreed: false }), 'agree');
  assert.equal(w.f.writes.length, before, '同意を求めるだけでは同意を書かない');
  assert.equal(await w.flow.act(OWNER, startBody('f'.repeat(64), 'button:stale-paper')), 'changed');
  assert.equal(w.f.writes.length, before, '古い紙では Agent・同意表に書かない');
  assert.deepEqual(w.agentCalls, []);
});

await test('紙と返答: 登録の値・推定額を返さず、登録の印だけで表示する', async (t) => {
  const w = await world(t, {
    facts: { reuse: 'ok', accounts: [], email: 'secret@example.test', phone: '09000000000', bankNumber: '7654321' },
  });
  const view = await w.flow.view(OWNER);
  assert.equal(view?.state, 'setup');
  const text = JSON.stringify(view);
  for (const secret of ['secret@example.test', '09000000000', '7654321']) assert.equal(text.includes(secret), false, secret);
  assert.doesNotMatch(text, /(?:月収|年収|必ず|絶対|稼げます|儲か|[¥$€])/u);
  assert.deepEqual(view?.sheet.missing, []);
  assert.equal(view?.sheet.cost, '0円から。収益が確定するまでお金を使いません。');
});

await test('非gigの開始: 同時送信・送り直しは SQLite の 1 行・1 wake で、委任状を一度も触らない', async (t) => {
  const w = await world(t);
  const paper = await w.flow.view(OWNER);
  const results = await Promise.all([
    w.flow.act(OWNER, startBody(paper.sheet.version, 'button:same')),
    w.flow.act(OWNER, startBody(paper.sheet.version, 'button:same')),
    w.flow.act(OWNER, startBody(paper.sheet.version, 'button:same')),
  ]);
  assert.ok(results.every(result => ['started', 'same', 'changed'].includes(result)), JSON.stringify(results));
  const rows = w.f.rows('noah_standing_agents', "owner_id = ? AND purpose = 'earn'", OWNER);
  assert.equal(rows.length, 1, '本人の稼ぐ Agent は 1 つ');
  const id = rows[0].agent_id;
  const schedules = w.f.rows('noah_standing_timers', "owner_id = ? AND agent_id = ? AND note = 'earn-button'", OWNER, id);
  assert.equal(schedules.length, 1, 'ボタンの予定は 1 つ');
  const events = w.f.rows('noah_standing_events', "owner_id = ? AND agent_id = ? AND event_key GLOB 'earn-button:*'", OWNER, id);
  assert.equal(events.length, 1, 'wake は 1 行');
  assert.equal(new Set(events.map(event => event.event_key)).size, 1);
  assert.equal(w.mandate.calls.filter(call => ['permitted', 'agree', 'status', 'revoke'].includes(call.op)).length, 0);
  assert.equal((await w.f.store.earnAgent(OWNER, id)).button, true);
  const after = await w.flow.view(OWNER);
  assert.equal(after?.state, 'running');
});

await test('停止・再開: 古い revision は無効で、最新だけが再開する', async (t) => {
  const w = await world(t);
  const setup = await w.flow.view(OWNER);
  assert.equal(await w.flow.act(OWNER, startBody(setup.sheet.version, 'button:stop-resume')), 'started');
  const running = await w.flow.view(OWNER);
  assert.equal(running?.state, 'running');
  const revision = running.revision;
  assert.ok(Number.isSafeInteger(revision) && revision >= 1);
  assert.equal(await w.flow.act(OWNER, { op: 'button-stop', sendId: 'button:stop', revision }), 'stopped');
  const stopped = await w.flow.view(OWNER);
  assert.equal(stopped?.state, 'stopped');
  const beforeStale = w.f.writes.length;
  assert.equal(await w.flow.act(OWNER, { op: 'button-resume', sendId: 'button:stale-resume', revision }), 'changed');
  assert.equal(w.f.writes.length, beforeStale, '古い再開は書き込まない');
  const current = await w.flow.view(OWNER);
  assert.equal(await w.flow.act(OWNER, { op: 'button-resume', sendId: 'button:resume', revision: current.revision }), 'resumed');
  assert.equal((await w.flow.view(OWNER)).state, 'running');
});

await test('別の依頼・本人の上限・旧予定: 稼ぐボタン以外の席を上書きしない', async (t) => {
  const other = await world(t);
  const fixed = other.fixed;
  await other.f.store.enableAgent({
    ownerId: OWNER, agentId: fixed, connectionId: CONN, profileDigest: DIGEST, agentRevision: 1,
    timeZone: 'Asia/Tokyo', dailyRuns: 4, now: other.f.time(),
  });
  const ownPaper = await other.flow.view(OWNER);
  const ownWrites = other.f.writes.length;
  assert.equal(await other.flow.act(OWNER, startBody(ownPaper.sheet.version, 'button:other')), 'other');
  assert.equal(other.f.writes.length, ownWrites);

  const full = await world(t);
  for (let i = 0; i < NOAH_STANDING_LIMITS.agentsPerOwner; i += 1) {
    await full.f.store.enableAgent({
      ownerId: OWNER, agentId: `44444444-4444-4444-8444-${String(i + 1).padStart(12, '0')}`,
      connectionId: CONN, profileDigest: DIGEST, agentRevision: 1, timeZone: 'Asia/Tokyo', dailyRuns: 4, now: full.f.time(),
    });
  }
  const fullPaper = await full.flow.view(OWNER);
  const fullWrites = full.f.writes.length;
  assert.equal(await full.flow.act(OWNER, startBody(fullPaper.sheet.version, 'button:full')), 'full');
  assert.equal(full.f.writes.length, fullWrites, '上限では同意・Agent・wakeを書かない');

  const old = await world(t);
  const oldRow = await seedOldEarnSchedule(old);
  assert.equal(oldRow.button, undefined, '旧予定はボタンとして認識しない');
  const oldPaper = await old.flow.view(OWNER);
  const oldResult = await old.flow.act(OWNER, startBody(oldPaper.sheet.version, 'button:inherit-old'));
  assert.equal(oldResult, 'started', '同意済みの旧purpose=earnは同じAgentを引き継ぐ');
  const inherited = await old.f.store.earnAgent(OWNER, old.fixed);
  assert.equal(inherited.button, true);
  assert.equal(inherited.own, false);
  assert.equal(old.f.rows('noah_standing_agents', "owner_id = ? AND purpose = 'earn'", OWNER).length, 1);
  assert.equal(old.f.rows('noah_standing_timers', "owner_id = ? AND agent_id = ? AND note = 'earn-button'", OWNER, old.fixed).length, 1);
  assert.equal(await old.flow.act(OWNER, startBody(oldPaper.sheet.version, 'button:inherit-old')), 'same');
});

function pendingHistory(runId, blueprintId) {
  const steps = [
    { id: 'signup:coconala', label: '登録', kind: 'human', account: 'coconala', flow: { outputs: [] } },
    { id: 'apply', label: '提携結果', kind: 'tap', account: 'asp-a8', flow: { outputs: ['提携承認または申請結果'] } },
    { id: 'publish:blog', label: '公開URL', kind: 'auto', capability: 'publish.blog', flow: { outputs: [] } },
    { id: 'export:results', label: '成果CSV', kind: 'auto', flow: { outputs: ['成果の CSV'] } },
  ];
  const runSteps = Object.fromEntries(steps.map(step => [step.id, {
    state: 'owner', reason: '本人の確認', prepared: { status: 'prepared', text: '安全な下書き' },
  }]));
  return [{
    row: { id: runId, state: 'running', blueprintId, reason: null },
    run: { steps: runSteps },
    combination: { title: '合成試験', steps },
  }];
}

await test('本人の4形式の返答: affiliate URL・URL・CSV・メモだけを submit に渡す', async (t) => {
  let rows = [];
  const w = await world(t, { history: async () => rows });
  const setup = await w.flow.view(OWNER);
  assert.equal(await w.flow.act(OWNER, startBody(setup.sheet.version, 'button:answers')), 'started');
  const firstPlan = noahBlueprints().find(plan => plan.label === setup.sheet.plans[0]);
  assert.ok(firstPlan);
  rows = pendingHistory('run-button-1', firstPlan.id);
  const view = await w.flow.view(OWNER);
  assert.equal(view.state, 'running');
  assert.deepEqual(new Set(view.turns.map(turn => turn.field)), new Set(['affiliateUrl', 'url', 'csv', 'note']));
  assert.ok(view.turns.every(turn => turn.material === '安全な下書き'));
  const answers = {
    affiliateUrl: { affiliateUrl: 'https://px.a8.net/test' },
    url: { url: 'https://example.com/published' },
    csv: { csv: '日付,クリック,発生,承認,承認報酬\n2026-12-26,40,2,1,1200\n' },
    note: { note: '済んだ' },
  };
  for (const turn of view.turns) {
    const answer = answers[turn.field];
    assert.equal(await w.flow.act(OWNER, {
      op: 'button-answer', sendId: `button:answer-${turn.stepId}`, revision: view.revision,
      runId: turn.runId, stepId: turn.stepId, answer,
    }), 'submitted');
  }
  assert.equal(w.submitCalls.length, 4);
  assert.deepEqual(w.submitCalls.map(call => call.at(-1)), view.turns.map(turn => answers[turn.field]));
});

await test('gigの委任門: 委任不可なら Agent と SQLite を動かさず hands を返す', async (t) => {
  let rows = [];
  const mandate = mandateSpy({ permitted: false });
  const w = await world(t, { mandate, history: async () => rows });
  const setup = await w.flow.view(OWNER);
  assert.equal(await w.flow.act(OWNER, startBody(setup.sheet.version, 'button:gig-seed')), 'started');
  rows = pendingHistory('run-gig-1', 'gig:writing:coconala');
  const gigView = await w.flow.view(OWNER);
  assert.equal(gigView.sheet.mandate !== null, true);
  const paper = await buttonPromise(true, gigView.sheet.plans, gigView.sheet.missing);
  await eveButtonConsents(w.f.db).agree(OWNER, paper.sheet.version, paper.text, w.f.time());
  const current = await w.flow.view(OWNER);
  const before = w.f.writes.length;
  const result = await w.flow.act(OWNER, startBody(current.sheet.version, 'button:gig-denied'));
  assert.equal(result, 'hands');
  assert.equal(w.agentCalls.length, 1, '最初の非gig開始以外は Agent を呼ばない');
  assert.equal(w.f.writes.length, before, '委任不可では新しい保存をしない');
  assert.ok(mandate.calls.some(call => call.op === 'permitted'));
  assert.equal(mandate.calls.filter(call => call.op === 'agree').length, 0);
});

await test('受注のある紙は同意後だけ委任し、予定の期限をそろえ、運転を止める前に委任を取り消す', async (t) => {
  const mandate = mandateSpy({ status: { active: false, sent: 2, waiting: 1 } });
  const w = await world(t, { mandate, history: pendingHistory('run-gig', 'gig:writing:coconala') });
  await seedOldEarnSchedule(w);
  const revoke = mandate.revoke.bind(mandate);
  mandate.revoke = async (owner, id) => {
    assert.equal((await w.f.store.earnAgent(owner, id)).state, 'on');
    mandate.state.status.active = false;
    return revoke(owner, id);
  };
  const agree = mandate.agree.bind(mandate);
  mandate.agree = async (owner, id) => {
    assert.equal((await w.f.store.earnAgent(owner, id)).state, 'on');
    mandate.state.status.active = true;
    return agree(owner, id);
  };
  const setup = await w.flow.view(OWNER);
  assert.ok(setup.sheet.mandate);
  const press = startBody(setup.sheet.version, 'button:gig1');
  mandate.state.missing.push('氏名');
  assert.equal(await w.flow.act(OWNER, press), 'register');
  assert.equal(mandate.calls.filter((c) => c.op === 'agree').length, 0);
  mandate.state.missing = [];
  assert.equal(await w.flow.act(OWNER, press), 'started');
  assert.equal(await w.flow.act(OWNER, press), 'same');
  assert.equal(mandate.calls.filter((c) => c.op === 'agree').length, 1);
  const running = await w.flow.view(OWNER);
  assert.equal(running.state, 'running');
  assert.deepEqual(running.gig, { sent: 2, waiting: 1 });
  assert.equal((await w.f.store.ownerSchedule(OWNER, w.fixed)).untilAt, mandate.state.status.until);
  assert.equal(await w.flow.act(OWNER, { op: 'button-stop', revision: running.revision, sendId: 'button:stop' }), 'stopped');
  assert.equal(mandate.calls.filter((c) => c.op === 'revoke').length, 1);
  const stopped = await w.flow.view(OWNER);
  assert.equal(stopped.state, 'stopped');
  assert.equal(await w.flow.act(OWNER, { op: 'button-resume', revision: stopped.revision, sendId: 'button:again' }), 'resumed');
  assert.equal((await w.flow.view(OWNER)).state, 'running');
  assert.equal(mandate.calls.filter((c) => c.op === 'agree').length, 2);
});

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

async function gigRaceWorld(t, mandate) {
  let rows = [];
  const w = await world(t, { mandate, history: async () => rows });
  const setup = await w.flow.view(OWNER);
  assert.equal(await w.flow.act(OWNER, startBody(setup.sheet.version, 'button:seed')), 'started');
  rows = pendingHistory('run-gig-race', 'gig:writing:coconala');
  const gigView = await w.flow.view(OWNER);
  const paper = await buttonPromise(true, gigView.sheet.plans, gigView.sheet.missing);
  await eveButtonConsents(w.f.db).agree(OWNER, paper.sheet.version, paper.text, w.f.time());
  const current = await w.flow.view(OWNER);
  assert.equal(current.sheet.version, paper.sheet.version);
  return { w, sheetVersion: current.sheet.version };
}

for (const [label, secondSendId] of [
  ['同じsendId', 'button:gig-race-same'],
  ['別sendId', 'button:gig-race-other'],
]) {
  await test(`gig開始中の${label}の重複は委任・wake・予定を増やさず再開状態を保つ`, async (t) => {
    const gate = deferred();
    const entered = deferred();
    const mandate = mandateSpy({ status: { active: false } });
    const originalAgree = mandate.agree.bind(mandate);
    let agreeAttempts = 0;
    let agreeCompleted = 0;
    mandate.agree = async (owner, agentId) => {
      agreeAttempts += 1;
      if (agreeAttempts === 1) entered.resolve();
      await gate.promise;
      agreeCompleted += 1;
      mandate.state.status.active = true;
      return originalAgree(owner, agentId);
    };
    const { w, sheetVersion } = await gigRaceWorld(t, mandate);
    const first = w.flow.act(OWNER, startBody(sheetVersion, 'button:gig-race-same'));
    await entered.promise;

    const on = await w.f.store.earnAgent(OWNER, w.fixed);
    assert.equal(on?.state, 'on', '委任のawait中でもAgentだけ先にonになる');
    assert.equal(w.f.rows('noah_standing_timers', "owner_id = ? AND agent_id = ? AND note = 'earn-button' AND state <> 'done'", OWNER, w.fixed).length, 1);
    assert.equal(agreeCompleted, 0, '委任はまだ作成完了していない');

    const second = w.flow.act(OWNER, startBody(sheetVersion, secondSendId));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(agreeCompleted, 0, '重複受付中も最初の委任を待つ');
    gate.resolve();
    const results = await Promise.all([first, second]);
    assert.ok(results.includes('started'), JSON.stringify(results));
    assert.ok(results.every((result) => result === 'started' || result === 'same'), JSON.stringify(results));
    assert.equal(agreeAttempts, 1, '委任は一度だけ試みる');
    assert.equal(agreeCompleted, 1, '委任は一度だけ完了する');

    const events = w.f.rows('noah_standing_events', "owner_id = ? AND agent_id = ? AND event_key GLOB 'earn-button:button:gig-race-*'", OWNER, w.fixed);
    assert.equal(events.length, 1, 'gig開始のwakeは1回だけ');
    assert.equal(w.f.rows('noah_standing_timers', "owner_id = ? AND agent_id = ? AND note = 'earn-button' AND state <> 'done'", OWNER, w.fixed).length, 1, '生きた予定は1件だけ');
    assert.equal((await w.f.store.earnAgent(OWNER, w.fixed)).state, 'on');
    assert.equal((await w.flow.view(OWNER)).state, 'running', '重複後も再開可能な運転中のまま');
  });
}

await test('gig委任のawait中に停止しても、保留中の開始はwakeへ進まない', async (t) => {
  const gate = deferred();
  const entered = deferred();
  const mandate = mandateSpy({ status: { active: false } });
  const originalAgree = mandate.agree.bind(mandate);
  let agreeAttempts = 0;
  mandate.agree = async (owner, agentId) => {
    agreeAttempts += 1;
    entered.resolve();
    await gate.promise;
    mandate.state.status.active = true;
    return originalAgree(owner, agentId);
  };
  const { w, sheetVersion } = await gigRaceWorld(t, mandate);
  const start = w.flow.act(OWNER, startBody(sheetVersion, 'button:gig-race-stop'));
  await entered.promise;
  const on = await w.f.store.earnAgent(OWNER, w.fixed);
  const stop = w.flow.act(OWNER, { op: 'button-stop', sendId: 'button:gig-race-stop-now', revision: on.revision });
  const stopResult = await stop;
  assert.equal(stopResult, 'stopped');
  gate.resolve();
  const startResult = await start;
  assert.notEqual(startResult, 'started', '停止後に保留中の開始を進めない');
  assert.ok(startResult === 'changed' || startResult === 'paused', startResult);
  assert.equal(agreeAttempts, 1, '停止競合でも委任の再試行をしない');
  assert.ok(mandate.calls.filter((call) => call.op === 'revoke').length >= 1, '停止時に委任を取り消す');
  assert.equal(w.f.rows('noah_standing_events', "owner_id = ? AND agent_id = ? AND event_key GLOB 'earn-button:button:gig-race-stop*'", OWNER, w.fixed).length, 0, '停止後のwakeを作らない');
  assert.equal(w.f.rows('noah_standing_timers', "owner_id = ? AND agent_id = ? AND note = 'earn-button' AND state <> 'done'", OWNER, w.fixed).length, 0, '停止後に生きた予定を残さない');
  assert.equal((await w.f.store.earnAgent(OWNER, w.fixed)).state, 'paused');
  assert.equal((await w.flow.view(OWNER)).state, 'stopped');
});

await test('応募の設定が閉じても非 gig の紙と開始は使える', async (t) => {
  const mandate = mandateSpy({ open: false });
  const w = await world(t, { mandate });
  assert.equal(await w.flow.available(OWNER), true);
  const setup = await w.flow.view(OWNER);
  assert.equal(setup.sheet.mandate, null);
  assert.ok(setup.sheet.plans.length > 0);
  assert.equal(await w.flow.act(OWNER, startBody(setup.sheet.version, 'button:no-gig-closed')), 'started');
  assert.equal((await w.flow.view(OWNER)).state, 'running');
  assert.equal(mandate.calls.filter(call => ['permitted', 'agree', 'status', 'revoke'].includes(call.op)).length, 0);
});
