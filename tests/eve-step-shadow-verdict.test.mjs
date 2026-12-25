// 影の計算が、仕事の記録の欄 eveLearning（工程・Jev の検収の結果）を読む所（W-eve-model-shelf-1。R-eve-model-shelf-05・06）。
// 欄を書くのは W-eve-own-llm-data-1。ここでは、書かれた後の仕事を真似る（mark）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNoahCloudApi, createNoahCloudResultApi } from '../lib/noah-cloud-api.ts';
import { personalAgents } from '../lib/noah-personal-agents.ts';
import { NOAH_CLOUD_MODEL, NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT } from '../lib/noah-cloud-contract.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { createEveStepShadowStore, eveStepShadowMarks, eveStepShadowRecorder, eveStepShadowRow } from '../lib/eve-step-shadow.ts';
import { fixture } from './fixtures/noah/intake.mjs';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const migration = readFileSync(new URL('../drizzle/0073_eve_model_shelf.sql', import.meta.url), 'utf8');
const { version, sha256: distribution } = NOAH_CLOUD_PROFILES.hermes;
const project = NOAH_EVE_HERMES_PROJECT, origin = 'https://noah.test', secret = 'test-only-' + 's'.repeat(40);
const entry = { cloudProfile: 'hermes', card: { id: project, feedbackId: project, href: 'https://github.com/NousResearch/hermes-agent', name: 'Hermes', sources: [] }, families: [] };
const plan = { name: '抜き出し', summary: '返信案から金額と期日を抜き出す', input: '返信案', outcome: '金額と期日', acceptance: '「金額」と「期日」を含む', workload: 'extract', steps: [{ role: '読む', output: '金額と期日' }] };
const usage = { inputTokens: 1500, outputTokens: 100, neurons: 30 };
const GOOD = '金額 1,200 円、期日 12 月 20 日';
const jev = (accepted) => ({ stepRef: 'extract', jev: { accepted, evaluationVersion: 'jev/1' } });
const priced = (w) => w.rows().filter((r) => r.step_price_milli_yen !== null && Number(r.work_id.slice(-4)) < 1000);

async function world(t, { design = plan, open = true } = {}) {
  const f = fixture(t), records = new Map(), receipts = new Map(), warnings = [];
  f.sql.exec(migration);
  const stepShadow = eveStepShadowRecorder({ open, db: f.db, now: f.time, warn: (m) => warnings.push(m) });
  const deps = {
    db: f.db, now: f.time, receiptKey: secret, freeRuntime: true, authenticate: async () => 'owner-a', directory: async () => [entry], authorize: async () => {},
    stepShadow,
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
  const job = (jobId) => JSON.parse(f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(jobId).payload);
  /** 検収の結果を書く側（W-eve-own-llm-data-1）の代わりに、欄だけを仕事に足す。 */
  const mark = (jobId, eveLearning) => f.sql.prepare('UPDATE work_jobs SET payload=? WHERE id=?').run(JSON.stringify({ ...job(jobId), eveLearning }), jobId);
  const rows = () => f.sql.prepare('SELECT * FROM eve_step_shadow').all().map((row) => ({ ...row }));
  const row = (jobId) => rows().find((r) => r.work_id === jobId);
  /** 前の 30 日の、Jev に通った試行。 */
  const history = async (n) => {
    const shadow = createEveStepShadowStore(f.db);
    for (let i = 0; i < n; i++) await shadow.insert({ ...eveStepShadowRow({ run: { workId: id(1000 + i), state: 'returned', usage, modelRef: NOAH_CLOUD_MODEL, chargedMilliYen: 0, accepted: true }, context: { stepRef: 'extract', modelNamedByUser: false }, samples: [], now: f.time() - 1000 }) });
  };
  return { f, start, deliver, job, mark, rows, row, history, warnings, store, personalAgentId, shadow: (jobId) => stepShadow('owner-a', job(jobId)) };
}

void test('one accepted job makes exactly one priced shadow row, and sending the result again changes nothing', async (t) => {
  const w = await world(t);
  await w.history(20);
  await w.start(id(1));
  w.mark(id(1), jev(true));
  assert.equal((await w.deliver(id(1))).status, 200);
  const row = w.row(id(1));
  assert.deepEqual([row.accepted, row.reason, row.step_ref], [1, null, 'extract']);
  assert.equal(row.baseline_milli_yen, 52);
  assert.equal(row.step_price_milli_yen, 100);
  assert.equal(row.charged_milli_yen, 0, '請求は変えない');
  // 同じ結果が 2 回（続けて・同時に）届いても 1 行で、行は変わらない。
  await Promise.all([w.deliver(id(1), '違う文'), w.deliver(id(1), '違う文')]);
  assert.equal(priced(w).length, 1);
  assert.deepEqual(w.row(id(1)), row);
  assert.deepEqual(w.warnings, []);
});

void test('a job without the field makes no priced row, and the shadow does not write the field itself', async (t) => {
  const w = await world(t);
  await w.history(20);
  await w.start(id(2));
  w.mark(id(2), {}); // 欄を書く側がいても、結果が無い仕事にする
  await w.deliver(id(2));
  assert.equal(priced(w).filter((r) => r.accepted !== 1).length, 0);
  const { eveLearning, noahRemote } = w.job(id(2));
  assert.equal(eveLearning?.jev, undefined);
  assert.equal('jev' in noahRemote.cloud || 'eveStep' in noahRemote.cloud, false, '同じ欄を別の名前で作らない');
  assert.equal(w.row(id(2)).accepted, null, '「返った」だけの件を合格と数えない');
});

void test('a rejected job is kept as rejected, and below 20 accepted jobs there is still no price', async (t) => {
  const w = await world(t);
  await w.history(19);
  await w.start(id(3));
  w.mark(id(3), jev(false));
  await w.deliver(id(3));
  assert.deepEqual([w.row(id(3)).accepted, w.row(id(3)).reason, w.row(id(3)).step_price_milli_yen], [0, 'too-few-samples', null]);
});

void test('a verdict written after the row: calling the hook again fills it in once, even at the same moment, and never overwrites a verdict', async (t) => {
  const w = await world(t);
  await w.history(20);
  await w.start(id(4));
  w.mark(id(4), {}); // 欄を書く側がいても、結果が無い仕事にする
  await w.deliver(id(4));
  const before = w.row(id(4));
  assert.equal(before.accepted, null);
  await w.shadow(id(4));
  assert.deepEqual(w.row(id(4)), before, '結果がまだ無い間は、何も変えない');
  w.mark(id(4), jev(true));
  w.f.advance(1000);
  await Promise.all([w.shadow(id(4)), w.shadow(id(4))]);
  const after = w.row(id(4));
  assert.deepEqual([after.accepted, after.reason, after.step_price_milli_yen, after.created_at], [1, null, 100, before.created_at]);
  assert.equal(w.rows().filter((r) => r.work_id === id(4)).length, 1);
  w.mark(id(4), jev(false));
  await w.shadow(id(4));
  assert.deepEqual(w.row(id(4)), after);
  assert.deepEqual(w.warnings, []);
});

void test('the step is the one marked when the job was asked for, not the design of today', async (t) => {
  const w = await world(t);
  await w.start(id(5));
  w.mark(id(5), jev(true));
  const saved = await w.store.get('owner-a', w.personalAgentId);
  await w.store.save('owner-a', saved, { ...saved.noahAutomation.value, workload: 'plan' });
  await w.deliver(id(5));
  assert.deepEqual([w.row(id(5)).step_ref, w.row(id(5)).accepted], ['extract', 1]);
});

void test('with the shadow setting closed the field is ignored and the shadow table stays empty', async (t) => {
  const w = await world(t, { open: false });
  await w.start(id(6));
  w.mark(id(6), jev(true));
  assert.equal((await w.deliver(id(6))).status, 200);
  assert.deepEqual(w.rows(), []);
});

void test('reading the field: only a boolean verdict together with the evaluation version counts', () => {
  assert.deepEqual(eveStepShadowMarks({ eveLearning: jev(true) }), { stepRef: 'extract', accepted: true });
  assert.deepEqual(eveStepShadowMarks({ eveLearning: jev(false) }), { stepRef: 'extract', accepted: false });
  const none = { stepRef: null, accepted: null };
  for (const eveLearning of [undefined, null, 'x', [], {}, { stepRef: 'summarize' }, { jev: true }, { jev: { accepted: true } }, { jev: { accepted: true, evaluationVersion: ' ' } }, { jev: { accepted: 'yes', evaluationVersion: 'jev/1' } }, { jev: { accepted: 1, evaluationVersion: 'jev/1' } }]) {
    assert.deepEqual(eveStepShadowMarks({ eveLearning }), none, JSON.stringify(eveLearning));
  }
  assert.deepEqual(eveStepShadowMarks(null), none);
});

void test('cut off after the job is saved: the same result sent again adds the missing row once, and nothing else changes', async (t) => {
  const w = await world(t);
  await w.start(id(11));
  w.mark(id(11), jev(true));
  await w.deliver(id(11));
  const job = w.job(id(11));
  // 仕事は保存できて、影の行を書く前に切れた形。
  w.f.sql.prepare('DELETE FROM eve_step_shadow WHERE work_id=?').run(id(11));
  assert.equal((await w.deliver(id(11), '違う文')).status, 200);
  assert.deepEqual([w.rows().length, w.row(id(11)).accepted], [1, 1]);
  assert.deepEqual(w.job(id(11)), job, '後から届いた文で、結果を書き換えない');
  // 行がある時の送り直しは、試行を読み直さない。
  const before = w.f.queries.length;
  await w.deliver(id(11));
  assert.equal(w.f.queries.slice(before).filter((query) => /INSERT INTO eve_step_shadow|UPDATE eve_step_shadow|eve_step_prices|FROM eve_step_shadow\s+WHERE step_ref/.test(query)).length, 0);
  assert.equal(w.rows().length, 1);
});

void test('cut off before the job is saved: no row is left behind, and the retry writes it once', async (t) => {
  const w = await world(t);
  await w.start(id(12));
  w.mark(id(12), jev(true));
  const prepare = w.f.db.prepare.bind(w.f.db);
  w.f.db.prepare = (query) => { if (query.startsWith('UPDATE work_jobs')) throw new Error('D1 cut'); return prepare(query); };
  assert.equal((await w.deliver(id(12))).status, 503);
  w.f.db.prepare = prepare;
  assert.deepEqual(w.rows(), []);
  assert.equal((await w.deliver(id(12))).status, 200);
  assert.deepEqual([w.rows().length, w.row(id(12)).accepted], [1, 1]);
});
