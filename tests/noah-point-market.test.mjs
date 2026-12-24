import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { akiraFixture } from './fixtures/noah/akira.mjs';
import { createNoahPointMarketApi } from '../lib/noah-point-market-api.ts';
import { pointMarketHistory, pointMarketProbability, pointMarketQuote, pointMarketUnitPrice } from '../lib/noah-point-market.ts';
import { akiraMonthStart } from '../lib/noah-akira.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';

const agent = 'agent.one';
const base = 'https://noah.test';
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function setup(t, initialPeople = 20) {
  const f = akiraFixture(t);
  const migration = readFileSync(new URL('../drizzle/0081_noah_point_market.sql', import.meta.url), 'utf8');
  f.sql.exec(migration);
  const schema = () => f.sql.prepare("SELECT name,sql FROM sqlite_schema ORDER BY name").all();
  const first = schema();
  f.sql.exec(migration);
  assert.deepEqual(schema(), first);
  f.sql.exec(`
    CREATE TABLE noah_intake_families(id TEXT PRIMARY KEY, listed INT, hidden_at INT, withdrawn_at INT, claimed_by TEXT);
    CREATE TABLE sky_tool_packages(tool_id TEXT,user_id TEXT);
    CREATE TABLE noah_connections(id TEXT PRIMARY KEY, owner_id TEXT, family_key TEXT);
    CREATE TABLE noah_asks(connection_id TEXT, owner_id TEXT, work_id TEXT, state TEXT, finished_at INTEGER);
    CREATE TABLE work_jobs(id TEXT PRIMARY KEY, user_id TEXT);
    INSERT INTO noah_intake_families VALUES ('agent.one',1,NULL,NULL,'creator');
  `);
  // task 276: ほかの Agent の名前は、詳細と同じく、系列の代表の候補（noah_intake_candidates.name）から読む。
  f.sql.exec(`
    ALTER TABLE noah_intake_families ADD COLUMN representative_id TEXT;
    CREATE TABLE noah_intake_candidates(id TEXT PRIMARY KEY, name TEXT);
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
  // phase: 売り買いの段階（作業票 297）。渡さない時は、今までの試験と同じ（段階の門を通らない）。
  async function call(owner, order, line = owner, phase) {
    const handler = createNoahPointMarketApi({ db:f.db, now: () => at, authenticate: async () => owner ? { owner, order: line } : null, ...(phase ? { phase } : {}) });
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
  const buy = order(opening,1,10);
  assert.equal((await s.call('fan',buy)).status,200);
  assert.equal((await s.call('fan',buy)).status,200);
  assert.equal((await s.call('fan',order(opening,2,10))).status,409);
  const held = (await s.call('fan')).body;
  assert.equal(held.markets[0].heldYes,10);
  assert.equal((await s.call('fan',order(held.markets[0],3,-11))).status,409);
  const sell = order(held.markets[0],4,-3);
  assert.equal((await s.call('fan',sell)).status,200);
  const before = (await s.call('fan')).body;
  assert.equal(before.markets[0].heldYes,7);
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

// task 276（docs/noah/spec-276-detail-as-prediction-market.md の 5.1）: 入口に足した、読むだけの項目。

void test('276: a market without orders has a two-point history at one half', async (t) => {
  const s = setup(t);
  const market = (await s.call(null)).body.markets[0];
  assert.equal(market.history.length, 2);
  assert.deepEqual(market.history.map((point) => point.p), [0.5, 0.5]);
  assert.equal(market.history[0].t, market.opensAt);
  assert.equal(market.history[1].t, Date.UTC(2026,11,12));
  assert.equal(market.orders, 0);
  assert.equal(market.volumeMilli, 0);
  assert.deepEqual(market.holders, { yes: [], no: [] });
  assert.deepEqual(market.activity, []);
});

void test('276: buying ten yes moves the last history point to the formula probability, and the record is readable', async (t) => {
  const s = setup(t);
  const market = (await s.call(null)).body.markets[0];
  const buy = order(market, 1, 10);
  assert.equal((await s.call('fan', buy)).status, 200);
  const after = (await s.call(null)).body.markets[0];
  assert.equal(after.history.at(-1).p, pointMarketProbability(10, 0));
  assert.equal(after.history.length, 3);
  assert.equal(after.orders, 1);
  assert.equal(after.volumeMilli, buy.costMilli);
  assert.deepEqual(after.holders, { yes: [10], no: [] });
  assert.deepEqual(after.activity, [{ side: 'yes', quantity: 10, costMilli: buy.costMilli, placedAt: Date.UTC(2026,11,12) }]);
  assert.equal(pointMarketUnitPrice(0, 0, 'yes'), pointMarketQuote(0, 0, 'yes', 1));
  assert.equal(pointMarketUnitPrice(10, 0, 'yes', 'sell'), -pointMarketQuote(10, 0, 'yes', -1));
});

void test('276: a thousand orders keep at most 400 history points and keep the first and last points', () => {
  const orders = Array.from({ length: 1000 }, (_, n) => ({ side: n % 3 ? 'yes' : 'no', quantity: 1 + (n % 5), placedAt: 1_000 + n * 7 }));
  const history = pointMarketHistory(0, orders, 50_000);
  assert.ok(history.length <= 400, String(history.length));
  assert.deepEqual(history[0], { t: 0, p: 0.5 });
  let yes = 0, no = 0;
  for (const item of orders) { if (item.side === 'yes') yes += item.quantity; else no += item.quantity; }
  assert.deepEqual(history.at(-1), { t: 50_000, p: pointMarketProbability(yes, no) });
  for (let n = 1; n < history.length; n++) assert.ok(history[n].t >= history[n - 1].t);
  // 締め切りの後は、最後の点は締め切りの時刻（今より前）にはならない並びでも、時刻は戻らない。
  assert.equal(pointMarketHistory(10, [], 5).at(-1).t, 10);
});

void test('276: the reply never carries an owner scope of another person or an order ID', async (t) => {
  const s = setup(t);
  const market = (await s.call(null)).body.markets[0];
  const first = order(market, 7, 10);
  assert.equal((await s.call('fan-a', first)).status, 200);
  const next = (await s.call(null)).body.markets[0];
  assert.equal((await s.call('fan-b', { ...order(next, 8, 5), side: 'no', costMilli: pointMarketQuote(next.yes, next.no, 'no', 5) })).status, 200);
  for (const viewer of [null, 'viewer']) {
    const text = JSON.stringify((await s.call(viewer)).body);
    for (const secret of [await ownerScopeFor('fan-a'), await ownerScopeFor('fan-b'), id(7), id(8)]) assert.equal(text.includes(secret), false, secret);
  }
  const seen = (await s.call(null)).body.markets[0];
  assert.deepEqual(seen.holders, { yes: [10], no: [5] });
  assert.deepEqual(seen.activity.map((line) => line.side), ['no', 'yes']);
});

void test('276: related markets leave out this Agent, unlisted Agents and Agents without an open market', async (t) => {
  const s = setup(t);
  await s.call(null);
  const closes = akiraMonthStart('2027-01'), resolves = akiraMonthStart('2027-02');
  s.f.sql.exec(`
    INSERT INTO noah_intake_candidates VALUES ('c2','二番の Agent'),('c3','隠した Agent'),('c4','締めた Agent'),('c6','六番の Agent');
    INSERT INTO noah_intake_families(id,listed,hidden_at,withdrawn_at,claimed_by,representative_id) VALUES
      ('agent.two',1,NULL,NULL,NULL,'c2'),('agent.three',1,5,NULL,NULL,'c3'),('agent.four',1,NULL,NULL,NULL,'c4'),
      ('agent.five',0,NULL,NULL,NULL,NULL),('agent.six',1,NULL,NULL,NULL,'c6'),('agent.seven',1,NULL,NULL,NULL,NULL);
  `);
  const insert = s.f.sql.prepare('INSERT INTO noah_point_markets(agent_ref,month,opens_at,closes_at,resolves_at,outcome,resolved_at) VALUES (?,?,?,?,?,?,?)');
  for (const ref of ['agent.two', 'agent.three', 'agent.five', 'agent.six', 'agent.seven']) insert.run(ref, '2027-01', Date.UTC(2026,11,1), closes, resolves, null, null);
  insert.run('agent.four', '2026-12', Date.UTC(2026,10,1), akiraMonthStart('2026-12'), resolves, null, null);
  s.f.sql.exec("INSERT OR IGNORE INTO noah_point_accounts VALUES ('scope-x','line-x',1000000)");
  s.f.sql.prepare("INSERT INTO noah_point_orders VALUES (?,?,?,?,?,?,?,?)").run('o1','scope-x','agent.six','2027-01','yes',3,1500,Date.UTC(2026,11,2));
  const related = (await s.call(null)).body.related;
  assert.deepEqual(related, [
    { agentRef: 'agent.six', name: '六番の Agent', yes: 3, no: 0 },
    { agentRef: 'agent.seven', name: 'agent.seven', yes: 0, no: 0 },
    { agentRef: 'agent.two', name: '二番の Agent', yes: 0, no: 0 },
  ]);
});

void test('276: up to twelve markets come back, and the fields from before keep their values', async (t) => {
  const s = setup(t);
  const market = (await s.call(null)).body.markets[0];
  assert.equal((await s.call('fan', order(market, 1, 10))).status, 200);
  const insert = s.f.sql.prepare('INSERT INTO noah_point_markets(agent_ref,month,opens_at,closes_at,resolves_at,outcome,resolved_at) VALUES (?,?,?,?,?,?,?)');
  for (let n = 1; n <= 14; n++) {
    const month = `2025-${String(((n - 1) % 12) + 1).padStart(2, '0')}`.replace(/^2025-(\d\d)$/u, (all, m) => n > 12 ? `2024-${m}` : all);
    insert.run(agent, month, akiraMonthStart(month) - 20 * 86_400_000, akiraMonthStart(month), akiraMonthStart(month) + 31 * 86_400_000, 'no', akiraMonthStart(month) + 32 * 86_400_000);
  }
  const body = (await s.call('fan')).body;
  assert.equal(body.markets.length, 12);
  const latest = body.markets[0];
  const before = { month: '2027-01', closesAt: akiraMonthStart('2027-01'), resolvesAt: akiraMonthStart('2027-02'), outcome: null, open: true,
    yes: 10, no: 0, revision: 1, heldYes: 10, heldNo: 0, threshold: 20 };
  for (const [key, value] of Object.entries(before)) assert.deepEqual(latest[key], value, key);
  assert.deepEqual(Object.keys(body).sort(), ['availableMilli', 'canTrade', 'markets', 'ownerScope', 'related']);
});

void test('297: in phase 1 a new buy is refused with market-phase, a holder can still sell, and a recorded buy is still confirmed', async (t) => {
  const s = setup(t);
  const opening = (await s.call('fan')).body.markets[0];
  // 第 2 段階の間に買った口（記録済み）。
  const bought = order(opening, 1, 10);
  assert.equal((await s.call('fan', bought, 'fan', 2)).status, 200);
  // 第 1 段階: 新しい買う注文は 409 market-phase。記録は増えない。
  const held = (await s.call('fan', undefined, 'fan', 1)).body.markets[0];
  const refused = await s.call('fan', order(held, 2, 5), 'fan', 1);
  assert.deepEqual([refused.status, refused.body.error], [409, 'market-phase']);
  assert.equal((await s.call('fan', undefined, 'fan', 1)).body.markets[0].revision, held.revision);
  // 返事を受け取れなかった前の買う注文を、同じ ID で確かめるのは通る（2 重にはならない）。
  assert.equal((await s.call('fan', bought, 'fan', 1)).status, 200);
  assert.equal((await s.call('fan', undefined, 'fan', 1)).body.markets[0].revision, held.revision);
  // 持っている口を手放すのは、第 1 段階でも通る（誰も閉じ込めない）。
  const sell = order(held, 3, -4);
  const sold = await s.call('fan', sell, 'fan', 1);
  assert.equal(sold.status, 200);
  const after = (await s.call('fan', undefined, 'fan', 1)).body.markets[0];
  assert.deepEqual([after.heldYes, after.revision], [6, held.revision + 1]);
});
