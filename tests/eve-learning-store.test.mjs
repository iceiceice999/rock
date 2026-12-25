// 学習の入口の第 2 段（task 248）: 移行・同意の保存と取り消し・判定の保存・API・設定。
// 表はメモリの SQLite に、移行 drizzle/0074_eve_learning_gate.sql をそのまま流して作る。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createEveLearningStore } from '../lib/eve-learning-store.ts';
import { createEveLearningApi } from '../lib/eve-learning-api.ts';
import { parseEveLearningFlags } from '../lib/eve-learning-flags.ts';
import { learningRecordFromWork, EVE_LEARNING_FIELD_SOURCES } from '../lib/eve-learning-record.ts';
import { learningTextFromWork, EVE_LEARNING_TEXT_REQUEST, EVE_LEARNING_TEXT_RESULT } from '../lib/eve-learning-record.ts';
import {
  stampLearningStep, stampLearningModel, stampLearningJevVerdict, startLearningCounts, countLearningFix, countLearningReRequest, EVE_LEARNING_OPERATION_LIMIT,
} from '../lib/eve-learning-work.ts';
import {
  EVE_LEARNING_NOTICE, EVE_LEARNING_NOTICE_VERSION, EVE_LEARNING_STEPS, EVE_LEARNING_PERIODS, EVE_LEARNING_REASON_LABELS,
  EVE_LEARNING_THIRD_PARTY_LABEL, EVE_LEARNING_AGREE_LABEL,
} from '../lib/eve-learning-contract.ts';
import { EVE_LEARNING_GATE_VERSION } from '../lib/eve-learning-gate.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';

let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { DatabaseSync = null; }
const skip = DatabaseSync ? false : 'node:sqlite が使えない';
const MIGRATION = readFileSync(new URL('../drizzle/0074_eve_learning_gate.sql', import.meta.url), 'utf8');
const MAIN_MIGRATION = readFileSync(new URL('../drizzle-main/0074_eve_learning_gate.sql', import.meta.url), 'utf8');
const CONTRACT = readFileSync(new URL('../docs/contracts/eve-learning-v1.sql', import.meta.url), 'utf8');
const NOW = Date.UTC(2026, 11, 11, 3);
const DAY = 86_400_000;
const hex = (c) => c.repeat(64);

/** D1 の形（prepare → bind → first/all/run）で、メモリの SQLite を読む。投げた文は queries に残す。 */
function fixture(t, { migrate = true } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT,payload TEXT,revision INTEGER,updated_at TEXT)');
  if (migrate) for (const part of MIGRATION.split('--> statement-breakpoint')) if (part.trim()) sql.exec(part);
  const queries = [];
  const db = { prepare(query) {
    const statement = { args: [], bind(...args) { return { ...statement, args }; },
      async first() { queries.push(query); return sql.prepare(query).get(...this.args) ?? null; },
      async all() { queries.push(query); return { results: sql.prepare(query).all(...this.args) }; },
      async run() { queries.push(query); return { meta: { changes: Number(sql.prepare(query).run(...this.args).changes) } }; } };
    return statement;
  } };
  let clock = NOW;
  return { sql, db, queries, store: createEveLearningStore({ db, now: () => clock }), tick: (ms) => { clock += ms; }, now: () => clock };
}
const consentInput = (extra = {}) => ({ action: 'consent', id: randomUUID(), noticeVersion: EVE_LEARNING_NOTICE_VERSION, stepRefs: ['extract'], days: 90, thirdPartyFree: true, ...extra });
const record = (ownerScope, extra = {}) => ({
  workId: randomUUID(), ownerScope, stepRef: 'extract', shelf: 'earn', kind: 'meeting-note', acceptedByJev: true, evaluationVersion: 'jev/1',
  fixCount: 0, reRequestCount: 0, spiderFindings: 0, spiderComplete: true, modelUnfiltered: false, textSha256: hex('a'), completedAt: NOW + DAY, ...extra,
});

// ---------------------------------------------------------------------------
// 移行
// ---------------------------------------------------------------------------

void test('移行 0072: drizzle と drizzle-main が同じで、下書きと同じ定義になり、2 回流しても変わらない', { skip }, (t) => {
  assert.equal(MIGRATION, MAIN_MIGRATION);
  const apply = (db, text) => { for (const part of text.split('--> statement-breakpoint')) if (part.trim()) db.exec(part); };
  const schema = (db) => db.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all();
  const a = new DatabaseSync(':memory:'), b = new DatabaseSync(':memory:'); t.after(() => { a.close(); b.close(); });
  apply(a, MIGRATION); const once = schema(a); apply(a, MIGRATION);
  assert.deepEqual(schema(a), once);
  apply(b, CONTRACT);
  assert.deepEqual(schema(b), once);
  assert.deepEqual(once.map(row => row.name), ['eve_learning_batches', 'eve_learning_consents', 'eve_learning_consents_owner', 'eve_learning_decisions']);
  // 本文を置く列が無い（hash と置き場の鍵だけ）。
  const columns = a.prepare("SELECT name FROM pragma_table_info('eve_learning_decisions')").all().map(row => row.name);
  assert.deepEqual(columns, ['work_id', 'step_ref', 'owner_scope', 'gate_version', 'eligible', 'reasons_json', 'consent_id', 'text_sha256', 'object_key', 'decided_at', 'removed_at']);
});

// ---------------------------------------------------------------------------
// 設定
// ---------------------------------------------------------------------------

void test('設定: EVE_LEARNING_GATE は既定で閉。"true" の時だけ開。形の違う値は閉にして warnings に書く', () => {
  assert.deepEqual(parseEveLearningFlags({}), { gate: false, warnings: [] });
  assert.deepEqual(parseEveLearningFlags({ EVE_LEARNING_GATE: '' }), { gate: false, warnings: [] });
  assert.deepEqual(parseEveLearningFlags({ EVE_LEARNING_GATE: 'false' }), { gate: false, warnings: [] });
  assert.equal(parseEveLearningFlags({ EVE_LEARNING_GATE: 'true' }).gate, true);
  for (const value of ['TRUE', '1', 'yes', ' true']) {
    const flags = parseEveLearningFlags({ EVE_LEARNING_GATE: value });
    assert.equal(flags.gate, false, value);
    assert.equal(flags.warnings.length, 1, value);
  }
});

void test('設定が閉: API は本人の確認も表の読み書きもせず 404（GET・POST・知らない操作の全部）', async () => {
  let touched = 0;
  const api = createEveLearningApi({ gate: false, db: () => { touched++; throw Error('db must not be opened'); }, authenticate: async () => { touched++; throw Error('auth must not run'); } });
  for (const init of [{}, { method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json' }, body: JSON.stringify(consentInput()) }, { method: 'DELETE' }]) {
    const response = await api(new Request('https://noah.test/api/noah/learning', init));
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error, '見つかりません。');
  }
  assert.equal(touched, 0);
});

// ---------------------------------------------------------------------------
// 同意の保存と取り消し
// ---------------------------------------------------------------------------

void test('同意: 本人の範囲で保存し、同じ操作の再送では 2 重に作らない。中身を変えた再送は 409', { skip }, async (t) => {
  const f = fixture(t), me = await ownerScopeFor('me');
  const input = consentInput({ stepRefs: ['reformat', 'extract'] });
  const first = await f.store.mutate(me, input);
  assert.equal(first.state, 'active');
  assert.deepEqual(first.stepRefs, ['extract', 'reformat']); // 並びは工程の一覧の順にそろえる
  assert.equal(first.endsAt - first.startsAt, 90 * DAY);
  assert.equal(first.thirdPartyFree, true);
  assert.equal(first.noticeVersion, EVE_LEARNING_NOTICE_VERSION);
  f.tick(1000);
  const again = await f.store.mutate(me, { ...input, stepRefs: ['extract', 'reformat'] });
  assert.deepEqual(again, first);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM eve_learning_consents').get().n, 1);
  for (const changed of [{ stepRefs: ['extract'] }, { days: 180 }]) {
    await assert.rejects(f.store.mutate(me, { ...input, ...changed }), { status: 409 });
  }
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM eve_learning_consents').get().n, 1);
  const row = f.sql.prepare('SELECT * FROM eve_learning_consents').get();
  assert.equal(row.purpose, 'specialist-training');
  assert.equal(row.owner_scope, me);
});

void test('同意: 確かめる欄（thirdPartyFree）・工程・期間・注意の版が揃わない時は保存しない', { skip }, async (t) => {
  const f = fixture(t), me = await ownerScopeFor('me');
  const cases = [
    [{ thirdPartyFree: false }, 400], [{ thirdPartyFree: 'true' }, 400], [{ stepRefs: [] }, 400], [{ stepRefs: ['translate'] }, 400],
    [{ stepRefs: ['extract', 'extract'] }, 400], [{ days: 30 }, 400], [{ days: '90' }, 400], [{ noticeVersion: 'eve-learning-notice/0' }, 409],
    [{ id: 'not-a-uuid' }, 400], [{ purpose: 'noah-quality-v1' }, 400],
  ];
  for (const [extra, status] of cases) await assert.rejects(f.store.mutate(me, consentInput(extra)), { status }, JSON.stringify(extra));
  const { thirdPartyFree: _omit, ...missing } = consentInput();
  await assert.rejects(f.store.mutate(me, missing), { status: 400 });
  await assert.rejects(f.store.mutate(me, { action: 'share' }), { status: 400 });
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM eve_learning_consents').get().n, 0);
});

void test('同意: 他人の同意は読めず・変えられない（同じ番号の送り直しも、取り消しも）', { skip }, async (t) => {
  const f = fixture(t), me = await ownerScopeFor('me'), other = await ownerScopeFor('other');
  const theirs = await f.store.mutate(other, consentInput());
  assert.deepEqual(await f.store.consents(me), []);
  await assert.rejects(f.store.mutate(me, consentInput({ id: theirs.id })), { status: 409 });
  await assert.rejects(f.store.mutate(me, { action: 'revoke', id: theirs.id }), { status: 404 });
  const row = f.sql.prepare('SELECT * FROM eve_learning_consents WHERE id=?').get(theirs.id);
  assert.equal(row.owner_scope, other);
  assert.equal(row.revoked_at, null);
  assert.equal((await f.store.consents(other)).length, 1);
});

void test('取り消し: 本人の同意に時刻を入れ、2 回目は同じ行を返す。取り消した同意は判定で consent-revoked になる', { skip }, async (t) => {
  const f = fixture(t), me = await ownerScopeFor('me');
  const consent = await f.store.mutate(me, consentInput());
  f.tick(DAY);
  const revoked = await f.store.mutate(me, { action: 'revoke', id: consent.id });
  assert.equal(revoked.state, 'revoked');
  assert.equal(revoked.revokedAt, NOW + DAY);
  f.tick(DAY);
  assert.deepEqual(await f.store.mutate(me, { action: 'revoke', id: consent.id }), { ...revoked });
  await assert.rejects(f.store.mutate(me, { action: 'revoke', id: consent.id, extra: 1 }), { status: 400 });
  const result = await f.store.saveDecisions([record(me)], new Map([['extract', new Set()]]));
  assert.equal(result.saved, 1);
  const row = f.sql.prepare('SELECT * FROM eve_learning_decisions').get();
  assert.equal(row.eligible, 0);
  assert.deepEqual(JSON.parse(row.reasons_json), ['consent-revoked']);
});

void test('成果データの提供の表と同意は読まない・書かない（別の同意）', { skip }, async (t) => {
  const f = fixture(t), me = await ownerScopeFor('me');
  f.sql.exec(readFileSync(new URL('../drizzle/0045_noah_result_data.sql', import.meta.url), 'utf8'));
  await f.store.mutate(me, consentInput());
  await f.store.consents(me); await f.store.records(me);
  await f.store.saveDecisions([record(me)], new Map([['extract', new Set()]]));
  assert.equal(f.queries.some(query => /noah_result_contributions|noah-quality-v1/.test(query)), false);
});

// ---------------------------------------------------------------------------
// 判定の保存
// ---------------------------------------------------------------------------

void test('判定の保存: 通った記録は consent_id つきで 1 行。落ちた記録は理由を全部、関数の順で残す。本文は入れない', { skip }, async (t) => {
  const f = fixture(t), me = await ownerScopeFor('me');
  const consent = await f.store.mutate(me, consentInput({ stepRefs: ['extract', 'classify'] }));
  const good = record(me, { completedAt: NOW + 2 * DAY, textSha256: hex('b') });
  const bad = record(me, { completedAt: NOW + 2 * DAY, stepRef: 'classify', acceptedByJev: false, fixCount: 2, kind: 'health-note', spiderComplete: false, textSha256: hex('c') });
  const examOverlap = record(me, { completedAt: NOW + 2 * DAY, textSha256: hex('d') });
  const exams = new Map([['extract', new Set([hex('d')])], ['classify', new Set()]]);
  f.tick(3 * DAY);
  const result = await f.store.saveDecisions([good, bad, examOverlap, { ...good, extra: true }, { ...good, stepRef: 'reformat' }], exams);
  assert.deepEqual(result, { saved: 3, kept: 0, unreadable: 1, noExamSet: 1, unreadableConsents: 0 });
  const rows = f.sql.prepare('SELECT * FROM eve_learning_decisions ORDER BY text_sha256').all();
  assert.deepEqual(rows.map(row => [row.text_sha256[0], row.eligible, row.consent_id, JSON.parse(row.reasons_json), row.object_key, row.gate_version, row.owner_scope]), [
    ['b', 1, consent.id, [], null, EVE_LEARNING_GATE_VERSION, me],
    ['c', 0, null, ['not-accepted', 'too-many-fixes', 'excluded-kind', 'spider-incomplete'], null, EVE_LEARNING_GATE_VERSION, me],
    ['d', 0, null, ['exam-overlap'], null, EVE_LEARNING_GATE_VERSION, me],
  ]);
  // 同じ記録をもう一度判定しても、書き換えない。
  assert.deepEqual(await f.store.saveDecisions([good], exams), { saved: 0, kept: 1, unreadable: 0, noExamSet: 0, unreadableConsents: 0 });
  // 本人に見せる形（理由の文つき、新しい順）。
  const views = await f.store.records(me);
  assert.equal(views.length, 3);
  const failed = views.find(view => view.workId === bad.workId);
  assert.deepEqual(failed.reasons.map(reason => reason.label), ['検収に通っていません', '手直しが 2 回以上あります', '健康の記録か、顧客対応の本文です', '氏名や連絡先などを消す検査が、終わっていません']);
});

void test('判定の保存: 他人の同意では通らない（no-consent）。期間の前に終わった記録は consent-expired', { skip }, async (t) => {
  const f = fixture(t), me = await ownerScopeFor('me'), other = await ownerScopeFor('other');
  await f.store.mutate(other, consentInput());
  const exams = new Map([['extract', new Set()]]);
  await f.store.saveDecisions([record(me, { textSha256: hex('e') })], exams);
  await f.store.mutate(me, consentInput());
  await f.store.saveDecisions([record(me, { completedAt: NOW - DAY, textSha256: hex('f') })], exams);
  const rows = f.sql.prepare('SELECT text_sha256, reasons_json FROM eve_learning_decisions ORDER BY text_sha256').all();
  assert.deepEqual(rows.map(row => JSON.parse(row.reasons_json)), [['no-consent'], ['consent-expired']]);
});

void test('仕事の記録から組み立てる: 今の記録から取れない欄は埋めず「読めない」。判定も保存もしない', { skip }, async (t) => {
  const f = fixture(t), me = await ownerScopeFor('me');
  await f.store.mutate(me, consentInput());
  const id = randomUUID();
  const job = { id, status: 'completed', templateId: 'noah-agent-remote', steps: [], eveTool: { repairCount: 0 },
    noahExecution: { state: 'returned', completedAt: NOW + DAY, verification: 'host_observed_unverified', result: { text: '成果', files: [], exitCode: 0 } } };
  f.sql.prepare('INSERT INTO work_jobs VALUES(?,?,?,?,?)').run(id, 'me', JSON.stringify(job), 1, new Date(NOW).toISOString());
  f.sql.prepare('INSERT INTO work_jobs VALUES(?,?,?,?,?)').run('running', 'me', JSON.stringify({ ...job, id: 'running', status: 'active' }), 1, new Date(NOW).toISOString());
  const exams = new Map([['extract', new Set()]]);
  const judged = await f.store.judgeWork('me', id, exams);
  assert.equal(judged.state, 'unreadable');
  const unavailable = Object.entries(EVE_LEARNING_FIELD_SOURCES).filter(([, value]) => value.source === null).map(([key]) => key);
  assert.deepEqual(judged.missing, unavailable);
  for (const field of ['stepRef', 'kind', 'acceptedByJev', 'fixCount', 'reRequestCount', 'spiderFindings', 'spiderComplete', 'modelUnfiltered', 'textSha256']) assert.ok(judged.missing.includes(field), field);
  for (const field of ['workId', 'ownerScope', 'completedAt']) assert.equal(judged.missing.includes(field), false, field);
  assert.deepEqual(await f.store.judgeWork('me', 'running', exams), { state: 'not-finished' });
  assert.deepEqual(await f.store.judgeWork('other', id, exams), { state: 'not-found' });
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM eve_learning_decisions').get().n, 0);
  // 純粋な関数としても同じ。
  assert.equal(learningRecordFromWork({ ...job, status: 'review' }, me).state, 'not-finished');
  assert.deepEqual(learningRecordFromWork(job, me), { state: 'unreadable', missing: unavailable });
});

const inspected = { spiderFindings: 0, spiderComplete: true, textSha256: hex('9') };
/** 全部の印がある仕事。without に書いた印だけを書かない。 */
function markedJob(without = []) {
  let job = { id: randomUUID(), status: 'completed', templateId: 'noah-agent-local', steps: [],
    noahExecution: { state: 'returned', completedAt: NOW + DAY, prompt: '日付を取り出して', verification: 'host_observed_unverified', result: { text: '12 月 25 日', files: [], exitCode: 0 } } };
  const step = { stepRef: 'extract', shelf: 'earn', kind: 'meeting-note' };
  job = stampLearningStep(job, Object.fromEntries(Object.entries(step).filter(([key]) => !without.includes(key))));
  if (!without.includes('model')) job = stampLearningModel(job, 'qwen3:4b');
  if (!without.includes('jev')) job = stampLearningJevVerdict(job, { accepted: true, evaluationVersion: 'jev/1' });
  if (!without.includes('counts')) job = startLearningCounts(job);
  return job;
}

void test('仕事の記録から組み立てる (a): 全部の欄がある仕事が 1 件「読める」になり、判定を通る', { skip }, async (t) => {
  const f = fixture(t), me = await ownerScopeFor('me');
  await f.store.mutate(me, consentInput());
  const job = JSON.parse(JSON.stringify(markedJob())); // 表に入れる時と同じ、JSON の往復
  const built = learningRecordFromWork(job, me, inspected);
  assert.deepEqual(built, { state: 'record', record: {
    workId: job.id, ownerScope: me, stepRef: 'extract', shelf: 'earn', kind: 'meeting-note', acceptedByJev: true, evaluationVersion: 'jev/1',
    fixCount: 0, reRequestCount: 0, spiderFindings: 0, spiderComplete: true, modelUnfiltered: false, textSha256: hex('9'), completedAt: NOW + DAY,
  } });
  f.tick(2 * DAY);
  assert.equal((await f.store.saveDecisions([built.record], new Map([['extract', new Set()]]))).saved, 1);
  assert.equal(f.sql.prepare('SELECT eligible FROM eve_learning_decisions').get().eligible, 1);
});

void test('仕事の記録から組み立てる (b): 1 つ欠けると「読めない」と、欠けた欄の名前を返す', async () => {
  const me = await ownerScopeFor('me');
  const missing = (job, inspection) => {
    const built = learningRecordFromWork(job, me, inspection);
    assert.equal(built.state, 'unreadable');
    return built.missing;
  };
  assert.deepEqual(missing(markedJob(['stepRef']), inspected), ['stepRef']);
  assert.deepEqual(missing(markedJob(['shelf']), inspected), ['shelf']);
  assert.deepEqual(missing(markedJob(['kind']), inspected), ['kind']);
  assert.deepEqual(missing(markedJob(['model']), inspected), ['modelUnfiltered']);
  assert.deepEqual(missing(markedJob(['jev']), inspected), ['acceptedByJev', 'evaluationVersion']);
  assert.deepEqual(missing(markedJob(['counts']), inspected), ['fixCount', 'reRequestCount']);
  const { completedAt: _completedAt, ...execution } = markedJob().noahExecution;
  assert.deepEqual(missing({ ...markedJob(), noahExecution: execution }, inspected), ['completedAt']);
  // 検査の結果が渡されない・途中で止まった。
  for (const none of [undefined, null]) assert.deepEqual(missing(markedJob(), none), ['spiderFindings', 'spiderComplete', 'textSha256']);
  assert.deepEqual(missing(markedJob(), { spiderFindings: 0, spiderComplete: false, textSha256: null }), ['textSha256']);
  // 一覧に無いモデルは読めない。無検閲のモデルは true と読む。
  assert.deepEqual(missing(stampLearningModel(markedJob(), '@cf/openai/gpt-oss-20b'), inspected), ['modelUnfiltered']);
  const unfiltered = learningRecordFromWork(stampLearningModel(markedJob(), 'huihui-qwen3-4b-2507-abliterated:q4km-instruct-v1'), me, inspected);
  assert.equal(unfiltered.record.modelUnfiltered, true);
  // 学習の対象でない工程は、印があっても読めない。
  assert.deepEqual(missing(stampLearningStep(markedJob(), { stepRef: 'plan', shelf: 'earn', kind: 'meeting-note' }), inspected), ['stepRef']);
  // Jev が「通らない」とした結果は、欠けではなく false。
  const refused = learningRecordFromWork(stampLearningJevVerdict(markedJob(), { accepted: false, evaluationVersion: 'jev/1' }), me, inspected);
  assert.equal(refused.record.acceptedByJev, false);
});

void test('仕事の記録から組み立てる (c): 手直し・再依頼は、同じ操作を 2 回送っても 1 回', async () => {
  const me = await ownerScopeFor('me'), op = randomUUID();
  const read = (job) => learningRecordFromWork(job, me, inspected);
  for (const [count, field] of [[countLearningFix, 'fixCount'], [countLearningReRequest, 'reRequestCount']]) {
    const once = count(markedJob(), op);
    assert.equal(read(once).record[field], 1);
    assert.equal(read(count(once, op)).record[field], 1);
    assert.equal(read(count(once, op.toUpperCase())).record[field], 1);
    assert.equal(read(count(once, randomUUID())).record[field], 2);
    // 数え始めていない仕事・番号の無い操作・上限を超えた仕事は、少ない数を返さず「読めない」。
    assert.ok(read(count(markedJob(['counts']), op)).missing.includes(field));
    assert.deepEqual(read(count(once, 'not-a-uuid')).missing, [field]);
    let many = markedJob();
    for (let i = 0; i < EVE_LEARNING_OPERATION_LIMIT; i++) many = count(many, randomUUID());
    assert.equal(read(many).record[field], EVE_LEARNING_OPERATION_LIMIT);
    assert.deepEqual(read(count(many, randomUUID())).missing, [field]);
  }
  // 数え始めをもう一度呼んでも、0 に戻さない。
  assert.equal(read(startLearningCounts(countLearningFix(markedJob(), op))).record.fixCount, 1);
});

void test('印と本文: 形の違う値は書かず、前の印も残さない。元の仕事は書き換えない。本文は依頼と成果の並び', () => {
  const plain = { id: 'x' };
  assert.equal(stampLearningStep(plain, { stepRef: 'まとめ', acceptance: ' ', shelf: 'work', kind: '会議' }), plain);
  assert.equal(stampLearningModel(plain, ''), plain);
  const job = markedJob(), before = structuredClone(job);
  for (const verdict of [{ accepted: 'yes', evaluationVersion: 'jev/1' }, { accepted: true, evaluationVersion: '' }]) {
    assert.equal(stampLearningJevVerdict(job, verdict).eveLearning.jev, undefined);
  }
  countLearningFix(job, randomUUID());
  assert.deepEqual(job, before);
  assert.equal(learningTextFromWork(job), EVE_LEARNING_TEXT_REQUEST + '日付を取り出して' + EVE_LEARNING_TEXT_RESULT + '12 月 25 日');
  const run = job.noahExecution;
  for (const noahExecution of [undefined, { ...run, state: 'failed' }, { ...run, prompt: ' ' }, { ...run, result: undefined }, { ...run, result: { ...run.result, exitCode: 1 } }]) {
    assert.equal(learningTextFromWork({ ...job, noahExecution }), null);
  }
  assert.equal(learningTextFromWork(null), null);
});

// ---------------------------------------------------------------------------
// 表が無い時（準備中）
// ---------------------------------------------------------------------------

void test('表が無い: 読みは null、書きは missing。判定も missing。例外でほかの機能を止めない', { skip }, async (t) => {
  const f = fixture(t, { migrate: false }), me = await ownerScopeFor('me');
  assert.equal(await f.store.consents(me), null);
  assert.equal(await f.store.records(me), null);
  assert.equal(await f.store.mutate(me, consentInput()), 'missing');
  assert.equal(await f.store.mutate(me, { action: 'revoke', id: randomUUID() }), 'missing');
  assert.equal(await f.store.saveDecisions([record(me)], new Map([['extract', new Set()]])), 'missing');
});

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

function apiFor(f, user = 'me') {
  return createEveLearningApi({ gate: true, db: () => f.db, authenticate: async () => { if (!user) throw Error('UNAUTHORIZED'); return user; }, now: f.now });
}
const post = async (api, body, headers = {}) => api(new Request('https://noah.test/api/noah/learning', {
  method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor('me'), ...headers }, body: JSON.stringify(body),
}));

void test('API: GET は注意の文・工程・期間と、自分の同意・記録だけを返す。表が無ければ ready=false', { skip }, async (t) => {
  const f = fixture(t), api = apiFor(f), me = await ownerScopeFor('me');
  await f.store.mutate(await ownerScopeFor('other'), consentInput());
  const empty = await (await api(new Request('https://noah.test/api/noah/learning'))).json();
  assert.equal(empty.ownerScope, me);
  assert.equal(empty.ready, true);
  assert.deepEqual(empty.consents, []);
  assert.deepEqual(empty.notice, { version: EVE_LEARNING_NOTICE_VERSION, lines: [...EVE_LEARNING_NOTICE], thirdPartyLabel: EVE_LEARNING_THIRD_PARTY_LABEL, agreeLabel: EVE_LEARNING_AGREE_LABEL });
  assert.deepEqual(empty.steps.map(step => step.ref), ['extract', 'classify', 'reformat']);
  const saved = await (await post(api, consentInput())).json();
  assert.equal(saved.consent.state, 'active');
  const after = await (await api(new Request('https://noah.test/api/noah/learning', { headers: { [OWNER_SCOPE_HEADER]: me } }))).json();
  assert.deepEqual(after.consents.map(c => c.id), [saved.consent.id]);
  const response = await api(new Request('https://noah.test/api/noah/learning'));
  assert.equal(response.headers.get('Cache-Control'), 'no-store, private');
  const missing = fixture(t, { migrate: false });
  const preparing = await (await apiFor(missing)(new Request('https://noah.test/api/noah/learning'))).json();
  assert.equal(preparing.ready, false);
  assert.deepEqual([preparing.consents, preparing.records], [[], []]);
  const blocked = await post(apiFor(missing), consentInput());
  assert.equal(blocked.status, 503);
  assert.equal((await blocked.json()).ready, false);
});

void test('API: 書く時は、同じ Origin・JSON・本人の範囲の一致が要る。サインインしていなければ 401', { skip }, async (t) => {
  const f = fixture(t), api = apiFor(f);
  assert.equal((await post(api, consentInput(), { Origin: 'https://evil.test' })).status, 403);
  assert.equal((await post(api, consentInput(), { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await post(api, consentInput(), { [OWNER_SCOPE_HEADER]: await ownerScopeFor('other') })).status, 409);
  // 本人の範囲の見出しが無い書き込みも、409。
  assert.equal((await api(new Request('https://noah.test/api/noah/learning', { method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json' }, body: JSON.stringify(consentInput()) }))).status, 409);
  assert.equal((await api(new Request('https://noah.test/api/noah/learning', { method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor('me') }, body: '{bad' }))).status, 400);
  assert.equal((await post(api, { ...consentInput(), filler: 'x'.repeat(5000) })).status, 413);
  assert.equal((await apiFor(f, null)(new Request('https://noah.test/api/noah/learning'))).status, 401);
  assert.equal((await api(new Request('https://noah.test/api/noah/learning', { method: 'PUT' }))).status, 405);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM eve_learning_consents').get().n, 0);
});

// ---------------------------------------------------------------------------
// 注意の文と翻訳
// ---------------------------------------------------------------------------

void test('注意の文（eve-learning-notice/1）: 決めた事を全部書き、返し（計算枠・お金・物）は書かない', () => {
  const text = [...EVE_LEARNING_NOTICE, EVE_LEARNING_THIRD_PARTY_LABEL, EVE_LEARNING_AGREE_LABEL].join('\n');
  assert.equal(EVE_LEARNING_NOTICE_VERSION, 'eve-learning-notice/1');
  for (const required of [/工程ごとの小さい LLM/, /検収に通り/, /手直しが 1 回以下/, /氏名や連絡先などを消した後/, /健康の記録/, /顧客対応の問い合わせの本文/, /いつでも取り消せます/,
    /そのあとに作る学習の束には/, /すでに学習が終わった差分からは、あなたの記録だけを抜く事はできません/, /選んだ工程/, /選んだ期間/, /成果データの提供.*とは別の同意/, /自分以外の人が権利を持つ文章/]) {
    assert.match(text, required);
  }
  assert.doesNotMatch(text, /計算枠|ポイント|報酬|お礼|謝礼|円|返し|特典|無料で|クーポン/);
  for (const line of EVE_LEARNING_NOTICE) assert.ok(line.length <= 60, `短い文: ${line}`);
});

void test('翻訳: 注意の文・欄・工程・期間・理由・画面の文に、英語がある', () => {
  const component = readFileSync(new URL('../components/noah-learning-consent.tsx', import.meta.url), 'utf8');
  const uiTexts = [...component.matchAll(/t\('([^']+)'\)/g)].map(match => match[1]);
  assert.ok(uiTexts.length >= 15);
  const sources = [
    ...EVE_LEARNING_NOTICE, EVE_LEARNING_THIRD_PARTY_LABEL, EVE_LEARNING_AGREE_LABEL,
    ...EVE_LEARNING_STEPS.flatMap(step => [step.name, step.label]), ...EVE_LEARNING_PERIODS.map(period => period.label),
    ...Object.values(EVE_LEARNING_REASON_LABELS), ...uiTexts,
  ];
  for (const source of sources) assert.notEqual(noahTranslate('en', source), source, source);
});
