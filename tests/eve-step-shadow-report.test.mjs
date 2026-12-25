// 影の計算 30 日の後に審査する人が見る数字と、「使う人への工程 1 件の値段の請求」が無い事（W-eve-model-shelf-3。R-eve-model-shelf-05）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createEveStepShadowStore } from '../lib/eve-step-shadow.ts';
import { createEveStepShadowApi, eveStepShadowReport } from '../lib/eve-step-shadow-api.ts';
import { parseEveShelfFlags } from '../lib/eve-shelf-flags.ts';
import { fixture } from './fixtures/noah/intake.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const migration = read('drizzle/0073_eve_model_shelf.sql');
const DAY = 86_400_000;

function world(t, { table = true } = {}) {
  const f = fixture(t), who = { owner: 'reviewer' };
  if (table) f.sql.exec(migration);
  const api = createEveStepShadowApi({ db: f.db, now: f.time, authenticate: async () => { if (!who.owner) throw new Error('UNAUTHORIZED'); return who.owner; }, reviewers: ['reviewer'] });
  const get = (query = '') => api(new Request('https://noah.test/api/noah/step-shadow' + query));
  const store = createEveStepShadowStore(f.db);
  let next = 0;
  /** 同じ形の行を n 件足す。price があれば値段を出せた行。 */
  const add = async (n, { model = 'provider-a', kind = 'provider', cost = 100, accepted = 1, price = null, step = 'extract', bucket = 'S', ago = 1000 } = {}) => {
    for (let i = 0; i < n; i++) {
      next += 1;
      assert.equal(await store.insert({
        work_id: `00000000-0000-4000-8000-${String(next).padStart(12, '0')}`, step_ref: step, bucket, run_state: 'returned', model_ref: model, owner_kind: kind,
        input_tokens: 100, output_tokens: 10, neurons: 5, cost_milli_yen: cost, charged_milli_yen: 0, markup_bps: 0,
        baseline_milli_yen: price, step_price_milli_yen: price, reason: price === null ? 'too-few-samples' : null, accepted, created_at: f.time() - ago,
      }), 'saved');
    }
  };
  const report = async (query) => { const response = await get(query); assert.equal(response.status, 200); return (await response.json()).report; };
  return { f, who, get, add, report };
}

void test('without the table the answer is preparing and has no report', async (t) => {
  const w = world(t, { table: false });
  const body = await (await w.get()).json();
  assert.equal(body.state, 'preparing');
  assert.equal('report' in body, false);
});

void test('someone who is not a reviewer gets 404 and the table is not read', async (t) => {
  const w = world(t);
  await w.add(1);
  const before = w.f.queries.length;
  for (const owner of ['someone', null]) {
    w.who.owner = owner;
    const response = await w.get();
    assert.equal(response.status, 404);
    assert.deepEqual(Object.keys(await response.json()), ['error']);
  }
  assert.equal(w.f.queries.length, before);
});

void test('no records: the report is empty and not complete', async (t) => {
  assert.deepEqual(await world(t).report(), { windowDays: 30, firstAt: null, complete: false, ownPriceBps: 7000, steps: [] });
});

void test('complete turns true exactly 30 days after the first record', async (t) => {
  const w = world(t);
  await w.add(1, { ago: 30 * DAY - 1 });
  const early = await w.report();
  assert.equal(early.complete, false);
  assert.equal(early.firstAt, w.f.time() - 30 * DAY + 1);
  w.f.advance(1);
  const done = await w.report();
  assert.equal(done.complete, true);
  assert.equal(done.steps[0].provider.attempts, 1, '最初の記録も、30 日の中に入る');
});

void test('the price range is per step and size, counts priced runs only, and always covers 30 days', async (t) => {
  const w = world(t);
  await w.add(1, { price: 100 });
  await w.add(1, { price: 300 });
  await w.add(1);
  await w.add(1, { price: 500, bucket: 'M' });
  await w.add(1, { price: 200, ago: 20 * DAY });
  await w.add(1, { price: 9000, ago: 31 * DAY });
  await w.add(1, { step: 'plan', accepted: null });
  const expected = [['extract', 'M', { runs: 1, lowMilliYen: 500, highMilliYen: 500 }], ['extract', 'S', { runs: 3, lowMilliYen: 100, highMilliYen: 300 }]];
  for (const query of ['', '?days=1', '?days=90']) {
    assert.deepEqual((await w.report(query)).steps.map((step) => [step.stepRef, step.bucket, step.price]), expected, query);
  }
});

void test('below 20 accepted runs the unit cost is null, and unchecked runs are not counted', async (t) => {
  const w = world(t);
  await w.add(19);
  await w.add(3, { accepted: 0 });
  await w.add(4, { accepted: null });
  const [few] = (await w.report()).steps;
  assert.deepEqual(few, { stepRef: 'extract', bucket: 'S', price: null, provider: { modelRef: 'provider-a', attempts: 22, accepted: 19, unitCostMilliYen: null }, own: null, ownCostBps: null });
  await w.add(1);
  // 落ちた 3 件の実費も入る: 23 × 100 ÷ 20 = 115。
  assert.deepEqual((await w.report()).steps[0].provider, { modelRef: 'provider-a', attempts: 23, accepted: 20, unitCostMilliYen: 115 });
});

void test('own against provider: the base is the cheapest provider model, not the average, and the ratio needs both', async (t) => {
  const w = world(t);
  await w.add(20, { model: 'provider-a', cost: 400 });
  await w.add(20, { model: 'provider-b', cost: 100 });
  await w.add(19, { model: 'provider-c', cost: 10 });
  await w.add(19, { model: 'own-a', kind: 'own', cost: 80 });
  let [step] = (await w.report()).steps;
  assert.deepEqual([step.provider.modelRef, step.provider.unitCostMilliYen, step.own.unitCostMilliYen, step.ownCostBps], ['provider-b', 100, null, null]);
  await w.add(1, { model: 'own-a', kind: 'own', cost: 80 });
  [step] = (await w.report()).steps;
  assert.deepEqual([step.own.unitCostMilliYen, step.ownCostBps], [80, 8000], '0.7 倍（7000）では、実費を下回る');
});

void test('report without a provider cost does not divide by zero', () => {
  const row = { stepRef: 'extract', bucket: 'S', attempts: 20, accepted: 20 };
  const [step] = eveStepShadowReport({ firstAt: 0, prices: [], costs: [{ ...row, ownerKind: 'own', modelRef: 'o', cost: 20 }, { ...row, ownerKind: 'provider', modelRef: 'p', cost: 0 }] }, 1).steps;
  assert.equal(step.ownCostBps, null);
});

// ---- 受入 6: 使う人への「工程 1 件の値段」の請求が、どこにも無い ----

/** lib・app・components の製品コード（説明の行を除く）。 */
const product = ['lib', 'app', 'components'].flatMap((dir) => readdirSync(new URL(dir + '/', root), { recursive: true, encoding: 'utf8' })
  .filter((name) => /\.(?:ts|tsx|js|jsx|mjs)$/.test(name))
  .map((name) => { const path = `${dir}/${name.replaceAll('\\', '/')}`; return { path, code: read(path).split('\n').filter((line) => !/^\s*(?:\/\/|\/?\*)/.test(line)).join('\n') }; }));
const using = (pattern) => product.filter(({ code }) => pattern.test(code)).map(({ path }) => path).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

void test('acceptance 6: nothing reads the switch to step-price billing outside the flag parser', () => {
  assert.ok(product.length > 500, '製品コードを読めている');
  assert.deepEqual(using(/\bstepPriceSteps\b|\bEVE_STEP_PRICE\b/), ['lib/eve-shelf-flags.ts']);
  const closed = parseEveShelfFlags({});
  assert.deepEqual([closed.stepPriceSteps, closed.stepPriceShadow], [[], false], '既定は閉');
});

void test('acceptance 6: only the shadow and the monthly ledger compute a step price, and only the shadow stores one', () => {
  // 値段の式を呼ぶ所と、値段の表・列を読む所。請求・財布・画面の file が増えたら、ここで落ちる。
  assert.deepEqual(using(/\b(?:stepPrice|stepPriceNextMonth|ownStepPrice|stepShadowQuote|sponsoredStepMargin)\s*\(/), ['lib/eve-shelf-month.ts', 'lib/eve-step-price.ts', 'lib/eve-step-shadow.ts']);
  assert.deepEqual(using(/\b(?:eve_step_prices|eve_step_shadow|step_price_milli_yen|own_price_milli_yen)\b/), ['lib/eve-step-shadow.ts']);
  assert.deepEqual(using(/noah\/step-shadow/), [], '使う人の画面は、影の計算の口を呼ばない');
  // クラウドの仕事の請求額は、型も作る所も 0 のまま。
  const remote = product.find(({ path }) => path === 'lib/noah-remote-work.ts').code;
  assert.deepEqual([...remote.matchAll(/chargeMinor:\s*([^;,]+)/g)].map((match) => match[1]), ['0', '0']);
});
