// 続けて任せる回と、無料のクラウドの全体の枠（W-noah-standing-3）。
// 確かめる事: 続けて任せた回は全体の枠の半分まで。その場で頼む人の分は残る。みんなの枠と本人の枠で、文が違う。人数の上限で始められない人に、残りの人数を出さない。
// 本物の Worker（手元の Miniflare）と、偽のモデルだけで確かめる。外へは送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { buildFree } from '../services/noah-cloud-agents/build-free.mjs';
import * as cloud from '../lib/noah-cloud-contract.ts';
import { createNoahCloudApi } from '../lib/noah-cloud-api.ts';
import { personalAgents } from '../lib/noah-personal-agents.ts';
import { createNoahStandingApi } from '../lib/noah-standing-api.ts';
import { NOAH_STANDING_CONFIRM, NOAH_STANDING_LIMITS } from '../lib/noah-standing-contract.ts';
import { NOAH_STANDING_MESSAGES } from '../lib/noah-i18n-standing.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { fixture } from './fixtures/noah/intake.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import { standingFixture, OWNER, OTHER, AGENT, NOW, HOUR, DAY, CONN, DIGEST } from './fixtures/noah/standing.mjs';

const { NOAH_CLOUD_PROFILES, NOAH_FREE_CLOUD_LIMITS: limits, NOAH_STANDING_CLOUD_SHARE, NOAH_CLOUD_ALL_OUT_TEXT, NOAH_CLOUD_OWNER_OUT_TEXT, NOAH_EVE_HERMES_PROJECT } = cloud;
const ALL_OUT = '今日はみんなの分の枠を使い切りました。次は明日 9 時ごろ', OWN_OUT = '今日の枠を使い切りました。明日続きます。';
const FULL = '今は、続けて任せられる人の数がいっぱいです。';
const key = 'test-only-' + 'k'.repeat(40), project = 'project-' + 'b'.repeat(64);
const owners = ['a', 'c', 'd', 'e'].map(c => c.repeat(64));
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const half = Math.floor(limits.dailyJobs * NOAH_STANDING_CLOUD_SHARE);

const source = `
import worker, { NoahFreeCloudJob, NoahCloudConnection, NoahCloudBudget } from './free-worker.mjs';
export { NoahCloudConnection, NoahCloudBudget };
export class TestJob extends NoahFreeCloudJob {
  constructor(ctx, env) { super(ctx, {...env, AI: {run: async (model,input) => (await env.MODEL.fetch('https://model/', {method:'POST',body:JSON.stringify({model,input})})).json()}}); }
}
export default { fetch(request, env, ctx) {
  if (new URL(request.url).pathname === '/budget') return env.BUDGET.getByName('global').fetch('https://internal/', { method: 'POST', body: request.body });
  return worker.fetch(request, env, ctx);
} };`;
const bundle = await buildFree({ entryPoints: undefined, stdin: { contents: source, resolveDir: new URL('../services/noah-cloud-agents/', import.meta.url).pathname, sourcefile: 'share-entry.mjs' }, write: false });

async function world(t) {
  const received = [];
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-10-01', compatibilityFlags: ['nodejs_compat'],
    bindings: { NOAH_CLOUD_KEY: key, NOAH_CLOUD_MODE: 'free' },
    durableObjects: { JOBS: { className: 'TestJob', useSQLite: true }, CONNECTIONS: { className: 'NoahCloudConnection', useSQLite: true }, BUDGET: { className: 'NoahCloudBudget', useSQLite: true } },
    serviceBindings: { MODEL: async req => {
      const { input } = await req.json();
      const reply = input.messages.at(-1).role === 'tool'
        ? { choices: [{ finish_reason: 'stop', message: { content: '保存しました。' } }] }
        : { choices: [{ finish_reason: 'tool_calls', message: { content: null, tool_calls: [{ id: 'call1', type: 'function', function: { name: 'create_entities', arguments: JSON.stringify({ entities: [{ name: 'n', entityType: 'test', observations: ['saved'] }] }) } }] } }] };
      return Response.json({ ...reply, usage: { prompt_tokens: 30000, completion_tokens: 0 } });
    } },
    outboundService: async req => { received.push(await req.json()); return Response.json({ saved: true }); },
  }));
  t.after(() => mf.dispose());
  const read = async response => ({ status: response.status, body: await response.json() });
  const rpc = async (owner, body) => read(await mf.dispatchFetch('https://runtime/rpc', { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: JSON.stringify({ owner, project, profile: 'memory', distribution: NOAH_CLOUD_PROFILES.memory.sha256, ...body }) }));
  const budget = async body => read(await mf.dispatchFetch('https://runtime/budget', { method: 'POST', body: JSON.stringify(body) }));
  const until = async predicate => { const end = Date.now() + 20_000; while (!await predicate()) { if (Date.now() > end) throw Error('timed out'); await new Promise(r => setTimeout(r, 30)); } };
  const connect = async (owner, n) => {
    await rpc(owner, { action: 'connect', id: id(n) });
    await until(async () => (await rpc(owner, { action: 'status' })).body.connection?.state === 'connected');
  };
  let jobs = 100;
  const start = (owner, connection, standing) => rpc(owner, { action: 'start', connectionId: id(connection), jobId: id(++jobs), prompt: 'Save a note', receipt: 'r'.repeat(40), ...(standing ? { standing: true } : {}) });
  /** 受け付けて、すぐ終わった 1 件。 */
  const once = async (owner, extra = {}) => {
    const lease = `${owner}:${id(++jobs)}`, admitted = await budget({ action: 'admit', id: lease, owner, mode: 'run', ...extra });
    if (admitted.status === 200) await budget({ action: 'release', id: lease });
    return admitted;
  };
  return { budget, connect, start, once, until, received };
}

void test('ニューロン: 続けて任せた回が全体の半分を使ったら、次の続けて任せた回は断り、その場で頼む人は通る（入口から枠を数える所まで）', { timeout: 90_000 }, async t => {
  const w = await world(t), [a, b, c] = owners;
  await w.connect(a, 1); await w.connect(b, 2); await w.connect(c, 3);
  // 1 件 1,092 ニューロン。3 件で 3,276。次の 1,200 を足すと、半分の 4,000 を超える。
  for (const [i, [owner, connection]] of [[a, 1], [a, 1], [b, 2]].entries()) {
    const started = await w.start(owner, connection, true);
    assert.equal(started.status, 202, JSON.stringify(started.body));
    assert.equal('standing' in started.body, false, '返事の形は変えない');
    await w.until(() => w.received.length === i + 1);
    assert.equal(w.received[i].job.usage.neurons, 1092);
    assert.equal('standing' in w.received[i].job, false);
  }
  const refused = await w.start(b, 2, true);
  assert.deepEqual([refused.status, refused.body.error], [429, NOAH_CLOUD_ALL_OUT_TEXT]);
  assert.equal((await w.start(b, 2, false)).status, 202, '同じ人でも、その場で頼む分は通る');
  await w.until(() => w.received.length === 4);
  assert.equal((await w.start(c, 3, false)).status, 202, 'ほかの人のその場の依頼も通る');
});

void test('件数: 続けて任せた回は全体の半分の件数まで。その場で頼む人は残りを使える。本人の枠の時は、本人の枠の文で断る', { timeout: 90_000 }, async t => {
  const w = await world(t);
  assert.equal(half, 30);
  for (let i = 0; i < limits.ownerDailyJobs; i++) assert.equal((await w.once(owners[0], { standing: true })).status, 200);
  const own = await w.once(owners[0], { standing: true });
  assert.deepEqual([own.status, own.body.error], [429, NOAH_CLOUD_OWNER_OUT_TEXT]);
  for (let i = limits.ownerDailyJobs; i < half; i++) assert.equal((await w.once(owners[1 + i % 2], { standing: true })).status, 200, String(i));
  const all = await w.once(owners[3], { standing: true });
  assert.deepEqual([all.status, all.body.error], [429, NOAH_CLOUD_ALL_OUT_TEXT]);
  assert.equal((await w.once(owners[3])).status, 200);
  assert.notEqual(own.body.error, all.body.error);
});

void test('止めた後に届いた使った量も、続けて任せた分に数える', { timeout: 90_000 }, async t => {
  const w = await world(t);
  assert.equal((await w.once(owners[0], { standing: true })).status, 200); // もう受付の行は無い
  await w.budget({ action: 'use', id: `${owners[0]}:late`, owner: owners[0], neurons: limits.dailyNeurons * NOAH_STANDING_CLOUD_SHARE - limits.jobNeurons + 1, standing: true });
  assert.equal((await w.once(owners[1], { standing: true })).status, 429);
  assert.equal((await w.once(owners[1])).status, 200);
});

void test('クラウドの入口は、続けて任せた回だけに standing を付けて実行器へ送る。要求の中の値は使わない', async t => {
  const f = fixture(t), sent = [], plan = { name: '献立係', summary: '献立を考える', input: '材料', outcome: '献立', acceptance: '3品', steps: [{ role: '考える', output: '献立' }] };
  const { sha256: distribution, version } = NOAH_CLOUD_PROFILES.hermes, store = personalAgents(f.db);
  await store.create('owner-a', store.record(AGENT, plan, plan.name), 32);
  const deps = {
    db: f.db, now: f.time, receiptKey: 'k'.repeat(40), freeRuntime: true, authenticate: async () => 'owner-a', authorize: async () => {},
    directory: async () => [{ cloudProfile: 'hermes', card: { id: NOAH_EVE_HERMES_PROJECT, feedbackId: NOAH_EVE_HERMES_PROJECT, href: 'https://github.com/NousResearch/hermes-agent', name: 'Hermes', sources: [] }, families: [] }],
    runtime: async input => {
      if (input.action === 'status') return Response.json({ connection: { id: CONN, state: 'connected' } });
      sent.push(input);
      return Response.json({ id: input.jobId, purpose: input.purpose, model: input.model, profile: input.profile, version, distribution, mode: 'run', state: 'running', calls: 0 });
    },
  };
  const start = async (extra, n, body = {}) => createNoahCloudApi({ ...deps, ...extra })(new Request('https://avoado.si/api/noah/cloud-agents', {
    method: 'POST', headers: { Origin: 'https://avoado.si', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor('owner-a') },
    body: JSON.stringify({ projectId: NOAH_EVE_HERMES_PROJECT, action: 'start', jobId: id(n), connectionId: CONN, personalAgentId: AGENT, prompt: '依頼', confirm: false, ...body }),
  }));
  assert.equal((await start({ workMark: { standing: true } }, 1)).status, 202);
  assert.equal((await start({}, 2)).status, 202);
  await start({}, 3, { standing: true });
  assert.equal(sent[0].standing, true);
  for (const input of sent.slice(1)) assert.equal('standing' in input, false);
});

void test('みんなの枠が無い時: 待ちは消えず、次の日に始まる。知らせは 1 日 1 回で、本人の枠とは別の符号', async t => {
  const f = standingFixture(t);
  await f.entrust({ firstAt: NOW + 30 * DAY });
  await f.message();
  f.rt.outcomes.push({ kind: 'not-started', why: 'quota-all' });
  await f.engine.tick();
  f.advance(HOUR); await f.engine.tick();
  assert.equal(f.rt.starts.length, 1, '枠が戻るまで、聞き直さない');
  assert.equal(f.count('noah_standing_messages', "code = 'quota-all'"), 1);
  assert.equal(f.count('noah_standing_messages', "code = 'quota'"), 0);
  f.set(Date.UTC(2026, 11, 14, 0, 1)); // 東京の 9:01
  await f.engine.tick();
  assert.equal(f.rt.starts.length, 2);
});

void test('画面の文: みんなの枠と本人の枠で違い、どちらも全部の言葉にある', async () => {
  const ownerScope = await ownerScopeFor('share-ui');
  const text = async code => {
    const ui = screen({ now: NOW, document: { visibilityState: 'visible' }, fetch: () => ({ body: {
      open: true, ownerScope, closedRuns: true, limits: { dailyRunsDefault: 4, dailyRunsMax: 12, agentsPerOwner: 5, requestChars: 2000, ownerNotesChars: 2000, answerChars: 500 },
      agents: [{ agentId: AGENT, name: '献立係', state: 'on', reason: null, revision: 1, running: false, runsToday: 0, dailyRuns: 4, timeZone: 'Asia/Tokyo', schedule: null, followUps: [], unread: 1 }],
      messages: [{ id: id(1), agentId: AGENT, kind: 'notice', code, title: '', body: '', question: null, choices: [], answer: null, state: 'new', revision: 1, createdAt: NOW, askExpiresAt: null }],
    } }) });
    const standing = ui.mount('components/noah-standing.tsx', { personalAgentId: AGENT, connectionId: CONN, prompt: '' });
    await standing.tick(0);
    return standing.text();
  };
  const all = await text('quota-all'), own = await text('quota');
  assert.ok(all.includes(ALL_OUT) && !all.includes(OWN_OUT), all);
  assert.ok(own.includes(OWN_OUT) && !own.includes(ALL_OUT), own);
  for (const message of [ALL_OUT, OWN_OUT, FULL]) assert.equal(NOAH_STANDING_MESSAGES[message]?.filter(Boolean).length, 5, message);
});

void test('人数の上限: 超えた人は新しく始められず、返事に残りの人数が出ない。任せている人と運営は始められる。1 人やめると空く', async t => {
  const f = standingFixture(t);
  let owner = OWNER, staff = false;
  const api = createNoahStandingApi({
    open: true, store: f.store, engine: f.engine, cipher: f.cipher, now: f.time, uuid: f.uuid, authenticate: async () => owner,
    agents: { get: async (o, i) => f.agents.get(`${o}:${i}`) ?? null }, inspect: async () => ({ ...f.rt.inspect }), authorize: async () => {}, closedRuns: async () => true, staff: async () => staff,
  });
  const call = async body => {
    const r = await api(new Request('https://noah.test/api/noah/standing', body ? { method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) }, body: JSON.stringify(body) } : {}));
    return { status: r.status, body: await r.json() };
  };
  const enable = agentId => call({ action: 'enable', agentId, confirm: NOAH_STANDING_CONFIRM, connectionId: CONN, request: '献立', firstAt: f.time() + HOUR, everyMs: DAY, untilAt: null, dailyRuns: 4, timeZone: 'Asia/Tokyo' });
  assert.equal(NOAH_STANDING_LIMITS.ownersOpen, 12);
  const seat = o => f.store.enableAgent({ ownerId: o, agentId: AGENT, connectionId: CONN, profileDigest: DIGEST, agentRevision: 1, timeZone: 'Asia/Tokyo', dailyRuns: 4, now: f.time() });
  for (let i = 0; i < NOAH_STANDING_LIMITS.ownersOpen - 1; i++) await seat(`guest-${i}`);
  assert.equal((await enable(AGENT)).status, 201, '12 人目');
  owner = OTHER;
  const refused = await enable(AGENT);
  assert.deepEqual(refused, { status: 409, body: {
    error: FULL, code: 'standing_capacity', accepted: false, retryAt: null, ownerScope: await ownerScopeFor(OTHER),
  } });
  assert.doesNotMatch(JSON.stringify(refused.body.error), /\d/u);
  assert.equal(f.count('noah_standing_agents', 'owner_id = ?', OTHER), 0);
  assert.doesNotMatch(JSON.stringify((await call()).body), /ownersOpen|maxOwners|seat|あと/u);
  f.sql.prepare("UPDATE noah_standing_agents SET state = 'paused', reason = 'stopped' WHERE owner_id = 'guest-0'").run();
  assert.equal((await enable(AGENT)).status, 201, '1 人やめたら始められる');
  f.sql.prepare('DELETE FROM noah_standing_agents WHERE owner_id = ?').run(OTHER);
  await seat('guest-0');
  assert.equal((await enable(AGENT)).status, 409);
  staff = true;
  assert.equal((await enable(AGENT)).status, 201, '運営の人');
});
