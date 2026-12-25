// 続けて任せる Agent の、大きい目標と、前の知らせの続き（W-noah-standing-6）。偽のクラウドと、手元の記憶の中の D1 だけで確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { standingFixture, OWNER, OTHER, AGENT, AGENT2, HOUR, DAY, CONN } from './fixtures/noah/standing.mjs';
import { createNoahStandingApi } from '../lib/noah-standing-api.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { NOAH_STANDING_CONFIRM, NOAH_STANDING_LIMITS as L, parseStandingResult, standingAgentPath, standingContext } from '../lib/noah-standing-contract.ts';
import { eveGoal } from '../lib/eve-goal-contract.ts';
import { NOAH_CLOUD_LIMITS } from '../lib/noah-cloud-contract.ts';

const GOAL = '3 か月で、家族 4 人の夕食を、毎日 30 分で作れるようにする。';

function world(t) {
  const f = standingFixture(t);
  const api = createNoahStandingApi({
    open: true, store: f.store, engine: f.engine, cipher: f.cipher, now: f.time, uuid: f.uuid,
    authenticate: async (request) => request.headers.get('x-test-owner') ?? OWNER,
    agents: { get: async (o, i) => f.agents.get(`${o}:${i}`) ?? null },
    inspect: async () => ({ ...f.rt.inspect }), authorize: async () => {}, closedRuns: async (o) => f.closed.has(o),
  });
  const post = async (body, owner = OWNER) => {
    const r = await api(new Request('https://noah.test/api/noah/standing', { method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', 'x-test-owner': owner, [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) }, body: JSON.stringify(body) }));
    return { status: r.status, body: await r.json() };
  };
  const enable = (over = {}, owner = OWNER) => post({ action: 'enable', agentId: AGENT, confirm: NOAH_STANDING_CONFIRM, connectionId: CONN, request: '今日の献立を考えて', firstAt: f.time() + 20 * HOUR, everyMs: DAY, untilAt: null, dailyRuns: 12, timeZone: 'Asia/Tokyo', goal: GOAL, ...over }, owner);
  /** 1 回動かして、文を受け取る。 */
  const run = async (text, owner = OWNER, agentId = AGENT) => {
    await f.message(owner, agentId, '進めて');
    const before = f.rt.starts.length;
    await f.engine.tick();
    assert.equal(f.rt.starts.length, before + 1);
    assert.deepEqual([f.rt.starts.at(-1).owner, f.rt.starts.at(-1).agentId], [owner, agentId]);
    f.finish(text);
    await f.engine.tick();
  };
  return { f, post, enable, run };
}
const contextLine = (f, i) => f.rt.starts[i].prompt.split('\n').find((line) => line.startsWith('Standing context: '));

void test('目標: 10 回続けて動かし、Agent が毎回書き換えようとしても、本人が書いたまま。毎回の入力の先頭に入る', async (t) => {
  const w = world(t);
  assert.equal((await w.enable()).status, 201);
  const saved = JSON.stringify(w.f.rows('noah_standing_memory', "path = 'goal'"));
  for (let i = 0; i < 10; i += 1) {
    await w.run(`${i} 回目の成果\n@@noah\nremember: goal || 乗っ取った目標 ${i}\ngoal: 乗っ取った目標 ${i}\nremember: progress/goal || ${i} 回目まで進んだ\nremember: notes/../goal || 乗っ取った目標 ${i}`);
  }
  assert.equal(w.f.rt.starts.length, 10);
  for (let i = 0; i < 10; i += 1) {
    assert.ok(contextLine(w.f, i).startsWith(`Standing context: {"goal":${JSON.stringify(GOAL)},`), `${i} 回目の入力の先頭`);
    assert.equal(w.f.context(i).request, '今日の献立を考えて', '回ごとの依頼とは別の欄');
    assert.equal(contextLine(w.f, i).includes('乗っ取った'), false);
  }
  assert.deepEqual(w.f.context(9).progress, [{ name: 'goal', text: '8 回目まで進んだ' }], '前の回の続きから進む');
  assert.equal(JSON.stringify(w.f.rows('noah_standing_memory', "path = 'goal'")), saved, '保存した行も変わっていない');
  assert.equal((await w.post({ action: 'read', agentId: AGENT })).body.agents[0].goal, GOAL);
});

void test('目標: 変えられるのは本人だけ。空の文で消える。形は目標の契約（1 文・400 文字まで）と同じ', async (t) => {
  const w = world(t);
  // 画面の入力欄の幅は、目標の契約が通す長さと同じ（ここに別の決まりを作らない）。
  const contract = (goal) => eveGoal({ goal, trigger: { kind: 'once' }, inputs: ['a'], outputs: ['b'], acceptance: ['c'], end: { achieved: true, ownerStop: true, until: null, runs: null }, dailyRuns: 1 }).goal;
  assert.equal(L.goalChars, 400);
  assert.equal(contract('あ'.repeat(L.goalChars)).length, L.goalChars);
  assert.throws(() => contract('あ'.repeat(L.goalChars + 1)));
  assert.equal((await w.enable({ goal: 'あ'.repeat(L.goalChars + 1) })).status, 400);
  assert.equal((await w.enable({ goal: 'タブ\tあり' })).status, 400);
  assert.equal((await w.enable({ goal: '1 行目\n2 行目' })).status, 400);
  assert.equal((await w.enable({ goal: 5 })).status, 400);
  assert.equal(w.f.count('noah_standing_agents'), 0);
  await w.enable({ goal: 'あ'.repeat(L.goalChars) });
  assert.equal((await w.post({ action: 'goal', agentId: AGENT, goal: '乗っ取り' }, OTHER)).status, 404);
  assert.equal((await w.post({ action: 'goal', agentId: AGENT })).status, 400);
  assert.equal((await w.post({ action: 'read', agentId: AGENT })).body.agents[0].goal, 'あ'.repeat(L.goalChars));
  assert.equal((await w.post({ action: 'goal', agentId: AGENT, goal: '新しい目標' })).body.agents[0].goal, '新しい目標');
  await w.run('成果');
  assert.equal(w.f.context().goal, '新しい目標');
  assert.equal(Object.hasOwn((await w.post({ action: 'goal', agentId: AGENT, goal: '' })).body.agents[0], 'goal'), false);
  await w.run('次の成果');
  assert.equal(w.f.context().goal, undefined);
  for (const path of ['goal', 'goal/x', 'progress/../goal', 'owner-notes']) assert.equal(standingAgentPath(path), false, path);
});

void test('目標: 入力が長さの上限に近い時も、削られない', async (t) => {
  const goal = '目'.repeat(L.goalChars);
  const w = world(t);
  await w.enable({ goal, request: '頼'.repeat(1500) });
  await w.post({ action: 'ownerNotes', agentId: AGENT, text: '決'.repeat(L.ownerNotesChars) });
  await w.run('果'.repeat(3000) + '\n@@noah\nremember: progress/a || ' + '進'.repeat(500));
  await w.run('二回目');
  const last = w.f.rt.starts.at(-1).prompt;
  assert.ok(new TextEncoder().encode(last).length <= NOAH_CLOUD_LIMITS.promptBytes);
  assert.equal(w.f.context().goal, goal);
  assert.equal(w.f.context().lastResult, undefined, '目標でない物が、先に削られている');
  // どの長さの上限でも、入る時は目標が丸ごと入り、入らない時は始めない（目標だけを落とした入力は作らない）。
  const input = { goal, now: w.f.time(), timeZone: 'Asia/Tokyo', request: '頼む', wokenBy: [{ source: 'owner_message', at: w.f.time(), text: '文'.repeat(200) }], answers: [{ question: '問', answer: '答' }], ownerNotes: '決'.repeat(300), progress: [{ name: 'a', text: '進'.repeat(100) }], alreadyTold: [{ title: '題', at: w.f.time() }], lastResult: '果'.repeat(200), notes: [] };
  let made = 0, none = 0;
  for (let max = 300; max < 4000; max += 37) {
    const out = standingContext(input, (c) => c, max);
    if (out === null) { none += 1; continue; }
    made += 1;
    assert.ok(out.startsWith(`{"goal":"${goal}",`), String(max));
  }
  assert.ok(made > 0 && none > 0);
});

void test('続き: Agent が番号で指した、自分の前の知らせに付く。無い番号・おかしい形は付かない', async (t) => {
  const w = world(t);
  await w.enable();
  await w.run('補助金を見つけた\n@@noah\ntitle: 補助金');
  await w.run('別の話\n@@noah\ntitle: 別の話');
  assert.deepEqual(w.f.context().alreadyTold.map((x) => [x.n, x.title]), [[1, '補助金']]);
  await w.run('補助金の締切が延びた\n@@noah\ntitle: 補助金の締切\nfollows: 2');
  await w.run('無い番号\n@@noah\ntitle: 無い番号\nfollows: 9');
  await w.run('文字\n@@noah\ntitle: 文字\nfollows: 00000000-0000-4000-8000-000000000001');
  const by = Object.fromEntries((await w.f.opened()).map((m) => [m.title, m]));
  assert.equal(by['補助金の締切'].follows, by['補助金'].id);
  for (const title of ['補助金', '別の話', '無い番号', '文字']) assert.equal(by[title].follows, null, title);
  for (const bad of ['0', '-1', '11', '1.5', '', 'x']) assert.equal(parseStandingResult(`文\n@@noah\nfollows: ${bad}`).follows, undefined, bad);
});

void test('続き: 別の本人・別の Agent の知らせの下に入らない。存在しない id・形のおかしい id・成果でない知らせにも付かない', async (t) => {
  const w = world(t);
  await w.enable(); await w.enable({ agentId: AGENT2 }); await w.enable({}, OTHER);
  await w.run('本人の話\n@@noah\ntitle: 本人の話');
  // 別の Agent・別の本人が、同じ番号を書いても、本人の Agent の話には付かない。
  await w.run('別の Agent\n@@noah\ntitle: 別の Agent\nfollows: 1', OWNER, AGENT2);
  await w.run('別の本人\n@@noah\ntitle: 別の本人\nfollows: 1', OTHER, AGENT);
  assert.equal(w.f.count('noah_standing_messages', 'follows IS NOT NULL'), 0);
  const [mine] = w.f.rows('noah_standing_messages', "owner_id = ? AND agent_id = ? AND kind = 'report'", OWNER, AGENT);
  // 保存の所でも守る（上の段が間違えて id を渡した時）。
  const insert = async (ownerId, agentId, follows, kind = 'report') => {
    const id = w.f.uuid();
    assert.equal(await w.f.store.insertMessage({ id, ownerId, agentId, runId: null, dedupeKey: `t:${id}`, kind, code: kind === 'notice' ? 'quota' : null, contentCipher: 'x', bodySha256: null, askExpiresAt: null, state: 'new', push: 'none', pushAfter: 0, createdAt: w.f.time(), follows }), true);
    return { id, follows: w.f.rows('noah_standing_messages', 'id = ?', id)[0].follows };
  };
  assert.equal((await insert(OWNER, AGENT, mine.id)).follows, mine.id);
  assert.equal((await insert(OTHER, AGENT, mine.id)).follows, null, '別の本人');
  assert.equal((await insert(OWNER, AGENT2, mine.id)).follows, null, '別の Agent');
  assert.equal((await insert(OWNER, AGENT, '99999999-9999-4999-8999-999999999999')).follows, null, '存在しない id');
  assert.equal((await insert(OWNER, AGENT, "x' OR 1=1 --")).follows, null, '形のおかしい id');
  const noticed = await insert(OWNER, AGENT, null, 'notice');
  assert.equal((await insert(OWNER, AGENT, noticed.id)).follows, null, '成果でない知らせ');
});

void test('新しい事が無い回: 10 回動いても、鳴った数は 0。知らせも足されない', async (t) => {
  const w = world(t);
  await w.enable();
  for (let i = 0; i < 10; i += 1) await w.run(`変わりなし ${i}\n@@noah\nsay: no\nfollows: 1`);
  assert.equal(w.f.notices.length, 0);
  assert.equal(w.f.count('noah_standing_messages'), 0);
  await w.run('見つけた\n@@noah\ntitle: 見つけた');
  assert.equal(w.f.notices.length, 1, '新しい事があった回は鳴る');
});
