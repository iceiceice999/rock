// 学習の入口の印（lib/eve-learning-work.ts）を、今ある仕事の道筋が書く所（W-eve-own-llm-data-1）。
// 印の関数と読み方の試験は tests/eve-learning-store.test.mjs。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createNoahCloudApi, createNoahCloudResultApi } from '../lib/noah-cloud-api.ts';
import { createNoahWork, updateNoahWork, executionInputDigest } from '../lib/noah-execution.ts';
import { personalAgents } from '../lib/noah-personal-agents.ts';
import { NOAH_CLOUD_MODEL, NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT } from '../lib/noah-cloud-contract.ts';
import { EVE_LEARNING_JEV_VERSION, judgeLearningWork, readLearningMarks, stampLearningStep } from '../lib/eve-learning-work.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { fixture } from './fixtures/noah/intake.mjs';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const claim = 'c'.repeat(64);

void test('家の端末の実行: モデルを呼んで結果が返った時だけ、モデルの番号を書く', async () => {
  const agentId = 'research-ce4e58553bea6313acf7', prompt = 'READMEを短くまとめて';
  const binding = { agentId, recipe: 'aider', version: '0.86.2', image: `sha256:${'d'.repeat(64)}`, model: 'qwen3:4b', prompt,
    inputSha256: await executionInputDigest(agentId, prompt), claimSha256: createHash('sha256').update(claim).digest('hex') };
  const finish = async (value) => {
    const queued = await createNoahWork(id(1), binding), running = await updateNoahWork(queued, { action: 'start', claim });
    assert.equal(running.eveLearning, undefined);
    return updateNoahWork(running, { action: 'finish', claim, ...value });
  };
  const result = { text: '成果', files: [], exitCode: 0 };
  assert.deepEqual((await finish({ state: 'returned', result, calls: 1 })).eveLearning, { modelId: 'qwen3:4b' });
  assert.equal((await finish({ state: 'returned', result, calls: 0 })).eveLearning, undefined);
  assert.equal((await finish({ state: 'failed', error: '失敗', calls: 1 })).eveLearning, undefined);
});

/** 自分の Agent の設計を 1 つ保存し、クラウドで 1 回動かして、保存した仕事を返す。edit は、頼んだ後・結果が届く前に設計を直す時の合格条件。結果は 2 回届ける。 */
async function cloudWork(t, workload, { acceptance = '原文と一致', edit, end = {} } = {}) {
  const f = fixture(t), secret = 'test-only-' + 's'.repeat(40), origin = 'https://noah.test', project = NOAH_EVE_HERMES_PROJECT;
  const { version, sha256: distribution } = NOAH_CLOUD_PROFILES.hermes;
  // 本文に「分類」とあっても、workload が無ければ工程を書かない事も、ここで確かめる。
  const design = { name: '整理', summary: '返信案を分類する', input: '返信案', outcome: '分類した一覧', acceptance, ...(workload ? { workload } : {}), steps: [{ role: '読む', output: '一覧' }] };
  let receipt, remote;
  const deps = { db: f.db, now: f.time, receiptKey: secret, freeRuntime: true, authenticate: async () => 'owner-a', authorize: async () => {},
    directory: async () => [{ cloudProfile: 'hermes', card: { id: project, feedbackId: project, href: 'https://github.com/NousResearch/hermes-agent', name: 'Hermes', sources: [] }, families: [] }],
    runtime: async (input) => {
      if (input.action !== 'start') return Response.json({ connection: null });
      receipt = input.receipt;
      remote = { id: input.jobId, purpose: input.purpose, model: input.model, profile: 'hermes', version, distribution, mode: 'run', state: 'running', calls: 0 };
      return Response.json(remote);
    } };
  const store = personalAgents(f.db);
  await store.create('owner-a', store.record(id(80), design, design.name), 32);
  const started = await createNoahCloudApi(deps)(new Request(origin + '/api/noah/cloud-agents', { method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor('owner-a') },
    body: JSON.stringify({ projectId: project, action: 'start', connectionId: id(6), jobId: id(1), personalAgentId: id(80), prompt: '今日の返信案' }) }));
  assert.equal(started.status, 202);
  if (edit) {
    const { payload } = f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(id(80)), changed = payload.replaceAll(acceptance, edit);
    assert.notEqual(changed, payload);
    f.sql.prepare('UPDATE work_jobs SET payload=? WHERE id=?').run(changed, id(80));
  }
  const deliver = () => createNoahCloudResultApi(deps)(new Request(origin + '/api/noah/cloud-agents/result', { method: 'POST', headers: { Authorization: `Bearer ${secret}` },
    body: JSON.stringify({ ticket: receipt, job: { ...remote, state: 'returned', calls: 1, result: { text: '成果の一覧', calls: 1, files: [], operationCount: 0, exitCode: 0 }, ...end } }) }));
  const saved = () => f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(id(1)).payload;
  assert.equal((await deliver()).status, 200);
  const first = saved();
  assert.equal((await deliver()).status, 200);
  assert.equal(saved(), first, '同じ結果が 2 回届いても、記録は変わらない');
  return JSON.parse(first);
}
const cloudMarks = async (t, workload, options) => (await cloudWork(t, workload, options)).eveLearning;

void test('自分の Agent のクラウドの実行: 工程は設計の workload をそのまま写し、文から推し量らない。読めない合格条件は未検収のまま', async (t) => {
  const acceptance = '原文と一致', modelId = NOAH_CLOUD_MODEL;
  for (const stepRef of ['extract', 'classify', 'synthesize', 'plan']) assert.deepEqual(await cloudMarks(t, stepRef), { stepRef, acceptance, modelId });
  assert.deepEqual(await cloudMarks(t, undefined), { acceptance, modelId });
});

void test('Jev の検収: 終わった時に、頼んだ時の合格条件で判定と評価の版を書く。欄は 1 組だけ', async (t) => {
  const pass = { acceptance: '「成果」を含む' }, miss = { acceptance: '「合計」を含む' };
  const work = await cloudWork(t, 'extract', pass);
  assert.deepEqual(work.eveLearning, { stepRef: 'extract', acceptance: pass.acceptance, modelId: NOAH_CLOUD_MODEL, jev: { accepted: true, evaluationVersion: EVE_LEARNING_JEV_VERSION } });
  // 検収の結果の欄は、仕事の記録の全体で 1 組だけ。
  const fields = [];
  JSON.stringify(work, (key, value) => { if (/^(?:jev|verdict|judge|accepted\w*|evaluationVersion)$/i.test(key)) fields.push(key); return value; });
  assert.equal(fields.length, 3);
  assert.deepEqual(new Set(fields), new Set(['jev', 'accepted', 'evaluationVersion']));
  assert.equal((await cloudMarks(t, 'extract', miss)).jev.accepted, false);
  // 頼んだ後に設計を直しても、頼んだ時の条件で判定する。
  assert.equal((await cloudMarks(t, 'extract', { ...pass, edit: '「合計」を含む' })).jev.accepted, true);
  // 失敗した仕事は、何も届いていないので不合格。止めた仕事は、できたかを見ていないので未検収。
  assert.equal((await cloudMarks(t, 'extract', { ...pass, end: { state: 'failed', result: undefined, error: '失敗' } })).jev.accepted, false);
  assert.equal((await cloudMarks(t, 'extract', { ...pass, end: { state: 'cancelled', result: undefined } })).jev, undefined);
});

void test('Jev の検収: 写しの無い仕事・片方だけの印は、未検収として読む', () => {
  const job = { id: id(1) }, returned = { state: 'returned', text: '成果' };
  assert.equal(judgeLearningWork(job, returned), job);
  const asked = stampLearningStep(job, { acceptance: '「成果」を含む' });
  assert.equal(judgeLearningWork(asked, { state: 'unknown' }), asked);
  assert.equal(readLearningMarks(judgeLearningWork(asked, returned)).jev.accepted, true);
  assert.deepEqual(readLearningMarks({ eveLearning: { jev: { accepted: true } } }), {});
  assert.deepEqual(readLearningMarks({ eveLearning: { jev: { evaluationVersion: 'jev/1' } } }), {});
});
