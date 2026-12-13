// Eve のモデルの棚のつなぎ込み（task 249）。作業票 codex/tasks/249-eve-shelf-wiring.md の 10 章 W1〜W10。
// tests/noah-cloud-api.test.mjs と同じ、見せかけの D1 と実行器を使う。設定が閉じている間、今の記録が 1 バイトも変わらない事を確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNoahCloudApi, createNoahCloudResultApi } from '../lib/noah-cloud-api.ts';
import { createNoahPersonalAgentsApi, personalAgents, personalWorkPrompt } from '../lib/noah-personal-agents.ts';
import { evePersonalBuildModel } from '../lib/eve-personal-build.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { fixture } from './fixtures/noah/intake.mjs';
import { NOAH_CLOUD_MODEL, NOAH_CLOUD_REASONING_MODEL, NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT } from '../lib/noah-cloud-contract.ts';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const distribution = NOAH_CLOUD_PROFILES.hermes.sha256, version = NOAH_CLOUD_PROFILES.hermes.version;
const project = NOAH_EVE_HERMES_PROJECT, origin = 'https://noah.test', owner = 'owner-a';
const entry = { cloudProfile: 'hermes', card: { id: project, feedbackId: project, href: 'https://github.com/NousResearch/hermes-agent', name: 'Hermes', sources: [] }, families: [] };
const secret = 's'.repeat(64);
const plan = { name: '引き継ぎ計画', summary: '担当と期限から段取りを決める', input: 'メモ', outcome: '段取り', acceptance: '担当と期限が原文と一致', workload: 'plan', steps: [{ role: '並べる', output: '段取り', agentId: null }] };
const choice = { schema: 'eve-shelf-choice/1', month: '2026-12', ledgerSha256: 'd'.repeat(64), stepRef: 'plan', examSet: 'plan-v1', modelRef: NOAH_CLOUD_REASONING_MODEL, sponsored: false, basis: 'speed', band: 1, considered: 1 };

/** 自分用 Agent の API と、クラウドの API・結果の入口を、同じ見せかけの D1 の上に作る。 */
function world(t, { shelf, shelfShadow, readMcpAsk } = {}) {
  const f = fixture(t);
  const records = new Map(), starts = [], builds = [];
  let receipt;
  const runtime = async (input) => {
    if (input.action === 'start') {
      starts.push(input); receipt = input.receipt;
      if (!records.has(input.jobId)) records.set(input.jobId, { id: input.jobId, purpose: input.purpose, model: input.model, profile: input.profile, version, distribution, mode: 'run', state: 'running', calls: 0 });
      return Response.json(records.get(input.jobId));
    }
    if (input.action === 'job') return records.has(input.jobId) ? Response.json(records.get(input.jobId)) : Response.json({ error: 'not_found' }, { status: 404 });
    return Response.json({ connection: null });
  };
  const api = createNoahCloudApi({ db: f.db, now: f.time, receiptKey: secret, freeRuntime: true, authenticate: async () => owner, directory: async () => [entry], authorize: async () => {}, runtime, ...(shelfShadow ? { shelfShadow } : {}) });
  const resultApi = createNoahCloudResultApi({ db: f.db, receiptKey: secret, now: f.time, ...(shelfShadow ? { shelfShadow } : {}) });
  const personalApi = createNoahPersonalAgentsApi({
    db: f.db, readMcpAsk, authenticate: async () => owner, authorizeBuild: async () => {},
    runtime: async (input) => { builds.push(input); return Response.json({ id: input.id, model: evePersonalBuildModel(input.plan, input.buildModel), instructions: '日付がない仕事には「要確認」を付ける。' }); },
    ...(shelf ? { shelf } : {}),
  });
  const base = origin + '/api/noah/personal-agents';
  const save = async (fields = {}) => personalApi(new Request(base, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(owner) },
    body: JSON.stringify({ id: id(80), plan, confirm: true, ...fields }),
  }));
  const read = (agent = id(80)) => personalApi(new Request(base + '?id=' + agent));
  const savedValue = async (agent = id(80)) => (await personalAgents(f.db).get(owner, agent)).noahAutomation.value;
  const request = async (body) => api(new Request(origin + '/api/noah/cloud-agents', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(owner) }, body: JSON.stringify({ projectId: project, ...body }) }));
  const start = (jobId, prompt, agent = id(80)) => request({ action: 'start', connectionId: id(6), jobId, prompt, ...(agent ? { personalAgentId: agent } : {}) });
  const poll = (jobId, agent = id(80)) => api(new Request(origin + '/api/noah/cloud-agents?' + new URLSearchParams({ projectId: project, jobId, ...(agent ? { personalAgentId: agent } : {}) })));
  const deliver = (job) => resultApi(new Request(origin + '/api/noah/cloud-agents/result', { method: 'POST', headers: { Authorization: `Bearer ${secret}` }, body: JSON.stringify({ ticket: receipt, job }) }));
  const workText = (jobId) => f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(jobId).payload;
  const returned = (jobId, usage = { inputTokens: 1500, outputTokens: 100, neurons: 1000 }) => ({ ...records.get(jobId), state: 'returned', calls: 1, activeMs: 4000, usage, result: { text: '段取りの文', exitCode: 0, files: [], calls: 1, operationCount: 0 } });
  return { f, records, starts, builds, save, read, savedValue, request, start, poll, deliver, workText, returned, advance: f.advance };
}

void test('W1: with no shelf, or a shelf that returns null, the saved Agent is byte-for-byte the same', async (t) => {
  const plain = world(t), nulled = world(t, { shelf: async () => null });
  assert.equal((await plain.save()).status, 200);
  assert.equal((await nulled.save()).status, 200);
  const a = await plain.savedValue(), b = await nulled.savedValue();
  assert.deepEqual(b, a);
  assert.equal(JSON.stringify(b), JSON.stringify(a));
  assert.equal(a.model, undefined);
  assert.equal(a.shelf, undefined);
});

void test('W2: a shelf choice saves the runtime model and the record, and GET returns both', async (t) => {
  const w = world(t, { shelf: async () => ({ model: NOAH_CLOUD_REASONING_MODEL, record: choice }) });
  const saved = await (await w.save()).json();
  assert.equal(saved.agent.model, NOAH_CLOUD_REASONING_MODEL);
  const value = await w.savedValue();
  assert.equal(value.model, NOAH_CLOUD_REASONING_MODEL);
  assert.deepEqual(value.shelf, choice);
  const detail = await (await w.read()).json();
  assert.equal(detail.agent.model, NOAH_CLOUD_REASONING_MODEL);
  assert.deepEqual(detail.agent.shelf, choice);
});

void test('W3: naming the build model passes namedByUser = true to the shelf', async (t) => {
  const calls = [];
  const w = world(t, { shelf: async (p, named) => { calls.push([p.workload, named]); return null; } });
  assert.equal((await w.save()).status, 200);
  assert.equal((await w.save({ id: id(81), buildModel: NOAH_CLOUD_MODEL })).status, 200);
  assert.deepEqual(calls, [['plan', false], ['plan', true]]);
});

void test('W4: a shelf that throws never stops the build, and the saved Agent matches W1', async (t) => {
  const plain = world(t);
  const throwing = world(t, { shelf: async () => { throw new Error('shelf failed'); } });
  const syncThrowing = world(t, { shelf: () => { throw new Error('shelf failed now'); } });
  for (const w of [plain, throwing, syncThrowing]) assert.equal((await w.save()).status, 200);
  const expected = JSON.stringify(await plain.savedValue());
  assert.equal(JSON.stringify(await throwing.savedValue()), expected);
  assert.equal(JSON.stringify(await syncThrowing.savedValue()), expected);
});

void test('W5: an Agent with a shelf record accepts the same request again, and the record never reaches the model prompt', async (t) => {
  const w = world(t, { shelf: async () => ({ model: NOAH_CLOUD_REASONING_MODEL, record: choice }) });
  const first = await (await w.save()).json();
  const again = await w.save();
  assert.equal(again.status, 200);
  assert.deepEqual(await again.json(), first);
  assert.equal(w.builds.length, 1);
  const value = await w.savedValue();
  const { shelf: _shelf, model: _model, ...withoutShelf } = value;
  const prompt = personalWorkPrompt(value, '今回の入力');
  assert.equal(prompt, personalWorkPrompt(withoutShelf, '今回の入力'));
  assert.ok(!prompt.includes('eve-shelf-choice'));
  assert.ok(!prompt.includes(choice.ledgerSha256));
  // 実際に送る依頼でも、つなげる LLM は 120B で、記録は文に入らない。
  assert.equal((await w.start(id(90), '今回の入力')).status, 202);
  const dispatched = w.starts.at(-1);
  assert.equal(dispatched.model, NOAH_CLOUD_REASONING_MODEL);
  assert.equal(dispatched.prompt, prompt);
});
void test('MCP build reads only the current owner result and never silently calls cloud', async t => {
  const w = world(t,{ readMcpAsk:async(user,askId)=>{
    assert.equal(user,owner);
    return askId===id(81) ? {id:askId,mode:'form',host:'example.test',tool:'generate_text',state:'succeeded',result:{text:'確認した手順',truncated:false,attachments:0}} : {};
  }});
  assert.equal((await w.save({mcpAskId:id(82)})).status,409);
  assert.equal((await w.save({mcpAskId:id(81),buildModel:NOAH_CLOUD_MODEL})).status,400);
  assert.equal((await w.save({mcpAskId:id(81)})).status,200);
  assert.equal((await w.savedValue()).build.instructions,'確認した手順');
  assert.equal((await w.save({mcpAskId:id(82)})).status,409);
  assert.equal(w.builds.length,0);
});
