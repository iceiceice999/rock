// 学習の置き場と束（W-eve-own-llm-data-4・5）。表はメモリの SQLite に移行 0074 をそのまま流し、R2 はメモリの台でまねる。作り物だけを使う。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  createEveLearningCorpus, learningOwnerCap, learningTrainingReady,
  EVE_LEARNING_BATCH_MIN_RECORDS, EVE_LEARNING_CORPUS_LIMIT, EVE_LEARNING_TRAINING_MIN_RECORDS,
} from '../lib/eve-learning-corpus.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';

let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { DatabaseSync = null; }
const skip = DatabaseSync ? false : 'node:sqlite が使えない';
const MIGRATION = readFileSync(new URL('../drizzle/0074_eve_learning_gate.sql', import.meta.url), 'utf8');
const NOW = Date.UTC(2026, 11, 11, 3), DAY = 86_400_000;
const sha = (text) => createHash('sha256').update(text).digest('hex');
/** 名前から決まる UUID（試験を何回流しても同じ並びになる）。 */
const id = (name) => { const h = sha(name); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
const byText = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const clean = (prompt, result) => `【依頼】\n${prompt}\n\n【成果】\n${result}`;

function fixture(t, { migrate = true, noBucket = false } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,payload TEXT NOT NULL,revision INTEGER DEFAULT 0 NOT NULL,updated_at TEXT NOT NULL)');
  if (migrate) for (const part of MIGRATION.split('--> statement-breakpoint')) if (part.trim()) sql.exec(part);
  const hooks = {}, queries = [], files = new Map(), marks = new Map();
  const db = { prepare(query) {
    const go = async (kind, args) => {
      queries.push(query);
      await hooks.query?.(query);
      const s = sql.prepare(query);
      return kind === 'first' ? s.get(...args) ?? null : kind === 'all' ? { results: s.all(...args) } : { meta: { changes: Number(s.run(...args).changes) } };
    };
    const statement = (args) => ({ bind: (...next) => statement(next), first: () => go('first', args), all: () => go('all', args), run: () => go('run', args) });
    return statement([]);
  } };
  const bucket = {
    async put(key, value, options) { await hooks.put?.(key); files.set(key, value); marks.set(key, options?.customMetadata); await hooks.stored?.(key); return {}; },
    async delete(key) { await hooks.delete?.(key); files.delete(key); },
    async head(key) { await hooks.head?.(key); return files.has(key) ? { key, customMetadata: marks.get(key) } : null; },
  };
  let clock = NOW;
  const f = {
    sql, hooks, queries, files,
    corpus: createEveLearningCorpus({ db, bucket: noBucket ? null : bucket, now: () => clock }),
    wait: (ms) => { clock += ms; }, setClock: (at) => { clock = at; },
    async consent(user, { name = user, startsAt = NOW - 30 * DAY, endsAt = NOW + 365 * DAY } = {}) {
      sql.prepare("INSERT INTO eve_learning_consents VALUES(?,?,'specialist-training','[\"extract\"]','eve-learning-notice/1',1,?,?,NULL,?)")
        .run(id(`consent ${name}`), await ownerScopeFor(user), startsAt, endsAt, startsAt);
    },
    revoke(name) { sql.prepare('UPDATE eve_learning_consents SET revoked_at=? WHERE id=?').run(clock, id(`consent ${name}`)); },
    /** 仕事と、その判定の行。text は、消した後の文（hash の元）。 */
    async record(user, name, { prompt = `議事録 ${name} の日付を抜き出す`, result = `結果 ${name}`, text = clean(prompt, result), workId = id(name), eligible = 1, at = NOW - DAY, consent = user, job = true, placed = false } = {}) {
      if (job) sql.prepare('INSERT INTO work_jobs VALUES(?,?,?,0,?)').run(workId, user, JSON.stringify({
        id: workId, status: 'completed', noahExecution: { state: 'returned', completedAt: at, prompt, result: { exitCode: 0, text: result } } }), '');
      const key = `learning/v1/extract/${sha(text)}.txt`;
      sql.prepare("INSERT INTO eve_learning_decisions VALUES(?,'extract',?,'eve-learning-gate/1',?,?,?,?,?,?,NULL)").run(
        workId, await ownerScopeFor(user), eligible, eligible ? '[]' : '["not-accepted"]', eligible ? id(`consent ${consent}`) : null, sha(text), placed ? key : null, at);
      if (placed) files.set(key, text);
      return { workId, key, text };
    },
    row: (workId) => sql.prepare('SELECT object_key, removed_at FROM eve_learning_decisions WHERE work_id=?').get(workId),
    batches: () => sql.prepare('SELECT * FROM eve_learning_batches ORDER BY created_at').all(),
    manifests: () => [...files].filter(([key]) => key.startsWith('learning/v1/batches/')).map(([, value]) => JSON.parse(value)),
  };
  return f;
}
const hashesOf = (manifest) => manifest.records.map(r => r.textSha256);
const batchOf = (f, extra = {}) => f.corpus.batch({ stepRef: 'extract', month: '2026-12', minRecords: 1, ...extra });

void test('置く: 通った行 1 件が 1 ファイルになる。鍵にも中身にも本人の印が無く、表に本文が無い', { skip }, async (t) => {
  const f = fixture(t); await f.consent('user-one');
  const prompt = '連絡先 sample@example.com の会議の日付を抜き出す', result = '12 月 3 日';
  const text = clean('連絡先 〔連絡先〕 の会議の日付を抜き出す', result);
  const { workId, key } = await f.record('user-one', 'a', { prompt, result, text });
  const done = await f.corpus.tick();
  assert.deepEqual(done.place, { state: 'ran', placed: 1, unmatched: 0, withdrawn: 0, failed: 0 });
  assert.deepEqual([...f.files], [[key, text]]);
  assert.deepEqual({ ...f.row(workId) }, { object_key: key, removed_at: null });
  const owner = await ownerScopeFor('user-one');
  for (const mark of [workId, 'user-one', owner, owner.slice(9), id('consent user-one'), 'sample@example.com']) {
    assert.ok(!key.includes(mark) && !text.includes(mark), mark);
    assert.ok(!JSON.stringify(done).includes(mark), mark);
  }
  for (const table of ['consents', 'decisions', 'batches']) assert.ok(!JSON.stringify(f.sql.prepare(`SELECT * FROM eve_learning_${table}`).all()).includes(result));
  // もう一度動かしても変わらない。
  assert.equal((await f.corpus.place()).placed, 0);
  assert.equal(f.files.size, 1);
});

void test('置かない: 通らなかった行・同意の無い行・期限切れ・本文が変わった行・検知が残る行・他人の仕事・無い仕事', { skip }, async (t) => {
  const f = fixture(t); await f.consent('u');
  await f.consent('old', { startsAt: NOW - 60 * DAY, endsAt: NOW - 1 });
  await f.record('u', 'not-eligible', { eligible: 0 });
  await f.record('u', 'no-consent', { consent: 'nobody' });
  await f.record('old', 'expired');
  await f.record('u', 'changed', { text: '前の本文' });
  // 消す前の文の hash を持つ行（検査を通った文の hash と違う）。
  await f.record('u', 'raw', { prompt: '宛先 sample@example.com を抜き出す' });
  await f.record('u', 'too-long', { result: 'あ'.repeat(70_000) }); // 検査が終わらない長さ
  await f.record('u', 'gone', { job: false });
  const other = await f.record('u', 'other');
  f.sql.prepare("UPDATE work_jobs SET user_id='someone' WHERE id=?").run(other.workId);
  const result = await f.corpus.place();
  assert.equal(result.placed, 0);
  assert.equal(result.unmatched, 5);
  assert.equal(f.files.size, 0);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM eve_learning_decisions WHERE object_key IS NOT NULL').get().n, 0);
});

void test('止まった後: R2 の失敗でも、表の書き込みの失敗でも、次の合図でファイル 1 つと番号になる', { skip }, async (t) => {
  const f = fixture(t); await f.consent('u'); const { workId, key } = await f.record('u', 'a');
  f.hooks.put = () => { throw Error('r2 down'); };
  assert.equal((await f.corpus.tick()).place.failed, 1);
  assert.deepEqual({ ...f.row(workId) }, { object_key: null, removed_at: null });
  assert.equal(f.files.size, 0);
  delete f.hooks.put;
  f.hooks.query = (query) => { if (query.startsWith('UPDATE eve_learning_decisions AS d SET object_key')) throw Error('d1 down'); };
  assert.equal((await f.corpus.tick()).place.failed, 1);
  assert.equal(f.files.size, 1);
  assert.equal(f.row(workId).object_key, null);
  delete f.hooks.query;
  assert.equal((await f.corpus.tick()).place.placed, 1);
  assert.deepEqual([...f.files.keys()], [key]);
  assert.equal(f.row(workId).object_key, key);
});

void test('準備中: R2 の口が無ければ表を読み書きせず、表が無ければ落ちない', { skip }, async (t) => {
  const none = fixture(t, { noBucket: true }); await none.consent('u'); await none.record('u', 'a');
  const bare = fixture(t, { migrate: false });
  for (const f of [none, bare]) {
    assert.deepEqual(await f.corpus.tick(), { sweep: { state: 'preparing' }, place: { state: 'preparing' },
      batch: { created: 0, exists: 0, tooFew: 0, retry: 0, preparing: 3, failed: 0 } });
    assert.equal(f.files.size, 0);
  }
  assert.equal(none.queries.length, 0);
});

void test('取り消し: 本文を消して removed_at を書く。2 回流しても同じ。R2 の削除の失敗では書かない', { skip }, async (t) => {
  const f = fixture(t); await f.consent('u'); await f.consent('v');
  const mine = await f.record('u', 'a'), kept = await f.record('v', 'b');
  await f.corpus.place(); f.revoke('u');
  f.hooks.delete = () => { throw Error('r2 down'); };
  assert.deepEqual(await f.corpus.sweep(), { state: 'ran', erased: 0, failed: 1 });
  assert.equal(f.row(mine.workId).removed_at, null);
  delete f.hooks.delete;
  assert.deepEqual(await f.corpus.sweep(), { state: 'ran', erased: 1, failed: 0 });
  const after = { ...f.row(mine.workId) };
  assert.deepEqual(after, { object_key: null, removed_at: NOW });
  assert.deepEqual([...f.files.keys()], [kept.key]);
  f.wait(1000);
  assert.deepEqual(await f.corpus.sweep(), { state: 'ran', erased: 0, failed: 0 });
  assert.deepEqual({ ...f.row(mine.workId) }, after);
  assert.equal((await f.corpus.place()).placed, 0);
  assert.equal(f.files.size, 1);
});

void test('取り消し: 期限切れの記録は消さない。表に書けなかった後の取り消しでも、本文が残らない', { skip }, async (t) => {
  const f = fixture(t); await f.consent('old', { endsAt: NOW + DAY }); await f.consent('u');
  await f.record('old', 'old'); await f.corpus.place(); f.wait(2 * DAY);
  await f.record('u', 'a');
  f.hooks.query = (query) => { if (query.startsWith('UPDATE eve_learning_decisions AS d')) throw Error('d1 down'); };
  await f.corpus.place(); delete f.hooks.query;
  assert.equal(f.files.size, 2);
  f.revoke('u');
  assert.equal((await f.corpus.sweep()).erased, 1);
  assert.equal(f.files.size, 1);
});

void test('取り消し: 同じ本文を、別の人の生きている行が使っている間は消えない', { skip }, async (t) => {
  const f = fixture(t); await f.consent('u'); await f.consent('v');
  const same = { prompt: '同じ依頼', result: '同じ成果' };
  const a = await f.record('u', 'a', same), b = await f.record('v', 'b', same);
  assert.equal((await f.corpus.place()).placed, 2);
  assert.equal(f.files.size, 1);
  f.revoke('u'); await f.corpus.sweep();
  assert.equal(f.row(a.workId).removed_at, NOW);
  assert.equal(f.row(b.workId).object_key, b.key);
  assert.equal(f.files.get(b.key), b.text);
  f.revoke('v'); await f.corpus.sweep();
  assert.equal(f.files.size, 0);
});

void test('取り消し: 消す直前に別の人が同じ本文を置いても、次の合図で置き直される', { skip }, async (t) => {
  const f = fixture(t); await f.consent('u'); await f.consent('v');
  const same = { prompt: '同じ依頼', result: '同じ成果' };
  await f.record('u', 'a', same); await f.corpus.place();
  const b = await f.record('v', 'b', same); f.revoke('u');
  f.hooks.delete = async () => { delete f.hooks.delete; assert.equal((await f.corpus.place()).placed, 1); };
  await f.corpus.sweep();
  assert.deepEqual([f.files.size, f.row(b.workId).object_key], [0, null]);
  await f.corpus.place();
  assert.equal(f.files.get(b.key), b.text);
  assert.equal(f.row(b.workId).object_key, b.key);
});

void test('置いている途中の取り消し: 本文が置き場に残らない（片付けが同時に動いても、後片付けに失敗しても）', { skip }, async (t) => {
  for (const { sweeping, broken } of [{}, { sweeping: true }, { broken: true }, { sweeping: true, broken: true }]) {
    const f = fixture(t); await f.consent('u'); const { workId } = await f.record('u', 'a');
    f.hooks.put = async () => {
      f.revoke('u');
      if (sweeping) assert.equal((await f.corpus.sweep()).erased, 1);
      if (broken) f.hooks.delete = () => { throw Error('r2 down'); };
    };
    assert.equal((await f.corpus.place()).placed, 0);
    delete f.hooks.put; delete f.hooks.delete;
    if (!broken) assert.equal(f.files.size, 0);
    await f.corpus.tick();
    assert.equal(f.files.size, 0);
    assert.deepEqual({ ...f.row(workId) }, { object_key: null, removed_at: NOW });
  }
});

void test('詰まり: 置けない行が 1 回の上限より多くても、後ろの行が置かれる', { skip }, async (t) => {
  const f = fixture(t); await f.consent('u');
  for (let i = 0; i < EVE_LEARNING_CORPUS_LIMIT * 2 + 50; i++) await f.record('u', `stuck ${i}`, { job: false });
  const good = await f.record('u', 'good');
  let ticks = 0;
  while (!f.row(good.workId).object_key && ticks < 40) { await f.corpus.place(); f.wait(60_000); ticks++; }
  assert.equal(f.row(good.workId).object_key, good.key);
});

void test('束: 一覧から計算し直した数と指紋が、束の行と同じ。本人の印が無い。1 件も無ければ作らない', { skip }, async (t) => {
  const f = fixture(t); const users = ['u', 'v', 'w'];
  assert.deepEqual(await batchOf(f), { state: 'too-few', recordCount: 0 });
  for (const user of users) { await f.consent(user); for (let i = 0; i < 12; i++) await f.record(user, `${user}${i}`, { placed: true, at: NOW - DAY + i }); }
  const made = await batchOf(f);
  assert.equal(made.state, 'created');
  const [row] = f.batches(), [manifest] = f.manifests();
  assert.equal(f.batches().length, 1); assert.equal(f.manifests().length, 1);
  assert.equal(row.id, made.id); assert.equal(row.id.length, 36);
  assert.equal(row.base_ref, 'unassigned'); assert.equal(row.adapter_sha256, null); assert.equal(row.jev_accepted, null);
  assert.equal(row.record_count, hashesOf(manifest).length);
  assert.equal(row.records_sha256, sha(hashesOf(manifest).sort().join('\n')));
  // 36 件の 5% は 1 件。1 人 1 件まで、一番先に通った物が入る。
  assert.deepEqual(hashesOf(manifest).sort(), users.map(u => sha(clean(`議事録 ${u}0 の日付を抜き出す`, `結果 ${u}0`))).sort(byText));
  for (const r of manifest.records) assert.ok(f.files.has(r.objectKey));
  const text = JSON.stringify(manifest);
  for (const user of users) for (const mark of [(await ownerScopeFor(user)).slice(9), id(`consent ${user}`), id(`${user}0`)]) assert.ok(!text.includes(mark));
});

void test('束: 作っている間の取り消しでも、その人の記録が入らない。取り消しの後の束にも 0 件', { skip }, async (t) => {
  // 同意を読む問い合わせの後のどこで取り消しても同じ: 一覧を置く前・置いた後・束の行を書く直前。
  for (const point of ['put', 'stored', 'insert', 'before']) {
    const f = fixture(t); const own = new Map();
    for (const user of ['u', 'v', 'w']) { await f.consent(user); own.set(user, sha((await f.record(user, user, { placed: true })).text)); }
    let done = false; const once = () => { if (!done) { done = true; f.revoke('v'); } };
    if (point === 'before') once();
    else if (point === 'insert') f.hooks.query = (query) => { if (query.startsWith('INSERT OR IGNORE INTO eve_learning_batches')) once(); };
    else f.hooks[point] = once;
    const made = await batchOf(f);
    assert.equal(made.state, 'created', point); assert.ok(done);
    assert.equal(f.batches()[0].record_count, 2);
    assert.equal(f.manifests().length, 1, point); // 書けなかった束の一覧は残らない
    assert.deepEqual(hashesOf(f.manifests()[0]).sort(), [own.get('u'), own.get('w')].sort(byText));
  }
});

void test('束: 毎回取り消しが入る時は、束を作らずに次の合図へ回す', { skip }, async (t) => {
  const f = fixture(t); const users = ['a', 'b', 'c', 'd', 'e'];
  for (const user of users) { await f.consent(user); await f.record(user, user, { placed: true }); }
  let next = 0; f.hooks.stored = () => f.revoke(users[next++]);
  assert.deepEqual(await batchOf(f), { state: 'retry' });
  assert.equal(f.batches().length, 0); assert.equal(f.manifests().length, 0);
});

void test('束: 同じ月に 2 回・同時に 2 つ動かしても 1 つ。今ある束の中身は変わらない', { skip }, async (t) => {
  const f = fixture(t); for (const user of ['u', 'v']) { await f.consent(user); await f.record(user, user, { placed: true }); }
  const pair = await Promise.all([batchOf(f), batchOf(f)]);
  assert.deepEqual(pair.map(r => r.state).sort(byText), ['created', 'exists']);
  assert.equal(pair[0].id, pair[1].id);
  const before = f.batches(), list = f.manifests();
  assert.equal(before.length, 1); assert.equal(list.length, 1);
  await f.consent('w'); await f.record('w', 'w', { placed: true }); f.wait(DAY);
  assert.equal((await batchOf(f)).state, 'exists');
  assert.deepEqual(f.batches(), before); assert.deepEqual(f.manifests(), list);
  // 同時に動いた 2 つの中身が違っても、束の行と一覧が 1 つずつで、指紋が合う。
  const g = fixture(t); for (const user of ['u', 'v']) { await g.consent(user); await g.record(user, user, { placed: true }); }
  await g.consent('w');
  g.hooks.stored = async () => { delete g.hooks.stored; await g.record('w', 'w', { placed: true }); assert.equal((await batchOf(g)).state, 'created'); };
  assert.equal((await batchOf(g)).state, 'exists');
  assert.equal(g.batches().length, 1); assert.equal(g.manifests().length, 1);
  assert.equal(g.batches()[0].records_sha256, sha(hashesOf(g.manifests()[0]).sort().join('\n')));
  assert.equal(g.batches()[0].record_count, 3);
});

void test('束: 1 人の記録が 5% を超えない。超えた分は、束が大きくなった次の月に入る', { skip }, async (t) => {
  const f = fixture(t); const heavy = [];
  await f.consent('heavy');
  for (let i = 0; i < 30; i++) heavy.push(sha((await f.record('heavy', `heavy${i}`, { placed: true, at: NOW - 2 * DAY + i })).text));
  const others = async (from, to, at) => { for (let i = from; i < to; i++) { await f.consent(`p${i}`); await f.record(`p${i}`, `p${i}`, { placed: true, at }); } };
  const of = (n) => { const list = new Set(hashesOf(f.manifests()[n])); return heavy.filter(h => list.has(h)); };
  await others(0, 57, NOW - DAY);
  // ほかの 57 人が 1 件ずつ: 57 + 3 = 60 件の 5% が 3 件。
  assert.equal((await batchOf(f)).recordCount, 60);
  assert.deepEqual(of(0), heavy.slice(0, 3));
  f.setClock(Date.UTC(2027, 0, 20)); await others(57, 95, Date.UTC(2027, 0, 5));
  // 次の月は 95 + 5 = 100 件の 5% が 5 件。前の月に超えた 4 件目と 5 件目が入る。
  assert.equal((await batchOf(f, { month: '2027-01' })).recordCount, 100);
  assert.deepEqual(of(1), heavy.slice(0, 5));
  assert.deepEqual([learningOwnerCap([]), learningOwnerCap([9]), learningOwnerCap(Array(20).fill(20)), learningOwnerCap([1000, ...Array(39).fill(1)])], [1, 1, 20, 2]);
});

void test('束: 期限切れ・まだ置いていない・次の月の・消した記録は入らない。同じ本文は 1 つだけ', { skip }, async (t) => {
  const f = fixture(t); for (const user of ['u', 'v', 'w', 'x', 'y']) await f.consent(user);
  await f.consent('old', { endsAt: NOW });
  const same = { prompt: '同じ依頼', result: '同じ成果', placed: true };
  const kept = await f.record('u', 'u', same); await f.record('v', 'v', same);
  await f.record('old', 'old', { placed: true }); await f.record('w', 'w'); await f.record('x', 'x', { placed: true, at: Date.UTC(2027, 0, 1) });
  const removed = await f.record('y', 'y', { placed: true });
  f.sql.prepare('UPDATE eve_learning_decisions SET removed_at=? WHERE work_id=?').run(NOW, removed.workId);
  assert.equal((await batchOf(f)).recordCount, 1);
  assert.deepEqual(hashesOf(f.manifests()[0]), [sha(kept.text)]);
  await assert.rejects(batchOf(f, { month: '2027-01' })); await assert.rejects(batchOf(f, { month: '2026-13' })); await assert.rejects(batchOf(f, { stepRef: 'translate' }));
});

void test('合図: 終わった月の束を、400 件たまった工程だけに 1 つ作る。1 つの失敗がほかを止めない', { skip }, async (t) => {
  const f = fixture(t); f.setClock(Date.UTC(2027, 0, 2, 18)); // 束の候補を確かめる時刻
  for (let u = 0; u < 20; u++) { await f.consent(`p${u}`); for (let i = 0; i < 20; i++) if (u + i) await f.record(`p${u}`, `p${u}-${i}`, { placed: true }); }
  assert.equal(EVE_LEARNING_BATCH_MIN_RECORDS, 400);
  assert.deepEqual((await f.corpus.tick()).batch, { created: 0, exists: 0, tooFew: 3, retry: 0, preparing: 0, failed: 0 });
  for (let u = 20; u < 41; u++) { await f.consent(`p${u}`); for (let i = 0; i < 10; i++) await f.record(`p${u}`, `p${u}-${i}`, { placed: true }); }
  const waiting = await f.record('p0', 'waiting'); f.wait(DAY); // 次の日の、確かめる番
  f.hooks.query = (query) => { if (/LEFT JOIN eve_learning_consents/.test(query)) throw Error('d1 down'); };
  const done = await f.corpus.tick();
  assert.deepEqual(done.sweep, { state: 'failed' });
  assert.equal(done.place.placed, 1); assert.ok(f.files.has(waiting.key));
  assert.deepEqual(done.batch, { created: 1, exists: 0, tooFew: 2, retry: 0, preparing: 0, failed: 0 });
  assert.equal(f.manifests()[0].month, '2026-12');
  assert.equal((await f.corpus.tick()).batch.exists, 1);
  assert.equal(f.batches().length, 1);
});

void test('置いた後の失敗: 途中の取り消しと別の合図の片付けが重なっても、本文が残らない', { skip }, async (t) => {
  const SAVE = 'UPDATE eve_learning_decisions AS d SET object_key', READ = 'SELECT object_key, removed_at';
  // stop: put の直後に Worker が止まる（その後の D1 と R2 の呼び出しが、1 つも届かない）。
  for (const point of [SAVE, READ, 'stop']) for (const shared of [false, true]) {
    const f = fixture(t), same = { prompt: '同じ依頼', result: '同じ成果' }, label = `${point} ${shared}`;
    await f.consent('u'); await f.consent('v');
    const mine = await f.record('u', 'a', same);
    f.hooks.put = async () => {
      delete f.hooks.put; f.revoke('u');
      assert.equal((await f.corpus.sweep()).erased, 1);
      if (shared) { await f.record('v', 'b', same); assert.equal((await f.corpus.place()).placed, 1); }
      if (point === 'stop') f.hooks.stored = () => { const down = () => { throw Error('stopped'); }; Object.assign(f.hooks, { query: down, head: down, delete: down }); throw Error('stopped'); };
      else f.hooks.query = (query) => { if (query.startsWith(point)) throw Error('d1 down'); };
    };
    assert.equal((await f.corpus.place()).failed, 1, label);
    assert.equal(f.row(mine.workId).removed_at, NOW, label);
    if (point === 'stop') assert.equal(f.files.size, 1, label);
    for (const name of ['query', 'head', 'delete', 'stored']) delete f.hooks[name];
    for (let i = 0; i < 3; i++) { f.wait(60_000); await f.corpus.tick(); }
    // 同じ本文を使う、生きている人の行がある時だけ残る。
    assert.deepEqual([...f.files.keys()], shared ? [mine.key] : [], label);
    if (shared) assert.equal(f.row(id('b')).object_key, mine.key, label);
    assert.equal(f.row(mine.workId).object_key, null, label);
  }
});

void test('見直し: 片付けが 1 回失敗しても次で消える。1 回の件数に上限があり、1 時間を過ぎた行は見ない', { skip }, async (t) => {
  const f = fixture(t); await f.consent('u'); const rows = [];
  for (let i = 0; i < 5; i++) rows.push(await f.record('u', `r${i}`));
  f.revoke('u'); assert.equal((await f.corpus.sweep()).erased, 5);
  for (const row of rows) f.files.set(row.key, row.text); // 消した後に、遅れた put が届いた
  f.hooks.delete = () => { throw Error('r2 down'); };
  assert.deepEqual(await f.corpus.sweep({ limit: 2 }), { state: 'ran', erased: 0, failed: 2 });
  delete f.hooks.delete;
  assert.equal(f.files.size, 5);
  let calls = 0;
  while (f.files.size && calls < 50) { f.wait(60_000); const { erased } = await f.corpus.sweep({ limit: 2 }); assert.ok(erased <= 4); calls++; }
  assert.equal(f.files.size, 0); assert.ok(calls > 1);
  f.wait(2 * 3_600_000); let heads = 0; f.hooks.head = () => { heads++; };
  await f.corpus.sweep(); assert.equal(heads, 0);
});

void test('読む範囲: 1 回に見る判定の行は 2,000 まで。主キーで探し、外の行にも後の合図で順番が来る', { skip }, async (t) => {
  const f = fixture(t); await f.consent('u'); await f.consent('v');
  const owner = await ownerScopeFor('u');
  const insert = f.sql.prepare("INSERT INTO eve_learning_decisions VALUES(?,'extract',?,'eve-learning-gate/1',0,'[]',NULL,?,NULL,?,NULL)");
  for (let i = 0; i < 5_000; i++) insert.run(id(`other ${i}`), owner, sha('x'), NOW);
  const gone = [], good = [];
  for (let i = 0; i < 10; i++) { gone.push(await f.record('u', `gone ${i}`, { placed: true })); good.push(await f.record('v', `good ${i}`)); }
  f.revoke('u');
  const first = await f.corpus.tick();
  assert.ok(first.sweep.erased < 10 && first.place.placed < 10); // 全部の行は見ていない
  for (let i = 0; i < 12; i++) { f.wait(60_000); await f.corpus.tick(); }
  assert.ok(gone.every(row => f.row(row.workId).removed_at && !f.files.has(row.key)));
  assert.ok(good.every(row => f.row(row.workId).object_key === row.key));
  const scans = [...new Set(f.queries)].filter(query => query.includes('LIMIT 2000'));
  assert.equal(scans.length, 3); // 片付ける・見直す・置く
  for (const query of scans) {
    const plan = f.sql.prepare(`EXPLAIN QUERY PLAN ${query}`).all().map(row => row.detail);
    assert.equal(plan.filter(line => line.startsWith('SEARCH eve_learning_decisions USING INDEX')).length, 2, plan.join('\n'));
    assert.ok(!plan.some(line => /^SCAN (?:eve_learning|c\b)/.test(line)), plan.join('\n'));
  }
});

void test('合図: 束の候補を確かめるのは、工程ごとに 1 日 1 回。時刻の外では確かめず、逃した日は次の日に確かめる', { skip }, async (t) => {
  const f = fixture(t); await f.consent('u'); await f.record('u', 'a', { placed: true });
  const asked = () => f.queries.filter(query => query.startsWith('WITH live')).length;
  const day = Date.UTC(2027, 0, 2);
  for (let minute = 0; minute < 24 * 60; minute += 7) { f.setClock(day + minute * 60_000); await f.corpus.tick(); }
  assert.equal(asked(), 3);
  f.setClock(day + DAY + 17 * 3_600_000); await f.corpus.tick(); f.setClock(day + DAY + 19 * 3_600_000); await f.corpus.tick();
  assert.equal(asked(), 3);
  // 確かめが失敗した日も、くり返さない。
  f.hooks.query = (query) => { if (query.startsWith('WITH live')) throw Error('d1 down'); };
  f.setClock(day + 2 * DAY + 18 * 3_600_000); assert.equal((await f.corpus.tick()).batch.failed, 3);
  f.wait(60_000); assert.equal((await f.corpus.tick()).batch.failed, 0);
  assert.equal(asked(), 6);
  delete f.hooks.query; f.wait(DAY); assert.equal((await f.corpus.tick()).batch.tooFew, 3);
});

void test('合図: 時間の上限を過ぎたら、残りを次の合図へ回す。渡さなければ 20 秒', { skip }, async (t) => {
  const f = fixture(t); await f.consent('u'); await f.consent('v');
  for (let i = 0; i < 4; i++) { await f.record('u', `a${i}`); await f.record('v', `b${i}`, { placed: true }); }
  f.revoke('v'); f.setClock(NOW + 15 * 3_600_000); // 束を確かめる時刻
  const none = await f.corpus.tick({ deadline: NOW });
  assert.deepEqual([none.sweep.erased, none.place.placed, none.batch.tooFew, none.timedOut], [0, 0, 0, true]);
  f.hooks.delete = () => f.wait(7_000);
  const some = await f.corpus.tick();
  assert.deepEqual([some.sweep.erased, some.place.placed, some.batch.tooFew, some.timedOut], [3, 0, 0, true]);
  const rest = await f.corpus.tick();
  assert.deepEqual([rest.sweep.erased, rest.place.placed, rest.batch.tooFew, rest.timedOut], [1, 4, 3, undefined]);
});

void test('束: 同じ指紋の束が重なっても、一覧が残る。無くなった一覧は、同じ中身の時だけ作り直し、できなければ数える', { skip }, async (t) => {
  const f = fixture(t); for (const user of ['u', 'v']) { await f.consent(user); await f.record(user, user, { placed: true }); }
  const { key } = await f.record('u', 'u2', { placed: true, at: NOW }), first = id('u');
  const point = (value) => f.sql.prepare('UPDATE eve_learning_decisions SET object_key=? WHERE work_id=?').run(value, first);
  const firstKey = f.row(first).object_key;
  // A の行の書き込みの間だけ、1 件が置き直しの途中。A が一覧を消す直前に、B が同じ指紋の束を作る。
  f.hooks.query = (query) => { if (query.startsWith('INSERT OR IGNORE INTO eve_learning_batches')) { delete f.hooks.query; point(null); } };
  f.hooks.delete = async () => { delete f.hooks.delete; point(firstKey); assert.equal((await batchOf(f)).state, 'created'); };
  assert.equal((await batchOf(f)).state, 'exists');
  assert.equal(f.batches().length, 1); assert.equal(f.manifests().length, 1);
  const [row] = f.batches(), manifestKey = `learning/v1/batches/${row.id}/${row.records_sha256}.json`, body = f.files.get(manifestKey);
  assert.equal(row.records_sha256, sha(hashesOf(f.manifests()[0]).join('\n')));
  // 無くなった一覧は、合図の確かめる番で、同じ中身で戻る。
  f.files.delete(manifestKey); f.setClock(Date.UTC(2027, 0, 2, 18));
  const back = await f.corpus.tick();
  assert.deepEqual([back.batch.exists, back.batch.manifestMissing, f.files.get(manifestKey)], [1, undefined, body]);
  // 取り消しで中身が変わった後は、違う中身の一覧を置かずに数える。
  f.files.delete(manifestKey); f.revoke('v'); f.wait(DAY);
  assert.equal((await f.corpus.tick()).batch.manifestMissing, 1);
  assert.equal(f.manifests().length, 0); assert.ok(f.files.has(key));
});

void test('学習の下の数: 足りない間は false', () => {
  assert.equal(EVE_LEARNING_TRAINING_MIN_RECORDS, 2000);
  for (const n of [0, 400, 1999, -1, NaN, Infinity, 2000.5]) assert.equal(learningTrainingReady(n), false);
  assert.equal(learningTrainingReady(2000), true);
});

void test('同意・本文の一致だけでは、仕事番号が違う成果や検収中に戻った成果を置かない', { skip }, async t => {
  const f = fixture(t); await f.consent('u');
  const first = await f.record('u', 'different-id');
  const second = await f.record('u', 'under-review');
  const mixed = await f.record('u', 'mixed-source');
  f.sql.prepare("UPDATE work_jobs SET payload=json_set(payload,'$.noahRemote',json('{}')) WHERE id=?").run(mixed.workId);
  f.sql.prepare("UPDATE work_jobs SET payload=json_set(payload,'$.id',?) WHERE id=?").run(id('other-work'), first.workId);
  f.sql.prepare("UPDATE work_jobs SET payload=json_set(payload,'$.status','review') WHERE id=?").run(second.workId);
  const result = await f.corpus.place();
  assert.equal(result.unmatched, 3);
  assert.equal(result.placed, 0);
  assert.equal(f.files.size, 0);
});
