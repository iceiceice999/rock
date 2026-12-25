// クラウドへ回した計算のニューロン。本物の受付（NoahCloudBudget）で確かめる（R-noah-compute-pool-12、W-noah-compute-pool-5）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { buildFree } from '../services/noah-cloud-agents/build-free.mjs';
import { NOAH_FREE_CLOUD_LIMITS } from '../lib/noah-cloud-contract.ts';

const key = 'test-only-' + 'k'.repeat(40);
const source = `
import worker, { NoahFreeCloudJob, NoahCloudConnection, NoahCloudBudget } from './free-worker.mjs';
export { NoahFreeCloudJob, NoahCloudConnection, NoahCloudBudget };
export default { fetch(request, env, ctx) {
  if (new URL(request.url).pathname === '/internal') return env.BUDGET.getByName('global').fetch('https://internal/', { method: 'POST', body: request.body });
  return worker.fetch(request, env, ctx);
} };`;
const bundle = await buildFree({ entryPoints: undefined, stdin: { contents: source, resolveDir: new URL('../services/noah-cloud-agents/', import.meta.url).pathname, sourcefile: 'neurons-pool-entry.mjs' }, write: false });
const ann = 'a'.repeat(64), bob = 'b'.repeat(64);
const job = (n) => n.toString(16).padStart(64, '0');

void test('one charge per work number, refused without neurons, and given back once', { timeout: 60_000 }, async (t) => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-10-01', compatibilityFlags: ['nodejs_compat'],
    bindings: { NOAH_CLOUD_KEY: key, NOAH_CLOUD_MODE: 'free' },
    durableObjects: { JOBS: { className: 'NoahFreeCloudJob', useSQLite: true }, CONNECTIONS: { className: 'NoahCloudConnection', useSQLite: true }, BUDGET: { className: 'NoahCloudBudget', useSQLite: true } },
  }));
  t.after(() => mf.dispose());
  const post = (path, body, auth = key) => mf.dispatchFetch('https://runtime' + path, { method: 'POST', headers: { Authorization: 'Bearer ' + auth }, body: JSON.stringify(body) });
  const send = async (body) => { const r = await post('/rpc', body); return [r.status, await r.json()]; };
  const charge = (owner, n, neurons = 1) => send({ action: 'compute-charge', owner, job: job(n), neurons });
  const refund = (owner, n) => send({ action: 'compute-refund', owner, job: job(n) });
  const used = async (owner) => (await send({ action: 'owner-usage', owner }))[1].used;

  const both = await Promise.all([charge(ann, 1, 5), charge(ann, 1, 5)]);
  assert.deepEqual(both.map(([status]) => status), [200, 200]);
  assert.equal(await used(ann), 5);
  await charge(bob, 1, 5); // the same number of another person is another charge
  assert.deepEqual([await used(ann), await used(bob)], [5, 5]);

  assert.deepEqual(await refund(ann, 1), [200, { refunded: 5 }]);
  assert.deepEqual(await refund(ann, 1), [200, { refunded: 0 }]);
  assert.deepEqual([await used(ann), await used(bob)], [0, 5]);
  await charge(ann, 1, 5); // a retry after a failure is charged again
  assert.equal(await used(ann), 5);

  // Only 1 neuron is left today.
  await (await post('/internal', { action: 'use', id: 'x', owner: ann, neurons: NOAH_FREE_CLOUD_LIMITS.ownerDailyNeurons - 6 })).text();
  assert.equal((await charge(ann, 2, 2))[0], 429);
  assert.equal((await charge(ann, 3, 1))[0], 200);
  assert.equal((await charge(ann, 4, 1))[0], 429);
  assert.equal((await charge(ann, 3, 1))[0], 200, 'already paid');
  assert.equal(await used(ann), NOAH_FREE_CLOUD_LIMITS.ownerDailyNeurons);

  // Earned extra neurons are used after the daily ones, and a failed run gives them back too.
  const limit = async () => (await send({ action: 'owner-usage', owner: ann }))[1].limit;
  await send({ action: 'character-grant', owner: ann, run: 'egg:test', coins: 1 });
  const raised = await limit();
  assert.ok(raised > NOAH_FREE_CLOUD_LIMITS.ownerDailyNeurons);
  assert.equal((await charge(ann, 5, raised - NOAH_FREE_CLOUD_LIMITS.ownerDailyNeurons))[0], 200);
  assert.equal((await charge(ann, 6, 1))[0], 429);
  await refund(ann, 5);
  assert.deepEqual([await used(ann), await limit()], [NOAH_FREE_CLOUD_LIMITS.ownerDailyNeurons, raised]);
  assert.equal((await charge(ann, 6, 1))[0], 200);

  for (const wrong of [{ job: 'x' }, { owner: 'ann' }, { neurons: 0 }, { neurons: 1.5 }, { neurons: NOAH_FREE_CLOUD_LIMITS.jobNeurons + 1 }])
    assert.equal((await send({ action: 'compute-charge', owner: bob, job: job(9), neurons: 1, ...wrong }))[0], 400, JSON.stringify(wrong));
  assert.equal((await post('/rpc', { action: 'compute-charge', owner: bob, job: job(9), neurons: 1 }, 'wrong')).status, 401);
  assert.equal(await used(bob), 5);
});
