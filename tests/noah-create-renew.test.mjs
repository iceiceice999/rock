// 「仕事を作る」: 収入が切れたら、また作る（W-noah-job-create-7、R-noah-job-create-06）。通信は無い。様子を読む口は偽物。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createNoahCreateEngine } from '../lib/noah-create.ts';
import * as renewal from '../lib/noah-create-renew.ts';
import { NOAH_CREATE_FIRST_BLUEPRINT as INSTA } from '../lib/noah-create-kinds.ts';
import { createNoahCreateRenewStore, createNoahCreateStore } from '../lib/noah-create-store.ts';

const { createNoahCreateRenewal, noahCreateEnded, noahCreateNextBlueprint, noahCreateRenewMemoryStore } = renewal;
const DAY = 24 * 3_600_000, START = Date.UTC(2026, 11, 25, 3), OWNER = 'owner-1';
const X = 'affiliate:ai-tools:x', INSTA_2 = 'affiliate:books:instagram';
const plan = { profile: { setting: '架空の店員' }, items: [{ day: 1, minute: 540, brief: '本の紹介', sponsored: false }] };
const quiet = { accountStopped: false, contractEnded: false, receipts: [] };
const paid = (id, day, over = {}) => ({ id, kind: 'payout', amountYen: 1200, verifiedBy: 'bank-check', voided: false, paidAt: START + day * DAY, ...over });
const runRow = (over = {}) => ({
  id: 'run-1', ownerId: OWNER, blueprintId: INSTA, prevRunId: null, state: 'active', stage: 'scheduled', cycle: 1, plan, planBase: START, plannedAt: START, nextIndex: 0,
  metrics: [], readAt: null, leaseUntil: 0, nextAdvanceAt: 0, failures: 0, emptyPlans: 0, stoppedAt: null, stopReason: null, linkLost: null, noticePending: false, createdAt: START, revision: 1, ...over,
});

const DDL = readFileSync(new URL('../drizzle/0103_noah_create.sql', import.meta.url), 'utf8');
/** D1 の形をした、記憶の中の SQLite。batch は 1 つの取引。 */
function sqliteDb() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(DDL);
  const statement = (query, args = []) => ({
    bind: (...next) => statement(query, next), first: async () => sql.prepare(query).get(...args) ?? null, all: async () => ({ results: sql.prepare(query).all(...args) }),
    now: () => ({ meta: { changes: Number(sql.prepare(query).run(...args).changes) } }), run: async () => statement(query, args).now(),
  });
  return { sql, prepare: (query) => statement(query), batch: async (list) => {
    sql.exec('BEGIN');
    try { const out = list.map((item) => item.now()); sql.exec('COMMIT'); return out; } catch (error) { sql.exec('ROLLBACK'); throw error; }
  } };
}
/** 保存先 2 つを、同じ口で扱う。 */
const backends = {
  記憶: () => {
    const runs = new Map();
    return { store: noahCreateRenewMemoryStore(runs), add: async (run) => { runs.set(run.id, run); }, all: () => [...runs.values()],
      ownerStop: async (id) => { runs.set(id, { ...runs.get(id), state: 'stopped', stopReason: 'owner' }); } };
  },
  D1: () => {
    const db = sqliteDb(), base = createNoahCreateStore(db);
    return { db, base, store: createNoahCreateRenewStore(db),
      add: async (run) => {
        assert.equal(await base.createRun(run), true);
        if (run.prevRunId) db.sql.prepare('UPDATE noah_create_runs SET prev_run_id = ? WHERE id = ?').run(run.prevRunId, run.id);
      },
      all: () => db.sql.prepare('SELECT * FROM noah_create_runs ORDER BY rowid').all().map((row) => ({ id: row.id, ownerId: row.owner_id, blueprintId: row.blueprint_id, state: row.state, stage: row.stage, stopReason: row.stop_reason, prevRunId: row.prev_run_id, plan: JSON.parse(row.progress_json).plan })),
      ownerStop: (id) => base.stopRun(OWNER, id, START) };
  },
};
function world(make, over = {}) {
  let n = 0;
  const w = { ...make(), clock: START + 60 * DAY, signals: quiet, repliesStopped: [] };
  w.renewal = createNoahCreateRenewal({
    open: true, store: w.store, now: () => w.clock, uuid: () => `next-${++n}`,
    kindFor: (id) => ([INSTA, INSTA_2, X].includes(id) ? { replies: { stop: async ({ runId }) => { if (w.replyFails) throw new Error('down'); w.repliesStopped.push(runId); } } } : null),
    signals: async () => { await w.during?.(); if (w.signals instanceof Error) throw w.signals; return w.signals; }, ...over,
  });
  w.renew = (id = 'run-1', owner = OWNER) => w.renewal.renew(owner, id);
  w.nexts = () => w.all().filter((run) => run.prevRunId !== null);
  return w;
}
const on = async (name, work) => { for (const [label, make] of Object.entries(backends)) await test(`${name}（${label}）`, () => work(make)); };

void test('判定: 始めの 30 日は数えない。その後 30 日続けて着金が 0 の時だけ切れる', () => {
  const at = (day, receipts = []) => noahCreateEnded(runRow(), { ...quiet, receipts }, START + day * DAY);
  assert.equal(at(30), null);
  assert.equal(at(59.99), null);
  assert.equal(at(60), 'income-none');
  assert.equal(at(60, [paid('a', 10)]), 'income-none', '始めの 30 日の着金は、数え始めを動かさない');
  assert.equal(at(60, [paid('a', 45)]), null);
  assert.equal(at(74, [paid('a', 45), paid('b', 31)]), null);
  assert.equal(at(75, [paid('a', 45), paid('b', 31)]), 'income-none');
});

void test('判定: 照合していない・取り消した・注文だけの物は、着金に数えない。読めない時は終わらせない', () => {
  const at = (receipts) => noahCreateEnded(runRow(), { ...quiet, receipts }, START + 60 * DAY);
  for (const over of [{ verifiedBy: null }, { voided: true }, { kind: 'order' }, { amountYen: null }, { amountYen: 0 }]) assert.equal(at([paid('a', 55, over)]), 'income-none', JSON.stringify(over));
  assert.equal(at(null), 'unknown');
  assert.equal(at([paid('a', 0, { paidAt: null })]), 'unknown', '時刻の分からない着金が有る');
  assert.equal(at([paid('a', 0, { paidAt: null, verifiedBy: null })]), 'income-none');
});

void test('判定: アカウント停止と契約の終わりは、30 日を待たない。停止が分からない間は決めない', () => {
  const now = START + DAY;
  assert.equal(noahCreateEnded(runRow(), { ...quiet, accountStopped: true, contractEnded: true }, now), 'account-stopped');
  assert.equal(noahCreateEnded(runRow({ state: 'paused' }), { ...quiet, accountStopped: true }, now), 'account-stopped');
  assert.equal(noahCreateEnded(runRow(), { ...quiet, contractEnded: true }, now), 'contract-ended');
  assert.equal(noahCreateEnded(runRow(), { ...quiet, contractEnded: null }, now), null);
  assert.equal(noahCreateEnded(runRow(), { ...quiet, accountStopped: null, contractEnded: true }, START + 90 * DAY), 'unknown');
  for (const over of [{ plan: null }, { state: 'paused' }]) assert.equal(noahCreateEnded(runRow(over), quiet, START + 90 * DAY), null);
});

void test('選び方: 止められた SNS を使う設計図は、名前が違っても選ばない。今の印だけなら「次が無い」', () => {
  const next = (ended, stopped, ids, hasKind = () => true) => noahCreateNextBlueprint({ ended, stopped, hasKind, ...(ids ? { marks: Object.fromEntries(ids.map((id) => [id, 'kind'])) } : {}) });
  assert.equal(next(INSTA, [INSTA]), null);
  assert.equal(next(INSTA, []), INSTA);
  assert.equal(next(INSTA, [INSTA], [INSTA, INSTA_2]), null);
  assert.equal(next(INSTA, [INSTA], [INSTA, INSTA_2, X]), X);
  assert.equal(next(X, [INSTA], [INSTA, INSTA_2, X]), X, '前に止められた SNS にも戻らない');
  assert.equal(next(INSTA, [], [INSTA, X]), X, 'ほかの種類が先');
  assert.equal(next(INSTA, [], [INSTA, X], (id) => id !== X), INSTA, '部品の無い種類は選ばない');
  assert.equal(next(X, ['no-such-blueprint'], [INSTA, X]), null, 'どこで止められたか分からない');
});

void on('収入が切れた・契約が終わった時: 理由の行 1 つと、次の物 1 つ。もう一度呼んでも増えない', async (make) => {
  for (const [signals, reason] of [[quiet, 'income-none'], [{ ...quiet, contractEnded: true }, 'contract-ended']]) {
    const w = world(make);
    await w.add(runRow());
    w.signals = signals;
    const expected = { ended: true, reason, nextRunId: 'next-1', repliesStopped: true };
    assert.deepEqual(await w.renew(), expected);
    assert.deepEqual(await w.renew(), expected);
    assert.deepEqual(w.all().map(({ id, blueprintId, state, stage, stopReason, prevRunId, plan: made }) => [id, blueprintId, state, stage, stopReason, prevRunId, made === null]),
      [['run-1', INSTA, 'stopped', 'stopped', reason, null, false], ['next-1', INSTA, 'active', 'planning', null, 'run-1', true]]);
    assert.ok(w.repliesStopped.length && w.repliesStopped.every((id) => id === 'run-1'));
  }
});

void on('切れていない・確かめられない・閉じている・別の人の時は、何も変えない', async (make) => {
  const w = world(make);
  await w.add(runRow());
  const before = JSON.stringify(w.all());
  w.clock = START + 59 * DAY;
  assert.deepEqual(await w.renew(), { ended: false, why: 'live' });
  w.clock = START + 60 * DAY;
  for (const signals of [new Error('down'), { ...quiet, receipts: null }, { ...quiet, accountStopped: null }]) { w.signals = signals; assert.deepEqual(await w.renew(), { ended: false, why: 'unknown' }); }
  w.signals = quiet;
  assert.deepEqual(await w.renew('run-1', 'owner-2'), { ended: false, why: 'closed' });
  const closed = createNoahCreateRenewal({ open: false, store: w.store, kindFor: () => ({}), signals: async () => { throw new Error('読まない'); } });
  assert.deepEqual(await closed.renew(OWNER, 'run-1'), { ended: false, why: 'closed' });
  assert.equal(JSON.stringify(w.all()), before);
});

void on('アカウント停止: 別の種類が無ければ理由だけを残す。同じ SNS に作り直した数 0', async (make) => {
  const w = world(make);
  await w.add(runRow());
  w.signals = { ...quiet, accountStopped: true };
  for (let i = 0; i < 3; i += 1) assert.deepEqual(await w.renew(), { ended: true, reason: 'account-stopped', nextRunId: null, repliesStopped: true });
  assert.equal(w.nexts().length, 0);
  assert.equal(w.all()[0].stopReason, 'account-stopped');
});

void on('アカウント停止: 別の種類が有ればそちらへ。その次が切れても、止められた SNS には戻らない', async (make) => {
  const w = world(make, { marks: { [INSTA]: 'a', [INSTA_2]: 'a', [X]: 'b' } });
  await w.add(runRow());
  w.signals = { ...quiet, accountStopped: true };
  assert.equal((await w.renew()).nextRunId, 'next-1');
  w.signals = { ...quiet, contractEnded: true };
  assert.equal((await w.renew('next-1')).nextRunId, 'next-2');
  w.signals = { ...quiet, accountStopped: true };
  assert.equal((await w.renew('next-2')).nextRunId, null);
  assert.deepEqual(w.nexts().map((run) => run.blueprintId), [X, X]);
});

void on('同時に呼んでも、次の物は 1 つ', async (make) => {
  const w = world(make);
  await w.add(runRow());
  const results = await Promise.all(Array.from({ length: 5 }, () => w.renew()));
  assert.equal(w.nexts().length, 1);
  assert.deepEqual([...new Set(results.map((result) => result.nextRunId))], [w.nexts()[0].id]);
});

void on('本人が止めた物からは始めない。確かめている間に止めた時も、理由を書き換えない', async (make) => {
  const w = world(make);
  await w.add(runRow());
  w.during = () => w.ownerStop('run-1');
  assert.deepEqual(await w.renew(), { ended: false, why: 'owner-stopped' });
  assert.deepEqual(await w.renew(), { ended: false, why: 'owner-stopped' });
  assert.deepEqual(w.all().map((run) => run.stopReason), ['owner']);

  const after = world(make);
  await after.add(runRow());
  assert.equal((await after.renew()).nextRunId, 'next-1');
  await after.ownerStop('next-1');
  assert.equal((await after.renew()).nextRunId, 'next-1');
  assert.deepEqual(await after.renew('next-1'), { ended: false, why: 'owner-stopped' });
  assert.equal(after.all().length, 2, '次の物を本人が止めた後も、増えない');
});

void on('同時に育てる物は 1 人 1 つ: ほかの物が動いている間は、次を始めない。別の人の物は関係ない', async (make) => {
  const w = world(make);
  await w.add(runRow());
  await w.add(runRow({ id: 'other', blueprintId: X }));
  assert.deepEqual(await w.renew(), { ended: true, reason: 'income-none', nextRunId: null, repliesStopped: true });
  const two = world(make);
  await two.add(runRow());
  await two.add(runRow({ id: 'theirs', ownerId: 'owner-2', blueprintId: X }));
  assert.equal((await two.renew()).nextRunId, 'next-1');
});

void on('返事のルールを止められない時は、そう返す。もう一度呼ぶと止まる', async (make) => {
  const w = world(make);
  await w.add(runRow());
  w.replyFails = true;
  assert.equal((await w.renew()).repliesStopped, false);
  w.replyFails = false;
  assert.equal((await w.renew()).repliesStopped, true);
  assert.equal(w.nexts().length, 1);
});

void test('D1: 前の物の予約だけが止まり、出した物は残る。次の物は、今ある芯で計画 1 つになる', async () => {
  const w = world(backends.D1);
  await w.add(runRow());
  const post = (postId, state) => ({ ownerId: OWNER, runId: 'run-1', postId, cycle: 1, draft: null, state, publishAt: START, nextAttemptAt: START, attempts: 0, claimId: null, claimedAt: null, externalId: state === 'published' ? 'ext' : null, publishedAt: null, reasons: [] });
  assert.equal(await w.base.addPost(post('p1', 'scheduled')), 'added');
  assert.equal(await w.base.addPost(post('p2', 'published')), 'added');
  assert.equal((await w.renew()).nextRunId, 'next-1');
  assert.deepEqual((await w.base.posts('run-1')).map((item) => [item.postId, item.state]), [['p1', 'stopped'], ['p2', 'published']]);
  assert.equal((await w.store.run('next-1')).prevRunId, 'run-1');

  let plans = 0;
  const engine = createNoahCreateEngine({ open: true, store: w.base, registrationMissing: async () => [], notify: async () => {}, authorize: async () => ({ ok: true }), now: () => w.clock,
    kindFor: () => ({ id: 'kind', link: async () => 'linked', plan: async () => { plans += 1; return plan; } }) });
  assert.equal(await engine.advance('run-1'), 'closed');
  assert.equal(await engine.advance('next-1'), 'planned');
  assert.equal(plans, 1);
  const saved = await w.store.run('next-1');
  assert.deepEqual([saved.plan.items.length, saved.prevRunId], [1, 'run-1'], '芯が保存しても、前の物の番号は消えない');
});

void test('D1: 鍵は（本人・前の物の番号）。migration は 2 回流しても同じ', () => {
  const { sql } = sqliteDb(), shape = () => JSON.stringify(sql.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all());
  const before = shape();
  sql.exec(DDL);
  assert.equal(shape(), before);
  assert.equal(readFileSync(new URL('../drizzle-main/0103_noah_create.sql', import.meta.url), 'utf8'), DDL);
  const add = (id, owner, blueprint, prev) => sql.prepare("INSERT INTO noah_create_runs (id, owner_id, blueprint_id, state, stage, progress_json, lease_until, next_advance_at, prev_run_id, created_at, revision) VALUES (?, ?, ?, 'active', 'planning', '{}', 0, 0, ?, 1, 1)").run(id, owner, blueprint, prev);
  add('a', 'o1', 'b1', 'prev'); add('b', 'o2', 'b1', 'prev'); add('c', 'o1', 'b2', null); add('d', 'o1', 'b3', null);
  assert.throws(() => add('e', 'o1', 'b4', 'prev'), /UNIQUE/u);
});

void test('「取る」を止めない: 触る表は「作る」の 2 つだけで、「取る」の保存と口を読み込まない', async () => {
  const w = world(backends.D1), queries = [];
  await w.add(runRow());
  // 「取る」の側の見本の表。始める・切れる・作り直すの後も、変わらない。
  w.db.sql.exec("CREATE TABLE fetch_sample (id TEXT, state TEXT); INSERT INTO fetch_sample VALUES ('apply-1', 'applying');");
  const spied = { ...w.db, prepare: (query) => { queries.push(query); return w.db.prepare(query); } };
  const spy = createNoahCreateRenewal({ open: true, store: createNoahCreateRenewStore(spied), kindFor: () => ({}), signals: async () => quiet, now: () => w.clock });
  assert.equal((await spy.renew(OWNER, 'run-1')).ended, true);
  const tables = new Set(queries.flatMap((query) => [...query.matchAll(/\b(?:FROM|INTO|UPDATE|JOIN)\s+(\w+)/gu)].map((match) => match[1])));
  assert.deepEqual([...tables].filter((name) => !['noah_create_runs', 'noah_create_posts'].includes(name)), []);
  assert.deepEqual({ ...w.db.sql.prepare('SELECT * FROM fetch_sample').get() }, { id: 'apply-1', state: 'applying' });

  // 「作る」の自分のファイルのほかに、読み込んでよい物（設計図の一覧と、誤りの型）。
  const allowed = { 'noah-create-renew': ['noah-business'], 'noah-create': [], 'noah-create-store': ['noah-agent-upload'] };
  for (const [file, imports] of Object.entries(allowed)) {
    const source = readFileSync(new URL(`../lib/${file}.ts`, import.meta.url), 'utf8');
    const found = [...source.matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/gu)].map((match) => match[1].replace(/^\.\/|\.ts$/gu, ''));
    assert.deepEqual(found.filter((name) => !imports.includes(name) && !name.startsWith('noah-create')), [], file);
  }
});

void test('アカウントを作る口が無い', () => {
  assert.deepEqual(Object.keys(renewal).filter((name) => /createAccount|sign.?up|register|password/iu.test(name)), []);
});
