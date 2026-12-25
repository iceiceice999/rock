// ニューロンが要るのは、クラウドの計算だけ（docs/precedents/rulings/noah-neuron.md の W-noah-neuron-4、R-noah-neuron-04）。
// - クラウドの計算を使う道は、どの入口からも、受付（NoahCloudBudget）が同じ残りの確かめをする。
// - 端末の LLM の道は、残りを読まず、残りが無くても動く。
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync, readdirSync } from 'node:fs';
import { Readable } from 'node:stream';
import test from 'node:test';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { modelMiddleware } from '../scripts/noah-model-middleware.mjs';
import { buildFree } from '../services/noah-cloud-agents/build-free.mjs';
import { createEveChatApi } from '../lib/eve-chat-api.ts';
import { eveManualModel } from '../lib/eve-personal-build.ts';
import {
  NOAH_CLOUD_ALL_OUT_TEXT, NOAH_CLOUD_MODEL, NOAH_CLOUD_OWNER_OUT_TEXT, NOAH_CLOUD_PROFILES, NOAH_EVE_ADVICE_PURPOSE, NOAH_EVE_HERMES_PROJECT, NOAH_FREE_CLOUD_LIMITS, NOAH_PERSONAL_TEXT_PURPOSE, noahPersonalCloudProject,
} from '../lib/noah-cloud-contract.ts';
import { noahModel } from '../lib/noah-model-catalog.mjs';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const key = 'test-only-' + 'k'.repeat(40);
const empty = 'a'.repeat(64), fresh = 'b'.repeat(64);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// 本物の Worker。違うのは、モデル（呼ばれた数を数える）と、残りを減らす試験だけの入口（/spend）。
const source = `
import worker, { NoahFreeCloudJob, NoahCloudConnection, NoahCloudBudget } from './free-worker.mjs';
export { NoahCloudConnection, NoahCloudBudget };
const model = env => ({ run: async (model, input) => (await env.MODEL.fetch('https://model/', { method: 'POST', body: JSON.stringify({ model, input }) })).json() });
// Hermes の実行器は、接続の確かめ（probe）だけに答える。依頼は受付で断るので、実行には進まない。
const hermes = { getByName: () => ({ probe: async () => ({ ok: true }), stop: async () => {}, close: async () => {} }) };
export class TestJob extends NoahFreeCloudJob { constructor(ctx, env) { super(ctx, { ...env, AI: model(env), PYTHON_HERMES: hermes }); } }
export default { fetch(request, env, ctx) {
  if (new URL(request.url).pathname === '/spend') return env.BUDGET.getByName('global').fetch('https://internal/', { method: 'POST', body: request.body });
  return worker.fetch(request, { ...env, AI: model(env) }, ctx);
} };`;
const bundle = await buildFree({ entryPoints: undefined, stdin: { contents: source, resolveDir: new URL('../services/noah-cloud-agents/', import.meta.url).pathname, sourcefile: 'gate-entry.mjs' }, write: false });

async function world(t) {
  let models = 0;
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-10-01', compatibilityFlags: ['nodejs_compat'],
    bindings: { NOAH_CLOUD_KEY: key, NOAH_CLOUD_MODE: 'free' },
    durableObjects: { JOBS: { className: 'TestJob', useSQLite: true }, CONNECTIONS: { className: 'NoahCloudConnection', useSQLite: true }, BUDGET: { className: 'NoahCloudBudget', useSQLite: true } },
    serviceBindings: { MODEL: async () => { models++; return Response.json({ usage: { prompt_tokens: 10, completion_tokens: 10 }, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ reply: 'ok', plan: null }) } }] }); } },
    outboundService: async () => Response.json({ saved: true }),
  }));
  t.after(() => mf.dispose());
  const rpc = (body) => mf.dispatchFetch('https://runtime/rpc', { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: JSON.stringify(body) });
  const spend = (owner, neurons) => mf.dispatchFetch('https://runtime/spend', { method: 'POST', body: JSON.stringify({ action: 'use', id: `${owner}:spent`, owner, neurons }) });
  const agent = async (owner, n, fields, extra = {}) => {
    const target = { owner, project: NOAH_EVE_HERMES_PROJECT, profile: 'hermes', distribution: NOAH_CLOUD_PROFILES[fields.profile ?? 'hermes'].sha256, ...fields };
    await (await rpc({ ...target, action: 'connect', id: id(n) })).text();
    for (let i = 0; i < 400; i++) {
      const connection = (await (await rpc({ ...target, action: 'status' })).json()).connection, state = connection?.state;
      if (state === 'connected') break;
      if (state === 'failed') throw Error(`connection ${n} failed: ${connection.error}`);
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    return rpc({ ...target, action: 'start', connectionId: id(n), jobId: id(n + 500), prompt: '依頼', receipt: 'r'.repeat(40), ...extra });
  };
  return { rpc, spend, agent, models: () => models };
}
const plan = { name: '会議', summary: '整理', input: 'メモ', outcome: '一覧', acceptance: '担当と期限がある', workload: 'extract', steps: [{ agentId: null, role: '抽出', output: '一覧' }] };

void test('with too few neurons left, every cloud entrance refuses before any model call: Agent run, trial run, Eve advice, personal Agent, chat and build', { timeout: 90_000 }, async (t) => {
  const w = await world(t);
  // 残り 1,199（1 件分の 1,200 より 1 少ない）。
  assert.equal((await w.spend(empty, NOAH_FREE_CLOUD_LIMITS.ownerDailyNeurons - NOAH_FREE_CLOUD_LIMITS.jobNeurons + 1)).status, 200);
  const personalId = id(900), personalProject = await noahPersonalCloudProject(personalId);
  const entrances = {
    'Agent run': () => w.agent(empty, 1, { profile: 'memory', project: `project-${'c'.repeat(64)}` }),
    'first-earning trial run': () => w.agent(empty, 2, { profile: 'filesystem', project: `project-${'d'.repeat(64)}` }, { trial: { ms: 60_000, expiresAt: Date.now() + 60_000 } }),
    'Eve advice': () => w.agent(empty, 3, {}, { purpose: NOAH_EVE_ADVICE_PURPOSE }),
    'personal Agent': () => w.agent(empty, 4, { project: personalProject }, { purpose: NOAH_PERSONAL_TEXT_PURPOSE, model: NOAH_CLOUD_MODEL, personalAgentId: personalId }),
    'Eve chat': () => w.rpc({ action: 'chat', owner: empty, id: id(20), candidates: [], messages: [{ role: 'user', content: '相談' }] }),
    'Eve build (measured)': () => w.rpc({ action: 'eve-build', owner: empty, id: id(21), plan }),
    'Eve build (chosen model)': () => w.rpc({ action: 'eve-build', owner: empty, id: id(22), plan, buildModel: NOAH_CLOUD_MODEL }),
  };
  for (const [name, enter] of Object.entries(entrances)) {
    const response = await enter();
    const body = await response.json();
    assert.equal(response.status, 429, `${name}: ${JSON.stringify(body)}`);
    assert.equal(body.error, NOAH_CLOUD_OWNER_OUT_TEXT, `${name}: 画面が見分ける文と同じ`);
  }
  assert.equal(w.models(), 0);
  // ほかの人は止まらない。
  assert.equal((await w.rpc({ action: 'chat', owner: fresh, id: id(30), candidates: [], messages: [{ role: 'user', content: '相談' }] })).status, 200);
  assert.equal(w.models(), 1);
});

void test('two requests at the same time cannot spend more than what is left', { timeout: 60_000 }, async (t) => {
  const w = await world(t);
  // ちょうど 1 件分だけ残す。
  await w.spend(empty, NOAH_FREE_CLOUD_LIMITS.ownerDailyNeurons - NOAH_FREE_CLOUD_LIMITS.jobNeurons);
  const statuses = (await Promise.all([1, 2, 3, 4].map((n) => w.rpc({ action: 'chat', owner: empty, id: id(n), candidates: [], messages: [{ role: 'user', content: '相談' }] })))).map((response) => response.status);
  assert.equal(statuses.filter((status) => status === 200).length, 1, statuses.join());
  assert.equal(statuses.filter((status) => status === 429).length, 3, statuses.join());
  assert.equal(w.models(), 1);
});

void test('no model call in the cloud worker bypasses the admission, and a new entrance has to be added here', () => {
  const dir = 'services/noah-cloud-agents/';
  const calls = readdirSync(new URL(`../${dir}`, import.meta.url)).filter((name) => /\.(?:mjs|js|ts)$/u.test(name))
    .flatMap((name) => [...read(dir + name).matchAll(/\bAI\.run\(/gu)].map(() => name)).sort();
  assert.deepEqual(calls, ['eve-chat.mjs', 'free-worker.mjs', 'worker.mjs'].filter((name) => read(dir + name).includes('AI.run(')));
  // Eve の相談と組み立ては、必ず withEveLease（受付）の中でモデルを呼ぶ。
  const eve = read(`${dir}eve-chat.mjs`);
  assert.equal([...eve.matchAll(/await runInference\(/gu)].length, 3);
  assert.equal([...eve.matchAll(/return withEveLease\(/gu)].length, 2);
  assert.match(eve, /action: building \? 'admit-build' : 'admit-chat', mode: 'run'/u);
});

void test('the Eve chat entrance passes the real reason and the return time on as 429', async () => {
  let reason = '';
  const api = createEveChatApi({
    authenticate: async () => 'alice', directory: async () => [], authorize: async () => {}, available: true,
    runtime: async () => Response.json({ error: reason }, { status: 429 }),
  });
  const ask = async () => api(new Request('https://noah.test/api/noah/eve-chat', {
    method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor('alice') },
    body: JSON.stringify({ id: id(1), messages: [{ role: 'user', content: '相談' }] }),
  }));
  for (const text of [NOAH_CLOUD_OWNER_OUT_TEXT, NOAH_CLOUD_ALL_OUT_TEXT]) {
    reason = text;
    const response = await ask();
    assert.deepEqual([response.status, (await response.json()).error], [429, text]);
  }
  // ニューロンではない理由（同時に動く数など）は、今までの文。
  reason = '今は混み合っています。';
  const busy = await ask();
  assert.equal(busy.status, 429);
  assert.match((await busy.json()).error, /会話はこの端末に残っています/u);
});

void test('the on-device model designs with the balance at zero and without any network call', async (t) => {
  const model = noahModel(eveManualModel), ownerScope = 'owner-v1:' + 'a'.repeat(64);
  // 外への通信は、全部失敗させる（残りを読もうとしても、クラウドへ送ろうとしても、ここで分かる）。
  const network = t.mock.method(globalThis, 'fetch', async () => { throw Error('the device path must not use the network'); });
  const handler = modelMiddleware({
    port: 3999, referencesFor: () => async () => [], getOwner: async () => ({ localHostOwner: true, ownerScope }),
    getManager: async () => ({ list: async () => [{ ...model, state: 'ready', prepared: true, consented: true }], acquire: async () => ({ validate: async () => {}, release() {} }) }),
    infer: async (_input, _signal, _fetcher, modelId) => ({ model: modelId, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ reply: '確認', plan }) } }] }),
  });
  const request = Readable.from([Buffer.from(JSON.stringify({ model: model.id, digest: model.digest, prompt: '会議メモから担当と期限を整理したい' }))]);
  Object.assign(request, { url: '/__noah/models/design-agent', method: 'POST', socket: { remoteAddress: '127.0.0.1' },
    headers: { host: '127.0.0.1:3999', origin: 'http://127.0.0.1:3999', 'content-type': 'application/json', 'x-rock-owner-scope': ownerScope } });
  const response = new EventEmitter();
  response.writeHead = (status) => { response.status = status; };
  response.end = (value) => { response.data = JSON.parse(value); };
  await handler(request, response, () => assert.fail('unhandled'));
  assert.equal(response.status, 200);
  assert.deepEqual(response.data.plan, plan);
  assert.equal(network.mock.callCount(), 0);
});

void test('the on-device files never read the neuron balance', () => {
  for (const file of ['scripts/noah-model-middleware.mjs', 'scripts/noah-local-models-plugin.mjs', 'lib/eve-chat-local.ts', 'components/noah-local-model-trial.tsx', 'components/noah-models.tsx']) {
    assert.doesNotMatch(read(file), /usage\/allowances|owner-usage|noah-allowance|cloud-day|ownerDailyNeurons|NOAH_CLOUD_URL/u, file);
  }
});
