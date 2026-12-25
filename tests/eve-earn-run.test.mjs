// 「稼ぐ」の Agent（W-eve-earn-phrase-3）を、本物の置き場・本体・「続けて任せる」の口の上で動かす。
// 確かめる事: 本人が止めた物を開けない。空振りの時に「始める」と言わない。目的が消えない。止まらない運転にならない。枠が無い時に失敗に数えない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createEveEarnAgent, eveEarnAgentId } from '../lib/eve-earn-agent.ts';
import { eveEarnPlan } from '../lib/eve-earn-plan.ts';
import { createNoahStandingApi } from '../lib/noah-standing-api.ts';
import { NOAH_STANDING_LIMITS } from '../lib/noah-standing-contract.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { standingFixture, CONN, DAY, DIGEST, HOUR, MIN, OWNER } from './fixtures/noah/standing.mjs';

const DDL = readFileSync(new URL('../drizzle/0107_noah_standing_purpose.sql', import.meta.url), 'utf8').split('--> statement-breakpoint');
const FACTS = { reuse: 'ok', has: { email: false, phone: false, address: false, bank: false, identity: false }, roles: [], accounts: [] };
const PLAN = eveEarnPlan(FACTS), [FIRST, SECOND] = PLAN.options;
const DINNER = '毎日の献立を考えて';

/** patch(store) は、置き場の関数を、試験の間だけ取り替える。 */
function world(t, { patch, ...options } = {}) {
  const f = standingFixture(t, options);
  for (const statement of DDL) f.sql.exec(statement);
  const cloud = { connected: true };
  const agents = { get: async (owner, id) => f.agents.get(`${owner}:${id}`) ?? null };
  const inspect = async () => ({ connectionId: cloud.connected ? CONN : null, connected: cloud.connected, digest: DIGEST });
  const agent = createEveEarnAgent({
    store: { ...f.store, ...patch?.(f.store) }, engine: f.engine, cipher: f.cipher, now: f.time, uuid: f.uuid, inspect, connect: async () => {}, authorize: async () => {},
    records: { ...agents, create: async (owner, id, plan) => { f.agents.set(`${owner}:${id}`, { name: plan.name, revision: 1, plan }); return agents.get(owner, id); } },
  });
  const send = (sendId = 'say:1', { reopen = false, ...more } = {}) => agent.start(OWNER, { sendId, timeZone: 'Asia/Tokyo', facts: FACTS, plan: PLAN, ...more }, reopen);
  const swap = (optionId, sendId = 'say:1') => agent.switchTo(OWNER, { sendId, timeZone: 'Asia/Tokyo', facts: FACTS, plan: PLAN, optionId });
  const api = createNoahStandingApi({ open: true, store: f.store, engine: f.engine, cipher: f.cipher, now: f.time, uuid: f.uuid, agents, inspect, authenticate: async () => OWNER, authorize: async () => {}, closedRuns: async () => true });
  const post = async (body) => {
    const response = await api(new Request('https://noah.test/api/noah/standing', { method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) }, body: JSON.stringify(body) }));
    return { status: response.status, body: await response.json() };
  };
  const row = async () => ({ ...f.agentRow(OWNER, await eveEarnAgentId(OWNER)) });
  const view = async () => { const seen = await agent.view(OWNER, 'scope', []); return { ...seen.earn, run: seen.run?.state ?? null }; };
  /** 今の実行を、文を返して終わらせ、受け取らせる。 */
  const settle = async (text = `下書き ${f.rt.starts.length}`) => { f.finish(text); f.advance(MIN); await f.engine.pump(OWNER); };
  const schedule = (patch = {}) => ({ confirm: 'noah-standing/1', request: DINNER, firstAt: f.time() + HOUR, everyMs: DAY, untilAt: null, dailyRuns: 2, timeZone: 'Asia/Tokyo', ...patch });
  /** 「続けて任せる」の一覧から、止める・やめる。 */
  const halt = async (action = 'pause') => { const { agent_id: agentId, revision } = await row(); assert.equal((await post({ action, agentId, revision })).status, 200); };
  return { f, cloud, agent, send, swap, post, row, view, settle, schedule, halt };
}
/** 「用意中」で終わり、本人が「続けて任せる」の一覧から、自分の依頼でその Agent を始めた所。 */
async function ownRequest(t) {
  const w = world(t);
  w.cloud.connected = false;
  assert.equal(await w.send(), 'connecting');
  w.cloud.connected = true;
  assert.equal((await w.post({ action: 'enable', agentId: await eveEarnAgentId(OWNER), connectionId: CONN, ...w.schedule() })).status, 201);
  return w;
}

await test('本人が自分の依頼で任せて止めた Agent を、「稼ぎたい」の一言が開けない。回数も依頼も変えない', async (t) => {
  for (const action of ['pause', 'stop']) {
    const w = await ownRequest(t), { f } = w;
    await w.halt();
    if (action === 'stop') await w.halt('stop');
    const snap = () => JSON.stringify([f.rows('noah_standing_agents'), f.rows('noah_standing_events'), f.rows('noah_standing_timers')]), before = snap();
    for (const id of ['say:2', 'say:3']) assert.equal(await w.send(id), 'paused');
    assert.equal(snap(), before, '行は 1 つも変わらない');
    assert.equal(f.rt.starts.length, 0);
    assert.deepEqual(await w.view(), { ownerScope: 'scope', state: 'paused', reason: action === 'stop' ? 'stopped' : 'owner', target: null, begun: false, stops: [], own: true, run: null });
    // 本人が「また始める」を押した時だけ、稼ぐ準備に替わる。本人が決めた 1 日の回数は残す。
    assert.equal(await w.send('say:4', { reopen: true }), 'resumed');
    assert.deepEqual([(await w.row()).state, (await w.row()).purpose, (await w.row()).daily_runs, (await w.view()).target], ['on', 'earn', 2, FIRST.id]);
    assert.ok(f.context(0).request.includes(`「${FIRST.what} × ${FIRST.where}」`));
    assert.equal(f.context(0).request.includes(DINNER), false);
  }
});

await test('本人が自分の依頼で動かしている Agent は、上書きしない。「別の依頼で動いています」を返す', async (t) => {
  const w = await ownRequest(t), { f } = w;
  const snap = () => JSON.stringify([f.rows('noah_standing_agents'), f.rows('noah_standing_events'), f.rows('noah_standing_timers')]), before = snap();
  assert.equal(await w.send('say:2'), 'other');
  assert.equal(await w.send('say:2', { reopen: true }), 'other');
  assert.equal(await w.swap(SECOND.id), 'none');
  assert.equal(snap(), before);
  assert.deepEqual([(await w.row()).purpose, (await w.row()).daily_runs, (await w.view()).own], [null, 2, true]);
});

await test('置き場の側でも守る: 確かめている間に本人が止めた・自分の依頼で始めた時は、何も変えない', async (t) => {
  const w = await ownRequest(t), { f } = w, agentId = await eveEarnAgentId(OWNER);
  const enable = (reopen) => f.store.enableEarnAgent({ ownerId: OWNER, agentId, connectionId: CONN, profileDigest: DIGEST, agentRevision: 1, timeZone: 'UTC', dailyRuns: NOAH_STANDING_LIMITS.dailyRunsMax, now: f.time(), reopen });
  const before = JSON.stringify(await w.row());
  assert.equal(await enable(false), 'other');
  assert.equal(await enable(true), 'other');
  assert.equal(JSON.stringify(await w.row()), before);
  await w.halt();
  const halted = JSON.stringify(await w.row());
  assert.equal(await enable(false), 'paused');
  assert.equal(JSON.stringify(await w.row()), halted);
  assert.equal(await enable(true), 'enabled');
});
