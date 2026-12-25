// 仕事の記録に付ける Jev の検収の結果と、影の計算（W-eve-model-shelf-1・3。R-eve-model-shelf-05・06）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNoahCloudApi, createNoahCloudResultApi } from '../lib/noah-cloud-api.ts';
import { personalAgents } from '../lib/noah-personal-agents.ts';
import { NOAH_CLOUD_MODEL, NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT } from '../lib/noah-cloud-contract.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { createEveStepShadowStore, eveStepShadowRecorder, eveStepShadowRow } from '../lib/eve-step-shadow.ts';
import { EVE_WORK_JUDGE, eveWorkAccepted, eveWorkStep, judgeEveWork } from '../lib/eve-work-acceptance.ts';
import { fixture } from './fixtures/noah/intake.mjs';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const migration = readFileSync(new URL('../drizzle/0073_eve_model_shelf.sql', import.meta.url), 'utf8');
const { version, sha256: distribution } = NOAH_CLOUD_PROFILES.hermes;
const project = NOAH_EVE_HERMES_PROJECT, origin = 'https://noah.test', secret = 'test-only-' + 's'.repeat(40);
const entry = { cloudProfile: 'hermes', card: { id: project, feedbackId: project, href: 'https://github.com/NousResearch/hermes-agent', name: 'Hermes', sources: [] }, families: [] };
const plan = { name: '抜き出し', summary: '返信案から金額と期日を抜き出す', input: '返信案', outcome: '金額と期日', acceptance: '「金額」と「期日」を含む', workload: 'extract', steps: [{ role: '読む', output: '金額と期日' }] };
const usage = { inputTokens: 1500, outputTokens: 100, neurons: 30 };
const GOOD = '金額 1,200 円、期日 12 月 20 日';

async function world(t, { design = plan, open = true } = {}) {
  const f = fixture(t), records = new Map(), receipts = new Map(), warnings = [];
  f.sql.exec(migration);
  const deps = {
    db: f.db, now: f.time, receiptKey: secret, freeRuntime: true, authenticate: async () => 'owner-a', directory: async () => [entry], authorize: async () => {},
    stepShadow: eveStepShadowRecorder({ open, db: f.db, now: f.time, warn: (m) => warnings.push(m) }),
    runtime: async (input) => {
      if (input.action !== 'start') return Response.json({ connection: null });
      receipts.set(input.jobId, input.receipt);
      records.set(input.jobId, { id: input.jobId, purpose: input.purpose, model: input.model, profile: 'hermes', version, distribution, mode: 'run', state: 'running', calls: 0 });
      return Response.json(records.get(input.jobId));
    },
  };
  const api = createNoahCloudApi(deps), resultApi = createNoahCloudResultApi(deps), store = personalAgents(f.db), personalAgentId = id(80);
  await store.create('owner-a', store.record(personalAgentId, design, design.name), 32);
  const start = async (jobId) => assert.equal((await api(new Request(origin + '/api/noah/cloud-agents', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor('owner-a') }, body: JSON.stringify({ projectId: project, action: 'start', connectionId: id(6), jobId, personalAgentId, prompt: '今日の返信案' }) }))).status, 202);
  const deliver = (jobId, text = GOOD, patch = {}) => resultApi(new Request(origin + '/api/noah/cloud-agents/result', { method: 'POST', headers: { Authorization: `Bearer ${secret}` }, body: JSON.stringify({ ticket: receipts.get(jobId), job: { ...records.get(jobId), state: 'returned', calls: 1, result: { text, calls: 1, files: [], operationCount: 0, exitCode: 0 }, usage, ...patch } }) }));
  const cloud = (jobId) => JSON.parse(f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(jobId).payload).noahRemote.cloud;
  const rows = () => f.sql.prepare('SELECT * FROM eve_step_shadow').all().map((row) => ({ ...row }));
  const row = (jobId) => rows().find((r) => r.work_id === jobId);
  /** 前の 30 日の、Jev に通った試行。 */
  const history = async (n) => {
    const shadow = createEveStepShadowStore(f.db);
    for (let i = 0; i < n; i++) await shadow.insert({ ...eveStepShadowRow({ run: { workId: id(1000 + i), state: 'returned', usage, modelRef: NOAH_CLOUD_MODEL, chargedMilliYen: 0, accepted: true }, context: { stepRef: 'extract', modelNamedByUser: false }, samples: [], now: f.time() - 1000 }) });
  };
  return { f, start, deliver, cloud, rows, row, history, warnings, store, personalAgentId };
}

void test('one accepted job writes the step and the Jev verdict, and makes exactly one priced shadow row', async (t) => {
  const w = await world(t);
  await w.history(20);
  await w.start(id(1));
  assert.deepEqual(w.cloud(id(1)).eveStep, { stepRef: 'extract', acceptance: plan.acceptance });
  assert.equal(w.cloud(id(1)).jev, undefined, '終わる前に判定は無い');
  assert.equal((await w.deliver(id(1))).status, 200);
  const jev = w.cloud(id(1)).jev;
  assert.deepEqual([jev.verdict, jev.judge], ['accepted', EVE_WORK_JUDGE]);
  const row = w.row(id(1));
  assert.deepEqual([row.accepted, row.reason, row.step_ref], [1, null, 'extract']);
  assert.equal(row.baseline_milli_yen, 52);
  assert.equal(row.step_price_milli_yen, 100);
  assert.equal(row.charged_milli_yen, 0, '請求は変えない');
  // 同じ結果が 2 回（続けて・同時に）届いても 1 行で、判定も変わらない。
  await Promise.all([w.deliver(id(1), '違う文'), w.deliver(id(1), '違う文')]);
  assert.equal(w.rows().filter((r) => r.work_id === id(1)).length, 1);
  assert.deepEqual(w.cloud(id(1)).jev, jev);
  assert.deepEqual(w.warnings, []);
});

void test('the same result delivered twice at the same moment leaves one row', async (t) => {
  const w = await world(t);
  await w.start(id(2));
  await Promise.all([w.deliver(id(2)), w.deliver(id(2))]);
  assert.equal(w.rows().length, 1);
  assert.equal(w.cloud(id(2)).jev.verdict, 'accepted');
});

void test('below 20 accepted jobs there is still no price: the count is not lowered to make a number appear', async (t) => {
  const w = await world(t);
  await w.history(19);
  await w.start(id(3));
  await w.deliver(id(3));
  assert.deepEqual([w.row(id(3)).accepted, w.row(id(3)).reason, w.row(id(3)).step_price_milli_yen], [1, 'too-few-samples', null]);
});

void test('a missing word or a run with nothing delivered is rejected; an unreadable condition and a stopped run stay unchecked', async (t) => {
  const w = await world(t);
  await w.start(id(4));
  await w.deliver(id(4), '金額 1,200 円');
  assert.deepEqual([w.cloud(id(4)).jev.verdict, w.row(id(4)).accepted], ['rejected', 0]);
  await w.start(id(5));
  await w.deliver(id(5), GOOD, { state: 'failed', result: undefined, error: 'x' });
  assert.deepEqual([w.cloud(id(5)).jev.verdict, w.row(id(5)).accepted], ['rejected', 0]);
  await w.start(id(6));
  await w.deliver(id(6), GOOD, { state: 'cancelled', result: undefined, error: 'x' });
  assert.deepEqual([w.cloud(id(6)).jev.verdict, w.row(id(6)).accepted], ['unchecked', null]);
  const vague = await world(t, { design: { ...plan, acceptance: '原文と一致' } });
  await vague.start(id(7));
  await vague.deliver(id(7));
  assert.deepEqual([vague.cloud(id(7)).jev.verdict, vague.row(id(7)).accepted], ['unchecked', null]);
});

void test('the condition is the one saved when the job was asked for, even if the design changes before the result', async (t) => {
  const w = await world(t);
  await w.start(id(8));
  const saved = await w.store.get('owner-a', w.personalAgentId);
  await w.store.save('owner-a', saved, { ...saved.noahAutomation.value, acceptance: '「別の語」を含む' });
  await w.deliver(id(8));
  assert.equal(w.cloud(id(8)).jev.verdict, 'accepted');
});

void test('the step of the shadow row is also the one saved when the job was asked for, not the design of today', async (t) => {
  const w = await world(t);
  await w.start(id(9));
  const saved = await w.store.get('owner-a', w.personalAgentId);
  await w.store.save('owner-a', saved, { ...saved.noahAutomation.value, workload: 'plan' });
  await w.deliver(id(9));
  assert.equal(w.cloud(id(9)).eveStep.stepRef, 'extract');
  assert.equal(w.row(id(9)).step_ref, 'extract');
  assert.equal(w.row(id(9)).accepted, 1);
});

void test('with the shadow setting closed the verdict is still on the job, and the shadow table stays empty', async (t) => {
  const w = await world(t, { open: false });
  await w.start(id(9));
  await w.deliver(id(9));
  assert.equal(w.cloud(id(9)).jev.verdict, 'accepted');
  assert.deepEqual(w.rows(), []);
});

void test('reading a verdict: only the known judge counts, everything else is unchecked', () => {
  assert.deepEqual(eveWorkStep({ workload: 'summarize', acceptance: 'x' }), { stepRef: null, acceptance: 'x' });
  assert.equal(judgeEveWork(undefined, { state: 'returned', text: GOOD }, 1).verdict, 'unchecked', '写しの無い古い仕事');
  assert.equal(judgeEveWork({ stepRef: 'extract', acceptance: plan.acceptance }, { state: 'unknown' }, 1).verdict, 'unchecked');
  assert.equal(eveWorkAccepted({ verdict: 'accepted', judge: EVE_WORK_JUDGE, checkedAt: 1 }), true);
  assert.equal(eveWorkAccepted({ verdict: 'rejected', judge: EVE_WORK_JUDGE, checkedAt: 1 }), false);
  for (const value of [undefined, null, 'accepted', {}, { verdict: 'accepted' }, { verdict: 'accepted', judge: 'user' }, { verdict: 'unchecked', judge: EVE_WORK_JUDGE }]) assert.equal(eveWorkAccepted(value), null);
});

void test('cut off after the job is saved: the same result sent again adds the missing row once, and nothing else changes', async (t) => {
  const w = await world(t);
  await w.start(id(11));
  await w.deliver(id(11));
  const cloud = w.cloud(id(11));
  // 仕事は保存できて、影の行を書く前に切れた形。
  w.f.sql.prepare('DELETE FROM eve_step_shadow WHERE work_id=?').run(id(11));
  assert.equal((await w.deliver(id(11), '違う文')).status, 200);
  assert.deepEqual([w.rows().length, w.row(id(11)).accepted], [1, 1]);
  assert.deepEqual(w.cloud(id(11)), cloud, '後から届いた文で、結果と判定を書き換えない');
  // 行がある時の送り直しは、試行を読み直さない。
  const before = w.f.queries.length;
  await w.deliver(id(11));
  assert.equal(w.f.queries.slice(before).filter((query) => /INSERT INTO eve_step_shadow|eve_step_prices|FROM eve_step_shadow\s+WHERE step_ref/.test(query)).length, 0);
  assert.equal(w.rows().length, 1);
});

void test('cut off before the job is saved: no verdict and no row are left behind, and the retry writes both once', async (t) => {
  const w = await world(t);
  await w.start(id(12));
  const prepare = w.f.db.prepare.bind(w.f.db);
  w.f.db.prepare = (query) => { if (query.startsWith('UPDATE work_jobs')) throw new Error('D1 cut'); return prepare(query); };
  assert.equal((await w.deliver(id(12))).status, 503);
  w.f.db.prepare = prepare;
  assert.equal(w.cloud(id(12)).jev, undefined);
  assert.deepEqual(w.rows(), []);
  assert.equal((await w.deliver(id(12))).status, 200);
  assert.deepEqual([w.cloud(id(12)).jev.verdict, w.rows().length, w.row(id(12)).accepted], ['accepted', 1, 1]);
});
