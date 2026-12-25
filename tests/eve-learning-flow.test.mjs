// 学習の入口を 1 本で通す: 仕事の記録 → 判定 → 置き場 → 束、と取り消し（受入の条件 1〜3）。
// 表はメモリーの SQLite に移行 0074 をそのまま流し、R2 はメモリーの台でまねる。氏名・電話・メールは、全部作り物。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { createEveLearningRun } from '../lib/eve-learning-run.ts';
import { createEveLearningCorpus } from '../lib/eve-learning-corpus.ts';
import { createEveLearningStore } from '../lib/eve-learning-store.ts';
import { EVE_LEARNING_NOTICE_VERSION } from '../lib/eve-learning-contract.ts';
import { stampLearningStep, stampLearningModel, stampLearningJevVerdict, startLearningCounts } from '../lib/eve-learning-work.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';

let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { DatabaseSync = null; }
const skip = DatabaseSync ? false : 'node:sqlite が使えない';
const MIGRATION = readFileSync(new URL('../drizzle/0074_eve_learning_gate.sql', import.meta.url), 'utf8');
const NOW = Date.UTC(2026, 11, 25, 3), MINUTE = 60_000;
const EXAMS = new Map([['extract', new Set(['f'.repeat(64)])]]);
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const PERSONAL = ['山田', '太郎', '090-0000-0000', 'sample@example.com'];

function fixture(t) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY NOT NULL,user_id TEXT NOT NULL,payload TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL)');
  for (const part of MIGRATION.split('--> statement-breakpoint')) if (part.trim()) sql.exec(part);
  const db = { prepare(query) {
    const statement = (args) => ({
      bind: (...next) => statement(next),
      first: async () => sql.prepare(query).get(...args) ?? null,
      all: async () => ({ results: sql.prepare(query).all(...args) }),
      run: async () => ({ meta: { changes: Number(sql.prepare(query).run(...args).changes) } }),
    });
    return statement([]);
  } };
  const files = new Map();
  const bucket = {
    async put(key, value) { files.set(key, value); return {}; },
    async delete(key) { files.delete(key); },
    async head(key) { return files.has(key) ? { key } : null; },
  };
  let clock = NOW;
  const now = () => clock, store = createEveLearningStore({ db, now });
  return {
    files, store,
    run: createEveLearningRun({ db, now, store, examHashes: EXAMS }), corpus: createEveLearningCorpus({ db, bucket, now }),
    setClock: (at) => { clock = at; },
    add: (owner, job) => { sql.prepare('INSERT INTO work_jobs VALUES(?,?,?,0,?)').run(job.id, owner, JSON.stringify(job), ''); return job.id; },
    /** 本人の操作と同じ口で同意し、同意の番号を返す。 */
    async consent(owner) {
      const id = randomUUID();
      await store.mutate(await ownerScopeFor(owner), { action: 'consent', id, noticeVersion: EVE_LEARNING_NOTICE_VERSION, stepRefs: ['extract'], days: 90, thirdPartyFree: true });
      return id;
    },
    row: (workId) => sql.prepare('SELECT * FROM eve_learning_decisions WHERE work_id=?').get(workId),
    batches: () => sql.prepare('SELECT * FROM eve_learning_batches ORDER BY created_at').all(),
    /** 置き場の本文（束の一覧を除く）。 */
    texts: () => [...files].filter(([key]) => !key.startsWith('learning/v1/batches/')),
    manifest: (batchId) => JSON.parse([...files].find(([key]) => key.startsWith(`learning/v1/batches/${batchId}/`))[1]),
  };
}
/** 印の関数だけで印を付けた、作り物の仕事。title で本文を変える。 */
function markedJob(title, { accepted = true, kind = 'meeting-note', counts = true } = {}) {
  let job = { id: randomUUID(), status: 'completed', templateId: 'noah-agent-local', steps: [],
    noahExecution: { state: 'returned', completedAt: NOW + MINUTE, verification: 'host_observed_unverified',
      prompt: `${title}の日付を抜き出して。担当は山田太郎様、電話 090-0000-0000、メール sample@example.com`,
      result: { text: `${title}は 12 月 25 日。山田太郎様（090-0000-0000、sample@example.com）に確認`, files: [], exitCode: 0 } } };
  job = stampLearningStep(job, { stepRef: 'extract', shelf: 'earn', kind });
  job = stampLearningModel(job, 'qwen3:4b');
  job = stampLearningJevVerdict(job, { accepted, evaluationVersion: 'jev/1' });
  return counts ? startLearningCounts(job) : job;
}
const DECEMBER = { stepRef: 'extract', month: '2026-12', minRecords: 1 };

void test('8 つの条件を全部満たす仕事 1 件だけが、記録 → 判定 → 置き場 → 束、まで通る', { skip }, async (t) => {
  const f = fixture(t); await f.consent('me'); f.setClock(NOW + 2 * MINUTE);
  const good = f.add('me', markedJob('定例の会議'));
  // 混ぜる物: 同意の無い人・検収に通っていない・印の欠けた仕事 2 つ。
  const noConsent = f.add('someone', markedJob('同意の無い人の会議'));
  const rejected = f.add('me', markedJob('不合格の会議', { accepted: false }));
  const incomplete = [f.add('me', markedJob('種類の無い会議', { kind: null })), f.add('me', markedJob('回数の無い会議', { counts: false }))];

  const judged = await f.run.tick();
  assert.deepEqual([judged.state, judged.read, judged.records, judged.unreadable, judged.failed, judged.decisions.saved], ['done', 5, 3, 2, 0, 3]);
  const row = f.row(good);
  assert.deepEqual([row.eligible, row.reasons_json, row.object_key], [1, '[]', null]);
  assert.deepEqual([f.row(noConsent).eligible, f.row(noConsent).reasons_json], [0, '["no-consent"]']);
  assert.deepEqual([f.row(rejected).eligible, f.row(rejected).reasons_json], [0, '["not-accepted"]']);
  for (const id of incomplete) assert.equal(f.row(id), undefined);

  assert.deepEqual(await f.corpus.place(), { state: 'ran', placed: 1, unmatched: 0, withdrawn: 0, failed: 0 });
  assert.equal(f.texts().length, 1);
  const [[key, text]] = f.texts();
  assert.equal(f.row(good).object_key, key);
  // つなぎ目: 判定した本文と、置いた本文が同じ。
  assert.equal(sha256(text), row.text_sha256);
  assert.ok(text.includes('定例の会議'));
  for (const value of PERSONAL) assert.equal(text.includes(value), false, value);

  const made = await f.corpus.batch(DECEMBER);
  assert.deepEqual([made.state, made.recordCount], ['created', 1]);
  assert.equal(f.batches().length, 1);
  assert.deepEqual([f.batches()[0].id, f.batches()[0].record_count], [made.id, 1]);
  assert.deepEqual(f.manifest(made.id).records, [{ textSha256: row.text_sha256, objectKey: key }]);
});

void test('取り消した人の本文は消え、その後に作る次の月の束に、その人の記録が 0 件', { skip }, async (t) => {
  const f = fixture(t); const mine = await f.consent('me'); await f.consent('other'); f.setClock(NOW + 2 * MINUTE);
  const gone = f.add('me', markedJob('取り消す人の会議')), kept = f.add('other', markedJob('続ける人の会議'));
  await f.run.tick();
  assert.equal((await f.corpus.place()).placed, 2);
  const { object_key: goneKey, text_sha256: goneHash } = f.row(gone), { object_key: keptKey, text_sha256: keptHash } = f.row(kept);
  // 取り消す前の束には、2 人とも入る。
  assert.equal((await f.corpus.batch(DECEMBER)).recordCount, 2);

  const revokedAt = Date.UTC(2027, 0, 10); f.setClock(revokedAt);
  assert.equal((await f.store.mutate(await ownerScopeFor('me'), { action: 'revoke', id: mine })).state, 'revoked');
  assert.deepEqual(await f.corpus.sweep(), { state: 'ran', erased: 1, failed: 0 });
  assert.equal(f.files.has(goneKey), false);
  assert.deepEqual([f.row(gone).object_key, f.row(gone).removed_at], [null, revokedAt]);
  assert.deepEqual(f.texts().map(([key]) => key), [keptKey]);

  const next = await f.corpus.batch({ ...DECEMBER, month: '2027-01' });
  assert.deepEqual([next.state, next.recordCount], ['created', 1]);
  const hashes = f.manifest(next.id).records.map(record => record.textSha256);
  assert.deepEqual(hashes, [keptHash]);
  assert.equal(hashes.includes(goneHash), false);
});
