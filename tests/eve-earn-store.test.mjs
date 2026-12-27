// 稼ぐ設計図の回の保存。本文は暗号のダミーだけを使い、実在の本人情報は入れない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createEveEarnStore } from '../lib/eve-earn-store.ts';

const MIGRATION = readFileSync(new URL('../drizzle/0148_noah_standing_blueprint_runs.sql', import.meta.url), 'utf8');
const NOW = 1_700_000_000_000;

function d1(sqlite) {
  const prepare = (query, args = []) => ({
    sql: query,
    args,
    bind(...next) { return prepare(query, next); },
    async first() { return sqlite.prepare(query).get(...args) ?? null; },
    async all() { return { results: sqlite.prepare(query).all(...args) }; },
    async run() { return { meta: { changes: Number(sqlite.prepare(query).run(...args).changes) } }; },
  });
  return {
    prepare,
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const result = statements.map((statement) => ({ meta: { changes: Number(sqlite.prepare(statement.sql).run(...statement.args).changes) } }));
        sqlite.exec('COMMIT');
        return result;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

function fixture(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  for (const statement of MIGRATION.split('--> statement-breakpoint')) if (statement.trim()) sqlite.exec(statement);
  // migration は2回流しても定義が変わらない（足すだけ）。
  for (const statement of MIGRATION.split('--> statement-breakpoint')) if (statement.trim()) sqlite.exec(statement);
  sqlite.exec(`PRAGMA foreign_keys = ON;
    CREATE TABLE noah_standing_agents (owner_id TEXT, agent_id TEXT, purpose TEXT, state TEXT, revision INTEGER, PRIMARY KEY(owner_id,agent_id));
    INSERT INTO noah_standing_agents VALUES ('owner-1', 'earn-agent', 'earn', 'on', 1);`);
  const db = d1(sqlite);
  return { sqlite, db, store: createEveEarnStore(db) };
}

const row = (id, blueprintId = `bp-${id}`) => ({
  id, ownerId: 'owner-1', agentId: 'earn-agent', blueprintId, combinationVersion: 1,
  state: 'running', nextAt: NOW, leaseUntil: null, revision: 1, payloadCipher: `cipher-${id}`,
  createdAt: NOW, updatedAt: NOW, inFlight: null,
});

function rawRun(sqlite, item) {
  sqlite.prepare(`INSERT INTO noah_standing_blueprint_runs
    (id, owner_id, agent_id, blueprint_id, combination_version, state, next_at, lease_until, revision, payload_cipher, created_at, updated_at, in_flight)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    item.id, item.ownerId, item.agentId, item.blueprintId, item.combinationVersion, item.state,
    item.nextAt, item.leaseUntil, item.revision, item.payloadCipher, item.createdAt, item.updatedAt, item.inFlight,
  );
}

function standing(sqlite, agentId, purpose, state, revision = 1) {
  sqlite.prepare('INSERT INTO noah_standing_agents (owner_id, agent_id, purpose, state, revision) VALUES (?, ?, ?, ?, ?)')
    .run('owner-1', agentId, purpose, state, revision);
}

void test('migration は冪等で、create は開始イベントを1つだけ足す', async (t) => {
  const f = fixture(t), first = row('run-001');
  assert.equal(await f.store.create(first), true);
  assert.equal(await f.store.create(first), false);
  assert.equal((await f.store.list(first.ownerId, first.agentId)).length, 1);
  const events = f.sqlite.prepare('SELECT event, step_id, reason FROM noah_standing_blueprint_events WHERE run_id = ?').all(first.id).map((event) => ({ ...event }));
  assert.deepEqual(events, [{ event: 'started', step_id: null, reason: 'created' }]);
  assert.equal(JSON.stringify(events).includes(first.payloadCipher), false);
});

void test('同じ設計図の生きた回は1つ、本人の生きた回は3つまで。終了回は履歴として残る', async (t) => {
  const f = fixture(t);
  assert.equal(await f.store.create(row('run-101', 'same-blueprint')), true);
  assert.equal(await f.store.create(row('run-102', 'same-blueprint')), false);
  assert.equal(await f.store.create(row('run-103', 'bp-3')), true);
  assert.equal(await f.store.create(row('run-104', 'bp-4')), true);
  assert.equal(await f.store.create(row('run-105', 'bp-5')), false);
  const first = (await f.store.list('owner-1', 'earn-agent')).find((item) => item.id === 'run-101');
  const held = await f.store.claim(first, NOW, NOW + 1000);
  assert.equal(await f.store.save(held, { state: 'finished', nextAt: NOW, payloadCipher: 'cipher-end', now: NOW + 1, event: 'finished', stepId: null, reason: 'complete' }), true);
  assert.equal(await f.store.create(row('run-106', 'bp-5')), true);
  assert.equal((await f.store.list('owner-1', 'earn-agent')).length, 4);
});

void test('claim/mark/save は版とleaseのCAS。inFlightを引き継ぎ、同じ版の再試行はfalseで終わる', async (t) => {
  const f = fixture(t), first = row('run-201');
  await f.store.create(first);
  const current = (await f.store.list(first.ownerId, first.agentId))[0];
  const held = await f.store.claim(current, NOW, NOW + 1000);
  assert.equal(held.revision, 2);
  assert.equal(held.leaseUntil, NOW + 1000);
  assert.equal(await f.store.claim(current, NOW, NOW + 1000), null, 'stale revision cannot claim');
  assert.equal(await f.store.mark(held, 'step-1', NOW + 1), true);
  assert.equal(await f.store.mark(held, 'step-1', NOW + 1), false, 'same lease cannot mark twice');
  const marked = (await f.store.list(first.ownerId, first.agentId))[0];
  assert.equal(marked.revision, held.revision, 'mark keeps revision');
  assert.equal(marked.inFlight, 'step-1');
  assert.equal(await f.store.save(held, { state: 'owner', nextAt: NOW + 2000, payloadCipher: 'cipher-owner', now: NOW + 2, event: 'owner', stepId: 'step-1', reason: 'awaiting-owner' }), true);
  assert.equal(await f.store.save(held, { state: 'owner', nextAt: NOW + 2000, payloadCipher: 'cipher-owner', now: NOW + 2, event: 'owner', stepId: 'step-1', reason: 'awaiting-owner' }), false, 'same revision save is idempotently rejected');
  const events = f.sqlite.prepare('SELECT revision, event FROM noah_standing_blueprint_events WHERE run_id = ? ORDER BY revision').all(first.id).map((event) => ({ ...event }));
  assert.deepEqual(events, [{ revision: 1, event: 'started' }, { revision: 3, event: 'owner' }]);
});

void test('期限切れのclaimはinFlightを消さず、通知の古い印で新しい印を消せない', async (t) => {
  const f = fixture(t), first = row('run-301');
  await f.store.create(first);
  let current = (await f.store.list(first.ownerId, first.agentId))[0];
  let held = await f.store.claim(current, NOW, NOW + 10);
  assert.equal(await f.store.mark(held, 'step-2', NOW + 1), true);
  current = (await f.store.list(first.ownerId, first.agentId))[0];
  held = await f.store.claim(current, NOW + 11, NOW + 100);
  assert.equal(held.inFlight, 'step-2');
  assert.equal(await f.store.save(held, { state: 'owner', nextAt: NOW + 3000, payloadCipher: 'cipher-owner-2', now: NOW + 12, event: 'owner', stepId: 'step-2', reason: 'again' }), true);
  const pending = await f.store.pendingNotice(first.ownerId, first.agentId);
  assert.deepEqual(pending, { id: first.id, at: NOW + 12 });
  await f.store.noticed(first.id, first.ownerId, NOW + 11);
  assert.deepEqual(await f.store.pendingNotice(first.ownerId, first.agentId), pending);
  await f.store.noticed(first.id, first.ownerId, pending.at);
  assert.equal(await f.store.pendingNotice(first.ownerId, first.agentId), null);
});

void test('回の台帳だけでは動けず、同じ本人の既存の運転に必ず属する', async (t) => {
  const f = fixture(t);
  assert.throws(() => rawRun(f.sqlite, { ...row('run-501'), agentId: 'not-an-agent' }), /FOREIGN KEY/u);
  assert.throws(() => rawRun(f.sqlite, { ...row('run-502'), ownerId: 'other' }), /FOREIGN KEY/u);
  assert.equal(await f.store.create(row('run-503')), true);
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM noah_standing_agents').get().n, 1);
  assert.equal(f.sqlite.prepare('PRAGMA foreign_key_check').all().length, 0);
});

void test('指定なしでも稼ぐ・onだけ、指定ありではstanding revisionも一致する操作に限る', async (t) => {
  const f = fixture(t);
  standing(f.sqlite, 'not-earn-agent', 'standing', 'on');
  standing(f.sqlite, 'paused-agent', 'earn', 'paused');
  standing(f.sqlite, 'old-agent', 'earn', 'on', 2);

  const blocked = async (item, label) => {
    assert.equal(await f.store.create({ ...item, id: `${item.id}-new` }), false, `${label}: create`);
    rawRun(f.sqlite, item);
    assert.equal((await f.store.list(item.ownerId, item.agentId)).length, 1, `${label}: list is read-only history`);
    assert.equal(await f.store.claim(item, NOW, NOW + 100), null, `${label}: claim`);
    f.sqlite.prepare('UPDATE noah_standing_blueprint_runs SET lease_until = ? WHERE id = ?').run(NOW + 100, item.id);
    const held = { ...item, leaseUntil: NOW + 100 };
    assert.equal(await f.store.mark(held, 'step-guard', NOW + 1), false, `${label}: mark`);
    assert.equal(await f.store.save(held, { state: 'owner', nextAt: NOW + 200, payloadCipher: 'cipher-next', now: NOW + 1, event: 'owner', stepId: 'step-guard', reason: 'blocked' }), false, `${label}: save`);
  };

  await blocked({ ...row('run-601'), agentId: 'not-earn-agent' }, '非earn');
  await blocked({ ...row('run-602'), agentId: 'paused-agent' }, 'paused');

  const old = { ...row('run-603'), agentId: 'old-agent' };
  rawRun(f.sqlite, old);
  assert.equal((await f.store.list(old.ownerId, old.agentId)).length, 1, 'revision指定なしはonの現行行を読める');
  const held = await f.store.claim(old, NOW, NOW + 100);
  assert.equal(held.revision, 2);
  const strict = createEveEarnStore(f.db, 1);
  assert.equal(await strict.create({ ...row('run-604'), agentId: 'old-agent' }), false, '古いstanding revisionではcreateしない');
  assert.equal((await strict.list(old.ownerId, old.agentId)).length, 1, 'listはstanding revisionによらず履歴を読む');
  assert.equal(await strict.claim(held, NOW, NOW + 200), null, '古いstanding revisionではclaimしない');
  assert.equal(await strict.mark(held, 'step-old', NOW + 1), false, '古いstanding revisionではmarkしない');
  assert.equal(await strict.save(held, { state: 'owner', nextAt: NOW + 300, payloadCipher: 'cipher-old', now: NOW + 1, event: 'owner', stepId: 'step-old', reason: 'blocked' }), false, '古いstanding revisionではsaveしない');
});
