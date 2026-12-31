// 検収が終わった仕事を、定期の合図から判定へ渡す（W-eve-own-llm-data-3）。
// 表はメモリの SQLite に作る。仕事・氏名・電話番号は、全部作り物。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { createEveLearningRun, eveLearningScanStart, EVE_LEARNING_SCAN_LIMIT, EVE_LEARNING_TICK_LIMIT, EVE_LEARNING_TICK_MS } from '../lib/eve-learning-run.ts';
import { createEveLearningStore } from '../lib/eve-learning-store.ts';
import { EVE_LEARNING_NOTICE_VERSION } from '../lib/eve-learning-contract.ts';
import { inspectLearningText } from '../lib/eve-learning-inspect.ts';
import { learningTextFromWork } from '../lib/eve-learning-record.ts';
import { stampLearningStep, stampLearningModel, stampLearningJevVerdict, startLearningCounts } from '../lib/eve-learning-work.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';

let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { DatabaseSync = null; }
const skip = DatabaseSync ? false : 'node:sqlite が使えない';
const MIGRATION = readFileSync(new URL('../drizzle/0074_eve_learning_gate.sql', import.meta.url), 'utf8');
const NOW = Date.UTC(2026, 11, 25, 3), DAY = 86_400_000, MINUTE = 60_000;
const EXAMS = new Map([['extract', new Set(['f'.repeat(64)])]]);
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

function fixture(t, { migrate = true, examHashes = EXAMS, ...extra } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY NOT NULL,user_id TEXT NOT NULL,payload TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL)');
  if (migrate) for (const part of MIGRATION.split('--> statement-breakpoint')) if (part.trim()) sql.exec(part);
  const db = { prepare(query) {
    const statement = { args: [], bind(...args) { return { ...statement, args }; },
      async first() { return sql.prepare(query).get(...this.args) ?? null; },
      async all() { return { results: sql.prepare(query).all(...this.args) }; },
      async run() { return { meta: { changes: Number(sql.prepare(query).run(...this.args).changes) } }; } };
    return statement;
  } };
  let clock = NOW;
  const now = () => clock;
  const store = createEveLearningStore({ db, now });
  return {
    sql, db, now, store, run: createEveLearningRun({ db, now, store, examHashes, ...extra }),
    pass: (ms = MINUTE) => { clock += ms; },
    add: (job, owner = 'me', payload = JSON.stringify(job)) => { sql.prepare('INSERT INTO work_jobs VALUES(?,?,?,0,?)').run(job.id, owner, payload, new Date(clock).toISOString()); return job; },
    consent: async (owner = 'me') => store.mutate(await ownerScopeFor(owner), { action: 'consent', id: randomUUID(), noticeVersion: EVE_LEARNING_NOTICE_VERSION, stepRefs: ['extract'], days: 90, thirdPartyFree: true }),
    rows: () => sql.prepare('SELECT * FROM eve_learning_decisions ORDER BY work_id').all(),
  };
}
/** 全部の印がある、作り物の仕事。without に書いた印だけを書かない。 */
function markedJob({ without = [], prompt = '日付を取り出して', text = '12 月 25 日', stepRef = 'extract', ...extra } = {}) {
  let job = { id: randomUUID(), status: 'completed', templateId: 'noah-agent-local', steps: [],
    noahExecution: { state: 'returned', completedAt: NOW + 1000, prompt, verification: 'host_observed_unverified', result: { text, files: [], exitCode: 0 } }, ...extra };
  job = stampLearningStep(job, { stepRef, shelf: 'earn', ...(without.includes('kind') ? {} : { kind: 'meeting-note' }) });
  job = stampLearningModel(job, 'qwen3:4b');
  if (!without.includes('jev')) job = stampLearningJevVerdict(job, { accepted: true, evaluationVersion: 'jev/1' });
  return without.includes('counts') ? job : startLearningCounts(job);
}

void test('条件を全部満たす仕事 1 件が eligible=1 の 1 行になり、返り値は数だけ', { skip }, async (t) => {
  const f = fixture(t); await f.consent(); f.pass();
  const job = f.add(markedJob());
  const result = await f.run.tick();
  assert.deepEqual(result, { state: 'done', read: 1, records: 1, unreadable: 0, failed: 0, timedOut: false,
    decisions: { saved: 1, kept: 0, unreadable: 0, noExamSet: 0, unreadableConsents: 0 } });
  const [row, ...rest] = f.rows();
  assert.equal(rest.length, 0);
  assert.equal(row.work_id, job.id);
  assert.equal(row.eligible, 1);
  assert.equal(row.reasons_json, '[]');
  assert.equal(row.owner_scope, await ownerScopeFor('me'));
  assert.equal(row.text_sha256, sha256(learningTextFromWork(job))); // 消す物が無い文は、そのままの hash
  assert.equal(row.object_key, null);
});

void test('同意の無い人の仕事は eligible=0 で no-consent。他人の同意は使わない', { skip }, async (t) => {
  const f = fixture(t); await f.consent('other'); f.pass(); f.add(markedJob());
  await f.run.tick();
  assert.deepEqual(f.rows().map(row => [row.eligible, row.reasons_json, row.consent_id]), [[0, '["no-consent"]', null]]);
});

void test('印の欠けた仕事・review の仕事・Jev の印の無い仕事は、行ができない', { skip }, async (t) => {
  const f = fixture(t); await f.consent(); f.pass();
  f.add(markedJob({ without: ['kind'] })); f.add(markedJob({ without: ['counts'] }));
  f.add(markedJob({ status: 'review' })); f.add(markedJob({ without: ['jev'] }));
  f.add({ id: randomUUID(), status: 'completed', steps: [] });
  const result = await f.run.tick();
  assert.deepEqual([result.read, result.records, result.unreadable, result.failed], [2, 0, 2, 0]); // review と Jev の印の無い物は、読みもしない
  assert.equal(f.rows().length, 0);
});

void test('氏名と電話のある仕事は、消した後の文で判定し、表にも返り値にも元の値が無い', { skip }, async (t) => {
  const f = fixture(t); await f.consent(); f.pass();
  const job = f.add(markedJob({ prompt: '山田太郎様の連絡先 090-0000-0000 を整理して', text: '山田太郎様、電話 090-0000-0000' }));
  const before = learningTextFromWork(job), after = await inspectLearningText(before);
  assert.equal(after.spiderComplete, true);
  assert.notEqual(after.text, before);
  const result = await f.run.tick();
  const [row] = f.rows();
  assert.equal(row.eligible, 1);
  assert.equal(row.text_sha256, sha256(after.text));
  assert.notEqual(row.text_sha256, sha256(before));
  const written = JSON.stringify([result, ...['decisions', 'consents', 'batches'].map(name => f.sql.prepare(`SELECT * FROM eve_learning_${name}`).all())]);
  for (const value of ['山田', '太郎', '090-0000-0000', '整理', '【依頼】']) assert.equal(written.includes(value), false, value);
  assert.equal(JSON.stringify(result).includes(job.id), false);
});

void test('検査が最後まで終わらない仕事は、保存しない', { skip }, async (t) => {
  const f = fixture(t, { inspect: async () => ({ spiderFindings: 0, spiderComplete: false, textSha256: null }) });
  await f.consent(); f.pass(); f.add(markedJob());
  assert.equal((await f.run.tick()).unreadable, 1);
  assert.equal(f.rows().length, 0);
});

void test('評価用の問いの集まりが無い工程は、保存しない', { skip }, async (t) => {
  const f = fixture(t); await f.consent(); f.pass(); f.add(markedJob({ stepRef: 'classify' }));
  assert.equal((await f.run.tick()).decisions.noExamSet, 1);
  assert.equal(f.rows().length, 0);
});

void test('問いの集まりが 1 つも無い時は、DB に 1 回も問い合わせず、その理由を返す', { skip }, async (t) => {
  const f = fixture(t); await f.consent(); f.pass(); f.add(markedJob());
  let queries = 0, inspections = 0;
  const db = { prepare(query) { queries++; return f.db.prepare(query); } };
  const inspect = async (text) => { inspections++; return inspectLearningText(text); };
  const run = (examHashes) => createEveLearningRun({ db, now: f.now, store: createEveLearningStore({ db, now: f.now }), examHashes, inspect }).tick();
  assert.deepEqual(await run(new Map()), { state: 'no-exam-sets' });
  assert.deepEqual([queries, inspections, f.rows().length], [0, 0, 0]);
  // 同じ台で集まりがあれば、問い合わせて判定する（数える台が効いている事の確かめ）。
  assert.equal((await run(EXAMS)).decisions.saved, 1);
  assert.ok(queries > 0);
  assert.equal(inspections, 1);
});

void test('欄の欠けた仕事・問いの集まりが無い工程の仕事では、検査を呼ばない', { skip }, async (t) => {
  let inspections = 0;
  const f = fixture(t, { inspect: async (text) => { inspections++; return inspectLearningText(text); } });
  await f.consent(); f.pass();
  f.add(markedJob({ without: ['kind'] })); f.add(markedJob({ without: ['counts'] })); f.add(markedJob({ stepRef: 'classify' }));
  const skipped = await f.run.tick();
  assert.deepEqual([skipped.read, skipped.records, skipped.unreadable, skipped.decisions.noExamSet, skipped.failed], [3, 0, 2, 1, 0]);
  assert.equal(inspections, 0);
  f.add(markedJob()); f.pass();
  assert.equal((await f.run.tick()).decisions.saved, 1);
  assert.equal(inspections, 1); // 欄がそろった 1 件だけ
});

void test('上限: 150 件あっても 1 回に 100 件まで。続けて送ると、全部が判定される', { skip }, async (t) => {
  const f = fixture(t); await f.consent(); f.pass();
  for (let i = 0; i < 150; i++) f.add(markedJob());
  assert.equal(EVE_LEARNING_TICK_LIMIT, 100);
  assert.equal((await f.run.tick()).read, 100);
  assert.equal(f.rows().length, 100);
  f.pass();
  assert.equal((await f.run.tick()).read, 50);
  assert.equal(f.rows().length, 150);
  f.pass();
  assert.equal((await f.run.tick()).read, 0);
});

void test('詰まらない: 読めない仕事が 300 件あっても、読める仕事が、何回かの合図のうちに全部判定される', { skip }, async (t) => {
  const f = fixture(t); await f.consent(); f.pass();
  for (let i = 0; i < 300; i++) f.add(markedJob({ without: ['kind'] }));
  const good = Array.from({ length: 20 }, () => f.add(markedJob()).id).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  let ticks = 0;
  for (; ticks < 60 && f.rows().length < good.length; ticks++) { assert.ok((await f.run.tick()).read <= 100); f.pass(); }
  assert.deepEqual(f.rows().map(row => row.work_id), good);
});

void test('見る行の数にも上限があり、関係の無い仕事が多くても、位置をずらして届く', { skip }, async (t) => {
  const f = fixture(t); await f.consent(); f.pass();
  f.sql.exec('BEGIN');
  for (let i = 0; i < EVE_LEARNING_SCAN_LIMIT * 3; i++) f.add({ id: randomUUID() }, 'other', '{"status":"completed"}');
  f.sql.exec('COMMIT');
  // 始める位置のすぐ前に置く。1 回目では、先頭へ戻っても届かない。
  const before = (BigInt(`0x${eveLearningScanStart(f.now())}`) - 1n).toString(16).padStart(8, '0');
  f.add({ ...markedJob(), id: before + randomUUID().slice(8) });
  assert.equal((await f.run.tick()).read, 0);
  let ticks = 1;
  for (; ticks < 60 && !f.rows().length; ticks++) { f.pass(); await f.run.tick(); }
  assert.equal(f.rows().length, 1);
});

void test('始める位置: 続けた 20 回の合図で、番号の全体に散る', () => {
  const starts = Array.from({ length: 20 }, (_, i) => Number.parseInt(eveLearningScanStart(NOW + i * MINUTE), 16) / 2 ** 32).sort((a, b) => a - b);
  const gaps = starts.map((value, i) => (i ? value - starts[i - 1] : value + 1 - starts.at(-1)));
  assert.ok(Math.max(...gaps) < 0.15, String(Math.max(...gaps)));
  assert.match(eveLearningScanStart(0), /^[0-9a-f]{8}$/);
});

void test('2 回流しても、同時に 2 つ流しても、同じ仕事の行は 1 つ', { skip }, async (t) => {
  const f = fixture(t); await f.consent(); f.pass(); f.add(markedJob());
  const both = await Promise.all([f.run.tick(), f.run.tick()]);
  assert.equal(both[0].read + both[1].read, 2); // どちらも候補として読んだ
  assert.equal(both[0].decisions.saved + both[1].decisions.saved, 1);
  assert.equal(both[0].decisions.kept + both[1].decisions.kept, 1);
  const [row] = f.rows();
  f.pass(); assert.equal((await f.run.tick()).read, 0);
  assert.deepEqual(f.rows(), [row]);
});

void test('1 件の payload が壊れていても・検査が例外を投げても、ほかの仕事は判定される', { skip }, async (t) => {
  const f = fixture(t, { inspect: async (text) => { if (text.includes('こわれる')) throw Error('inspect'); return inspectLearningText(text); } });
  await f.consent(); f.pass();
  const broken = markedJob();
  f.add(broken, 'me', JSON.stringify(broken).slice(0, -1));
  f.add(markedJob({ prompt: 'こわれる' }));
  const good = f.add(markedJob());
  assert.equal((await f.run.tick()).failed, 1);
  assert.deepEqual(f.rows().map(row => row.work_id), [good.id]);
});

void test('時間の上限を過ぎたら、残りは次の合図へ回す', { skip }, async (t) => {
  const f = fixture(t, { inspect: async (text) => { f.pass(EVE_LEARNING_TICK_MS / 5); return inspectLearningText(text); } });
  await f.consent(); f.pass();
  for (let i = 0; i < 12; i++) f.add(markedJob());
  const first = await f.run.tick();
  assert.equal(first.timedOut, true);
  assert.equal(first.decisions.saved, 5); // 読み終えた分は保存する
  for (let i = 0; i < 2; i++) { f.pass(); await f.run.tick(); }
  assert.equal(f.rows().length, 12);
});

void test('学習の表が無い DB では、落ちずに準備中を返す', { skip }, async (t) => {
  const f = fixture(t, { migrate: false }); f.add(markedJob());
  assert.deepEqual(await f.run.tick(), { state: 'preparing' });
});

void test('設定: 閉じている時は D1 を開きもしない。開いた時だけ動き、問いの集まりが無い今は、仕事を読まずに返す（保存は 0 件）', { skip }, async (t) => {
  const f = fixture(t); await f.consent(); f.pass(-DAY); f.add(markedJob());
  const state = globalThis.__eveLearningRunTest = { env: {}, opened: 0, db: null };
  t.after(() => { delete globalThis.__eveLearningRunTest; });
  const stub = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
  const hooks = registerHooks({ resolve(specifier, context, next) {
    if (specifier === 'cloudflare:workers') return stub('export const env = globalThis.__eveLearningRunTest.env;');
    if (specifier === './fund-store') return stub('export const requestUser = async () => { throw Error("auth"); }; export const database = () => { const s = globalThis.__eveLearningRunTest; s.opened++; return s.db; };');
    return next(specifier, context);
  } });
  t.after(() => hooks.deregister());
  const { eveLearningService } = await import('../lib/eve-learning-server.ts');
  state.db = { prepare() { throw Error('閉じている時に D1 に触った'); } };
  for (const value of [undefined, '', 'false', 'TRUE', '1']) {
    state.env.EVE_LEARNING_GATE = value;
    assert.deepEqual(await eveLearningService().tick(), { disabled: true });
  }
  assert.equal(state.opened, 0);
  state.env.EVE_LEARNING_GATE = 'true'; state.db = f.db;
  const { judged } = await eveLearningService().tick();
  assert.equal(state.opened, 1);
  assert.deepEqual(judged, { state: 'no-exam-sets' });
  assert.equal(f.rows().length, 0);
});

void test('合図の口: 寄港日の知らせの後で呼び、失敗しても返事の形は変わらない', () => {
  const route = readFileSync(new URL('../app/api/noah/automation/tick/route.ts', import.meta.url), 'utf8');
  const line = 'await Promise.resolve().then(async () => { await eveLearningService().tick(); }).catch(() => null);';
  assert.equal(route.split(line).length, 2);
  assert.ok(route.indexOf(line) > route.indexOf('noahPortDayNotices().tick()'));
  assert.ok(route.indexOf(line) < route.indexOf('return Response.json(\n    { schedules'));
  assert.match(route, /\{ schedules, notifications, sns, xLikes, standing \}/);
});

void test('行と本文の仕事番号が違う時は検査にも判定にも渡さない', { skip }, async t => {
  let inspected = 0;
  const f = fixture(t, { inspect: async text => { inspected++; return inspectLearningText(text); } });
  await f.consent(); f.pass();
  const job = markedJob();
  f.add(job, 'me', JSON.stringify({ ...job, id: randomUUID() }));
  const result = await f.run.tick();
  assert.deepEqual([result.read, result.unreadable, result.records, inspected], [1, 1, 0, 0]);
  assert.deepEqual(f.rows(), []);
});

void test('クラウド単独・端末と混在・モデル不明は本文検査の前で止め、理由の件数だけを返す', { skip }, async t => {
  let inspected = 0;
  const f = fixture(t, { inspect: async text => { inspected++; return inspectLearningText(text); } });
  await f.consent(); f.pass();
  const noahRemote = { state: 'returned', result: { text: 'クラウドの架空の本文' } };
  const mixed = f.add(markedJob({ noahRemote }));
  f.add(markedJob({ noahRemote, noahExecution: undefined }));
  const missingModel = markedJob();
  f.add({ ...missingModel, eveLearning: { ...missingModel.eveLearning, modelId: 'unregistered-test-model' } });
  f.add(markedJob({ without: ['kind'] }));
  f.add(markedJob({ text: '  ' }));
  const good = f.add(markedJob());
  const result = await f.run.tick();
  assert.equal(learningTextFromWork(mixed), null);
  assert.equal(inspected, 1);
  assert.equal(result.unreadable, 5);
  assert.deepEqual(result.unreadableReasons, { cloudOnly: 1, mixedExecutions: 1, modelUnknown: 1, missingFields: 1, missingText: 1 });
  assert.deepEqual(f.rows().map(row => row.work_id), [good.id]);
  for (const secret of [mixed.id, good.id, noahRemote.result.text, 'unregistered-test-model']) assert.ok(!JSON.stringify(result).includes(secret));
});
