import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { noahSnsRetryAt, xSnsBudget, xSnsOptOut, youTubeSnsQuota } from '../lib/noah-sns-provider-quota.ts';

function sqlite(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  const migration = '0079_noah_sns_provider_controls.sql';
  const ddl = readFileSync(new URL(`../drizzle/${migration}`, import.meta.url), 'utf8');
  assert.equal(readFileSync(new URL(`../drizzle-main/${migration}`, import.meta.url), 'utf8'), ddl);
  sql.exec(ddl);
  sql.exec(ddl);
  const db = { prepare(query) {
    const statement = sql.prepare(query);
    return { bind(...args) {
      return { run: async () => ({ meta: statement.run(...args) }), first: async () => statement.get(...args) ?? null };
    } };
  } };
  return { db, sql };
}

void test('X budget charges both counters once and refuses the 21st owner/501st overall send', async t => {
  const { db, sql } = sqlite(t);
  const now = () => Date.parse('2026-12-12T00:00:00Z');
  const reserve = xSnsBudget(db, now);
  const first = await Promise.all(Array.from({ length: 21 }, () => reserve('first')));
  assert.equal(first.filter(Boolean).length, 20);
  const others = await Promise.all(Array.from({ length: 480 }, (_, i) => reserve(`owner-${Math.floor(i / 20)}`)));
  assert.equal(others.filter(Boolean).length, 480);
  assert.equal(await reserve('another-owner'), false);
  assert.equal(sql.prepare("SELECT used FROM noah_sns_provider_quota WHERE provider='x' AND scope='total'").get().used, 500);
  assert.equal(await xSnsBudget(null, now)('fixture'), false);
});

void test('YouTube uses Pacific days and an independent read vs per-account send limit', async t => {
  const { db, sql } = sqlite(t);
  let time = Date.parse('2026-12-12T07:59:59Z');
  const reserve = youTubeSnsQuota(db, () => time);
  const details = { ownerId: 'fixture-owner', accountId: 'fixture-account' };
  const sent = await Promise.all(Array.from({ length: 11 }, () => reserve({ ...details, operation: 'send' })));
  assert.equal(sent.filter(Boolean).length, 10);
  sql.prepare("INSERT INTO noah_sns_provider_quota VALUES ('youtube', '2026-12-11', 'read', 1999)").run();
  assert.equal(await reserve({ ...details, operation: 'read' }), true);
  assert.equal(await reserve({ ...details, operation: 'read' }), false);
  assert.equal(await reserve({ ...details, accountId: 'another', operation: 'send' }), true);
  time += 1000;
  assert.equal(await reserve({ ...details, operation: 'send' }), true);
  assert.equal(await reserve({ ...details, operation: 'read' }), true);
  assert.deepEqual(sql.prepare("SELECT day, used FROM noah_sns_provider_quota WHERE scope='read' ORDER BY day").all().map(row => [row.day, row.used]), [['2026-12-11', 2000], ['2026-12-12', 1]]);
});

void test('X stores only a scoped mark for an opted-out actor and fails closed with no store', async t => {
  const { db, sql } = sqlite(t);
  const operation = xSnsOptOut(db, 'fixture-secret', () => 1000);
  const record = { ownerId: 'fixture-owner', accountId: 'fixture-account', actorId: '777' };
  assert.equal(await operation({ ...record, suppress: false }), false);
  assert.equal(await operation({ ...record, suppress: true }), true);
  assert.equal(await operation({ ...record, suppress: true }), true);
  assert.equal(await operation({ ...record, suppress: false }), true);
  assert.equal(await operation({ ...record, accountId: 'other-account', suppress: false }), false);
  const rows = sql.prepare('SELECT actor_mark FROM noah_sns_x_opt_outs').all();
  assert.equal(rows.length, 1);
  assert.match(rows[0].actor_mark, /^[0-9a-f]{64}$/u);
  await assert.rejects(xSnsOptOut(null, 'fixture-secret', () => 0)({ ...record, suppress: false }), { message: 'x-opt-out-unavailable' });
});

void test('上限に当たった返事は、枠の日付が変わる時まで待つ。分からない時は 15 分', () => {
  const now = Date.parse('2026-12-12T03:20:00Z');
  assert.equal(noahSnsRetryAt('x', 'budget', now), Date.parse('2026-12-13T00:00:00Z'));
  assert.equal(noahSnsRetryAt('youtube', 'quota', now), Date.parse('2026-12-12T08:00:00Z'));
  assert.equal(noahSnsRetryAt('youtube', 'quota', Date.parse('2026-07-12T08:00:00Z')), Date.parse('2026-07-13T07:00:00Z'), '夏時間');
  assert.equal(noahSnsRetryAt('x', 'quota', now), now + 15 * 60_000);
  assert.equal(noahSnsRetryAt('instagram', 'quota', now), now + 15 * 60_000);
});
