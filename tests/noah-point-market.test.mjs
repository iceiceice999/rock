import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { akiraFixture } from './fixtures/noah/akira.mjs';
import { createNoahPointMarketApi } from '../lib/noah-point-market-api.ts';
import { pointMarketProbability, pointMarketQuote } from '../lib/noah-point-market.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';

const agent = 'agent.one';
const base = 'https://noah.test';
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function setup(t, initialPeople = 20) {
  const f = akiraFixture(t);
  const loadMigration = (name) => readFileSync(new URL(`../drizzle/${name}.sql`, import.meta.url), 'utf8');
  const marketMigration = loadMigration('0081_noah_point_market');
  const safetyMigration = loadMigration('0082_noah_point_market_safety');
  const schema = () => f.sql.prepare("SELECT name,sql FROM sqlite_schema ORDER BY name").all();
  f.sql.exec(marketMigration);
  const before = schema();
  f.sql.exec(safetyMigration);
  const first = schema();
  assert.deepEqual(first.filter((row) => before.some(({ name }) => name === row.name)), before);
  f.sql.exec(marketMigration);
  f.sql.exec(safetyMigration);
  assert.deepEqual(schema(), first);
  f.sql.exec(`
    CREATE TABLE noah_intake_families(id TEXT PRIMARY KEY, listed INT, hidden_at INT, withdrawn_at INT, claimed_by TEXT);
    CREATE TABLE sky_tool_packages(tool_id TEXT,user_id TEXT);
    CREATE TABLE noah_connections(id TEXT PRIMARY KEY, owner_id TEXT, family_key TEXT);
    CREATE TABLE noah_asks(connection_id TEXT, owner_id TEXT, work_id TEXT, state TEXT, finished_at INTEGER);
    CREATE TABLE work_jobs(id TEXT PRIMARY KEY, user_id TEXT);
    INSERT INTO noah_intake_families VALUES ('agent.one',1,NULL,NULL,'creator');
  `);
  function giveEvidence(at, prefix, count = 20) {
    for (let i = 0; i < count; i++) {
      const key = prefix + i;
      f.sql.prepare('INSERT INTO noah_connections VALUES (?,?,?)').run(key,key,agent);
      f.sql.prepare('INSERT INTO noah_asks VALUES (?,?,?,?,?)').run(key,key,key,'succeeded',at);
      f.sql.prepare('INSERT INTO work_jobs VALUES (?,?)').run(key,key);
    }
  }
  giveEvidence(Date.UTC(2026,10,20),'previous',initialPeople);
  let at = Date.UTC(2026,11,12);
  function advance(next) { at = next; }
  async function call(owner, order, line = owner) {
    const handler = createNoahPointMarketApi({ db:f.db, now: () => at, authenticate: async () => owner ? { owner, order: line } : null });
    const headers = order ? { origin:base, 'content-type':'application/json', [OWNER_SCOPE_HEADER]:await ownerScopeFor(owner) } : {};
    const response = await handler(new Request(`${base}/api/noah/point-market?agentRef=${agent}`, {
      method:order?'POST':'GET', headers, ...(order ? {body:JSON.stringify(order)} : {}),
    }));
    return {status:response.status, body:await response.json()};
  }
  return {f,call,advance,giveEvidence};
}

function order(market, n, quantity) {
  return { id:id(n), month:market.month, side:'yes', quantity, revision:market.revision,
    costMilli:pointMarketQuote(market.yes,market.no,'yes',quantity) };
}

void test('points buy and sell, stale quotes fail, retries are idempotent and settlement never repeats', async (t) => {
  const s = setup(t);
  const start = await s.call('fan');
  assert.equal(start.status,200);
  const opening = start.body.markets[0];
  assert.deepEqual(opening.history, []);
  const buy = order(opening,1,10);
  assert.equal((await s.call('fan',buy)).status,200);
  assert.equal((await s.call('fan',buy)).status,200);
  assert.equal((await s.call('fan',order(opening,2,10))).status,409);
  const held = (await s.call('fan')).body;
  assert.equal(held.markets[0].heldYes,10);
  assert.equal((await s.call('fan',order(held.markets[0],3,-11))).status,409);
  s.advance(Date.UTC(2026,11,12,15)); // 次の日（JST）
  const sell = order(held.markets[0],4,-3);
  assert.equal((await s.call('fan',sell)).status,200);
  const before = (await s.call('fan')).body;
  assert.equal(before.markets[0].heldYes,7);
  assert.deepEqual((await s.call(null)).body.markets[0].history, [
    { day: '2026-12-12', probability: pointMarketProbability(10, 0) },
    { day: '2026-12-13', probability: pointMarketProbability(7, 0) },
  ]);
  s.giveEvidence(Date.UTC(2027,0,20),'resolution');
  s.advance(Date.UTC(2027,1,4));
  const settled = (await s.call('fan')).body;
  assert.equal(settled.markets.find((market) => market.month === opening.month)?.outcome,'yes');
  assert.equal(settled.availableMilli,1_000_000-buy.costMilli-sell.costMilli+7000);
  assert.equal((await s.call('fan')).body.availableMilli,settled.availableMilli);
  assert.throws(() => s.f.sql.exec("UPDATE noah_point_markets SET outcome='no' WHERE outcome='yes'"),/final/u);
});

void test('authors cannot trade, an eSIM order cannot fund two accounts, and orders stop at the deadline', async (t) => {
  const s = setup(t);
  const market = (await s.call(null)).body.markets[0];
  assert.equal((await s.call('creator',order(market,1,10))).status,409);
  assert.equal((await s.call('fan1',order(market,2,10),'line-a')).status,200);
  const fresh = (await s.call('fan2')).body.markets[0];
  assert.equal((await s.call('fan2',order(fresh,3,10),'line-a')).status,409);
  s.advance(fresh.closesAt);
  assert.equal((await s.call('fan1',order(fresh,4,3),'line-a')).status,409);
});

void test('an Agent needs one real completion to open its first market and twenty for another', async (t) => {
  const s = setup(t, 0);
  assert.deepEqual((await s.call(null)).body.markets, []);
  s.giveEvidence(Date.UTC(2026,11,10), 'first-job', 1);
  const first = (await s.call(null)).body.markets;
  assert.equal(first.length, 1);
  assert.equal(first[0].month, '2027-01');
  assert.equal(first[0].threshold, 20);
  s.advance(Date.UTC(2027,0,10));
  assert.deepEqual((await s.call(null)).body.markets.map((item) => item.month), ['2027-01']);
  s.giveEvidence(Date.UTC(2026,11,20), 'monthly-jobs', 19);
  assert.deepEqual((await s.call(null)).body.markets.map((item) => item.month), ['2027-02', '2027-01']);
});


void test('one verified participant cannot hold over 100 units across both outcomes, and can sell to free room', async (t) => {
  const s = setup(t);
  const market = async (who = null) => (await s.call(who)).body.markets[0];
  const noOrder = (current, n, quantity) => ({
    ...order(current, n, quantity), side: 'no',
    costMilli: pointMarketQuote(current.yes, current.no, 'no', quantity),
  });
  assert.deepEqual((await market()).participation, { holders: 0, concentrated: false });
  assert.equal((await s.call('fan1', order(await market(), 10, 70))).status, 200);
  assert.deepEqual((await market()).participation, { holders: 1, concentrated: true });
  assert.equal((await s.call('fan1', noOrder(await market(), 11, 31))).status, 409);
  assert.equal((await s.call('fan1', noOrder(await market(), 12, 30))).status, 200);
  assert.equal((await s.call('fan1', noOrder(await market(), 13, 1))).status, 409);
  assert.equal((await s.call('fan1', order(await market(), 14, -1))).status, 200);
  assert.equal((await s.call('fan1', noOrder(await market(), 15, 1))).status, 200);
  assert.equal((await s.call('fan2', order(await market(), 16, 100))).status, 200);
  assert.equal((await s.call('fan3', order(await market(), 17, 1))).status, 200);
  assert.deepEqual((await market()).participation, { holders: 3, concentrated: false });
});

void test('aligned activity pauses the market before admitting the trigger order, then allows fresh orders when it resumes', async (t) => {
  const s = setup(t);
  const market = async (who = null) => (await s.call(who)).body.markets[0];
  const first = order(await market(), 31, 40);
  assert.equal((await s.call('fan1', first)).status, 200);
  assert.equal((await s.call('fan2', order(await market(), 32, 40))).status, 200);
  // A quote from an ineligible related user cannot freeze the market.
  assert.equal((await s.call('creator', order(await market(), 33, 40))).body.error, 'order_not_recorded');
  assert.equal((await market()).pausedUntil, null);
  const trigger = order(await market(), 34, 40);
  const halted = await s.call('fan3', trigger);
  assert.equal(halted.status, 409);
  assert.equal(halted.body.error, 'market_paused');
  assert.equal(halted.body.pausedUntil, Date.UTC(2026, 11, 12, 0, 15));
  assert.equal((await s.call('fan1', first)).status, 200, 'an accepted order can be looked up again during a pause');
  assert.equal((await s.call('fan4', order(await market(), 35, 1))).body.error, 'market_paused');
  const paused = await market('fan3');
  assert.equal(paused.open, false);
  assert.equal(paused.yes, 80);
  assert.equal(paused.pausedUntil, halted.body.pausedUntil);
  assert.equal(paused.heldYes, 0);
  assert.equal(paused.revision, 2);
  assert.equal(s.f.sql.prepare('SELECT COUNT(*) n FROM noah_point_market_pauses').get().n, 1);
  assert.equal(s.f.sql.prepare('SELECT aligned_accounts FROM noah_point_market_pauses').get().aligned_accounts, 3);
  assert.throws(() => s.f.sql.exec('DELETE FROM noah_point_market_pauses'), /immutable point market pause/);
  s.advance(halted.body.pausedUntil);
  assert.equal((await market()).open, true);
  assert.equal((await s.call('fan3', trigger)).status, 200, 'the same unrecorded order may be resubmitted after reopening');
});

void test('scattered or opposing orders do not trigger a coordinated surge pause', async (t) => {
  const s = setup(t);
  const market = async () => (await s.call(null)).body.markets[0];
  assert.equal((await s.call('fan1', order(await market(), 31, 40))).status, 200);
  s.advance(Date.UTC(2026, 11, 12, 0, 3));
  assert.equal((await s.call('fan2', order(await market(), 32, 40))).status, 200);
  const current = await market();
  const counter = { ...order(current, 33, 30), side: 'no', costMilli: pointMarketQuote(current.yes, current.no, 'no', 30) };
  assert.equal((await s.call('fan3', counter)).status, 200);
  assert.equal((await s.call('fan4', order(await market(), 34, 40))).status, 200);
  assert.equal((await market()).pausedUntil, null);
});
