// 自動で動く 2 つの仕組みの様子（W-noah-standing-5・R-noah-standing-02）。続けて任せる仕組みと、収益 Agent の自動運転を並べる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { noahRevenueSwitch, noahStandingSwitch } from '../lib/noah-automation-status.ts';
import { automationLines } from '../lib/eye/operations.ts';

const DDL = readFileSync(new URL('../drizzle/0083_noah_standing.sql', import.meta.url), 'utf8');
const AT = Date.UTC(2026, 11, 25, 3, 0, 0);
function world(t, { table = true } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  if (table) sql.exec(DDL);
  const add = (n, last) => sql.prepare(`INSERT INTO noah_standing_agents (owner_id, agent_id, state, connection_id, profile_digest, agent_revision, time_zone, daily_runs, last_run_at, last_opened_at, approved_at, created_at, updated_at)
    VALUES (?, ?, 'on', ?, ?, 1, 'Asia/Tokyo', 4, ?, 1, 1, 1, 1)`).run('owner-' + n, '0'.repeat(35) + n, '1'.repeat(36), 'a'.repeat(64), last);
  return { db: d1(sql).db, add };
}

void test('続けて任せる仕組み: 開いている・閉じている・最後に動いた時刻（人をまたいで一番新しい物）', async (t) => {
  const w = world(t); w.add(1, AT - 5000); w.add(2, AT); w.add(3, null);
  assert.deepEqual(await noahStandingSwitch({ setting: 'on', ready: () => true, db: w.db }), { id: 'standing', open: true, reason: null, lastRunAt: AT, lastRunKnown: true });
  // 設定が閉じていても、最後に動いた時刻は分かる。準備の確かめは呼ばない。
  const closed = await noahStandingSwitch({ setting: undefined, ready: () => assert.fail('閉じている時は呼ばない'), db: w.db });
  assert.deepEqual([closed.open, closed.reason, closed.lastRunAt], [false, 'setting', AT]);
  // on 以外の値では開かない。
  assert.equal((await noahStandingSwitch({ setting: 'true', ready: () => true, db: w.db })).open, false);
});

void test('続けて任せる仕組み: 設定だけでは「開いている」と言わない。表が無い本番でも壊れない', async (t) => {
  const w = world(t, { table: false });
  assert.deepEqual(await noahStandingSwitch({ setting: 'on', ready: () => true, db: w.db }), { id: 'standing', open: false, reason: 'table', lastRunAt: null, lastRunKnown: true });
  const closed = await noahStandingSwitch({ setting: undefined, ready: () => true, db: w.db });
  assert.deepEqual([closed.open, closed.reason], [false, 'setting']);
  const full = world(t);
  assert.equal((await noahStandingSwitch({ setting: 'on', ready: () => false, db: full.db })).reason, 'incomplete');
  assert.equal((await noahStandingSwitch({ setting: 'on', ready: () => { throw Error('x'); }, db: full.db })).reason, 'incomplete');
  // DB が読めない時は、「まだ動いていない」とは言わない。
  const broken = await noahStandingSwitch({ setting: 'on', ready: () => true, db: { prepare() { throw Error('D1 down'); } } });
  assert.equal(broken.lastRunKnown, false);
  assert.match(automationLines(broken).last, /読めません/);
  assert.equal((await noahStandingSwitch({ setting: undefined, ready: () => true, db: null })).lastRunKnown, false);
});

void test('収益 Agent の自動運転: NOAH_STANDING と別に、自分の開閉と時刻を出す。中身は出さない', async () => {
  const value = { running: true, lastChecked: AT, owner: 'owner-secret', results: [{ title: '募集' }] };
  const on = await noahRevenueSwitch(async () => ({ value }));
  assert.deepEqual(on, { id: 'revenue', open: true, reason: null, lastRunAt: AT, lastRunKnown: true });
  const off = await noahRevenueSwitch(async () => ({ value: { ...value, running: false } }));
  assert.deepEqual([off.open, off.reason, off.lastRunAt], [false, 'stopped', AT]);
  assert.deepEqual(await noahRevenueSwitch(async () => null), { id: 'revenue', open: false, reason: 'stopped', lastRunAt: null, lastRunKnown: true });
  // 読めない時は、「閉じている」と言わない。
  assert.deepEqual(await noahRevenueSwitch(async () => { throw Error('storage'); }), { id: 'revenue', open: null, reason: 'unreadable', lastRunAt: null, lastRunKnown: false });
});

void test('画面の文: 開閉・時刻・それぞれの止め方が分かれている', () => {
  const standing = automationLines({ id: 'standing', open: false, reason: 'setting', lastRunAt: null, lastRunKnown: true });
  const revenue = automationLines({ id: 'revenue', open: true, reason: null, lastRunAt: AT, lastRunKnown: true });
  assert.equal(standing.state, '閉じている'); assert.match(standing.last, /まだ動いていません/);
  assert.equal(revenue.state, '開いている'); assert.match(revenue.last, /2026/);
  assert.match(revenue.help, /NOAH_STANDING では止まりません/);
  assert.doesNotMatch(standing.help, /止める時は/);
});
