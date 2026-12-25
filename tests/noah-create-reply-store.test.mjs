// 「仕事を作る」の返事の印の保存（W-noah-job-create-2 の 4、R-noah-job-create-08）。記憶の保存と D1 の保存（SQLite）が、同じ決まりを守る。通信は無い。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createNoahCreateEngine, NOAH_CREATE_DAILY_REPLY_LIMIT } from '../lib/noah-create.ts';
import { noahCreateReplyMemoryStore } from '../lib/noah-create-reply.ts';
import { createNoahCreateReplyStore, createNoahCreateStore } from '../lib/noah-create-store.ts';
import { comment } from './fixtures/noah/sns.mjs';

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE, START = Date.UTC(2026, 11, 25, 3), OWNER = 'owner-1';
const DDL = readFileSync(new URL('../drizzle-pending/0119_noah_create.sql', import.meta.url), 'utf8');
/** D1 の形をした、記憶の中の SQLite。batch は 1 つの取引。 */
function sqliteDb(migrate = true) {
  const sql = new DatabaseSync(':memory:');
  if (migrate) sql.exec(DDL);
  const statement = (query, args = []) => ({
    bind: (...next) => statement(query, next), first: async () => sql.prepare(query).get(...args) ?? null, all: async () => ({ results: sql.prepare(query).all(...args) }),
    now: () => (/^\s*SELECT/u.test(query) ? { results: sql.prepare(query).all(...args), meta: { changes: 0 } } : { results: [], meta: { changes: Number(sql.prepare(query).run(...args).changes) } }),
    run: async () => statement(query, args).now(),
  });
  return { sql, prepare: (query) => statement(query), batch: async (list) => {
    sql.exec('BEGIN');
    try { const out = list.map((item) => item.now()); sql.exec('COMMIT'); return out; } catch (error) { sql.exec('ROLLBACK'); throw error; }
  } };
}
const plan = { profile: {}, items: [{ day: 1, minute: 540, brief: '本の紹介', sponsored: true }] };
const runRow = (id, ownerId, blueprintId = 'b1') => ({
  id, ownerId, blueprintId, state: 'active', stage: 'scheduled', cycle: 1, plan, planBase: START, plannedAt: START, nextIndex: 0,
  metrics: [], readAt: null, leaseUntil: 0, nextAdvanceAt: 0, failures: 0, emptyPlans: 0, stoppedAt: null, stopReason: null, linkLost: null, noticePending: false, createdAt: START, revision: 1,
});
const backends = { 記憶: (runs) => noahCreateReplyMemoryStore(async (id) => (await runs.run(id))?.state === 'active'), D1: (_, db) => createNoahCreateReplyStore(db) };
const on = async (name, work) => {
  for (const [label, make] of Object.entries(backends)) await test(`${name}（${label}）`, async () => {
    const db = sqliteDb(), runs = createNoahCreateStore(db), store = make(runs, db);
    for (const row of [runRow('run-1', OWNER), runRow('run-3', 'owner-2')]) assert.equal(await runs.createRun(row), true);
    /** 1 人 1 つなので、前の仕事を止めてから、次の仕事を始める。 */
    const nextRun = async () => { assert.equal(await runs.stopRun(OWNER, 'run-1', START), true); assert.equal(await runs.createRun(runRow('run-2', OWNER, 'b2')), true); };
    await work({ runs, store, nextRun, claim: (over = {}) => store.claim({ ownerId: OWNER, runId: 'run-1', replyId: 'c1', claimId: 'k1', now: START, dayStart: START - DAY / 2, ...over }),
      settle: (patch, over = {}) => store.settle({ ownerId: OWNER, replyId: 'c1', claimId: 'k1', patch, ...over }) });
  });
};

void on('同じコメントの印は 1 回だけ。同時の 2 回も、別の仕事からも、取れるのは 1 つ', async ({ claim, settle, store, nextRun }) => {
  const both = await Promise.all([claim(), claim({ claimId: 'k2' }), claim({ claimId: 'k3' })]);
  assert.deepEqual(both.filter(Boolean), [{ repliedToday: 0 }]);
  for (const state of ['sent', 'unknown', 'skipped']) {
    const replyId = `c-${state}`;
    assert.ok(await claim({ replyId }));
    assert.equal(await settle({ state, reasons: [] }, { replyId }), true);
    assert.equal(await claim({ replyId, claimId: 'later', now: START + 30 * DAY }), null, state);
  }
  assert.ok(await claim({ ownerId: 'owner-2', runId: 'run-3' }), '別の人の同じ番号は、別の印');
  assert.equal((await store.rows('run-1', 50)).length, 4);
  await nextRun();
  for (const replyId of ['c1', 'c-sent']) assert.equal(await claim({ replyId, claimId: 'k4', runId: 'run-2' }), null, '前の仕事で印を取った物');
});

void on('waiting の時だけ、時刻が来たら取り直せる。古い印では書けない', async ({ claim, settle, store }) => {
  await claim();
  assert.equal(await settle({ state: 'waiting', nextAttemptAt: START + MINUTE, reasons: ['retry'] }), true);
  assert.equal(await settle({ state: 'sent', externalId: 'x' }), false, 'もう sending でない');
  assert.equal(await claim({ claimId: 'k2', now: START + MINUTE - 1 }), null);
  const again = await Promise.all(['k2', 'k3'].map((claimId) => claim({ claimId, now: START + MINUTE })));
  assert.equal(again.filter(Boolean).length, 1);
  assert.equal(await settle({ state: 'sent', externalId: 'old' }), false, '前の印');
  assert.deepEqual((await store.rows('run-1', 1))[0], { ownerId: OWNER, runId: 'run-1', replyId: 'c1', state: 'sending', claimId: 'k2', claimedAt: START + MINUTE, nextAttemptAt: START + MINUTE, externalId: null, reasons: [] });
  assert.equal(await settle({ state: 'sent', externalId: 'r1', reasons: [] }, { claimId: 'k2', ownerId: 'owner-2' }), false);
  assert.equal(await settle({ state: 'sent', externalId: 'r1', reasons: [] }, { claimId: 'k2' }), true);
  assert.deepEqual((await store.rows('run-1', 1)).map((row) => [row.state, row.externalId]), [['sent', 'r1']]);
});

void on('その日の数: 送った物・送っている物・分からない物を、仕事をまたいで数える。止めた仕事の印は取れない', async ({ claim: claimIn, settle, runs, store, nextRun }) => {
  await claimIn({ replyId: 'yesterday', now: START - DAY });
  await claimIn({ replyId: 'other' });
  await nextRun();
  const claim = (over = {}) => claimIn({ runId: 'run-2', ...over });
  for (const [i, state] of ['sent', 'unknown', 'waiting', 'skipped'].entries()) { await claim({ replyId: state, now: START + i }); await settle({ state }, { replyId: state }); }
  await claim({ replyId: 'theirs', ownerId: 'owner-2', runId: 'run-3' });
  assert.deepEqual(await claim({ now: START + 9 }), { repliedToday: 3 });
  assert.deepEqual((await store.rows('run-2', 2)).map((row) => row.replyId), ['c1', 'skipped'], '新しい順');
  await runs.stopRun(OWNER, 'run-2', START);
  assert.equal(await claim({ replyId: 'after' }), null);
  assert.equal(await claim({ replyId: 'none', runId: 'no-such-run' }), null);
});

void on('1 日の上限: 芯から同時に送っても、上限ちょうどで止まる', async ({ runs, store }) => {
  const sent = [];
  const kind = { id: 'k', respond: { write: async () => ({ text: 'ありがとう AI', aiLabel: true, sponsored: false, adLabel: false, likeness: { realPerson: false, copiedWork: false } }), send: async ({ event }) => { sent.push(event.eventKey); return { ok: true, externalId: `r-${sent.length}` }; } } };
  const engine = () => createNoahCreateEngine({ open: true, store: runs, replyStore: store, kindFor: () => kind, official: () => 'auto', trust: async () => 'trust', authorize: async () => ({ ok: true }), now: () => START });
  const events = Array.from({ length: NOAH_CREATE_DAILY_REPLY_LIMIT + 5 }, (_, i) => comment({ id: `c${i}`, occurredAt: START }));
  await Promise.all([engine(), engine(), engine()].map((item) => item.reply(OWNER, 'b1', events)));
  assert.deepEqual([sent.length, new Set(sent).size], [NOAH_CREATE_DAILY_REPLY_LIMIT, NOAH_CREATE_DAILY_REPLY_LIMIT]);
});

void test('D1: 別の人の仕事の番号では、印を取れない。表が無い時、読む側は空、印を取る側は 503。索引を使う', async () => {
  const db = sqliteDb(), store = createNoahCreateReplyStore(db);
  await createNoahCreateStore(db).createRun(runRow('run-1', OWNER));
  assert.equal(await store.claim({ ownerId: 'owner-2', runId: 'run-1', replyId: 'c1', claimId: 'k', now: START, dayStart: 0 }), null);
  const empty = createNoahCreateReplyStore(sqliteDb(false));
  assert.deepEqual(await empty.rows('run-1', 5), []);
  await assert.rejects(empty.claim({ ownerId: OWNER, runId: 'run-1', replyId: 'c1', claimId: 'k', now: START, dayStart: 0 }), (error) => error.status === 503);
  const detail = (query) => db.sql.prepare(`EXPLAIN QUERY PLAN ${query}`).all('a', 1)[0].detail;
  assert.match(detail('SELECT count(*) FROM noah_create_replies WHERE owner_id = ? AND claimed_at >= ?'), /noah_create_replies_owner_day/u);
  assert.match(detail('SELECT * FROM noah_create_replies WHERE run_id = ? ORDER BY claimed_at DESC LIMIT ?'), /noah_create_replies_run/u);
});
