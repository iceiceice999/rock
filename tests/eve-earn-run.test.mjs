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

const DDL = readFileSync(new URL('../drizzle/0142_noah_standing_purpose.sql', import.meta.url), 'utf8').split('--> statement-breakpoint');
const FACTS = { reuse: 'ok', has: { email: false, phone: false, address: false, bank: false, identity: false }, roles: [], accounts: [] };
const PLAN = eveEarnPlan(FACTS), [FIRST, SECOND] = PLAN.options;
const DINNER = '毎日の献立を考えて';

/** patch(store) は、置き場の関数を、試験の間だけ取り替える。 */
function world(t, { patch, staff, ...options } = {}) {
  const f = standingFixture(t, options);
  for (const statement of DDL) f.sql.exec(statement);
  const cloud = { connected: true, connects: 0 };
  const agents = { get: async (owner, id) => f.agents.get(`${owner}:${id}`) ?? null };
  const inspect = async () => ({ connectionId: cloud.connected ? CONN : null, connected: cloud.connected, digest: DIGEST });
  const agent = createEveEarnAgent({
    store: { ...f.store, ...patch?.(f.store) }, engine: f.engine, cipher: f.cipher, now: f.time, uuid: f.uuid, inspect, connect: async () => { cloud.connects += 1; }, authorize: async () => {}, ...(staff ? { staff } : {}),
    records: { ...agents, create: async (owner, id, plan) => { f.agents.set(`${owner}:${id}`, { name: plan.name, revision: 1, plan }); return agents.get(owner, id); } },
  });
  /** 「また始める」（reopen）は、画面と同じく、見ていた行の版を付けて送る（書いた時は、その版）。 */
  const send = async (sendId = 'say:1', { reopen = false, ...more } = {}) => agent.start(OWNER, { sendId, timeZone: 'Asia/Tokyo', facts: FACTS, plan: PLAN, ...(reopen ? { revision: (await row())?.revision } : {}), ...more }, reopen);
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
  const enable = async (press) => f.store.enableEarnAgent({ ownerId: OWNER, agentId, connectionId: CONN, profileDigest: DIGEST, agentRevision: 1, timeZone: 'UTC', dailyRuns: NOAH_STANDING_LIMITS.dailyRunsMax, now: f.time(), reopen: press ? { revision: (await w.row()).revision, eventKey: 'earn-resume:x', ...press } : null });
  const before = JSON.stringify(await w.row());
  assert.equal(await enable(false), 'other');
  assert.equal(await enable({}), 'other');
  assert.equal(JSON.stringify(await w.row()), before);
  await w.halt();
  const halted = JSON.stringify(await w.row());
  assert.equal(await enable(false), 'paused');
  assert.equal(JSON.stringify(await w.row()), halted);
  // 見ていた版が古い押しと、もう受け取った押し（その番号の出来事がある）では、行も予定も変えない。
  const goal = { id: f.uuid(), dueAt: f.time() + HOUR, everyMs: DAY, untilAt: null, requestCipher: 'x' };
  f.sql.prepare("INSERT INTO noah_standing_events (id, owner_id, agent_id, source, event_key, status, created_at) VALUES (?, ?, ?, 'owner_message', 'earn-resume:seen', 'done', 1)").run(f.uuid(), OWNER, agentId);
  const timers = JSON.stringify(f.rows('noah_standing_timers'));
  for (const press of [{ revision: (await w.row()).revision - 1 }, { eventKey: 'earn-resume:seen' }]) {
    assert.equal(await f.store.enableEarnAgent({ ownerId: OWNER, agentId, connectionId: CONN, profileDigest: DIGEST, agentRevision: 1, timeZone: 'UTC', dailyRuns: 1, now: f.time(), goal, reopen: { revision: (await w.row()).revision, eventKey: 'earn-resume:x', ...press } }), 'paused');
    assert.deepEqual([JSON.stringify(await w.row()), JSON.stringify(f.rows('noah_standing_timers'))], [halted, timers]);
  }
  assert.equal(await enable({}), 'enabled');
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

await test('「また始める」の同じ送信が、本人が止めた・やめた後に、もう一度届いても、開けない。実行は増えない', async (t) => {
  for (const action of ['pause', 'stop']) {
    const w = world(t), { f } = w;
    await w.send(); await w.settle(); await w.halt(); f.advance(MIN);
    const { revision } = await w.view();
    assert.equal(await w.send('day:1', { reopen: true, revision }), 'resumed');
    await w.settle(); await w.halt();
    if (action === 'stop') await w.halt('stop');
    f.advance(MIN);
    const snap = () => JSON.stringify([f.rows('noah_standing_agents'), f.rows('noah_standing_events'), f.rows('noah_standing_timers')]), before = snap(), starts = f.rt.starts.length;
    for (let i = 0; i < 3; i += 1) assert.equal(await w.send('day:1', { reopen: true, revision }), 'paused', action);
    assert.equal(await w.send('day:1', { reopen: true, revision: undefined }), 'paused', '版の無い求めでは、開けない');
    assert.equal(snap(), before);
    for (let i = 0; i < 5; i += 1) { f.advance(MIN); await f.engine.tick(); }
    assert.equal(f.rt.starts.length, starts);
    // 本人が、今の様子を見て、新しく押した時は開く。
    assert.equal(await w.send('day:1', { reopen: true }), 'resumed');
    assert.equal(f.rt.starts.length, starts + 1);
  }
});

await test('用意を待つ間に、本人が別の画面で「やめる」「止める」を押したら、自動の送り直しは開けない', async (t) => {
  for (const action of ['stop', 'pause']) {
    const w = world(t), { f } = w;
    await w.send(); await w.settle(); await w.halt(); f.advance(MIN);
    w.cloud.connected = false;
    const { revision } = await w.view();
    assert.equal(await w.send('day:1', { reopen: true, revision }), 'connecting');
    f.advance(3000);
    assert.equal(await w.send('day:1', { reopen: true, revision }), 'connecting', '待っている間は、同じ版のまま');
    await w.halt(action);
    w.cloud.connected = true; f.advance(3000);
    assert.equal(await w.send('day:1', { reopen: true, revision }), 'paused');
    assert.deepEqual([(await w.row()).state, (await w.row()).reason, f.rt.starts.length], ['paused', action === 'stop' ? 'stopped' : 'owner', 1]);
  }
  // 用意を待っていた押しの後に、本人が止めて、もう一度押して始めた。前の押しの送り直しが今ごろ届いても、2 回目は動かない。
  const late = world(t);
  await late.send(); await late.settle(); await late.halt(); late.f.advance(MIN);
  late.cloud.connected = false;
  const old = (await late.view()).revision;
  assert.equal(await late.send('day:1', { reopen: true, revision: old }), 'connecting');
  await late.halt('stop'); late.cloud.connected = true; late.f.advance(MIN);
  assert.equal(await late.send('day:1', { reopen: true }), 'resumed');
  assert.equal(await late.send('day:1', { reopen: true, revision: old }), 'same');
  await late.settle(); for (let i = 0; i < 5; i += 1) { late.f.advance(MIN); await late.f.engine.tick(); }
  assert.equal(late.f.rt.starts.length, 2);
  // 接続を確かめている、ちょうどその間に止めた時も、置き場が開けない。
  let halt = null;
  const w = world(t, { patch: (store) => ({ enableEarnAgent: async (input) => { await halt?.(); return store.enableEarnAgent(input); } }) });
  await w.send(); await w.settle(); await w.halt(); w.f.advance(MIN);
  halt = () => w.halt('stop');
  assert.equal(await w.send('day:1', { reopen: true }), 'paused');
  assert.deepEqual([(await w.row()).reason, w.f.rt.starts.length], ['stopped', 1]);
});

await test('実行中に止めて、実行が終わった後に「また始める」: 送り直しても番号は 1 つ、実行は 1 回。終わり方がどれでも同じ', async (t) => {
  for (const end of ['returned', 'failed', 'lost']) {
    const w = world(t), { f } = w;
    await w.send(); f.advance(MIN); await w.halt();
    const { revision } = await w.view(); // 実行中に、画面が見ていた版
    if (end === 'returned') f.finish('下書き'); else if (end === 'failed') f.fail(); else f.rt.jobs.clear();
    f.advance(6 * MIN); await f.engine.tick();
    assert.equal((await w.row()).running_run_id, null, end);
    const starts = f.rt.starts.length;
    assert.deepEqual([await w.send('day:1', { reopen: true, revision }), await w.send('day:1', { reopen: true, revision })], ['resumed', 'same'], end);
    await w.settle('b'); for (let i = 0; i < 5; i += 1) { f.advance(MIN); await f.engine.tick(); }
    assert.equal(f.rt.starts.length, starts + 1, end);
    assert.deepEqual(f.rows('noah_standing_events', "event_key LIKE 'earn-resume:%'").map((row) => row.event_key), [`earn-resume:${String(revision)}`]);
  }
});

await test('「また始める」が同時に届いても、実行は 1 回。開けた後で途切れた時は、送り直しで始まる', async (t) => {
  const w = world(t), { f } = w;
  await w.send(); await w.settle(); await w.halt(); f.advance(MIN);
  const { revision } = await w.view();
  const both = await Promise.all([1, 2, 3].map(() => w.send('day:1', { reopen: true, revision })));
  assert.deepEqual([...both].sort(), ['resumed', 'same', 'same']);
  await w.settle(); for (let i = 0; i < 5; i += 1) { f.advance(MIN); await f.engine.tick(); }
  assert.equal(f.rt.starts.length, 2);
  // 行は開いたが、出来事を入れる所で落ちた。
  await w.halt(); f.advance(MIN);
  const seen = (await w.view()).revision, { enqueue } = f.engine;
  f.engine.enqueue = async () => { f.engine.enqueue = enqueue; throw Error('D1 timeout'); };
  await assert.rejects(() => w.send('day:1', { reopen: true, revision: seen }));
  assert.equal((await w.row()).state, 'on');
  assert.equal(await w.send('day:1', { reopen: true, revision: seen }), 'resumed');
  assert.equal(f.rt.starts.length, 3);
  // ずっと前の押しが、今ごろ届いた。動いている物は、そのまま。
  assert.equal(await w.send('day:1', { reopen: true, revision }), 'same');
  await w.settle(); f.advance(MIN); await f.engine.tick();
  assert.equal(f.rt.starts.length, 3);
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

await test('「これに替える」を 2 つの画面から同時に押しても、替わるのは 1 回・実行は 1 回・動いている予定は 1 つ。置けなかった方は same', async (t) => {
  const third = PLAN.options[2];
  for (const [left, right] of [[SECOND, SECOND], [SECOND, third]]) {
    const w = world(t), { f } = w;
    await w.send(); await w.settle(); f.advance(MIN);
    const starts = f.rt.starts.length;
    const both = await Promise.all([w.swap(left.id), w.swap(right.id)]);
    assert.deepEqual([...both].sort(), ['same', 'switched']);
    const won = both[0] === 'switched' ? left : right;
    assert.equal((await w.view()).target, won.id);
    await w.settle(); for (let i = 0; i < 5; i += 1) { f.advance(MIN); await f.engine.tick(); }
    assert.equal(f.rt.starts.length, starts + 1);
    assert.ok(f.context().request.includes(`「${won.what} × ${won.where}」`));
    assert.deepEqual([f.count('noah_standing_events', "event_key LIKE 'earn-switch:%'"), f.count('noah_standing_timers', "state = 'active' AND kind = 'schedule'")], [1, 1]);
  }
});

await test('替える途中で、本人が「やめる」を押した時は、終わった予定を生き返らせない', async (t) => {
  let halt = null;
  const w = world(t, { patch: (store) => ({ swapOwnerSchedule: async (...args) => { await halt?.(); return store.swapOwnerSchedule(...args); } }) }), { f } = w;
  await w.send(); await w.settle(); f.advance(MIN);
  halt = () => w.halt('stop');
  assert.equal(await w.swap(SECOND.id), 'same');
  assert.deepEqual([(await w.row()).reason, f.count('noah_standing_timers', "state <> 'done'"), f.rt.starts.length], ['stopped', 0, 1]);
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
  assert.equal(after.begun, true, '始めた印も残る');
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

/** 10 分ごとの合図で、days 日ぶん動かす。始まった実行は、reply(番) の文を返して終わる。返すのは、日ごとの実行の数。 */
async function live(w, days, reply) {
  const { f } = w, perDay = {};
  let seen = f.rt.starts.length;
  for (let m = 0; m < days * 24 * 60; m += 10) {
    const last = f.rt.starts.at(-1);
    if (last && f.rt.jobs.get(last.runId)?.state === 'queued') f.finish(reply(f.rt.starts.length));
    f.advance(10 * MIN);
    await f.engine.tick();
    const day = new Date(f.time()).toISOString().slice(0, 10);
    perDay[day] = (perDay[day] ?? 0) + f.rt.starts.length - seen;
    seen = f.rt.starts.length;
  }
  return Object.values(perDay);
}
const codes = (f, code) => f.count('noah_standing_messages', 'code = ?', code);

await test('止まらない運転にならない: next: を書き続けても、新しい事が無ければ、続けて 2 回まで。その後は待ち、「ここまでできました」を 1 回だけ知らせる', async (t) => {
  const w = world(t), { f } = w;
  await w.send();
  const runs = await live(w, 3, (n) => `下書き その ${n}\n@@noah\nnext: 60 || 続きを作る`);
  assert.equal(f.rt.starts.length, 1 + NOAH_STANDING_LIMITS.earnFollowUps, JSON.stringify(runs));
  assert.deepEqual(runs.slice(1).every((count) => count === 0), true);
  assert.equal(codes(f, 'earn:reached'), 1);
  assert.equal((await f.store.followUps(OWNER)).length, 0, '動かない予定を、画面に残さない');
  // 本人の一言の後は、また進む。数えるのは、その一言の後から。知らせは増えない。
  assert.equal(await w.send('say:more'), 'woken');
  await live(w, 2, (n) => `続き その ${n}\n@@noah\nnext: 60 || 続きを作る`);
  assert.equal(f.rt.starts.length, 2 * (1 + NOAH_STANDING_LIMITS.earnFollowUps));
  assert.equal(codes(f, 'earn:reached'), 1);
});

await test('止まらない運転にならない: 自分で置いた予定が 3 つたまっていても、始める前の門が、続けて 2 回で止める', async (t) => {
  const w = world(t), { f } = w;
  for (let i = 1; i <= 3; i += 1) { f.advance(MIN); await w.send(`say:${i}`); await w.settle(`下書き ${i}\n@@noah\nnext: ${200 + i * 60} || 続き ${i}`); }
  assert.equal((await f.store.followUps(OWNER)).length, 3);
  const before = f.rt.starts.length;
  await live(w, 2, (n) => `続き その ${n}`);
  assert.equal(f.rt.starts.length - before, NOAH_STANDING_LIMITS.earnFollowUps);
  assert.equal(f.count('noah_standing_events', "source = 'follow_up' AND reason = 'no-new-work'"), 1, '3 つ目は、モデルを呼ばない');
});

await test('止まらない運転にならない: 前と同じ結果・止まる工程に着いた時は、next: を置かない', async (t) => {
  const same = world(t);
  await same.send();
  await live(same, 1, () => '下書きです。\n@@noah\nnext: 60 || 続きを作る');
  assert.equal(same.f.rt.starts.length, 2, '2 回目が 1 回目と同じなので、そこで待つ');
  assert.equal(codes(same.f, 'earn:reached'), 1);
  const reached = world(t), stop = FIRST.id && (await reached.send(), (await reached.view()).stops[0]);
  const name = stop.text.replace('{place}', stop.place ?? '');
  await reached.settle(`下書きです。\n「${name.slice(0, 4)}\n${name.slice(4)}」の所で止まりました。\n@@noah\nnext: 60 || 続き`);
  await live(reached, 1, () => 'x');
  assert.equal(reached.f.rt.starts.length, 1);
  const notes = reached.f.rows('noah_standing_messages', "code = 'earn:reached'");
  assert.deepEqual(notes.map((row) => row.push), ['none'], '同じ回に試作の知らせが鳴るので、2 つは鳴らさない');
  // 目的を替えた後は、その目的で、また 1 回だけ知らせる。
  await reached.swap(SECOND.id);
  await reached.settle('別の下書きです。\n@@noah\nnext: 60 || 続き');
  assert.equal((await reached.f.store.followUps(OWNER)).length, 1, 'まだ着いていない時は、今までどおり続ける');
});

await test('ほかの Agent の動きは変わらない: next: は、今までどおり、1 日の上限まで続く。busy の決まりも同じ', async (t) => {
  const w = world(t), { f } = w;
  await f.entrust({ dailyRuns: 4 });
  await f.message();
  await f.engine.tick();
  const runs = await live(w, 2, () => '献立です。\n@@noah\nnext: 60 || もう一度');
  assert.ok(f.rt.starts.length >= 6, JSON.stringify(runs));
  assert.equal(codes(f, 'earn:reached'), 0);
  assert.equal(f.count('noah_standing_events', "status = 'done' AND reason IS NOT NULL"), 0, '目的の番号は、「稼ぐ」の Agent の行だけに書く');
});

await test('全体の枠が無い時（busy が続く）: 失敗に数えず、次の日へ回す。1 日 1 回知らせ、画面に出す印が付く。枠が空いたら始まる', async (t) => {
  const w = world(t), { f } = w, busy = (n) => { f.rt.outcomes = Array.from({ length: n }, () => ({ kind: 'not-started', why: 'busy' })); };
  busy(500);
  assert.equal(await w.send(), 'started');
  assert.equal((await w.view()).tomorrow, undefined, '初めは、10 分ごとに試す');
  for (let i = 0; i < 70; i += 1) { f.advance(MIN); await f.engine.tick(); }
  assert.equal(f.rt.starts.length, 1 + NOAH_STANDING_LIMITS.earnStartRetries, '決めた回数だけ試す');
  const event = () => ({ ...f.rows('noah_standing_events')[0] });
  assert.deepEqual([event().status, event().attempts, event().not_before], ['pending', 0, Date.UTC(2026, 11, 14)]);
  assert.deepEqual([(await w.row()).state, (await w.row()).fail_streak, codes(f, 'earn:full')], ['on', 0, 1]);
  assert.deepEqual([(await w.view()).tomorrow, (await w.view()).begun, (await w.view()).run], [true, false, 'stopped']);
  // 送り直しても、失敗で止まらない。
  for (const id of ['say:2', 'say:3', 'say:4']) { await w.send(id); for (let i = 0; i < 80; i += 1) { f.advance(MIN); await f.engine.tick(); } }
  assert.deepEqual([(await w.row()).state, (await w.row()).fail_streak], ['on', 0]);
  // 3 日続けて空かなくても、待ちの期限で黙って消えない。知らせは 1 日 1 回。
  for (let i = 0; i < 3 * 24 * 6; i += 1) { f.advance(10 * MIN); await f.engine.tick(); }
  assert.equal(f.count('noah_standing_events', "status = 'pending' AND source = 'owner_message'"), 4, '本人の一言は、4 つとも残る');
  assert.deepEqual([(await w.row()).state, (await w.row()).fail_streak, codes(f, 'earn:full')], ['on', 0, 4]);
  // 次の日に枠が空く。
  busy(0);
  f.set(Date.UTC(2026, 11, 17, 0, 1));
  await f.engine.tick();
  assert.deepEqual([(await w.view()).run, (await w.view()).tomorrow, (await w.view()).begun], ['running', undefined, true]);
});

await test('一時の混雑（20 分ほど）では、次の日へ回さない。空いたら、その日のうちに始まる。ほかの Agent のやり直しは、今までどおり', async (t) => {
  const w = world(t), { f } = w;
  f.rt.outcomes = Array.from({ length: 3 }, () => ({ kind: 'not-started', why: 'busy' }));
  await w.send();
  for (let i = 0; i < 35; i += 1) { f.advance(MIN); await f.engine.tick(); }
  assert.deepEqual([(await w.view()).run, (await w.view()).tomorrow, codes(f, 'earn:full'), f.rt.starts.length], ['running', undefined, 0, 4]);
  const other = standingFixture(t);
  await other.entrust(); await other.message();
  other.rt.outcomes = Array.from({ length: 20 }, () => ({ kind: 'not-started', why: 'busy' }));
  for (let i = 0; i < 50; i += 1) { await other.engine.tick(); other.advance(MIN); }
  assert.ok(other.count('noah_standing_events', "status = 'failed' AND reason = 'not-started' AND attempts = 3") >= 1);
});

await test('混雑で何回かやり直した後に、別の理由（その日の枠を使い切った・確かめが要る）で始められなくても、出来事は失敗にならない', async (t) => {
  for (const [outcome, state] of [[{ kind: 'not-started', why: 'quota' }, 'on'], [{ kind: 'attention', why: 'connection' }, 'attention']]) {
    const w = world(t), { f } = w;
    f.rt.outcomes = [...Array.from({ length: 5 }, () => ({ kind: 'not-started', why: 'busy' })), outcome];
    await w.send();
    for (let i = 0; i < 65; i += 1) { f.advance(MIN); await f.engine.tick(); }
    assert.deepEqual([f.rt.starts.length, (await w.row()).state, (await w.row()).fail_streak, f.rows('noah_standing_events')[0].status], [6, state, 0, 'pending']);
  }
});

await test('設定を閉じたまま・確かめが読めないまま 1 日たった出来事は、始めずに消し、1 回だけ知らせる。待たせている間も、期限は延びない', async (t) => {
  for (const stop of ['closed', 'later']) {
    let now = stop;
    const w = world(t, { preflight: async () => now }), { f } = w;
    await w.send(); await w.send('say:2');
    const hours = async (n) => { for (let i = 0; i < n * 6; i += 1) { f.advance(10 * MIN); await f.engine.tick(); } };
    await hours(23);
    assert.deepEqual([codes(f, 'earn:expired'), f.count('noah_standing_events', "status = 'pending'")], [0, 2]);
    await hours(2);
    assert.deepEqual(f.rows('noah_standing_events', "source = 'owner_message'").map((row) => `${String(row.status)}/${String(row.reason)}`), ['skipped/expired', 'skipped/expired']);
    assert.equal(codes(f, 'earn:expired'), 1, '2 つ消えても、知らせは 1 つ');
    now = null; await hours(30);
    assert.deepEqual([f.rt.starts.length, codes(f, 'earn:expired'), (await w.row()).state], [0, 1, 'on'], '開け直しても、消えた物は始まらない');
    assert.equal(await w.send('say:3'), 'woken');
    assert.equal(f.rt.starts.length, 1, 'もう一度送ると、始まる');
  }
  // 1 日たたないうちに開けた時は、続く。
  let now = 'closed';
  const w = world(t, { preflight: async () => now });
  await w.send(); for (let i = 0; i < 20; i += 1) { w.f.advance(HOUR); await w.f.engine.tick(); }
  now = null; w.f.advance(HOUR); await w.f.engine.tick();
  assert.deepEqual([w.f.rt.starts.length, codes(w.f, 'earn:expired')], [1, 0]);
});

await test('Noah を開いている間だけ進む人: 「明日、Noah を開くと続きます」と言う。次の日に開けば続き、開かずに 1 日過ぎたら、1 回知らせる', async (t) => {
  for (const wait of [12 * HOUR, 50 * HOUR]) {
    const w = world(t, { closed: [] }), { f } = w, tries = 1 + NOAH_STANDING_LIMITS.earnStartRetries;
    f.rt.outcomes = Array.from({ length: tries }, () => ({ kind: 'not-started', why: 'busy' }));
    await w.send();
    for (let i = 0; i < 70; i += 1) { f.advance(MIN); await f.engine.pump(OWNER); }
    assert.deepEqual([(await w.view()).tomorrow, (await w.view()).whenOpen, f.rt.starts.length], [true, true, tries]);
    f.set(Date.UTC(2026, 11, 14) + wait - 12 * HOUR + MIN); await f.engine.tick(); await f.engine.pump(OWNER); f.advance(MIN); await f.engine.pump(OWNER);
    assert.deepEqual([f.rt.starts.length, codes(f, 'earn:expired')], wait === 12 * HOUR ? [tries + 1, 0] : [tries, 1]);
  }
});

await test('ほかの Agent の出来事が期限で消えた時と、本人が止めている「稼ぐ」の Agent では、新しい知らせを出さない', async (t) => {
  const w = world(t, { preflight: async () => 'closed' }), { f } = w;
  await w.send(); await w.halt();
  await f.entrust(); await f.message();
  for (let i = 0; i < 30; i += 1) { f.advance(HOUR); await f.engine.tick(); }
  assert.ok(f.count('noah_standing_events', "reason = 'expired'") >= 2);
  assert.equal(codes(f, 'earn:expired'), 0);
});

await test('次の日へ回しても、待った順番は残る。一番先に送った人が、先に選ばれる', async (t) => {
  const late = ['user-a', 'user-b', 'user-c'], w = world(t, { closed: ['user-z', ...late] }), { f } = w, served = [];
  let room = 0; // 空いている枠。無い時は、全部断られる
  f.rt.outcomes.shift = () => (room-- > 0 ? undefined : { kind: 'not-started', why: 'busy' });
  const say = (owner) => w.agent.start(owner, { sendId: 'say:1', timeZone: 'Asia/Tokyo', facts: FACTS, plan: PLAN }, false);
  await say('user-z');
  const sent = f.rows('noah_standing_events')[0].created_at;
  for (const [day, owner] of late.entries()) {
    f.set(Date.UTC(2026, 11, 13 + day, 21)); await f.engine.tick(); await say(owner);
    while (f.time() < Date.UTC(2026, 11, 13 + day, 23, 50)) { f.advance(10 * MIN); await f.engine.tick(); }
    f.set(Date.UTC(2026, 11, 14 + day, 0, 1)); room = 1;
    const before = f.rt.jobs.size; await f.engine.tick(); room = 0;
    assert.equal(f.rt.jobs.size, before + 1);
    const run = f.rt.starts.findLast((start) => f.rt.jobs.has(start.runId));
    served.push(run.owner); f.rt.jobs.set(run.runId, { state: 'returned', text: 'x' }); await f.engine.tick();
  }
  assert.deepEqual(served, ['user-z', 'user-a', 'user-b']);
  assert.equal(f.rows('noah_standing_events', "owner_id = 'user-z'")[0].created_at, sent, '送った時刻は、書き換えない');
});

await test('確かめが読めない「稼ぐ」の Agent が、合図の 1 回分（50）あっても、ほかの Agent が始まる', async (t) => {
  const owners = Array.from({ length: NOAH_STANDING_LIMITS.candidatesPerTick }, (_value, index) => `user-e${String(index).padStart(2, '0')}`);
  for (const stop of ['later', 'closed']) {
    // 人数の上限（ownersOpen）を掛けないよう、運営の人として置く。
    const w = world(t, { staff: async () => true, closed: [...owners, OWNER], preflight: async (agent) => (agent.ownerId.startsWith('user-e') ? stop : null) }), { f } = w;
    for (const owner of owners) await w.agent.start(owner, { sendId: 'say:1', timeZone: 'Asia/Tokyo', facts: FACTS, plan: PLAN }, false);
    f.advance(MIN);
    await f.entrust(); await f.message();
    await f.engine.tick(); f.advance(MIN); await f.engine.tick();
    assert.deepEqual(f.rt.starts.map((start) => start.owner), [OWNER], stop);
    assert.equal(f.count('noah_standing_agents', "state = 'on' AND fail_streak = 0"), owners.length + 1);
  }
});

await test('「これを作り始めました」は、その目的で始まった実行がある時だけ。前の目的の結果が後から届いても付かない。受付が分からない時も付かない', async (t) => {
  const w = world(t), { f } = w;
  await w.send();
  assert.deepEqual([(await w.view()).begun, (await w.view()).run], [true, 'running']);
  f.advance(1000);
  await w.swap(SECOND.id);
  assert.equal((await w.view()).begun, false, '替えた先は、まだ始まっていない');
  f.finish('前の目的の試作'); f.advance(MIN);
  await f.engine.settleRuns({ ownerId: OWNER });
  assert.deepEqual([(await w.view()).target, (await w.view()).begun], [SECOND.id, false], '前の目的の結果では、付かない');
  await f.engine.startRuns({ ownerId: OWNER });
  assert.equal((await w.view()).begun, true);
  await w.settle();
  assert.deepEqual([(await w.view()).begun, (await w.view()).run], [true, 'stopped'], '結果が返った後も、付いたまま');
  // 結果の記憶だけが新しくなっても（モデルを呼ばない見張りの回）、始まっていない目的には付かない。
  await w.swap(FIRST.id);
  await f.engine.settleRuns({ ownerId: OWNER });
  f.sql.prepare("UPDATE noah_standing_memory SET updated_at = ? WHERE path = 'last-result'").run(f.time() + DAY);
  f.sql.exec("DELETE FROM noah_standing_events WHERE status IN ('pending', 'claimed')");
  assert.equal((await w.view()).begun, false);
  // 受付の返事が分からない。始まっていないかもしれないので、動いているとも、作り始めたとも言わない。
  const lost = world(t);
  lost.f.rt.outcomes = [{ kind: 'uncertain' }];
  await lost.send();
  assert.notEqual((await lost.row()).running_run_id, null);
  assert.deepEqual([(await lost.view()).begun, (await lost.view()).run], [false, 'stopped']);
  // 本当は始まっていて、結果が返った。
  await lost.settle('下書きです。');
  assert.equal((await lost.view()).begun, true);
});

// ---------------- 続けて任せる仕組みの、人数の上限と枠（W-noah-standing-2・3）を、「稼ぎたい」も通る ----------------
const OPEN = NOAH_STANDING_LIMITS.ownersOpen, OTHER_AGENT = '99999999-9999-4999-8999-999999999999';
/** ほかの人 n 人が、もう続けて任せている。 */
async function crowd(f, n) { for (let i = 0; i < n; i += 1) await f.entrust({ owner: `user-crowd-${i}`, agentId: OTHER_AGENT }); }
const tables = (f) => JSON.stringify(['noah_standing_agents', 'noah_standing_events', 'noah_standing_timers'].map((name) => f.rows(name)));

await test('続けて任せられる人の数がいっぱいの時は、「稼ぎたい」でも始まらない。Agent の行も、クラウドの接続も作らない。空いたら入れる。運営の人は、いつも入る', async (t) => {
  const w = world(t), { f } = w, agentId = await eveEarnAgentId(OWNER);
  await crowd(f, OPEN);
  w.cloud.connected = false;
  const before = tables(f);
  for (const id of ['say:1', 'say:2']) assert.equal(await w.send(id), 'crowded');
  assert.equal(await w.send('say:1', { reopen: true }), 'crowded');
  assert.equal(tables(f), before);
  assert.deepEqual([f.agents.has(`${OWNER}:${agentId}`), w.cloud.connects, f.rt.starts.length], [false, 0, 0]);
  assert.equal((await w.view()).state, 'none');
  // 1 人がやめると、入れる。
  f.sql.exec("UPDATE noah_standing_agents SET state = 'paused', reason = 'stopped' WHERE owner_id = 'user-crowd-0'");
  w.cloud.connected = true;
  assert.equal(await w.send('say:3'), 'started');
  // 運営の人は、上限の外。運営かどうかを読めない時は、上限を掛ける。
  const staff = world(t, { staff: async () => true });
  await crowd(staff.f, OPEN + 3);
  assert.equal(await staff.send(), 'started');
  const unsure = world(t, { staff: async () => { throw new Error('D1'); } });
  await crowd(unsure.f, OPEN);
  assert.equal(await unsure.send(), 'crowded');
});

await test('もう任せている人は、人の数がいっぱいでも、起こす・また始める・替えるが動く。やめた人は、席が無いと戻れず、前の予定も消えない', async (t) => {
  const w = world(t), { f } = w;
  assert.equal(await w.send(), 'started');
  await crowd(f, OPEN + 3);
  await w.settle();
  assert.equal(await w.send('say:2'), 'woken');
  await w.settle('別の下書き');
  assert.equal(await w.swap(SECOND.id), 'switched');
  await w.settle('替えた下書き');
  await w.halt();
  assert.equal(await w.send('say:3', { reopen: true, revision: (await w.view()).revision }), 'resumed', '止めただけの人は、席を持ったまま');
  await w.settle('その次の下書き');
  await w.halt('stop');
  const before = tables(f);
  assert.equal(await w.send('say:4', { reopen: true, revision: (await w.view()).revision }), 'crowded');
  assert.equal(await w.send('say:5'), 'paused', '一言では、開けない');
  assert.equal(tables(f), before);
});

await test('置き場の側でも守る: 最後の 1 席に同時に 2 人が来ても、入るのは 1 人。入れない時は、本人の別の依頼の予定を片付けない', async (t) => {
  const w = world(t), { f } = w, agentId = await eveEarnAgentId(OWNER);
  await crowd(f, OPEN - 1);
  const enable = (ownerId, more = {}) => f.store.enableEarnAgent({ ownerId, agentId, connectionId: CONN, profileDigest: DIGEST, agentRevision: 1, timeZone: 'UTC', dailyRuns: 12, now: f.time(), maxOwners: OPEN, goal: { id: f.uuid(), dueAt: f.time() + DAY, everyMs: DAY, untilAt: null, requestCipher: 'x' }, ...more });
  assert.deepEqual((await Promise.all([enable('user-x'), enable('user-y')])).sort(), ['crowded', 'enabled']);
  assert.equal(f.count('noah_standing_timers', "owner_id IN ('user-x', 'user-y')"), 1, '入れなかった人の目的は、置かない');
  // 入口の確かめと、書く文の間に、席が埋まった時（reopen）。やめた Agent の行・予定・待ちは、そのまま。
  await f.store.enableAgent({ ownerId: OWNER, agentId, connectionId: CONN, profileDigest: DIGEST, agentRevision: 1, timeZone: 'UTC', dailyRuns: 2, now: f.time() });
  await f.store.replaceOwnerSchedule({ id: f.uuid(), ownerId: OWNER, agentId, dueAt: f.time() + DAY, everyMs: DAY, untilAt: null, requestCipher: 'y', now: f.time() });
  await f.engine.enqueue({ ownerId: OWNER, agentId, source: 'schedule', eventKey: 'timer:own', payload: { at: f.time(), request: DINNER } });
  f.sql.prepare("UPDATE noah_standing_agents SET state = 'paused', reason = 'stopped' WHERE owner_id = ?").run(OWNER);
  const before = tables(f), seen = f.rows('noah_standing_agents', 'owner_id = ?', OWNER)[0].revision, reopen = { revision: seen, eventKey: `earn-resume:${String(seen)}` };
  assert.equal(await enable(OWNER, { reopen }), 'crowded');
  assert.equal(await enable(OWNER), 'paused');
  assert.equal(await enable(OWNER, { reopen: { revision: seen - 1, eventKey: `earn-resume:${String(seen - 1)}` }, maxOwners: undefined }), 'paused', '席があっても、押した後に変わった行は開けない');
  assert.equal(tables(f), before);
  assert.equal(await enable(OWNER, { reopen, maxOwners: undefined }), 'enabled', '上限を渡さない時（運営の人）は、数えない');
});

await test('みんなの分の枠が無い時（quota-all）も、失敗に数えず次の日へ回す。画面に出す印が付き、「作り始めた」とは言わない。次の日も同じ回数だけ試す', async (t) => {
  const w = world(t), { f } = w;
  f.rt.outcomes = [{ kind: 'not-started', why: 'busy' }, { kind: 'not-started', why: 'quota-all' }];
  assert.equal(await w.send(), 'started');
  f.advance(NOAH_STANDING_LIMITS.startRetryMs + MIN); await f.engine.tick();
  const [event] = f.rows('noah_standing_events');
  assert.deepEqual([event.status, event.attempts, event.not_before, event.reason], ['pending', 0, Date.UTC(2026, 11, 14), null]);
  assert.deepEqual([(await w.view()).tomorrow, (await w.view()).begun, (await w.row()).fail_streak, codes(f, 'quota-all'), codes(f, 'earn:full')], [true, false, 0, 1, 0]);
  f.set(Date.UTC(2026, 11, 14, 0, 1)); await f.engine.tick();
  assert.deepEqual([(await w.view()).begun, (await w.view()).run], [true, 'running']);
});

await test('モデルを呼ばない見張りの回（最後の成果の時刻だけが進む）では、「これを作り始めました」は付かない', async (t) => {
  const w = world(t), { f } = w;
  f.rt.outcomes = [{ kind: 'not-started', why: 'quota-all' }];
  await w.send();
  // 待たせた一言は消え、次の日の見張りだけが動いた。
  f.sql.exec("UPDATE noah_standing_events SET status = 'skipped', reason = 'expired', payload_cipher = NULL WHERE status = 'pending'");
  f.advance(DAY + HOUR); await f.engine.tick();
  assert.equal(f.rt.starts.length, 1, 'モデルは呼ばない');
  assert.equal(f.count('noah_standing_events', "reason = 'no-new-work'"), 1);
  assert.equal(f.count('noah_standing_memory', "path = 'last-result'"), 1);
  assert.deepEqual([(await w.view()).begun, (await w.view()).run], [false, 'stopped']);
});

await test('始める前に目的の印を書けなかった時は、出来事も印も、待ちのまま戻る（「結果が分からない」失敗にしない）', async (t) => {
  const w = world(t), { f } = w;
  w.cloud.connected = true;
  f.sql.exec("CREATE TRIGGER no_goal BEFORE UPDATE OF reason ON noah_standing_events WHEN NEW.reason LIKE '~%' BEGIN SELECT RAISE(ABORT, 'D1'); END");
  assert.equal(await w.send(), 'started');
  assert.deepEqual([f.rt.starts.length, (await w.row()).running_run_id, (await w.row()).fail_streak, f.rows('noah_standing_events')[0].status], [0, null, 0, 'pending']);
  f.sql.exec('DROP TRIGGER no_goal');
  f.advance(MIN); await f.engine.tick();
  assert.equal((await w.view()).run, 'running');
});

await test('「稼ぐ」の Agent の確かめが読めない間も、同じ本人のほかの Agent は、合図で始まる。「稼ぐ」の Agent は始まらず、失敗にも数えない', async (t) => {
  let broken = false;
  const w = world(t, { preflight: async (agent) => (broken && agent.agentId === await eveEarnAgentId(OWNER) ? 'later' : null) }), { f } = w;
  await w.send(); await w.settle();
  await f.entrust(); await f.engine.checkClosed(OWNER);
  broken = true;
  await w.send('say:2'); // 「稼ぐ」の Agent の待ちの方が、先に来ている。
  f.advance(MIN); await f.message();
  const earnId = await eveEarnAgentId(OWNER);
  for (let i = 0; i < 3; i += 1) { await f.engine.tick(); f.advance(MIN); }
  assert.deepEqual(f.rt.starts.slice(1).map((start) => start.agentId === earnId), [false], 'ふつうの Agent だけが、1 回始まる');
  assert.deepEqual([(await w.row()).state, (await w.row()).fail_streak], ['on', 0]);
  broken = false;
  f.finish('献立です'); f.advance(NOAH_STANDING_LIMITS.startRetryMs); await f.engine.tick();
  assert.equal(f.rt.starts.at(-1).agentId, earnId, '読めたら、待たせた時間の後に続く');
});

await test('期限で消えた時の知らせは 1 つだけ: 「稼ぐ」の Agent は earn:expired、ほかの Agent は expired。開いている間だけ進む人にも、「稼ぐ」の分は出る。手の結果だけが消えた時は、言わない', async (t) => {
  const w = world(t, { closed: [OWNER, 'user-plain'], preflight: async () => 'later' }), { f } = w, counts = () => [codes(f, 'earn:expired'), codes(f, 'expired')];
  await w.send();
  await f.entrust({ owner: 'user-plain', agentId: OTHER_AGENT }); await f.message('user-plain', OTHER_AGENT);
  await f.engine.checkClosed(OWNER); await f.engine.checkClosed('user-plain');
  f.rt.outcomes = Array.from({ length: 400 }, () => ({ kind: 'not-started', why: 'full' }));
  f.advance(DAY + MIN); await f.engine.sweep({}); await f.engine.sweep({});
  assert.deepEqual(counts(), [1, 1]);
  assert.deepEqual(f.rows('noah_standing_messages', "code IN ('expired', 'earn:expired') ORDER BY code").map((row) => [row.owner_id, row.code]), [[OWNER, 'earn:expired'], ['user-plain', 'expired']]);
  // 開いている間だけ進む人。手の結果（鍵の頭 hand:）は、それだけでは起こさないので、消えても言わない。
  const open = world(t, { preflight: async () => 'later' });
  await open.send();
  open.f.sql.exec("UPDATE noah_standing_events SET event_key = 'hand:x', source = 'work_returned'");
  open.f.advance(DAY + MIN); await open.f.engine.sweep({});
  assert.deepEqual([open.f.count('noah_standing_events', "reason = 'expired'"), codes(open.f, 'earn:expired')], [1, 0]);
  await open.send('say:2');
  open.f.advance(DAY + MIN); await open.f.engine.sweep({});
  assert.deepEqual([codes(open.f, 'earn:expired'), codes(open.f, 'expired')], [1, 0]);
});

await test('手の知らせと「稼ぐ」の知らせは別の物: 手の結果だけが期限で消えた時は、手の知らせだけ。どちらの組み合わせでも、同じ事は 1 回だけ鳴る', async (t) => {
  const w = world(t, { preflight: async () => 'later' }), { f } = w, agentId = await eveEarnAgentId(OWNER);
  const counts = () => ['hands:sent', 'earn:expired', 'expired'].map((code) => codes(f, code));
  const lost = () => f.count('noah_standing_events', "reason = 'expired' AND event_key LIKE 'hand:%'");
  const result = (n) => f.engine.enqueue({ ownerId: OWNER, agentId, source: 'work_returned', eventKey: `hand:run-${String(n)}:0:done`, payload: { at: f.time(), text: '渡しました' } });
  await w.send();
  f.sql.exec('DELETE FROM noah_standing_events');
  // 送った知らせは、10 分の区切りの終わりに 1 回。「稼ぐ」の Agent でも同じ。
  await result(1); await f.engine.gatherNotice(OWNER, agentId, 'hands:sent'); await f.engine.gatherNotice(OWNER, agentId, 'hands:sent');
  const [sent] = f.rows('noah_standing_messages', "code = 'hands:sent'");
  assert.deepEqual([sent.push, sent.push_after > f.time()], ['pending', true]);
  f.advance(DAY + MIN); await f.engine.sweep({}); await f.engine.sweep({});
  assert.deepEqual([lost(), counts()], [1, [1, 0, 0]]);
  // 本人の一言と手の結果が、一緒に消えた時: earn:expired が 1 回。手の知らせは増えない。
  await w.send('say:2'); await result(2);
  f.advance(DAY + MIN); await f.engine.sweep({}); await f.engine.sweep({});
  assert.deepEqual([lost(), counts()], [2, [1, 1, 0]]);
});
