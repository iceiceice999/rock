import test from 'node:test';
import assert from 'node:assert/strict';
import { createEveChatApi } from '../lib/eve-chat-api.ts';
import { noahCloudCallNeuronsCap, noahCloudNeurons, isNoahPersonalModel, NOAH_CLOUD_QWEN_MODEL, NOAH_FREE_CLOUD_LIMITS } from '../lib/noah-cloud-contract.ts';
import { eveCloudBuildModels, eveCloudModels, evePersonalBuildModel } from '../lib/eve-personal-build.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { screen } from './fixtures/noah/screen.mjs';

const qwen = NOAH_CLOUD_QWEN_MODEL;
const scope = await ownerScopeFor('eve-test');
const plan = { name: '議事録', summary: '担当者のタスクを整理', input: 'メモ', outcome: 'タスク', acceptance: '担当者がある', steps: [{ role: '整理', output: '一覧' }] };

function api(runtime) {
  const seen = [];
  return { seen, call: createEveChatApi({
    authenticate: async () => 'eve-test', directory: async () => [], authorize: async () => {}, available: true,
    runtime: async body => { seen.push(body); return runtime(body); },
  }) };
}
const get = view => new Request('https://noah.test/api/noah/eve-chat' + view);
const post = body => new Request('https://noah.test/api/noah/eve-chat', { method: 'POST', body: JSON.stringify(body),
  headers: { origin: 'https://noah.test', 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: scope } });

void test('Qwenは本人が選んだ時だけ使い、自動選択には入らない', () => {
  assert.ok(isNoahPersonalModel(qwen) && eveCloudModels.includes(qwen));
  assert.ok(!eveCloudBuildModels.includes(qwen));
  assert.notEqual(evePersonalBuildModel(plan), qwen);
  assert.equal(evePersonalBuildModel(plan, qwen), qwen);
  assert.equal(noahCloudNeurons(1e6, 0, qwen), 40909);
  assert.equal(noahCloudNeurons(0, 1e6, qwen), 290909);
  assert.ok(noahCloudCallNeuronsCap(12000, NOAH_FREE_CLOUD_LIMITS.outputTokens, qwen) <= NOAH_FREE_CLOUD_LIMITS.jobNeurons);
});

void test('選べるモデルは、今動いているクラウドが返した物だけ', async () => {
  const read = async (runtime) => (await (await api(runtime).call(get('?view=models'))).json()).models;
  assert.deepEqual(await read(() => Response.json({ models: [...eveCloudModels, 'other'] })), [...eveCloudModels]);
  // 更新前のクラウドは、この問い合わせを知らない。
  assert.deepEqual(await read(() => Response.json({ error: 'invalid_request' }, { status: 400 })), []);
  assert.deepEqual(await read(() => { throw Error('offline'); }), []);
  const plain = api(() => assert.fail());
  assert.deepEqual(await (await plain.call(get(''))).json(), { ownerScope: scope, available: true });
});

void test('相談は選んだモデルをそのまま渡し、知らないモデルは送らない', async () => {
  const body = { id: crypto.randomUUID(), messages: [{ role: 'user', content: '議事録をまとめたい' }], confirm: true };
  const { seen, call } = api(() => Response.json({ reply: '何を受け取りますか？', plan: null }));
  assert.equal((await call(post({ ...body, model: qwen }))).status, 200);
  assert.equal(seen[0].model, qwen);
  await call(post(body));
  assert.ok(!('model' in seen[1]));
  assert.equal((await call(post({ ...body, model: '@cf/other/model' }))).status, 400);
  assert.equal(seen.length, 2);
});

function table(models, props = {}) {
  const chosen = [];
  const ui = screen({ fetch: () => ({ body: { ownerScope: scope, models } }) });
  const page = ui.mount('components/eve-role-table.tsx', { owner: scope, models: {}, disabled: false, onChange: value => chosen.push(value), ...props });
  const open = async () => { page.find('details')[0].props.onToggle({ currentTarget: { open: true } }); await page.flush(); };
  return { ui, page, chosen, open };
}

void test('役割表は、開いた時に調べ、仕事ごとか全部まとめて替えられる', async () => {
  const { ui, page, chosen, open } = table([...eveCloudModels], { models: { run: eveCloudBuildModels[1] } });
  await page.flush();
  assert.equal(ui.calls.length, 0);
  await open();
  assert.equal(page.find('select').length, 3);
  await page.change(page.find('select')[0], qwen);
  assert.deepEqual({ ...chosen.at(-1) }, { design: qwen, run: eveCloudBuildModels[1] });
  await page.click('全部Qwenにする');
  assert.deepEqual({ ...chosen.at(-1) }, { design: qwen, build: qwen, run: qwen });
  await page.click('標準に戻す');
  assert.deepEqual({ ...chosen.at(-1) }, {});
});

void test('クラウドの更新前は、Qwenを選べない', async () => {
  const { page, open } = table([]);
  await open();
  assert.equal(page.find('button', '全部Qwenにする')[0].props.disabled, true);
  assert.match(page.text(), /クラウドの更新後/);
});

void test('クラウドは、選んだモデルで相談と手順づくりを動かし、Qwenの単価で枠を数える', async () => {
  const { eveChat } = await import('../services/noah-cloud-agents/eve-chat.mjs');
  const runs = [], used = [];
  const env = { NOAH_CLOUD_MODE: 'free',
    AI: { run: async (model, input) => {
      runs.push({ model, input });
      const content = input.response_format.json_schema.name === 'eve_chat' ? { reply: '何を受け取りますか？', plan: null } : { instructions: 'メモを読み、担当者ごとに並べる。' };
      return { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }] };
    } },
    BUDGET: { getByName: () => ({ fetch: async (_url, init) => { const body = JSON.parse(init.body); if (body.action === 'use') used.push(body.neurons); return new Response(null, { status: 204 }); } }) } };
  const ctx = { waitUntil() {} };
  const base = { owner: 'a'.repeat(64), id: crypto.randomUUID() };
  const chat = { ...base, action: 'chat', messages: [{ role: 'user', content: '議事録をまとめたい' }], candidates: [] };
  assert.equal((await eveChat({ ...chat, model: qwen }, env, ctx)).status, 200);
  assert.equal((await eveChat({ ...base, action: 'eve-build', plan, buildModel: qwen }, env, ctx)).status, 200);
  assert.equal((await eveChat(chat, env, ctx)).status, 200);
  assert.deepEqual(runs.map(run => run.model), [qwen, qwen, eveCloudBuildModels[0]]);
  assert.ok(runs.every(run => run.input.reasoning_effort === 'low'));
  assert.ok(used[0] > used[2]);
  assert.equal((await eveChat({ ...chat, model: '@cf/other/model' }, env, ctx)).status, 400);
  assert.equal(runs.length, 3);
});

void test('配備する形のクラウドが、選べるモデルを鍵のある相手だけに返す', async () => {
  const { build } = await import('esbuild');
  const bundle = await build({ entryPoints: ['services/noah-cloud-agents/worker.mjs'], bundle: true, write: false, format: 'esm', platform: 'node', plugins: [{ name: 'durable-object-test-host', setup(b) {
    b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: 'durable', namespace: 'test' }));
    b.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export class DurableObject {}', loader: 'js' }));
  } }] });
  const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
  const key = 'k'.repeat(32);
  const ask = (headers, mode = 'free') => worker.fetch(new Request('https://runtime.test/rpc', { method: 'POST', headers, body: JSON.stringify({ action: 'eve-models' }) }), { NOAH_CLOUD_KEY: key, NOAH_CLOUD_MODE: mode }, {});
  assert.deepEqual(await (await ask({ authorization: 'Bearer ' + key })).json(), { models: [...eveCloudModels] });
  assert.deepEqual(await (await ask({ authorization: 'Bearer ' + key }, 'paid')).json(), { models: [] });
  assert.equal((await ask({})).status, 401);
});

void test('Agentモードで設計だけQwenに引き継ぎ、作成と実行のモデルを保つ', async () => {
  const models = { build: eveCloudBuildModels[0], run: eveCloudBuildModels[1] };
  const { ui, page, chosen, open } = table([...eveCloudModels], { agentMode: true, models });
  await open();
  await page.click('設計だけQwenにする');
  assert.deepEqual({ ...chosen.at(-1) }, { ...models, design: qwen });
  assert.ok(ui.calls.every(request => request.method === 'GET'));
  const old = table([], { agentMode: true });
  await old.open();
  assert.equal(old.page.find('button', '設計だけQwenにする')[0].props.disabled, true);
});
