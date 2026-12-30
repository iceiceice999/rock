// クラウドの実行器（services/noah-cloud-agents/worker.mjs）の、台帳で払う依頼（作業票 283）。
// Sites が台帳で取り置いた依頼（funding: 'ledger'）は、本人の 1 日の無料の上限を使わず、本人の 1 日の分にも数えない。全体の 1 日の柵は残る。
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { NOAH_CLOUD_PROFILES } from '../lib/noah-cloud-contract.ts';

const bundle = await build({ entryPoints: ['services/noah-cloud-agents/worker.mjs'], bundle: true, write: false, format: 'esm', platform: 'node', plugins: [{ name: 'durable-object-test-host', setup(b) {
  b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: 'durable', namespace: 'test' }));
  b.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export class DurableObject { constructor(ctx,env){this.ctx=ctx;this.env=env} }', loader: 'js' }));
} }] });
const { default: worker, NoahCloudBudget } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const owner = 'a'.repeat(64), project = 'project-' + 'b'.repeat(64);
const request = (input) => new Request('https://runtime.test', { method: 'POST', body: JSON.stringify(input) });
function context(data = new Map()) {
  let serial = Promise.resolve();
  return { data, storage: {
    async get(key) {
      if (Array.isArray(key)) return new Map(key.filter(k => data.has(k)).map(k => [k, structuredClone(data.get(k))]));
      return structuredClone(data.get(key));
    },
    async put(key, value) {
      if (typeof key === 'string') data.set(key, structuredClone(value));
      else for (const [name, entry] of Object.entries(key)) data.set(name, structuredClone(entry));
    },
  }, blockConcurrencyWhile(fn) { const result = serial.then(fn); serial = result.catch(() => {}); return result; } };
}

void test('台帳で払う依頼は、本人の 1 日の無料の上限で止まらず、本人の 1 日の分に数えない', async (t) => {
  t.mock.method(Date, 'now', () => Date.UTC(2026, 11, 13, 3));
  const ctx = context(), budget = new NoahCloudBudget(ctx, { NOAH_CLOUD_MODE: 'free' });
  const call = (input) => budget.fetch(request(input));
  // 無料の分を使い切る（2 件 × 1,200）。
  for (const n of [1, 2]) {
    assert.equal((await call({ action: 'admit', id: `${owner}:j${n}`, owner, mode: 'run' })).status, 200);
    await call({ action: 'use', id: `${owner}:j${n}`, owner, neurons: 1200 });
    await call({ action: 'release', id: `${owner}:j${n}` });
  }
  assert.equal((await call({ action: 'admit', id: `${owner}:j3`, owner, mode: 'run' })).status, 429);
  // 台帳で払う依頼は通る。使った分は全体には数え、本人の 1 日には数えない。
  assert.equal((await call({ action: 'admit', id: `${owner}:j4`, owner, mode: 'run', funding: 'ledger' })).status, 200);
  assert.equal(ctx.data.get('budget').leases[`${owner}:j4`].funding, 'ledger');
  await call({ action: 'use', id: `${owner}:j4`, owner, neurons: 700 });
  const state = ctx.data.get('budget');
  assert.equal(state.ownerNeurons[owner], 2400);
  assert.equal(state.neurons, 3100);
  assert.deepEqual(await (await call({ action: 'owner-usage', owner })).json(), { used: 2400, limit: 2400 });
  // 台帳の依頼の取り置きは、無料の依頼の受付を邪魔しない（本人の取り置きに数えない）。
  await call({ action: 'release', id: `${owner}:j4` });
});

void test('台帳で払う依頼の取り置きは、同じ人のほかの計算（みんなの計算を無料の分で払う時）を止めない', async (t) => {
  t.mock.method(Date, 'now', () => Date.UTC(2026, 11, 29, 3));
  const ctx = context(), budget = new NoahCloudBudget(ctx, { NOAH_CLOUD_MODE: 'free' });
  ctx.storage.list = async () => new Map();
  const charge = async (job) => (await budget.fetch(request({ action: 'compute-charge', id: `${owner}:${job}`, owner, job, neurons: 1500 }))).status;
  assert.equal((await budget.fetch(request({ action: 'admit', id: `${owner}:j1`, owner, mode: 'run', funding: 'ledger' }))).status, 200);
  assert.equal(await charge('pool-1'), 200);
  // 無料の分の取り置きは、今までどおり数える。
  const other = new NoahCloudBudget(context(), { NOAH_CLOUD_MODE: 'free' });
  other.ctx.storage.list = async () => new Map();
  await other.fetch(request({ action: 'admit', id: `${owner}:j1`, owner, mode: 'run' }));
  assert.equal((await other.fetch(request({ action: 'compute-charge', id: `${owner}:pool-1`, owner, job: 'pool-1', neurons: 1500 }))).status, 429);
});

void test('全体の 1 日の柵（無料の割当）は、台帳で払う依頼にも効く', async (t) => {
  t.mock.method(Date, 'now', () => Date.UTC(2026, 11, 13, 3));
  const ctx = context(), budget = new NoahCloudBudget(ctx, { NOAH_CLOUD_MODE: 'free', NOAH_CLOUD_DAILY_NEURONS: '2000' });
  assert.equal((await budget.fetch(request({ action: 'admit', id: `${owner}:j1`, owner, mode: 'run', funding: 'ledger' }))).status, 200);
  assert.equal((await budget.fetch(request({ action: 'admit', id: `${owner}:j2`, owner, mode: 'run', funding: 'ledger' }))).status, 429);
});

void test('入口は funding に ledger だけを、start の時だけ、無料のクラウドでだけ受け取る', async () => {
  const key = crypto.randomUUID() + crypto.randomUUID();
  const send = (env, body) => worker.fetch(new Request('https://runtime.test/rpc', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify({ owner, project, profile: 'memory', distribution: NOAH_CLOUD_PROFILES.memory.sha256, ...body }) }), { NOAH_CLOUD_KEY: key, NOAH_CLOUD_MODE: 'free', ...env });
  assert.equal((await send({}, { action: 'status', funding: 'ledger' })).status, 400);
  assert.equal((await send({}, { action: 'start', funding: 'yen' })).status, 400);
  assert.equal((await send({ NOAH_CLOUD_MODE: 'managed' }, { action: 'start', funding: 'ledger' })).status, 400);
});
