// 稼ぐ設計図の回の保存。本文は暗号のダミーだけを使い、実在の本人情報は入れない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createEveEarnStore } from '../lib/eve-earn-store.ts';

const MIGRATION = readFileSync(new URL('../drizzle/0146_eve_earn_runs.sql', import.meta.url), 'utf8');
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
  const db = d1(sqlite);
  return { sqlite, db, store: createEveEarnStore(db) };
}

const row = (id, blueprintId = `bp-${id}`) => ({
  id, ownerId: 'owner-1', agentId: 'earn-agent', blueprintId, combinationVersion: 1,
  state: 'running', nextAt: NOW, leaseUntil: null, revision: 1, payloadCipher: `cipher-${id}`,
  createdAt: NOW, updatedAt: NOW, inFlight: null,
});

void test('migration は冪等で、create は開始イベントを1つだけ足す', async (t) => {
  const f = fixture(t), first = row('run-001');
  assert.equal(await f.store.create(first), true);
  assert.equal(await f.store.create(first), false);
  assert.equal((await f.store.list(first.ownerId, first.agentId)).length, 1);
  const events = f.sqlite.prepare('SELECT event, step_id, reason FROM eve_earn_events WHERE run_id = ?').all(first.id).map((event) => ({ ...event }));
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
  const events = f.sqlite.prepare('SELECT revision, event FROM eve_earn_events WHERE run_id = ? ORDER BY revision').all(first.id).map((event) => ({ ...event }));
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
  let pending = await f.store.pendingNotice(first.ownerId, first.agentId);
  assert.deepEqual(pending, { id: first.id, at: NOW + 12 });
  await f.store.noticed(first.id, first.ownerId, NOW + 11);
  assert.deepEqual(await f.store.pendingNotice(first.ownerId, first.agentId), pending);
  await f.store.noticed(first.id, first.ownerId, pending.at);
  assert.equal(await f.store.pendingNotice(first.ownerId, first.agentId), null);
});
