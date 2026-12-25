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
    assert.deepEqual(await w.view(), { ownerScope: 'scope', state: 'paused', reason: action === 'stop' ? 'stopped' : 'owner', target: null, begun: false, stops: [], revision: (await w.row()).revision, own: true, run: null });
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

await test('「また始める」: 朝に始めて、昼に止めて、午後に押すと、実行が 1 つ始まる。同じ押しの送り直しは 1 回分', async (t) => {
  for (const reason of ['owner', 'stopped', 'failures']) {
    const w = world(t), { f } = w, day = 'day:2026-12-13';
    assert.equal(await w.send(day), 'started');
    await w.settle();
    if (reason === 'failures') f.sql.exec("UPDATE noah_standing_agents SET state = 'paused', reason = 'failures', fail_streak = 3");
    else { await w.halt(); if (reason === 'stopped') await w.halt('stop'); }
    f.advance(MIN);
    const { revision } = await w.view();
    assert.equal(await w.send(day, { reopen: true, revision }), 'resumed', reason);
    assert.equal(f.rt.starts.length, 2, '押すと、始まる');
    // 返事が届かずに、同じ押しをもう一度送った（もう on）。実行も出来事も増えない。
    const events = f.count('noah_standing_events');
    assert.equal(await w.send(day, { reopen: true, revision }), 'same');
    await w.settle(); f.advance(HOUR); await f.engine.tick();
    assert.deepEqual([f.rt.starts.length, f.count('noah_standing_events')], [2, events]);
    // もう一度止めて、もう一度押す（同じ日・同じ番号）。版が進んでいるので、また 1 つ始まる。
    await w.halt(); f.advance(MIN);
    assert.equal(await w.send(day, { reopen: true, revision: (await w.view()).revision }), 'resumed');
    assert.equal(f.rt.starts.length, 3);
  }
});

await test('「これに替える」: A→B→A→B と替えると、2 回目の B も始まる。目的を置いた所で途切れても、もう一度押せば始まる', async (t) => {
  let cut = false;
  const w = world(t), { f } = w;
  const enqueue = f.engine.enqueue;
  await w.send(); await w.settle();
  for (const option of [SECOND, FIRST, SECOND, FIRST]) {
    f.advance(MIN);
    const before = f.rt.starts.length;
    assert.equal(await w.swap(option.id), 'switched');
    assert.equal(await w.swap(option.id), 'same');
    assert.equal(f.rt.starts.length, before + 1, option.id);
    assert.ok(f.context().request.includes(`「${option.what} × ${option.where}」`));
    await w.settle();
  }
  // 予定は置けたが、起こす所で落ちた。
  f.engine.enqueue = async (input) => { if (!cut) { cut = true; throw Error('D1 timeout'); } return enqueue(input); };
  const before = f.rt.starts.length;
  f.advance(MIN);
  await assert.rejects(() => w.swap(SECOND.id));
  assert.equal(await w.swap(SECOND.id), 'switched');
  assert.equal(f.rt.starts.length, before + 1);
});

await test('同じ日に頁を開き直して送っても、新しい実行は始まらない。「受け付けました」（woken）ではなく same を返す', async (t) => {
  const w = world(t), { f } = w, day = 'day:2026-12-13';
  await w.send(day); await w.settle();
  f.advance(HOUR);
  assert.equal(await w.send(day), 'same');
  f.advance(HOUR); await f.engine.tick();
  assert.deepEqual([f.rt.starts.length, f.count('noah_standing_events')], [1, 1]);
  f.advance(DAY);
  assert.equal(await w.send('day:2026-12-14'), 'woken');
  assert.equal(f.rt.starts.length, 2);
});

await test('印と目的は、1 つのまとまりで置く。置けなかった時は、印の行も残らない。もう一度送れば始まる', async (t) => {
  const w = world(t), { f } = w, batch = f.db.batch.bind(f.db);
  f.db.batch = async () => { f.db.batch = batch; throw Error('D1 timeout'); };
  await assert.rejects(() => w.send());
  assert.equal(f.count('noah_standing_agents'), 0);
  assert.equal(await w.send(), 'started');
  assert.deepEqual([(await w.view()).target, f.rt.starts.length], [FIRST.id, 1]);
  assert.ok(f.context(0).request.includes(`「${FIRST.what} × ${FIRST.where}」`));
  // 目的が無くなっていた時（期限で終わった・読めない）は、次の「稼ぎたい」で、1 つ目を置き直す。
  await w.settle();
  for (const lose of ["UPDATE noah_standing_timers SET state = 'done'", "UPDATE noah_standing_timers SET request_cipher = 'broken'"]) {
    f.sql.exec(lose); f.advance(MIN);
    assert.equal((await w.view()).target, null);
    const before = f.rt.starts.length;
    assert.equal(await w.send(`say:${lose.length}`), 'woken');
    assert.deepEqual([(await w.view()).target, f.rt.starts.length], [FIRST.id, before + 1]);
    assert.ok(f.context().request.includes(`「${FIRST.what} × ${FIRST.where}」`));
    await w.settle();
  }
  assert.equal(f.count('noah_standing_timers', "state = 'active' AND kind = 'schedule'"), 1);
});

await test('一覧で回数や時刻を変えても、目的・止まる所・1 日の上限は残る。依頼の文を変えた時だけ、目的から外れる', async (t) => {
  const w = world(t), { f } = w, agentId = await eveEarnAgentId(OWNER);
  await w.send(); await w.settle(); f.advance(MIN); await w.swap(SECOND.id); await w.settle();
  const before = await w.view();
  assert.deepEqual([before.target, before.begun, before.stops.length > 0], [SECOND.id, true, true]);
  const listed = async (body) => (await w.post(body)).body.agents.find((agent) => agent.agentId === agentId);
  const { schedule: { request }, earnRequest } = await listed({ action: 'read', agentId });
  assert.equal(earnRequest, request);
  f.advance(MIN);
  const update = async (patch) => w.post({ action: 'update', agentId, revision: (await w.row()).revision, ...w.schedule({ request, dailyRuns: 3, ...patch }) });
  const kept = await update({});
  assert.deepEqual([kept.status, kept.body.result], [200, undefined]);
  const after = await w.view();
  assert.deepEqual([after.target, after.stops, (await w.row()).purpose, (await w.row()).daily_runs], [SECOND.id, before.stops, 'earn', 3]);
  assert.equal(await w.send('say:2'), 'woken');
  assert.equal((await w.view()).target, SECOND.id, 'もう一度「稼ぎたい」と送っても、替えた目的のまま');
  await w.settle();
  // やめて、同じ依頼で始め直した時も、目的は残る。
  await w.halt(); await w.halt('stop');
  assert.equal((await listed({ action: 'read', agentId })).earnRequest, request, 'やめた後も、前の依頼が分かる');
  assert.equal((await w.post({ action: 'enable', agentId, connectionId: CONN, ...w.schedule({ request }) })).status, 201);
  assert.deepEqual([(await w.view()).target, (await w.row()).purpose], [SECOND.id, 'earn']);
  // 依頼の文を変えた。印も目的も外れ、「稼ぎたい」は、その依頼を起こさない・上書きしない。
  const changed = await update({ request: DINNER });
  assert.deepEqual([changed.status, changed.body.result], [200, { earnReleased: true }]);
  assert.equal('earnRequest' in changed.body.agents[0], false);
  assert.deepEqual([(await w.row()).purpose, (await w.view()).own], [null, true]);
  assert.equal(await w.send('say:3'), 'other');
});

await test('やめた「稼ぐ」の Agent を、一覧から別の依頼で始めると、「稼ぐ」の印が外れる', async (t) => {
  const w = world(t), agentId = await eveEarnAgentId(OWNER);
  await w.send(); await w.settle(); await w.halt(); await w.halt('stop');
  const done = await w.post({ action: 'enable', agentId, connectionId: CONN, ...w.schedule() });
  assert.deepEqual([done.status, done.body.result, (await w.row()).purpose, (await w.row()).daily_runs], [201, { earnReleased: true }, null, 2]);
  assert.equal(await w.send('say:2'), 'other');
});
