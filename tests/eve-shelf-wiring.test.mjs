// Eve のモデルの棚のつなぎ込み（task 247）。作業票 codex/tasks/247-eve-shelf-wiring.md の 10 章 W1〜W10。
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
function world(t, { shelf, shelfShadow } = {}) {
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
    db: f.db, authenticate: async () => owner, authorizeBuild: async () => {},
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
  const returned = (jobId, usage = { inputTokens: 1500, outputTokens: 100, neurons: 1000 }) => ({ ...records.get(jobId), state: 'returned', calls: 1, usage, result: { text: '段取りの文', exitCode: 0, files: [], calls: 1, operationCount: 0 } });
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

const SHADOW = { schema: 'eve-shelf-shadow/1', month: '2026-12', stepRef: 'plan', modelRef: NOAH_CLOUD_MODEL, costMilliYen: 1727, quote: { schema: 'eve-step-price-shadow/1', bucket: 'S', charged: 2246, stepPrice: null, reason: 'too-few-samples' } };
function shadowDeps({ open = () => true, quote } = {}) {
  const calls = [];
  return { calls, shelfShadow: { open, quote: quote ?? (async (input) => { calls.push(input); return SHADOW; }) } };
}
/** 自分用 Agent を作り、依頼を 2 件出し、1 件は画面の読み直しで、もう 1 件は実行器からの知らせで終わらせる。各時点の記録の文字列を返す。 */
async function personalRun(w) {
  assert.equal((await w.save()).status, 200);
  const texts = [];
  assert.equal((await w.start(id(81), '今回の入力')).status, 202);
  texts.push(w.workText(id(81)));
  w.records.set(id(81), w.returned(id(81)));
  const polled = await w.poll(id(81));
  assert.equal(polled.status, 200);
  texts.push(w.workText(id(81)));
  assert.equal((await w.start(id(82), '次の入力')).status, 202);
  texts.push(w.workText(id(82)));
  w.records.set(id(82), w.returned(id(82)));
  assert.equal((await w.deliver(w.returned(id(82)))).status, 200);
  texts.push(w.workText(id(82)));
  return { texts, polledBody: await polled.text() };
}

void test('W6: without shelfShadow, or with open() false, created and received work records are byte-for-byte the same', async (t) => {
  const plain = await personalRun(world(t));
  const closed = shadowDeps({ open: () => false });
  const off = await personalRun(world(t, { shelfShadow: closed.shelfShadow }));
  assert.deepEqual(off.texts, plain.texts);
  assert.equal(off.polledBody, plain.polledBody);
  assert.equal(closed.calls.length, 0);
  for (const text of plain.texts) {
    assert.ok(!text.includes('stepRef'));
    assert.ok(!text.includes('stepPriceShadow'));
  }
});

void test('W7: with open() true, the work gets the Agent step and, when it ends, the shadow quote; the customer view shows neither', async (t) => {
  const deps = shadowDeps();
  const w = world(t, { shelfShadow: deps.shelfShadow });
  assert.equal((await w.save()).status, 200);
  const started = await w.start(id(81), '今回の入力');
  assert.equal(started.status, 202);
  assert.equal(JSON.parse(w.workText(id(81))).noahRemote.cloud.stepRef, 'plan');
  assert.equal(deps.calls.length, 0, 'no quote before the work ends');
  w.records.set(id(81), w.returned(id(81)));
  const polled = await w.poll(id(81));
  const body = await polled.text();
  const stored = JSON.parse(w.workText(id(81)));
  assert.equal(stored.noahRemote.state, 'returned');
  assert.deepEqual(stored.noahRemote.cloud.stepPriceShadow, SHADOW);
  assert.deepEqual(deps.calls, [{ stepRef: 'plan', modelRef: NOAH_CLOUD_MODEL, usage: { inputTokens: 1500, outputTokens: 100, neurons: 1000 }, atMs: w.f.time() }]);
  for (const text of [body, await started.text()]) {
    assert.ok(!text.includes('stepRef'));
    assert.ok(!text.includes('stepPriceShadow'));
  }
  const detail = await (await w.read()).text();
  assert.ok(!detail.includes('stepPriceShadow'));
});

void test('W8: a quote that throws or returns null, or an open() that throws, never stops the work', async (t) => {
  for (const quote of [async () => { throw new Error('quote failed'); }, async () => null, () => { throw new Error('sync'); }]) {
    const w = world(t, { shelfShadow: shadowDeps({ quote }).shelfShadow });
    assert.equal((await w.save()).status, 200);
    assert.equal((await w.start(id(81), '今回の入力')).status, 202);
    w.records.set(id(81), w.returned(id(81)));
    assert.equal((await w.poll(id(81))).status, 200);
    const stored = JSON.parse(w.workText(id(81)));
    assert.equal(stored.noahRemote.state, 'returned');
    assert.equal(stored.noahRemote.cloud.stepRef, 'plan');
    assert.equal(stored.noahRemote.cloud.stepPriceShadow, undefined);
  }
  const broken = world(t, { shelfShadow: shadowDeps({ open: () => { throw new Error('open failed'); } }).shelfShadow });
  assert.equal((await broken.save()).status, 200);
  assert.equal((await broken.start(id(81), '今回の入力')).status, 202);
  assert.equal(JSON.parse(broken.workText(id(81))).noahRemote.cloud.stepRef, undefined);
});

void test('W9: ordinary cloud agents never get a step, even with open() true', async (t) => {
  const deps = shadowDeps();
  const w = world(t, { shelfShadow: deps.shelfShadow });
  assert.equal((await w.start(id(85), 'hello', null)).status, 202);
  const created = JSON.parse(w.workText(id(85)));
  assert.equal(created.noahRemote.cloud.personalAgentId, undefined);
  assert.equal(created.noahRemote.cloud.stepRef, undefined);
  w.records.set(id(85), { ...w.records.get(id(85)), state: 'returned', calls: 1, usage: { inputTokens: 10, outputTokens: 10, neurons: 5 }, result: { text: 'result', files: [], exitCode: 0, calls: 1 } });
  assert.equal((await w.poll(id(85), null)).status, 200);
  assert.equal(JSON.parse(w.workText(id(85))).noahRemote.cloud.stepPriceShadow, undefined);
  assert.equal(deps.calls.length, 0);
});

void test('W10: results delivered by the runner callback also get the shadow quote', async (t) => {
  const deps = shadowDeps();
  const w = world(t, { shelfShadow: deps.shelfShadow });
  assert.equal((await w.save()).status, 200);
  assert.equal((await w.start(id(86), '今回の入力')).status, 202);
  const delivered = await w.deliver(w.returned(id(86)));
  assert.equal(delivered.status, 200);
  assert.deepEqual(JSON.parse(w.workText(id(86))).noahRemote.cloud.stepPriceShadow, SHADOW);
  assert.equal(deps.calls.length, 1);
  assert.equal(deps.calls[0].stepRef, 'plan');
});
