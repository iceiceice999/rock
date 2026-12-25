// Eve の工程 1 件の値段の、影の計算の記録（task 247）。作業票 codex/tasks/247-eve-model-shelf-stage2.md の 5 章を、上から順に確かめる。
// 設計: docs/noah/model-shelf-design-20261211.md の 1.8 の 1。請求と仕事の記録（work_jobs の JSON）は変えない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNoahCloudApi, createNoahCloudResultApi } from '../lib/noah-cloud-api.ts';
import { personalAgents } from '../lib/noah-personal-agents.ts';
import { NOAH_CLOUD_MODEL, NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT } from '../lib/noah-cloud-contract.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import {
  EVE_STEP_SHADOW_MARKUP_BPS,
  createEveStepShadowStore,
  eveCloudCostMilliYen,
  eveStepPreviousMonth,
  eveStepRef,
  eveStepShadowRecorder,
  eveStepShadowRow,
} from '../lib/eve-step-shadow.ts';
import { createEveStepShadowApi, eveStepShadowSummary } from '../lib/eve-step-shadow-api.ts';
import { fixture } from './fixtures/noah/intake.mjs';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const migration = readFileSync(new URL('../drizzle/0073_eve_model_shelf.sql', import.meta.url), 'utf8');
const version = NOAH_CLOUD_PROFILES.hermes.version, distribution = NOAH_CLOUD_PROFILES.hermes.sha256;
const project = NOAH_EVE_HERMES_PROJECT, origin = 'https://noah.test';
const entry = { cloudProfile: 'hermes', card: { id: project, feedbackId: project, href: 'https://github.com/NousResearch/hermes-agent', name: 'Hermes', sources: [] }, families: [] };
const plan = { name: '抜き出し', summary: '返信案から金額と期日を抜き出す', input: '返信案', outcome: '金額と期日', acceptance: '原文と一致', workload: 'extract', steps: [{ role: '読む', output: '金額と期日' }] };
const usage = { inputTokens: 1500, outputTokens: 100, neurons: 30 };

/**
 * 自分の Agent（personal-text）を 1 つ持つ、クラウドの世界。
 * table: 移行 0072 を流すか。shadow: 'open' なら、この世界の DB に書く口（warn は warnings へ）。関数なら、その口をそのまま使う。
 * design: 保存する自分の Agent の設計。
 */
async function world(t, { table = false, shadow, store: shadowStore, design = plan } = {}) {
  const f = fixture(t);
  if (table) f.sql.exec(migration);
  const secret = 'test-only-' + 's'.repeat(40);
  const records = new Map(), warnings = [];
  let receipt;
  const stepShadow = shadow === 'open'
    ? eveStepShadowRecorder({ open: true, db: f.db, now: f.time, store: shadowStore, warn: (message) => warnings.push(message) })
    : shadow;
  const deps = {
    db: f.db, now: f.time, receiptKey: secret, freeRuntime: true, authenticate: async () => 'owner-a', directory: async () => [entry],
    authorize: async () => {}, stepShadow,
    runtime: async (input) => {
      if (input.action === 'start') {
        receipt = input.receipt;
        if (!records.has(input.jobId)) records.set(input.jobId, { id: input.jobId, purpose: input.purpose, model: input.model, profile: 'hermes', version, distribution, mode: 'run', state: 'running', calls: 0 });
        return Response.json(records.get(input.jobId));
      }
      if (input.action === 'job') return records.has(input.jobId) ? Response.json(records.get(input.jobId)) : Response.json({ error: 'not_found' }, { status: 404 });
      return Response.json({ connection: null });
    },
  };
  const api = createNoahCloudApi(deps), resultApi = createNoahCloudResultApi(deps);
  const store = personalAgents(f.db), personalAgentId = id(80);
  await store.create('owner-a', store.record(personalAgentId, design, design.name), 32);
  const start = async (jobId) => api(new Request(origin + '/api/noah/cloud-agents', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor('owner-a') }, body: JSON.stringify({ projectId: project, action: 'start', connectionId: id(6), jobId, personalAgentId, prompt: '今日の返信案' }) }));
  const deliver = (jobId, patch = {}) => resultApi(new Request(origin + '/api/noah/cloud-agents/result', { method: 'POST', headers: { Authorization: `Bearer ${secret}` }, body: JSON.stringify({ ticket: receipt, job: { ...records.get(jobId), state: 'returned', calls: 1, result: { text: '金額 1,200 円、期日 12 月 20 日', calls: 1, files: [], operationCount: 0, exitCode: 0 }, usage, ...patch } }) }));
  const payload = (jobId) => f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(jobId).payload;
  const shadowRows = () => f.sql.prepare('SELECT * FROM eve_step_shadow ORDER BY created_at, work_id').all().map((row) => ({ ...row }));
  return { f, start, deliver, payload, shadowRows, warnings };
}

/** 1 件を頼んで、結果を受け取るまで。 */
async function runOnce(w, jobId) {
  assert.equal((await w.start(jobId)).status, 202);
  assert.equal((await w.deliver(jobId)).status, 200);
  return w.payload(jobId);
}

void test('step name: only the workload Eve wrote in the design, never guessed from the text', () => {
  assert.equal(eveStepRef(plan), 'extract');
  for (const workload of ['extract', 'classify', 'synthesize', 'plan']) assert.equal(eveStepRef({ workload }), workload);
  // 本文に「分類」とあっても、workload が無ければ工程の名前は無い。
  assert.equal(eveStepRef({ ...plan, workload: undefined, outcome: '分類した一覧' }), null);
  assert.equal(eveStepRef({ workload: 'summarize' }), null);
  assert.equal(eveStepRef(null), null);
  assert.equal(eveStepRef([]), null);
});

void test('cost and month: list-price neurons rounded up, previous month in Japan time', () => {
  // 30 neuron × 0.011 USD / 1000 × 157 円 = 0.051810 円 → 51.81 milliYen → 52。
  assert.equal(eveCloudCostMilliYen({ inputTokens: 0, outputTokens: 0, neurons: 30 }), 52);
  assert.equal(eveCloudCostMilliYen({ inputTokens: 0, outputTokens: 0, neurons: 1000 }), 1727); // noahCloudListYen は 1.7 円
  assert.equal(eveCloudCostMilliYen({ inputTokens: 0, outputTokens: 0, neurons: 0 }), 0);
  assert.equal(eveStepPreviousMonth(Date.UTC(2026, 11, 31, 15, 30)), '2026-12'); // 日本時間 2027-01-01 00:30
  assert.equal(eveStepPreviousMonth(Date.UTC(2026, 11, 31, 14, 30)), '2026-11'); // 日本時間 2026-12-31 23:30
  assert.equal(eveStepPreviousMonth(Date.UTC(2026, 0, 15)), '2025-12');
});

void test('row: reasons come in order, and a price appears only when every sample has an acceptance result', () => {
  const run = { workId: id(1), state: 'returned', usage, modelRef: NOAH_CLOUD_MODEL, chargedMilliYen: 0, accepted: true };
  const step = { stepRef: 'extract', modelNamedByUser: false };
  const now = Date.UTC(2026, 11, 11);
  const row = (input) => eveStepShadowRow({ run, context: step, now, ...input });
  assert.equal(row({ context: { stepRef: 'extract', modelNamedByUser: true } }).reason, 'model-named-by-user');
  assert.equal(row({ context: { stepRef: null, modelNamedByUser: false } }).reason, 'no-step');
  assert.equal(row({ run: { ...run, usage: null } }).reason, 'no-usage');
  const large = row({ run: { ...run, usage: { ...usage, inputTokens: 32001 } } });
  assert.equal(large.reason, 'too-large');
  assert.equal(large.bucket, null);
  // 検収の結果が無い試行が 1 件でもある間は、値段を出さない。
  const accepted = (n, modelRef, cost, ok = true) => Array.from({ length: n }, () => ({ modelRef, costMilliYen: cost, accepted: ok }));
  assert.equal(row({ samples: [...accepted(30, 'a', 100), { modelRef: 'a', costMilliYen: 100, accepted: null }] }).reason, 'no-acceptance');
  assert.equal(row({ samples: accepted(19, 'a', 100) }).reason, 'too-few-samples');
  assert.equal(row({ samples: [] }).reason, 'too-few-samples');
  // モデルごとに基準を出し、一番安い物。a: 2,500 ÷ 20 = 125。b: 2,500 ÷ 25 = 100。→ 100。上乗せ 0 で 100（0.1 円）。
  const priced = row({ samples: [...accepted(20, 'a', 100), ...accepted(5, 'a', 100, false), ...accepted(25, 'b', 100)] });
  assert.equal(priced.reason, null);
  assert.equal(priced.baseline_milli_yen, 100);
  assert.equal(priced.step_price_milli_yen, 100);
  assert.equal(priced.markup_bps, EVE_STEP_SHADOW_MARKUP_BPS);
  assert.equal(priced.charged_milli_yen, 0, '請求の額はそのまま');
  // 前の月の値段があれば、±20% の中に収める（1,000 → 800 まで）。
  assert.equal(row({ samples: accepted(20, 'b', 100), previousPriceMilliYen: 1000 }).step_price_milli_yen, 800);
  // 行に本文は無い。
  assert.deepEqual(Object.keys(priced).sort(), ['accepted', 'baseline_milli_yen', 'bucket', 'charged_milli_yen', 'cost_milli_yen', 'created_at', 'input_tokens', 'markup_bps', 'model_ref', 'neurons', 'output_tokens', 'owner_kind', 'reason', 'run_state', 'step_price_milli_yen', 'step_ref', 'work_id']);
  // この仕事に検収の結果が無ければ、試行がそろっていても値段を出さず、結果も作らない（W-eve-model-shelf-1）。
  const unchecked = row({ run: { ...run, accepted: undefined }, samples: accepted(20, 'a', 100) });
  assert.deepEqual([unchecked.reason, unchecked.step_price_milli_yen, unchecked.baseline_milli_yen, unchecked.accepted], ['no-acceptance', null, null, null]);
});

void test('closed setting: no hook, the store is never called, and the table is never read or written', async (t) => {
  let calls = 0;
  const spy = new Proxy({}, { get: () => async () => { calls += 1; return 'saved'; } });
  const closed = eveStepShadowRecorder({ open: false, db: {}, now: Date.now, store: spy });
  assert.equal(closed, undefined);
  const w = await world(t, { table: true, shadow: closed });
  await runOnce(w, id(10));
  assert.equal(calls, 0);
  assert.equal(w.f.queries.filter((query) => /eve_step_shadow|eve_step_prices/.test(query)).length, 0);
  assert.deepEqual(w.shadowRows(), []);
});

void test('the Work record is byte-for-byte the same with the shadow open, failing, broken or without its table', async (t) => {
  const plain = await world(t);
  const expected = await runOnce(plain, id(20));
  assert.equal(JSON.parse(expected).noahRemote.state, 'returned');
  assert.deepEqual(JSON.parse(expected).noahRemote.cloud.usage, usage);
  // 開いていて、表がある。行が 1 つ増え、仕事の記録は同じ。
  const open = await world(t, { table: true, shadow: 'open' });
  assert.equal(await runOnce(open, id(20)), expected);
  assert.equal(open.shadowRows().length, 1);
  assert.deepEqual(open.warnings, []);
  // 開いていて、保存が投げる。仕事の結果は同じで、警告が 1 行残る（握りつぶさない）。
  const throwing = { samples: async () => [], previousPrice: async () => null, insert: async () => { throw new Error('D1 write failed'); }, totals: async () => [] };
  const failing = await world(t, { table: true, shadow: 'open', store: throwing });
  assert.equal(await runOnce(failing, id(20)), expected);
  assert.equal(failing.warnings.length, 1);
  assert.deepEqual(JSON.parse(failing.warnings[0]), { event: 'eve_step_shadow_failure', workId: id(20), detail: 'D1 write failed' });
  // 口そのものが投げても（口の約束に反しても）、仕事の結果は同じで、運用のログに 1 行残る。
  const broken = await world(t, { shadow: async () => { throw new Error('hook bug'); } });
  const original = console.warn, logged = [];
  console.warn = (message) => logged.push(message);
  try { assert.equal(await runOnce(broken, id(20)), expected); } finally { console.warn = original; }
  assert.equal(logged.length, 1);
  assert.match(logged[0], /eve_step_shadow_failure/);
  // 開いていて、表が無い（移行 0072 の前）。準備中: 何も書かず、警告も出さない。
  const preparing = await world(t, { shadow: 'open' });
  assert.equal(await runOnce(preparing, id(20)), expected);
  assert.deepEqual(preparing.warnings, []);
  assert.equal(preparing.f.queries.filter((query) => /INSERT INTO eve_step_shadow/.test(query)).length, 0);
});

void test('open with the table: one row per finished run, no body, no acceptance invented', async (t) => {
  const w = await world(t, { table: true, shadow: 'open' });
  await runOnce(w, id(30));
  // 同じ結果を 2 回受け取っても、行は 1 つ（終わった時の 1 回だけ）。
  assert.equal((await w.deliver(id(30))).status, 200);
  w.f.advance(1000);
  await runOnce(w, id(31));
  assert.deepEqual(w.warnings, []);
  const rows = w.shadowRows();
  assert.equal(rows.length, 2);
  const [first, second] = rows;
  assert.deepEqual(first, {
    work_id: id(30), step_ref: 'extract', bucket: 'S', run_state: 'returned', model_ref: NOAH_CLOUD_MODEL, owner_kind: 'provider',
    input_tokens: 1500, output_tokens: 100, neurons: 30, cost_milli_yen: 52, charged_milli_yen: 0, markup_bps: 0,
    baseline_milli_yen: null, step_price_milli_yen: null, reason: 'too-few-samples', accepted: null, created_at: first.created_at,
  });
  // 2 件目は、1 件目に検収の結果が無いので no-acceptance（勝手に「通った」と数えない）。
  assert.equal(second.reason, 'no-acceptance');
  assert.equal(second.accepted, null);
  // 表に本文は無い。
  assert.doesNotMatch(JSON.stringify(rows), /返信案|金額 1,200/);
});

void test('runs whose design has no workload are kept with reason no-step, and a named model is model-named-by-user', async (t) => {
  const { workload: _workload, ...withoutStep } = plan;
  const noStep = await world(t, { table: true, shadow: 'open', design: withoutStep });
  await runOnce(noStep, id(40));
  assert.deepEqual(noStep.shadowRows().map((row) => [row.step_ref, row.bucket, row.reason]), [[null, 'S', 'no-step']]);
  const named = await world(t, { table: true, shadow: 'open', design: { ...plan, model: NOAH_CLOUD_MODEL } });
  await runOnce(named, id(41));
  assert.deepEqual(named.shadowRows().map((row) => [row.step_ref, row.reason]), [['extract', 'model-named-by-user']]);
  // 同じ仕事の行は書き換えない。
  const store = createEveStepShadowStore(noStep.f.db);
  const row = eveStepShadowRow({ run: { workId: id(40), state: 'failed', usage: null, modelRef: null, chargedMilliYen: 0 }, context: { stepRef: null, modelNamedByUser: false }, now: noStep.f.time() });
  assert.equal(await store.insert(row), 'duplicate');
  assert.equal(noStep.shadowRows()[0].run_state, 'returned');
});

void test('reviewer API: only reviewers, preparing without the table, totals side by side per step', async (t) => {
  const f = fixture(t);
  let owner = 'reviewer';
  const api = createEveStepShadowApi({ db: f.db, now: f.time, authenticate: async () => { if (!owner) throw new Error('UNAUTHORIZED'); return owner; }, reviewers: ['reviewer'] });
  const get = (query = '') => api(new Request(origin + '/api/noah/step-shadow' + query));
  // 表が無い: 準備中。
  assert.deepEqual(await (await get()).json(), { schema: 'eve-step-shadow-summary/1', state: 'preparing', since: f.time() - 30 * 86_400_000, until: f.time() });
  f.sql.exec(migration);
  const store = createEveStepShadowStore(f.db);
  const base = { run_state: 'returned', model_ref: NOAH_CLOUD_MODEL, owner_kind: 'provider', input_tokens: 100, output_tokens: 10, neurons: 5, cost_milli_yen: 9, markup_bps: 0, accepted: null, created_at: f.time() - 1000 };
  const rows = [
    { work_id: id(1), step_ref: 'extract', bucket: 'S', charged_milli_yen: 0, baseline_milli_yen: 100, step_price_milli_yen: 100, reason: null },
    { work_id: id(2), step_ref: 'extract', bucket: 'S', charged_milli_yen: 0, baseline_milli_yen: 100, step_price_milli_yen: 200, reason: null },
    { work_id: id(3), step_ref: 'extract', bucket: 'S', charged_milli_yen: 0, baseline_milli_yen: null, step_price_milli_yen: null, reason: 'no-acceptance' },
    { work_id: id(4), step_ref: 'plan', bucket: 'M', charged_milli_yen: 0, baseline_milli_yen: null, step_price_milli_yen: null, reason: 'too-few-samples' },
    { work_id: id(5), step_ref: null, bucket: 'S', charged_milli_yen: 0, baseline_milli_yen: null, step_price_milli_yen: null, reason: 'no-step' },
    { work_id: id(6), step_ref: 'extract', bucket: 'S', charged_milli_yen: 0, baseline_milli_yen: 100, step_price_milli_yen: 100, reason: null, created_at: f.time() - 31 * 86_400_000 },
  ];
  for (const row of rows) assert.equal(await store.insert({ ...base, ...row }), 'saved');
  const body = await (await get()).json();
  assert.equal(body.state, 'ready');
  assert.equal(body.runs, 5, '31 日前の行は 30 日の窓の外');
  assert.deepEqual(body.noStep, { runs: 1, chargedMilliYen: 0 });
  assert.deepEqual(body.steps, [
    { stepRef: 'extract', bucket: 'S', runs: 3, chargedMilliYen: 0, priced: { runs: 2, chargedMilliYen: 0, stepPriceMilliYen: 300 }, unpriced: { 'no-acceptance': 1 } },
    { stepRef: 'plan', bucket: 'M', runs: 1, chargedMilliYen: 0, priced: { runs: 0, chargedMilliYen: 0, stepPriceMilliYen: 0 }, unpriced: { 'too-few-samples': 1 } },
  ]);
  assert.equal((await (await get('?days=90')).json()).runs, 6);
  assert.equal((await get('?days=0')).status, 400);
  assert.equal((await get('?days=91')).status, 400);
  assert.equal((await get('?days=abc')).status, 400);
  assert.equal((await api(new Request(origin + '/api/noah/step-shadow', { method: 'POST' }))).status, 405);
  owner = 'someone';
  assert.equal((await get()).status, 404);
  owner = null;
  assert.equal((await get()).status, 404);
  // まとめ方（純関数）: 値段を出せなかった分を 0 円として足さない。
  assert.deepEqual(eveStepShadowSummary([], 0, 1), { schema: 'eve-step-shadow-summary/1', state: 'ready', since: 0, until: 1, runs: 0, steps: [], noStep: { runs: 0, chargedMilliYen: 0 } });
});

void test('migration 0072: running it twice leaves the same definitions, and the shadow table refuses a price without a baseline', (t) => {
  const f = fixture(t);
  const definitions = () => f.sql.prepare("SELECT type, name, sql FROM sqlite_master WHERE name LIKE 'eve_%' ORDER BY type, name").all().map((row) => ({ ...row }));
  f.sql.exec(migration);
  const once = definitions();
  f.sql.exec(migration);
  assert.deepEqual(definitions(), once);
  assert.deepEqual(once.filter((row) => row.type === 'table').map((row) => row.name), ['eve_model_shelf', 'eve_step_prices', 'eve_step_shadow']);
  const insert = (values) => f.sql.prepare(`INSERT INTO eve_step_shadow(work_id,run_state,owner_kind,charged_milli_yen,markup_bps,created_at,step_price_milli_yen,baseline_milli_yen,reason)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(...values);
  assert.throws(() => insert([id(1), 'returned', 'provider', 0, 0, 1, 100, null, null]), /CHECK/); // 値段があるのに基準が無い
  assert.throws(() => insert([id(2), 'returned', 'provider', 0, 0, 1, null, null, null]), /CHECK/); // 値段も理由も無い
  assert.throws(() => insert([id(3), 'returned', 'provider', 0, 0, 1, 150, 100, null]), /CHECK/); // 0.1 円の単位でない
  insert([id(4), 'returned', 'provider', 0, 0, 1, null, null, 'no-step']);
  // 自社の物は掲載の段に入れない（棚の台帳）。
  assert.throws(() => f.sql.prepare("INSERT INTO eve_model_shelf(model_ref,step_ref,owner_kind,exam_passed,exam_score_bps,sponsor_tier,sponsor_starts_at,sponsor_ends_at,updated_at) VALUES ('own-1','extract','own',1,9000,30,1,2,1)").run(), /CHECK/);
});
