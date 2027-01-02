// 考えた商売を、稼ぐ運転で 1 周する（作業票 417 の B4）。手元の SQLite と暗号。クラウド・外部は偽物で、外へは送らない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { screen } from './fixtures/noah/screen.mjs';
import { standingFixture, OWNER, AGENT } from './fixtures/noah/standing.mjs';
import { createEveEarnStore } from '../lib/eve-earn-store.ts';
import { createEveEarnEngine, eveEarnAnswer, eveEarnCombination } from '../lib/eve-earn-engine.ts';
import { createEveEarnParts, EVE_EARN_VERIFIED_PARTS } from '../lib/eve-earn-parts.ts';
import { EVE_VERIFIED } from '../lib/eve-combination-catalog.ts';
import { defineCombination, eveCombinationProblems, eveStepIsOutward } from '../lib/eve-combination.ts';
import { eveButtonProgress, createEveButtonFlow } from '../lib/eve-earn-button-flow.ts';
import { eveEarnFiles } from '../lib/eve-earn-files.ts';
import { eveInventAsk, eveInventFollow, eveInventIdeas, eveInventInputs, eveInventPlan, eveInventWaiting } from '../lib/eve-earn-invent.ts';
import { EVE_INVENT_RESULTS } from '../lib/eve-invent-result.ts';
import { inventIdeas, inventKey } from '../lib/eve-invent.ts';
import { mediaIdeas } from '../lib/eve-invent-media.ts';
import { eveMakeEyecatch } from '../lib/eve-part-image.ts';
import { eveNodeRasterizer } from '../lib/eve-part-image-node.ts';

const now = Date.parse('2026-12-28T03:00:00Z');
const ask = eveInventAsk('毎回、同じ書類を一から作っている', true);
const versionOf = async (ref) => EVE_EARN_VERIFIED_PARTS.find((p) => p.ref === ref)?.version ?? null;

void test('足りない工程がある案は始めない。始められる案は、外へ出す工程が無く、同意・渡す・受け取り・結果は本人', async () => {
  const all = inventIdeas({ problem: ask.problem, avoid: [], now }, EVE_VERIFIED);
  assert.ok(all.some((i) => i.gaps.length));
  for (const idea of all.filter((i) => i.gaps.length)) assert.equal(eveInventPlan(idea), null);
  const ideas = eveInventIdeas(ask, now);
  assert.ok(ideas.length >= 2);
  for (const idea of ideas) {
    const c = await eveEarnCombination(eveInventPlan(idea), { versionOf });
    defineCombination(c);
    assert.deepEqual(eveCombinationProblems(c, { verified: EVE_VERIFIED }).filter((p) => p.level === 'block' && p.rule !== 1).map((p) => p.message), []);
    assert.ok(c.steps.every((s) => (s.kind !== 'auto' || !eveStepIsOutward(s)) && !s.costYen));
    const mine = c.steps.filter((s) => s.kind !== 'auto').map((s) => s.id);
    assert.deepEqual(mine, ['check', 'agree', 'receive', 'hand', 'result']);
    assert.match(c.exit.source, /相手からの支払い/);
  }
  assert.equal(eveInventAsk('あ'.repeat(61), true), null); assert.equal(eveInventAsk('困る', 'yes'), null); assert.equal(eveInventAsk('  ', true), null);
});

async function world(t, title = ask.problem) {
  const f = standingFixture(t, { now });
  for (const name of ['0142_noah_standing_purpose', '0148_noah_standing_blueprint_runs']) f.sql.exec(readFileSync(new URL(`../drizzle/${name}.sql`, import.meta.url), 'utf8'));
  await f.entrust();
  f.sql.exec("UPDATE noah_standing_agents SET purpose = 'earn'");
  const store = createEveEarnStore(f.db), who = { ownerId: OWNER, agentId: AGENT }, calls = [], prompts = [];
  const shared = createEveEarnParts({ versionOf, now: f.time, fetch: () => assert.fail('外へ送らない'), llm: async (request) => {
    prompts.push(request.messages.at(-1).content);
    return { text: '使う前に必要なものをそろえてください。ひとつずつ試して、次に確かめたいことを記録します。', model: 'synthetic' };
  } });
  const parts = { versionOf, call: async (agent, input) => {
    calls.push(agent.ref);
    if (agent.ref === 'eve-part:keyword-research') return { output: { topic: input.topic, keywords: ['書類', '手順', '準備', '記入', '見本'] } };
    if (agent.ref === 'eve-part:eyecatch-image') { assert.equal(input.title, title); return { output: await eveMakeEyecatch(input, eveNodeRasterizer()) }; }
    return shared.call(agent, input);
  } };
  const engine = createEveEarnEngine({ store, parts, now: f.time, cipher: f.cipher, uuid: f.uuid, open: async () => true, live: async () => true });
  const history = async () => Promise.all((await store.list(OWNER, AGENT)).map(async (row) => ({ row, ...await engine.read(row) })));
  // 回を作る時は、部品の版を持たない（画面の口と同じ）。版は、進める番で固定される。
  const start = async (idea) => engine.start(who, await eveEarnCombination(eveInventPlan(idea), { versionOf: async () => null }), eveInventInputs(ask, idea));
  async function walk(result) {
    const seen = [];
    for (let i = 0; i < 20; i++) {
      await engine.advance(who, f.time() + 30_000, async () => {});
      const h = (await history()).find((x) => x.row.state !== 'finished' && x.row.state !== 'stopped');
      assert.ok(h, '途中で止まった: ' + JSON.stringify((await history()).map((x) => Object.values(x.run.steps).filter((s) => !['done', 'owner'].includes(s.state)))));
      const step = Object.values(h.run.steps).find((s) => s.state === 'owner');
      if (!step) continue;
      seen.push(step.id);
      if (step.id === 'check') {
        assert.deepEqual((await eveEarnFiles(h, 'check')).map((x) => x.path), ['product.pdf', 'product.csv', 'product.md', 'cover.png']);
        assert.equal(eveButtonProgress([h]).turns.find((x) => x.stepId === 'check').field, 'note');
      }
      if (step.id !== 'result') { assert.equal(await engine.submit(who, h.row.id, step.id, { note: '済んだ' }), true); continue; }
      assert.equal(eveButtonProgress([h]).turns[0].field, 'result');
      assert.equal(eveInventFollow(await history(), f.time()), null);
      await assert.rejects(engine.submit(who, h.row.id, 'result', { note: '済んだ' }));
      await assert.rejects(engine.submit(who, h.row.id, 'result', { result: '売れた' }));
      assert.equal(await engine.submit(who, h.row.id, 'result', { result }), true);
      return seen;
    }
    assert.fail('結果まで進みませんでした。');
  }
  return { f, store, engine, who, calls, prompts, history, start, walk };
}

void test('案 1 つが、試作 → 本人の番 → 結果 → 次の一手まで 1 周する。次は、払う人だけが違う案', async (t) => {
  const w = await world(t), [first] = eveInventIdeas(ask, now);
  assert.equal(await w.start(first), true);
  assert.equal(await w.start(eveInventIdeas(ask, now)[1]), false, '考えた商売は 1 つずつ');
  assert.deepEqual(await w.walk('silent'), ['check', 'agree', 'receive', 'hand', 'result']);
  assert.deepEqual(w.calls, ['eve-part:keyword-research', 'eve-part:script-writer', 'eve-part:eyecatch-image', 'eve-part:digital-product']);
  const [done] = await w.history();
  assert.equal(done.row.state, 'finished'); assert.equal(done.run.costYen, 0);
  const next = eveInventFollow(await w.history(), w.f.time());
  assert.equal(next.act, 'payer'); assert.match(next.text, /払う人だけ/);
  assert.equal(next.idea.form, first.form); assert.equal(next.idea.term, first.term); assert.notEqual(next.idea.payer, first.payer);
  assert.ok(!done.row.payloadCipher.includes(ask.problem), '困りごとは暗号の中だけ');
  w.f.advance(1000);
  // 2 周目。前に試した案は、出し直さない。
  assert.equal(await w.start(next.idea), true);
  await w.walk('silent');
  const third = eveInventFollow(await w.history(), w.f.time());
  assert.equal(new Set([first, next.idea, third.idea].map(inventKey)).size, 3);
  assert.equal(new Set([first, next.idea, third.idea].map((i) => `${i.form}/${i.term}`)).size, 1);
});

void test('結果ごとの次の一手: 検収・入金・不明・やめる では、別の案を始めない。届かない時は、届け方だけを替える', () => {
  const ideas = eveInventIdeas({ ...ask, quiet: false }, now), [idea] = ideas;
  const past = (result, state = 'done') => [{ row: { id: 'r', blueprintId: `invent:${idea.key.replaceAll('/', ':')}`, createdAt: 1, updatedAt: 1, state: 'finished' },
    run: { inputs: eveInventInputs({ ...ask, quiet: false }, idea), steps: { result: { state, output: { result } } } } }];
  const follow = (result, state) => eveInventFollow(past(result, state), now);
  for (const [result, act] of [['paid', 'repeat'], ['accepted', 'collect'], ['unknown', 'measure'], ['stop', 'stop']]) {
    assert.equal(follow(result).act, act); assert.equal(follow(result).idea, null);
  }
  assert.match(follow('accepted').text, /まだ売上に数えません/);
  const moved = follow('unreached');
  assert.equal(moved.idea.key, idea.key); assert.notEqual(moved.idea.route, idea.route);
  // 替える物が無い時は、無いと言う。同じ案を、違う案のように出さない。
  const offer = follow('replied');
  assert.equal(offer.act, 'offer'); assert.equal(offer.idea, null); assert.match(offer.text, /もうありません/);
  assert.equal(follow('silent', 'owner'), null); assert.equal(follow('toString'), null); assert.equal(eveInventFollow([], now), null);
});

void test('3 つの枠の外では、順番を待つ。待つ間は部品を呼ばない。普通の回の上限は 3 のまま', async (t) => {
  const w = await world(t), [idea] = eveInventIdeas(ask, now);
  const put = (id) => w.store.create({ id, ownerId: OWNER, agentId: AGENT, blueprintId: `digital:${id}:note`, combinationVersion: 1, state: 'owner',
    nextAt: w.f.time() + 86_400_000, leaseUntil: null, revision: 1, payloadCipher: 'x', createdAt: w.f.time() - 1000, updatedAt: w.f.time(), inFlight: null });
  for (const id of ['one', 'two', 'three']) assert.equal(await put(id), true);
  assert.equal(await put('four'), false);
  assert.equal(await w.start(idea), true);
  const rows = await w.store.list(OWNER, AGENT), mine = rows.find((r) => r.blueprintId.startsWith('invent:'));
  assert.equal(rows.length, 4);
  assert.equal(eveInventWaiting(mine, rows, 3), true); assert.equal(eveInventWaiting(mine, rows.slice(1), 3), rows.slice(1).filter((r) => r.id !== mine.id).length >= 3);
  assert.equal(eveInventWaiting(rows.find((r) => r.id === 'three'), rows, 3), false);
  assert.equal(await put('five'), false);
});

void test('画面の口: 案の中身を受け取らない。作り物の鍵・古い版・動いている間は始めない', async () => {
  const [idea] = eveInventIdeas(ask, now), started = [];
  let history = [];
  const flow = createEveButtonFlow({
    db: { prepare: () => ({ all: async () => ({ results: [] }), bind: () => ({ first: async () => ({ 1: 1 }), run: async () => ({}) }) }) },
    store: { earnAgent: async () => ({ agentId: 'a', button: true, own: false, state: 'on', revision: 4 }), stopAgent: async () => true, purposeReady: async () => true },
    agent: { buttonStatus: async () => ({ version: (await flow.view('o'))?.sheet.version, gig: false }) },
    mandate: { open: async () => false, missing: async () => [], status: async () => null },
    open: async () => true, facts: async () => ({ reuse: 'ok', accounts: [] }), history: async () => history, submit: async () => true, now: () => now,
    invent: async (...args) => { started.push(args); return true; },
  });
  const send = (body) => flow.act('o', { action: 'earn', sendId: 'send-0001-abcdef', revision: 4, ...body });
  const body = { op: 'button-invent', problem: ask.problem, quiet: true, key: idea.key };
  assert.equal(await send(body), 'invented');
  assert.equal(started.length, 1); assert.equal(started[0][3].id, `invent:${idea.key.replaceAll('/', ':')}`);
  assert.equal(await send({ ...body, key: 'shop/desk/monthly' }), 'invalid');
  assert.equal(await send({ ...body, key: '__proto__' }), 'invalid');
  assert.equal(await send({ ...body, revision: 3 }), 'changed');
  assert.equal(await send({ ...body, idea: {} }), null);
  assert.equal(await send({ op: 'button-invent-next', runId: 'none' }), 'invalid');
  history = [{ row: { id: 'r', blueprintId: `invent:${idea.key.replaceAll('/', ':')}`, createdAt: 1, state: 'running', revision: 1 }, combination: { title: 'x', steps: [] }, run: { inputs: {}, steps: {} } }];
  assert.equal(await send(body), 'invent-busy');
  assert.equal(started.length, 1);
  assert.equal(Object.keys(EVE_INVENT_RESULTS).length, 7);
  assert.throws(() => eveEarnAnswer({ flow: { outputs: ['試した結果'] } }, { result: 'constructor' }));
});

void test('画面: 今すぐ始められる案だけを出し、鍵だけを送る。結果は、決まった中から選んで返す。次の一手は押すまで始めない', async () => {
  const posts = [];
  let invent = { busy: false, tried: [] }, turns = [];
  const ui = screen({ now, width: 390, locale: 'ja', fetch: async ({ method, url, body }) => {
    if (method === 'GET') return { body: url.includes('action=sheet') ? { open: true, state: 'running', revision: 3, reason: null, active: [], turns, invent,
      sheet: { version: 'v', work: '', plans: [], tasks: [], ownerTasks: [], cost: '', stop: '', missing: [], mandate: null } }
      : { open: true, plan: { state: 'ready', options: [], ask: [], gains: [], needSkill: false }, run: null, earn: { ownerScope: 's' }, buttonAvailable: true } };
    posts.push(body); return { body: { result: { earn: body.op === 'button-answer' ? 'submitted' : 'invented' } } };
  } });
  const mount = async () => { const page = ui.mount('components/eve-earn-plan.tsx', { view: { open: true, plan: { state: 'ready', options: [], ask: [], gains: [], needSkill: false }, run: null, earn: { ownerScope: 's' }, buttonAvailable: true }, onPick() {} }); await page.flush(); return page; };
  let page = await mount();
  await page.click('新しい商売を考える');
  await page.change(page.find('textarea')[0], ask.problem);
  await page.click('案を出す');
  assert.ok(page.find('button', 'この案を始める').length >= 2);
  assert.equal(page.find('button', 'この案でAgentを作る').length, 0);
  await page.press(page.find('button', 'この案を始める')[0]);
  assert.equal(posts[0].op, 'button-invent');
  assert.deepEqual(Object.keys(posts[0]).sort(), ['action', 'key', 'op', 'problem', 'quiet', 'revision', 'sendId']);
  invent = { busy: true, tried: [] }; turns = [{ runId: 'r', stepId: 'result', label: '試した結果を選ぶ', why: '検収だけでは、売上に数えない。', where: 'x', field: 'result' }];
  page = await mount();
  assert.equal(page.find('button', '新しい商売を考える').length, 0);
  assert.equal(page.find('option').length, 8);
  await page.change(page.find('select')[0], 'accepted');
  await page.click('返す');
  assert.deepEqual(posts.at(-1).answer, { result: 'accepted' });
  invent = { busy: false, tried: [], next: { runId: 'r', text: '払う人だけを替えます。', idea: '先生・学校へ、そのまま使える型' } }; turns = [];
  const before = posts.length;
  page = await mount();
  assert.equal(posts.length, before);
  await page.click('先生・学校へ、そのまま使える型を始める');
  assert.equal(posts.at(-1).op, 'button-invent-next'); assert.equal(posts.at(-1).runId, 'r');
});

void test('許諾済みVTT→別ソース・費用・反例→実行候補を、button-inventから4部品・本人4工程・結果の還流まで通す', async (t) => {
  const mediaUrl = 'https://media.example/podcast/episode-1';
  const mediaProblem = '店で申請の書類を毎回一から作り直す';
  const mediaQuote = '店で、申請の書類を毎回一から作り直すのは手間がかかります。';
  const mediaSource = {
    url: mediaUrl, speaker: '起業家', capturedAt: '2026-12-27T00:00:00Z',
    grant: { reference: 'grant-vtt-1', expires: '2027-01-10T00:00:00Z', analyze: true, derive: true }, format: 'vtt',
    text: `WEBVTT\n\n00:00:00.000 --> 00:00:05.000\n<v 起業家>${mediaQuote}\n\n`,
  };
  const mediaDemand = {
    id: 'gig:template-1', origin: 'gig', outcome: 'employer/template/bought', label: '見本の募集', payer: 'employer', place: '募集サイト',
    priceYen: 10_000, volumePerWeek: 2, competitors: 0, finance: false,
    sources: [{ url: 'https://jobs.example/listing/1', checkedAt: '2026-12-27T00:00:00Z' }], checkedAt: '2026-12-27T00:00:00Z',
  };
  const mediaCheck = {
    problem: mediaProblem, key: mediaDemand.outcome, quote: mediaQuote, source: mediaUrl,
    capturedAt: mediaSource.capturedAt, reference: mediaSource.grant.reference, position: '00:00:00.000–00:00:05.000', speaker: mediaSource.speaker,
    independent: true, counterexample: '既存の無料フォームで一度に済む場合があり、継続需要はない可能性がある。', verdict: 'reviewed', demand: mediaDemand,
    costs: { delivery: 100, acquisition: 100, refunds: 0, compute: 0, minutes: 5, perMinute: 100 },
  };
  const mediaPacket = { sources: [mediaSource], checks: [mediaCheck] };
  const media = mediaIdeas(mediaPacket, EVE_VERIFIED, now, false);
  const picked = media.groups[0].picks.find((item) => item.idea.key === mediaDemand.outcome);
  assert.equal(media.groups[0].problem, mediaProblem);
  assert.ok(picked?.ready, '独立需要・費用・反例を通った候補');
  assert.equal(picked.idea.gaps.length, 0);
  assert.equal(picked.idea.route, 'listing');

  const w = await world(t, mediaProblem);
  const started = [];
  const flow = createEveButtonFlow({
    db: { prepare: () => ({ all: async () => ({ results: [] }), bind: () => ({ first: async () => ({ 1: 1 }), run: async () => ({}) }) }) },
    store: { earnAgent: async () => ({ agentId: 'a', button: true, own: false, state: 'on', revision: 4 }), stopAgent: async () => true, purposeReady: async () => true },
    agent: { buttonStatus: async () => ({ version: 'unused', gig: false }) },
    mandate: { open: async () => false, missing: async () => [], status: async () => null },
    open: async () => true, facts: async () => ({ reuse: 'ok', accounts: [] }), history: async () => w.history(),
    submit: async (_owner, _agent, _revision, runId, stepId, answer) => w.engine.submit(w.who, runId, stepId, answer), now: () => now,
    invent: async (_owner, _agent, _revision, plan, inputs) => {
      started.push({ plan, inputs });
      assert.equal(plan.id, `invent:${picked.idea.key.replaceAll('/', ':')}`);
      assert.equal(inputs['テーマ'], mediaProblem);
      return w.engine.start(w.who, await eveEarnCombination(plan, { versionOf: async () => null }), inputs);
    },
  });
  let sendNumber = 0;
  const send = (body) => flow.act(OWNER, { action: 'earn', sendId: `media-${String(++sendNumber).padStart(4, '0')}`, revision: 4, ...body });
  assert.equal(await send({ op: 'button-invent', problem: mediaProblem, quiet: false, key: picked.idea.key }), 'invented');
  assert.equal(started.length, 1);
  assert.equal(started[0].plan.id, `invent:${picked.idea.key.replaceAll('/', ':')}`);

  const seen = [];
  for (let i = 0; i < 20; i++) {
    await w.engine.advance(w.who, w.f.time() + 30_000, async () => {});
    const h = (await w.history()).find((item) => item.row.state !== 'finished' && item.row.state !== 'stopped');
    if (!h) break;
    const step = Object.values(h.run.steps).find((item) => item.state === 'owner');
    if (!step) continue;
    seen.push(step.id);
    const answer = step.id === 'result' ? { result: 'unreached' } : { note: '済んだ' };
    assert.equal(await send({ op: 'button-answer', runId: h.row.id, stepId: step.id, answer }), 'submitted');
    if (step.id === 'result') break;
  }
  assert.deepEqual(seen, ['check', 'agree', 'receive', 'hand', 'result']);
  assert.deepEqual(w.calls, ['eve-part:keyword-research', 'eve-part:script-writer', 'eve-part:eyecatch-image', 'eve-part:digital-product']);
  const done = await w.history();
  assert.equal(done.length, 1);
  assert.equal(done[0].row.state, 'finished');
  assert.equal(done[0].run.costYen, 0);

  const follow = eveInventFollow(done, w.f.time());
  assert.equal(follow.act, 'route');
  assert.equal(follow.key, picked.idea.key);
  assert.notEqual(follow.idea, null);
  assert.notEqual(follow.idea.route, picked.idea.route);
  const returned = mediaIdeas({ ...mediaPacket, results: [{ problem: mediaProblem, key: picked.idea.key, result: 'unreached' }] }, EVE_VERIFIED, now, false);
  assert.equal(returned.groups[0].next.act, 'route');
  assert.match(returned.groups[0].next.text, /届け方だけ/);

  // 結果からの次の一手も、画面の button-invent-next で本人が押した時だけ作る。
  assert.equal(await send({ op: 'button-invent-next', runId: done[0].row.id }), 'invented');
  assert.equal(started.length, 2);
  assert.equal(started[1].plan.id, started[0].plan.id, '同じ商売の印は維持し、届け方だけを替える');
  assert.notEqual(started[1].inputs['届け方'], started[0].inputs['届け方']);
});
