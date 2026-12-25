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
  assert.equal((await w.view()).tomorrow, undefined, '初めの 2 回は、10 分ごとに試す');
  for (let i = 0; i < 60; i += 1) { f.advance(MIN); await f.engine.tick(); }
  assert.equal(f.rt.starts.length, 1 + NOAH_STANDING_LIMITS.startRetries, '決めた回数だけ試す');
  const event = () => ({ ...f.rows('noah_standing_events')[0] });
  assert.deepEqual([event().status, event().attempts, event().not_before], ['pending', 0, Date.UTC(2026, 11, 14)]);
  assert.deepEqual([(await w.row()).state, (await w.row()).fail_streak, codes(f, 'earn:full')], ['on', 0, 1]);
  assert.deepEqual([(await w.view()).tomorrow, (await w.view()).begun, (await w.view()).run], [true, false, 'stopped']);
  // 送り直しても、失敗で止まらない。
  for (const id of ['say:2', 'say:3', 'say:4']) { await w.send(id); for (let i = 0; i < 40; i += 1) { f.advance(MIN); await f.engine.tick(); } }
  assert.deepEqual([(await w.row()).state, (await w.row()).fail_streak], ['on', 0]);
  // 3 日続けて空かなくても、待ちの期限で黙って消えない。知らせは 1 日 1 回。
  for (let i = 0; i < 3 * 24 * 6; i += 1) { f.advance(10 * MIN); await f.engine.tick(); }
  assert.equal(f.count('noah_standing_events', "status = 'pending'"), 4);
  assert.deepEqual([(await w.row()).state, (await w.row()).fail_streak, codes(f, 'earn:full')], ['on', 0, 4]);
  // 次の日に枠が空く。
  busy(0);
  f.set(Date.UTC(2026, 11, 17, 0, 1));
  await f.engine.tick();
  assert.deepEqual([(await w.view()).run, (await w.view()).tomorrow, (await w.view()).begun], ['running', undefined, true]);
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
  const before = tables(f);
  assert.equal(await enable(OWNER, { reopen: true }), 'crowded');
  assert.equal(await enable(OWNER), 'paused');
  assert.equal(tables(f), before);
  assert.equal(await enable(OWNER, { reopen: true, maxOwners: undefined }), 'enabled', '上限を渡さない時（運営の人）は、数えない');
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
  f.finish('献立です'); f.advance(MIN); await f.engine.tick();
  assert.equal(f.rt.starts.at(-1).agentId, earnId, '読めたら、続く');
});
