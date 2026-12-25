import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  NOAH_CABIN_FORBIDDEN_WORDS, NOAH_CABIN_HOLD_MS, NOAH_CABIN_LINEAGE_OWNERS_MAX, noahAgentRange, noahCabinPerks, noahCabinPrice, noahCabinSplit,
} from '../lib/noah-cabin.ts';
import { createNoahCabinStore } from '../lib/noah-cabin-store.ts';
import { createNoahCabinApi } from '../lib/noah-cabin-api.ts';
import { NOAH_CABIN_MESSAGES } from '../lib/noah-i18n-cabin.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';
import { POOL_SYSTEM } from '../lib/noah-compute-pool-config.ts';
import { akiraFixture } from './fixtures/noah/akira.mjs';
import { poolConfig, poolFixture } from './fixtures/noah/compute-pool.mjs';
import { noahAgentParentsRecord, noahLineageCreators } from '../lib/noah-lineage-creators.ts';
import { akiraLineageSplit } from '../lib/noah-akira.ts';

const DAY = 86_400_000;
const FAMILY = 'mcp-registry:test.provider/agent-1';
const PERKS = { dailyRuns: 40, priority: true, heavyModel: false, commercial: true };
const migration = readFileSync(new URL('../drizzle/0088_noah_cabins.sql', import.meta.url), 'utf8');

void test('the migration is the same in both lineages, only adds, and runs twice without change', () => {
  assert.equal(migration, readFileSync(new URL('../drizzle-main/0088_noah_cabins.sql', import.meta.url), 'utf8'));
  assert.doesNotMatch(migration.replace(/BEFORE (?:UPDATE|DELETE) ON [a-z_]+/g, ''), /\b(?:INSERT|UPDATE|DELETE|DROP|ALTER)\b/i);
});

// ---- 取り分（純関数） ----
void test('split: resale 85 / 10 / 5 with no ancestors (5% to the tank), first sale 95 / 5, price 1 all to the seller', () => {
  const resale = noahCabinSplit({ price: 1000, firstSale: false, sellerId: 's', creatorId: 'c' });
  assert.deepEqual([resale.sellerNeurons, resale.creatorNeurons, resale.lineageNeurons, resale.tankNeurons], [850, 100, 50, 50]);
  assert.deepEqual(resale.payouts, [{ ownerId: 'c', neurons: 100 }, { ownerId: 's', neurons: 850 }]);
  const first = noahCabinSplit({ price: 1000, firstSale: true, sellerId: 'c', creatorId: 'c' });
  assert.deepEqual([first.sellerNeurons, first.creatorNeurons, first.lineageNeurons], [0, 950, 50]);
  for (const firstSale of [false, true]) {
    const one = noahCabinSplit({ price: 1, firstSale, sellerId: 's', creatorId: firstSale ? 's' : 'c' });
    assert.deepEqual(one.payouts, [{ ownerId: 's', neurons: 1 }]);
    assert.equal(one.tankNeurons, 0);
  }
  // 作った人が自分の席を売る転売: 10% が自分に行くだけ（1 行にまとまる）。
  const own = noahCabinSplit({ price: 1000, firstSale: false, sellerId: 'c', creatorId: 'c' });
  assert.deepEqual(own.payouts, [{ ownerId: 'c', neurons: 950 }]);
});

void test('split: the sum is always the price, for many prices and family trees', () => {
  const trees = [
    [],
    [[{ ownerId: 'a', weight: 1 }]],
    [[{ ownerId: 'a', weight: 0.5 }, { ownerId: 'b', weight: 0.5 }], [{ ownerId: 'c', weight: 1 }]],
    [[{ ownerId: 'a', weight: 0.3 }], [], [{ ownerId: 'd', weight: 1 }]],
    [1, 2, 3, 4, 5, 6].map((g) => [{ ownerId: `g${g}`, weight: 1 }]),
    [[1, 2, 3, 4, 5, 6, 7].map((n) => ({ ownerId: `w${n}`, weight: 1 / 7 }))],
  ];
  for (const price of [1, 2, 19, 20, 21, 99, 100, 101, 1234, 99_999, 1_000_000_000]) {
    for (const generations of trees) {
      for (const firstSale of [false, true]) {
        const split = noahCabinSplit({ price, firstSale, sellerId: 's', creatorId: firstSale ? 's' : 'c', generations });
        const paid = split.payouts.reduce((sum, row) => sum + row.neurons, 0);
        assert.equal(paid + split.tankNeurons, price, `${price} ${firstSale} ${JSON.stringify(generations)}`);
        assert.equal(split.sellerNeurons + split.creatorNeurons + split.lineageNeurons, price);
        assert.ok(split.lineageOwners.length <= NOAH_CABIN_LINEAGE_OWNERS_MAX);
        assert.ok(split.payouts.every((row) => row.neurons > 0 && !row.ownerId.startsWith('\u0000')));
      }
    }
  }
});

void test('split: the 5% is halved by generation (akiraLineageShares), and a parent with no author goes to the tank', () => {
  const split = noahCabinSplit({ price: 10_000, firstSale: false, sellerId: 's', creatorId: 'c', generations: [[{ ownerId: 'p', weight: 1 }], [{ ownerId: 'gp', weight: 1 }]] });
  assert.equal(split.lineageNeurons, 500);
  assert.deepEqual(split.lineageOwners, [{ ownerId: 'p', neurons: 250 }, { ownerId: 'gp', neurons: 125 }]);
  assert.equal(split.tankNeurons, 125);
  const half = noahCabinSplit({ price: 10_000, firstSale: false, sellerId: 's', creatorId: 'c', generations: [[{ ownerId: 'p', weight: 0.5 }]] });
  assert.deepEqual(half.lineageOwners, [{ ownerId: 'p', neurons: 125 }]);
  assert.equal(half.tankNeurons, 375);
});

void test('prices and perks: 1..1,000,000,000 integers only; perks have exactly the four rulers', () => {
  for (const bad of [0, -1, 1.5, 1_000_000_001, '5', null, Number.NaN]) assert.equal(noahCabinPrice(bad), null, String(bad));
  assert.equal(noahCabinPrice(1_000_000_000), 1_000_000_000);
  assert.deepEqual(noahCabinPerks(PERKS), PERKS);
  assert.deepEqual(noahCabinPerks({ ...PERKS, dailyRuns: null }), { ...PERKS, dailyRuns: null });
  for (const bad of [{ ...PERKS, extra: 1 }, { priority: true }, { ...PERKS, dailyRuns: 0 }, { ...PERKS, priority: 'yes' }, [], null])
    assert.equal(noahCabinPerks(bad), null);
});

void test('range: Pass only keeps the present range; a Cabin adds the maker\'s rulers', () => {
  assert.deepEqual(noahAgentRange({ hasPass: true, hasCabin: false, perks: PERKS }), { tier: 'pass', dailyRuns: null, priority: false, heavyModel: false, commercial: false });
  assert.deepEqual(noahAgentRange({ hasPass: false, hasCabin: false, perks: null }).tier, 'none');
  assert.deepEqual(noahAgentRange({ hasPass: true, hasCabin: true, perks: PERKS }), { tier: 'cabin', ...PERKS });
  assert.deepEqual(noahAgentRange({ hasPass: true, hasCabin: false, supportMinor: 5000, perks: PERKS }).dailyRuns, null);
});

void test('range: a verified support adds the supporter tier only; it never changes runs, priority, model or paid use', () => {
  const chosen = { earlyVersion: true, monthlyRequest: true, nameListed: false };
  const none = { dailyRuns: null, priority: false, heavyModel: false, commercial: false };
  for (const hasPass of [true, false]) {
    assert.deepEqual(noahAgentRange({ hasPass, hasCabin: false, supported: true, supporterPerks: chosen, perks: PERKS }), { tier: 'supporter', ...none, supporter: chosen });
    // 応援の無い人は、段を足す前と、鍵の数まで同じ。
    assert.deepEqual(noahAgentRange({ hasPass, hasCabin: false, supported: false, supporterPerks: chosen, perks: PERKS }), { tier: hasPass ? 'pass' : 'none', ...none });
  }
  // 作った人がまだ選んでいない時は、何も開かない。
  assert.deepEqual(noahAgentRange({ hasPass: true, hasCabin: false, supported: true, perks: null }).supporter, { earlyVersion: false, monthlyRequest: false, nameListed: false });
  // Cabin を持つ人の範囲は、応援してもしなくても同じ。応援した人に開く物だけが足される。
  assert.deepEqual(noahAgentRange({ hasPass: true, hasCabin: true, supported: true, supporterPerks: chosen, perks: PERKS }), { tier: 'cabin', ...PERKS, supporter: chosen });
  // 額を渡しても、段は変わらない（額を受け取る口が無い）。
  const at = (supportMinor) => noahAgentRange({ hasPass: true, hasCabin: false, supported: true, supportMinor, supporterPerks: chosen, perks: null });
  assert.deepEqual(at(1), at(100_000));
});

// W-company-capital-5: 本物の入口（support.*）を通して、額で変わらない・返金で外れる・応援の無い人は前と同じ、を確かめる。細かい場合は tests/noah-supporter.test.mjs。
void test('range through the real entrance: 1 yen and 100,000 yen give the same tier, a refund removes it, and no support changes nothing', async (t) => {
  const AGENT = 'tool-agent-1', MAKER = 'creator-1';
  const f = akiraFixture(t, { agentFacts: { agent: async () => ({ maker: MAKER, companyRun: false }) }, support: { open: true, pool: null } });
  for (const file of ['0086_noah_supports.sql', '0103_noah_supporters.sql']) f.sql.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), 'utf8'));
  const see = async (who) => (await f.call(who, 'GET', `?support=${AGENT}`)).body.supporter;
  const untouched = await see('nobody');
  assert.equal((await f.post(MAKER, { action: 'support.perks', agentRef: AGENT, earlyAgentRef: null, monthlyRequest: true, nameListed: true })).status, 200);
  const seen = {}, lines = {};
  for (const [who, amount] of [['fan-1-yen', 1], ['fan-100000-yen', 100_000]]) {
    f.method(who);
    await f.post(who, { action: 'settings', capMinor: 30_000 });
    const given = await f.post(who, { action: 'support.create', request: crypto.randomUUID(), agentRef: AGENT, amount: 500 });
    assert.equal(given.status, 200, JSON.stringify(given.body));
    // 月の上限（30,000 円）の外の額は、応援の記録の額だけを書き替えて作る。
    f.sql.prepare('UPDATE noah_supports SET amount_minor=? WHERE id=?').run(amount, given.body.support.id);
    assert.equal((await see(who)).supporter, false);
    const formed = await f.store.formStatement({ ownerId: who, cause: 'threshold' });
    await f.store.simulateCollection(formed.statement.id);
    seen[who] = await see(who);
    lines[who] = f.sql.prepare('SELECT line_id FROM noah_supports WHERE id=?').get(given.body.support.id).line_id;
  }
  assert.equal(seen['fan-1-yen'].supporter, true);
  assert.deepEqual(seen['fan-1-yen'], seen['fan-100000-yen']);
  await f.store.refundLine(lines['fan-100000-yen'], 'operator-1');
  assert.equal((await see('fan-100000-yen')).supporter, false);
  assert.equal((await see('fan-1-yen')).supporter, true);
  // 応援の無い人: 段は付かず、範囲は、段を足す前の形（鍵の数まで）と同じ。
  const none = await see('nobody');
  assert.deepEqual([untouched.supporter, none.supporter], [false, false]);
  for (const [hasPass, tier] of [[true, 'pass'], [false, 'none']]) {
    assert.deepEqual(noahAgentRange({ hasPass, hasCabin: false, supported: none.supporter, supporterPerks: none.perks, perks: null }),
      { tier, dailyRuns: null, priority: false, heavyModel: false, commercial: false });
  }
});

void test('the support texts pass the same forbidden-word table as the Cabin texts, in 6 languages', async () => {
  const { NOAH_SUPPORT_MESSAGES } = await import('../lib/noah-i18n-support.ts');
  const languages = ['ja', 'en', 'zh-CN', 'ko', 'es', 'ar'];
  for (const [source, rest] of Object.entries(NOAH_SUPPORT_MESSAGES)) {
    for (const [i, text] of [source, ...rest].entries()) {
      // 英語とスペイン語は、語の頭だけで引く（下の Cabin の文の検査と同じ引き方。again の中の gain を拾わない）。
      for (const word of NOAH_CABIN_FORBIDDEN_WORDS[languages[i]]) {
        const found = ['en', 'es'].includes(languages[i]) ? new RegExp(`(?<![\\p{L}])${word}`, 'iu').test(text) : text.includes(word);
        assert.equal(found, false, `${languages[i]}: ${word}: ${text}`);
      }
    }
  }
});

// ---- 台帳と売り買い ----
async function setup(t, options = {}) {
  const f = poolFixture(t);
  f.sql.exec(migration);
  const schema = () => f.sql.prepare("SELECT name, sql FROM sqlite_schema WHERE name LIKE 'noah_cabin%' ORDER BY name").all();
  const first = schema();
  f.sql.exec(migration);
  assert.deepEqual(schema(), first, 'running the migration twice changes nothing');
  if (options.parents) f.sql.exec(readFileSync(new URL('../drizzle/0085_noah_agent_parents.sql', import.meta.url), 'utf8'));
  const config = poolConfig(options.config);
  const lineage = options.realLineage ? noahLineageCreators(f.db) : options.lineage;
  const store = createNoahCabinStore(f.db, config, { lineageCreators: lineage });
  const give = (owner, amount, days = 40) => store.ledger.grant({
    owner, amount, source: 'base', ref: crypto.randomUUID(), giftable: true, expiresAt: f.time() + days * DAY, now: f.time(),
  });
  const total = async (owner) => (await store.ledger.balance(owner, f.time())).total;
  const count = (table) => f.sql.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  const counts = () => Object.fromEntries(['noah_cabin_trades', 'noah_cabins', 'noah_cabin_listings', 'noah_compute_point_ops', 'noah_compute_point_entries', 'noah_compute_point_lots']
    .map((table) => [table, count(table)]));
  const fails = (promise, status, pattern) => assert.rejects(promise, (error) => {
    assert.equal(error.status, status, error.message);
    if (pattern) assert.match(error.message, pattern);
    return true;
  });
  const balanced = async () => {
    const audit = await store.ledger.audit();
    assert.ok(audit.balanced, JSON.stringify(audit));
    const escrow = f.sql.prepare("SELECT COALESCE(SUM(remaining),0) AS n FROM noah_compute_point_lots WHERE id LIKE 'cabin:%'").get().n;
    assert.equal(escrow, 0, 'the escrow of every trade is back to 0');
  };
  let n = 0;
  const rid = () => `req-${String(++n).padStart(6, '0')}`;
  const open = (supply = 100, price = 1000) => store.createSeries({ familyKey: FAMILY, creator: 'maker', supply, priceNeurons: price, perks: PERKS, now: f.time() });
  return { f, config, store, give, total, counts, fails, balanced, rid, open };
}

void test('one full round: create → first sale → 30 days → offer → another person buys; neurons add up', async (t) => {
  const s = await setup(t, { lineage: async () => [[{ ownerId: 'grandma', weight: 1 }]] });
  await s.open(100, 1000);
  await s.give('alice', 1000);
  await s.give('bob', 2000);
  const first = await s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1000, requestId: s.rid(), now: s.f.time() });
  assert.equal(first.trade.firstSale, true);
  assert.equal(first.trade.cabinId, `${FAMILY}#1`);
  assert.deepEqual([first.trade.creatorNeurons, first.trade.lineageNeurons], [950, 50]);
  assert.equal(await s.total('alice'), 0);
  assert.equal(await s.total('maker'), 950);
  assert.equal(await s.total('grandma'), 25);
  assert.equal(await s.total(POOL_SYSTEM.tank), 25);
  await s.balanced();
  // 30 日の決まり。
  await s.fails(s.store.list({ cabinId: `${FAMILY}#1`, seller: 'alice', priceNeurons: 2000, now: s.f.time() }), 409, /30 日/);
  s.f.advance(NOAH_CABIN_HOLD_MS - 1);
  await s.fails(s.store.list({ cabinId: `${FAMILY}#1`, seller: 'alice', priceNeurons: 2000, now: s.f.time() }), 409, /30 日/);
  s.f.advance(1);
  await s.store.list({ cabinId: `${FAMILY}#1`, seller: 'alice', priceNeurons: 2000, now: s.f.time() });
  // ほかの人の席は売りに出せない。
  await s.fails(s.store.list({ cabinId: `${FAMILY}#1`, seller: 'bob', priceNeurons: 1, now: s.f.time() }), 404);
  const resale = await s.store.buy({ cabinId: `${FAMILY}#1`, buyer: 'bob', priceNeurons: 2000, requestId: s.rid(), now: s.f.time() });
  assert.equal(resale.trade.firstSale, false);
  assert.equal(resale.trade.sellerOwnerId, 'alice');
  assert.equal(await s.total('bob'), 0);
  assert.equal(await s.total('alice'), 1700);
  assert.equal(await s.total('maker'), 950 + 200);
  assert.equal(await s.total('grandma'), 25 + 50);
  assert.equal(await s.total(POOL_SYSTEM.tank), 25 + 50);
  await s.balanced();
  const board = await s.store.board(FAMILY, 'bob');
  assert.equal(board.sold, 1);
  assert.equal(board.listings.length, 0, 'the listing is gone after the sale');
  assert.equal(board.mine.serial, 1);
  assert.deepEqual(board.trades.map((row) => row.priceNeurons), [2000, 1000]);
  // 売り手が受け取ったニューロンは、出どころ earned（受け取った日から 180 日）。
  const lot = s.f.sql.prepare("SELECT source, expires_at AS e FROM noah_compute_point_lots WHERE owner_scope='alice' AND remaining>0").get();
  assert.equal(lot.source, 'earned');
  assert.ok(lot.e > s.f.time() + 179 * DAY);
});

void test('the trade record cannot be changed or deleted (triggers)', async (t) => {
  const s = await setup(t);
  await s.open();
  await s.give('alice', 1000);
  await s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1000, requestId: s.rid(), now: s.f.time() });
  assert.throws(() => s.f.sql.exec('UPDATE noah_cabin_trades SET price_neurons=1'), /immutable cabin trade/);
  assert.throws(() => s.f.sql.exec('DELETE FROM noah_cabin_trades'), /immutable cabin trade/);
});

void test('the supply is the limit: with 500 seats, the 501st person cannot buy', async (t) => {
  const s = await setup(t);
  await s.open(500, 3);
  for (let i = 0; i < 500; i += 1) {
    await s.give(`p${i}`, 3);
    await s.store.buyFirst({ familyKey: FAMILY, buyer: `p${i}`, priceNeurons: 3, requestId: s.rid(), now: s.f.time() });
  }
  await s.give('late', 3);
  const before = s.counts();
  await s.fails(s.store.buyFirst({ familyKey: FAMILY, buyer: 'late', priceNeurons: 3, requestId: s.rid(), now: s.f.time() }), 409, /全部売れ/);
  assert.deepEqual(s.counts(), before);
  assert.equal(await s.total('late'), 3);
  assert.equal(s.f.sql.prepare('SELECT MAX(serial) AS n FROM noah_cabins').get().n, 500);
  await s.balanced();
});

void test('one person, one seat per Agent; nobody buys their own seat', async (t) => {
  const s = await setup(t);
  await s.open();
  await s.give('alice', 5000);
  await s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1000, requestId: s.rid(), now: s.f.time() });
  await s.fails(s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1000, requestId: s.rid(), now: s.f.time() }), 409, /1 人 1 つ/);
  s.f.advance(NOAH_CABIN_HOLD_MS);
  await s.store.list({ cabinId: `${FAMILY}#1`, seller: 'alice', priceNeurons: 10, now: s.f.time() });
  await s.fails(s.store.buy({ cabinId: `${FAMILY}#1`, buyer: 'alice', priceNeurons: 10, requestId: s.rid(), now: s.f.time() }), 409, /自分の席/);
  assert.equal(await s.total('alice'), 4000);
  await s.balanced();
});

void test('the maker may hold one seat at the first price: no neurons move, the trade is written', async (t) => {
  const s = await setup(t);
  await s.open();
  const before = s.counts();
  const done = await s.store.buyFirst({ familyKey: FAMILY, buyer: 'maker', priceNeurons: 1000, requestId: s.rid(), now: s.f.time() });
  assert.deepEqual([done.trade.creatorNeurons, done.trade.lineageNeurons, done.trade.sellerOwnerId], [1000, 0, 'maker']);
  const after = s.counts();
  assert.equal(after.noah_cabin_trades, before.noah_cabin_trades + 1);
  assert.equal(after.noah_compute_point_ops, before.noah_compute_point_ops, 'no ledger operation');
  await s.balanced();
});

void test('two people buy the same seat at the same time: only one gets it', async (t) => {
  const s = await setup(t);
  await s.open();
  await s.give('alice', 1000);
  await s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1000, requestId: s.rid(), now: s.f.time() });
  s.f.advance(NOAH_CABIN_HOLD_MS);
  await s.store.list({ cabinId: `${FAMILY}#1`, seller: 'alice', priceNeurons: 500, now: s.f.time() });
  await s.give('bob', 500);
  await s.give('carol', 500);
  const results = await Promise.allSettled(['bob', 'carol'].map((buyer) =>
    s.store.buy({ cabinId: `${FAMILY}#1`, buyer, priceNeurons: 500, requestId: s.rid(), now: s.f.time() })));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(results.filter((r) => r.status === 'rejected' && r.reason.status === 409).length, 1);
  assert.deepEqual([await s.total('bob'), await s.total('carol')].sort((a, b) => a - b), [0, 500]);
  assert.equal(s.f.sql.prepare('SELECT COUNT(*) AS n FROM noah_cabin_trades WHERE first_sale=0').get().n, 1);
  await s.balanced();
});

void test('many people race for the last first-sale seats: exactly the supply is sold', async (t) => {
  const s = await setup(t);
  await s.open(100, 7);
  for (let i = 0; i < 98; i += 1) {
    await s.give(`p${i}`, 7);
    await s.store.buyFirst({ familyKey: FAMILY, buyer: `p${i}`, priceNeurons: 7, requestId: s.rid(), now: s.f.time() });
  }
  const racers = ['r1', 'r2', 'r3', 'r4', 'r5'];
  for (const r of racers) await s.give(r, 7);
  const results = await Promise.allSettled(racers.map((buyer) => s.store.buyFirst({ familyKey: FAMILY, buyer, priceNeurons: 7, requestId: s.rid(), now: s.f.time() })));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 2);
  assert.equal(s.f.sql.prepare('SELECT COUNT(*) AS n FROM noah_cabins').get().n, 100);
  await s.balanced();
});

void test('short by 1 neuron: cannot buy, and nothing changes (no request line, no ledger row)', async (t) => {
  const s = await setup(t);
  await s.open(100, 1000);
  await s.give('alice', 999);
  const before = s.counts();
  await s.fails(s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1000, requestId: s.rid(), now: s.f.time() }), 409, /足りません/);
  assert.deepEqual(s.counts(), before);
  assert.equal(await s.total('alice'), 999);
  // 期限が切れた分は、残りに数えない。
  await s.give('bob', 1000, 1);
  s.f.advance(2 * DAY);
  await s.fails(s.store.buyFirst({ familyKey: FAMILY, buyer: 'bob', priceNeurons: 1000, requestId: s.rid(), now: s.f.time() }), 409, /足りません/);
  await s.balanced();
});

void test('the price the buyer saw must still be the price: a change by the seller is 409 and nothing moves', async (t) => {
  const s = await setup(t);
  await s.open(100, 1000);
  await s.give('alice', 5000);
  await s.fails(s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 900, requestId: s.rid(), now: s.f.time() }), 409, /値段が変わりました/);
  await s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1000, requestId: s.rid(), now: s.f.time() });
  s.f.advance(NOAH_CABIN_HOLD_MS);
  await s.store.list({ cabinId: `${FAMILY}#1`, seller: 'alice', priceNeurons: 100, now: s.f.time() });
  await s.store.list({ cabinId: `${FAMILY}#1`, seller: 'alice', priceNeurons: 300, now: s.f.time() });
  await s.give('bob', 1000);
  const before = s.counts();
  await s.fails(s.store.buy({ cabinId: `${FAMILY}#1`, buyer: 'bob', priceNeurons: 100, requestId: s.rid(), now: s.f.time() }), 409, /値段が変わりました/);
  assert.deepEqual(s.counts(), before);
  await s.store.unlist({ cabinId: `${FAMILY}#1`, seller: 'alice' });
  await s.fails(s.store.buy({ cabinId: `${FAMILY}#1`, buyer: 'bob', priceNeurons: 300, requestId: s.rid(), now: s.f.time() }), 409, /売りに出ていません/);
  await s.balanced();
});

void test('the same request twice works once', async (t) => {
  const s = await setup(t);
  await s.open();
  await s.give('alice', 5000);
  const requestId = s.rid();
  const one = await s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1000, requestId, now: s.f.time() });
  const two = await s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1000, requestId, now: s.f.time() });
  assert.equal(two.already, true);
  assert.equal(two.trade.id, one.trade.id);
  assert.equal(await s.total('alice'), 4000);
  await s.fails(s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 999, requestId, now: s.f.time() }), 409, /変更できません/);
  await s.balanced();
});

void test('a batch that stops halfway changes nothing', async (t) => {
  const s = await setup(t);
  await s.open();
  await s.give('alice', 5000);
  s.f.hooks.fail = (query) => /INSERT INTO noah_compute_point_entries/.test(query);
  const before = s.counts();
  await assert.rejects(s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1000, requestId: s.rid(), now: s.f.time() }), /Synthetic/);
  assert.deepEqual(s.counts(), before);
  delete s.f.hooks.fail;
  await s.balanced();
});

void test('a closed series: only the maker closes it; no new trades or offers; seats and neurons stay', async (t) => {
  const s = await setup(t);
  await s.open();
  await s.give('alice', 1000);
  await s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1000, requestId: s.rid(), now: s.f.time() });
  s.f.advance(NOAH_CABIN_HOLD_MS);
  await s.store.list({ cabinId: `${FAMILY}#1`, seller: 'alice', priceNeurons: 10, now: s.f.time() });
  await s.fails(s.store.close(FAMILY, 'alice'), 404);
  const closed = await s.store.close(FAMILY, 'maker');
  assert.equal(closed.state, 'closed');
  await s.give('bob', 5000);
  await s.fails(s.store.buyFirst({ familyKey: FAMILY, buyer: 'bob', priceNeurons: 1000, requestId: s.rid(), now: s.f.time() }), 409, /閉じて/);
  await s.fails(s.store.buy({ cabinId: `${FAMILY}#1`, buyer: 'bob', priceNeurons: 10, requestId: s.rid(), now: s.f.time() }), 409);
  await s.fails(s.store.list({ cabinId: `${FAMILY}#1`, seller: 'alice', priceNeurons: 10, now: s.f.time() }), 409, /閉じて/);
  assert.equal((await s.store.board(FAMILY, 'alice')).mine.serial, 1, 'the seat record stays');
  assert.equal(await s.total('maker'), 950, 'no neurons go back');
  await s.balanced();
});

// ---- 入口 ----
function api(s, over = {}) {
  const state = { esim: new Set(['alice', 'bob', 'maker']), child: new Set(), ...over };
  return createNoahCabinApi({
    open: over.open ?? true, db: s.f.db, pool: over.pool === undefined ? s.config : over.pool, now: () => s.f.time(),
    authenticate: async (request) => { const user = request.headers.get('x-test-user'); if (!user) throw Error('UNAUTHORIZED'); return user; },
    hasEsim: async (owner) => state.esim.has(owner),
    isChild: async (owner) => state.child.has(owner),
    creatorOf: async () => 'maker',
  });
}
const base = 'https://noah.test/api/noah/cabins';
const post = (user, body) => new Request(base, {
  method: 'POST', headers: { 'x-test-user': user, origin: 'https://noah.test', 'content-type': 'application/json' }, body: JSON.stringify(body),
});

void test('api: closed setting is 404 for GET and POST, and touches no table', async (t) => {
  const s = await setup(t);
  const queries = s.f.queries.length;
  for (const handler of [api(s, { open: false }), api(s, { pool: null })]) {
    assert.equal((await handler(new Request(`${base}?familyKey=${encodeURIComponent(FAMILY)}`))).status, 404);
    assert.equal((await handler(post('alice', { action: 'buy.first', familyKey: FAMILY, priceNeurons: 1, requestId: 'abcdefgh' }))).status, 404);
  }
  assert.equal(s.f.queries.length, queries);
});

void test('api: create, board, buy; eSIM only; children cannot buy; only the maker creates', async (t) => {
  const s = await setup(t);
  await s.give('alice', 5000);
  await s.give('nosim', 5000);
  const handler = api(s, { child: new Set(['kid']) });
  const create = { action: 'series.create', familyKey: FAMILY, supply: 100, priceNeurons: 1000, perks: PERKS };
  assert.equal((await handler(post('alice', create))).status, 403);
  assert.equal((await handler(post('maker', { ...create, supply: 99 }))).status, 400);
  assert.equal((await handler(post('maker', create))).status, 201);
  assert.equal((await handler(post('maker', create))).status, 409);
  const buy = { action: 'buy.first', familyKey: FAMILY, priceNeurons: 1000, requestId: 'request-1' };
  assert.equal((await handler(post('nosim', buy))).status, 403);
  const kid = api(s, { child: new Set(['alice']) });
  assert.equal((await kid(post('alice', buy))).status, 403);
  const bought = await handler(post('alice', buy));
  assert.equal(bought.status, 201, await bought.clone().text());
  assert.equal((await handler(post('alice', buy))).status, 200, 'the same request again');
  const board = await (await handler(new Request(`${base}?familyKey=${encodeURIComponent(FAMILY)}`, { headers: { 'x-test-user': 'alice' } }))).json();
  assert.equal(board.sold, 1);
  assert.equal(board.series.supply, 100);
  assert.equal(board.mine.serial, 1);
  assert.equal(board.balance, 4000);
  assert.equal(board.isCreator, false);
  const anonymous = await (await handler(new Request(`${base}?familyKey=${encodeURIComponent(FAMILY)}`))).json();
  assert.equal(anonymous.mine, null);
  assert.equal(anonymous.balance, null);
  // eSIM をやめた後も、席は残る（売りに出すのは eSIM の人だけ）。
  const lapsed = api(s, { esim: new Set() });
  s.f.advance(NOAH_CABIN_HOLD_MS);
  assert.equal((await lapsed(post('alice', { action: 'list', cabinId: `${FAMILY}#1`, priceNeurons: 5 }))).status, 403);
  assert.equal((await (await lapsed(new Request(`${base}?familyKey=${encodeURIComponent(FAMILY)}`, { headers: { 'x-test-user': 'alice' } }))).json()).mine.serial, 1);
  assert.equal((await handler(new Request(base, { method: 'POST', headers: { 'x-test-user': 'alice', origin: 'https://evil.test', 'content-type': 'application/json' }, body: '{}' }))).status, 403);
});

void test('no road to yen and no deferred payment: the Cabin files import only the ledger of balances', () => {
  for (const name of ['noah-cabin.ts', 'noah-cabin-store.ts', 'noah-cabin-api.ts', 'noah-cabin-server.ts']) {
    const source = readFileSync(new URL(`../lib/${name}`, import.meta.url), 'utf8');
    const imports = [...source.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
    for (const path of imports) assert.doesNotMatch(path, /stripe|akira-store|akira-api|teikibin|postpaid|deferred|neuron-paid|neuron-billing|fund-store-pay/i, `${name} imports ${path}`);
    assert.doesNotMatch(source.replace(/^\s*(?:\/\/|\*).*$/gm, ''), /\b(?:yen|jpy|stripe|deferred|postpaid)\b/i, name);
  }
});

// ---- 画面の文 ----
void test('the words: every Cabin line has five translations with the same {holes}, is in the dictionary, and uses no forbidden word in any of the six languages', () => {
  const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort((a, b) => a.localeCompare(b)).join(',');
  const locales = ['ja', 'en', 'zh-CN', 'ko', 'es', 'ar'];
  const hit = (locale, text) => NOAH_CABIN_FORBIDDEN_WORDS[locale].find((word) => (['en', 'es'].includes(locale)
    ? new RegExp(`(?<![\\p{L}])${word}`, 'iu').test(text)
    : text.includes(word)));
  for (const [source, translations] of Object.entries(NOAH_CABIN_MESSAGES)) {
    assert.equal(translations.length, 5, source);
    assert.equal(hit('ja', source), undefined, source);
    for (const [index, translation] of translations.entries()) {
      assert.equal(holes(translation), holes(source), `${source} → ${translation}`);
      const locale = locales[index + 1];
      assert.equal(hit(locale, translation), undefined, `${locale}: ${translation}`);
      assert.equal(noahTranslate(locale, source, { sold: 1, supply: 2, price: 3, serial: 4, count: 5, date: 'x' }),
        translation.replaceAll('{sold}', '1').replaceAll('{supply}', '2').replaceAll('{price}', '3').replaceAll('{serial}', '4').replaceAll('{count}', '5').replaceAll('{date}', 'x'));
    }
  }
  // 部品の中の日本語の文も、全部辞書にあり、使わない言葉を含まない。
  const component = readFileSync(new URL('../components/noah-cabin-box.tsx', import.meta.url), 'utf8');
  const used = [...component.matchAll(/\bt\('([^']+)'/g)].map((m) => m[1]);
  assert.ok(used.length >= 20);
  for (const text of used) assert.ok(Object.hasOwn(NOAH_CABIN_MESSAGES, text), `not in the dictionary: ${text}`);
  // 買う前の板に、必ず出す 3 行。
  for (const must of ['現金には替えられません。', 'Agent の売上の分け前は付きません。', 'Agent が掲載をやめると、席は使えなくなります。ニューロンは戻りません。'])
    assert.ok(used.includes(must), must);
  // 値段の線に、上がった・下がったの印（%・矢印・緑と赤）を付けない。
  // （作った人へ 10%・遺伝子の作者へ 5% の取り分の文は、値段の動きではないので、t('…') の文は外して見る。）
  assert.doesNotMatch(component.replace(/\bt\('[^']*'/g, ''), /%|↑|↓|▲|▼|Arrow(?:Up|Down)|Trending|\b(?:green|red)\b|#0f0|#f00/iu);
});

// ---- 祖先の作者（作業票 290 の noahLineageCreators。本物の親と子の表）----
async function resale(s, price) {
  await s.open(100, 1);
  await s.give('alice', 1);
  await s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1, requestId: s.rid(), now: s.f.time() });
  s.f.advance(NOAH_CABIN_HOLD_MS);
  await s.store.list({ cabinId: `${FAMILY}#1`, seller: 'alice', priceNeurons: price, now: s.f.time() });
  await s.give('bob', price);
  const before = { alice: await s.total('alice'), maker: await s.total('maker'), tank: await s.total(POOL_SYSTEM.tank) };
  const done = await s.store.buy({ cabinId: `${FAMILY}#1`, buyer: 'bob', priceNeurons: price, requestId: s.rid(), now: s.f.time() });
  return { done, before };
}

void test('lineage from the parents table: resale 85 / 10 / 5; generation 1 and 2 halve the 5%; the authorless parent and the rest go to the tank', async (t) => {
  const s = await setup(t, { parents: true, realLineage: true });
  const at = s.f.time();
  // 1 代前: P1（作者 pa）と P2（作者が分からない）が半分ずつ。2 代前: P1 の親 G（作者 ga）。
  await noahAgentParentsRecord(s.f.db, { familyKey: FAMILY, at, parents: [
    { familyKey: 'parent-one', weight: { num: 1, den: 2 }, ownerId: 'pa' },
    { familyKey: 'parent-two', weight: { num: 1, den: 2 }, ownerId: null },
  ] });
  await noahAgentParentsRecord(s.f.db, { familyKey: 'parent-one', at, parents: [{ familyKey: 'grand', weight: { num: 1, den: 1 }, ownerId: 'ga' }] });
  const { done, before } = await resale(s, 10_000);
  assert.deepEqual([done.trade.creatorNeurons, done.trade.lineageNeurons], [1000, 500]);
  assert.equal(await s.total('alice') - before.alice, 8500, 'the seller gets 85%');
  assert.equal(await s.total('maker') - before.maker, 1000, 'the maker gets 10%');
  // 5% = 500。1 代目の分 250 のうち、作者のいる P1 の半分 125 が pa、作者のいない P2 の 125 はタンク。2 代目の分 125 は ga。残り 125 はタンク。
  assert.equal(await s.total('pa'), 125);
  assert.equal(await s.total('ga'), 125);
  assert.equal(await s.total(POOL_SYSTEM.tank) - before.tank, 250);
  assert.equal(8500 + 1000 + 125 + 125 + 250, 10_000);
  await s.balanced();
});

void test('lineage: with 5 authors, only the 4 largest are paid and the 5th share goes to the tank', async (t) => {
  const s = await setup(t, { parents: true, realLineage: true });
  const weights = [30, 25, 20, 15, 10];
  await noahAgentParentsRecord(s.f.db, { familyKey: FAMILY, at: s.f.time(), parents: weights.map((w, i) => ({ familyKey: `p${i}`, weight: { num: w, den: 100 }, ownerId: `author-${i}` })) });
  const { before } = await resale(s, 100_000);
  // 5% = 5,000。1 代目の分 2,500 を 30:25:20:15:10 で分ける。5 人目（10%）の 250 と、残りの 2,500 はタンク。
  const got = await Promise.all(weights.map((_, i) => s.total(`author-${i}`)));
  assert.deepEqual(got, [750, 625, 500, 375, 0]);
  assert.equal(await s.total(POOL_SYSTEM.tank) - before.tank, 5000 - (750 + 625 + 500 + 375));
  await s.balanced();
});

void test('lineage: a database without the parents table pays the whole 5% to the tank', async (t) => {
  const s = await setup(t, { realLineage: true });
  const { done, before } = await resale(s, 2000);
  assert.equal(done.trade.lineageNeurons, 100);
  assert.equal(await s.total(POOL_SYSTEM.tank) - before.tank, 100);
  await s.balanced();
});

void test('lineage: a reader that fails refuses the buy and changes nothing', async (t) => {
  const s = await setup(t, { lineage: async () => { throw Error('too many parent rows'); } });
  await s.open();
  await s.give('alice', 5000);
  const before = s.counts();
  await s.fails(s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1000, requestId: s.rid(), now: s.f.time() }), 503);
  assert.deepEqual(s.counts(), before);
});

void test('one shared split: Cabin\'s 5% and the title\'s 16% use akiraLineageSplit, and the sums match the fee', () => {
  const generations = [[{ ownerId: 'a', weight: 0.4 }, { ownerId: 'b', weight: 0.3 }], [], [{ ownerId: 'c', weight: 1 }]];
  for (const fee of [0, 1, 7, 500, 12_345]) {
    for (const [shareBps, maxOwners] of [[10_000, 4], [5_000, 20], [0, 20]]) {
      const split = akiraLineageSplit({ feeMinor: fee, shareBps, generations, maxOwners });
      assert.equal(split.ownersMinor + split.tankMinor + split.companyMinor, fee);
      assert.ok(split.owners.length <= maxOwners);
    }
    const cabin = noahCabinSplit({ price: fee * 20 || 1, firstSale: false, sellerId: 's', creatorId: 'c0', generations });
    const shared = akiraLineageSplit({ feeMinor: cabin.lineageNeurons, shareBps: 10_000, generations, maxOwners: 4 });
    assert.deepEqual(cabin.lineageOwners.map((row) => [row.ownerId, row.neurons]), shared.owners.map((row) => [row.ownerId, row.minor]));
    assert.equal(cabin.tankNeurons, shared.tankMinor);
  }
});

// ---- 席の行がぶつかった時（見張る役の指摘）----
void test('a serial clash on the seat row undoes the whole batch: 409, no trade, no neurons move, audit passes', async (t) => {
  const s = await setup(t);
  await s.open(100, 1000);
  await s.give('alice', 1000);
  // 席は 1 つ（数えると 1）。次に付く通し番号は 2。その 2 を、先に手で入れておく（id は別の物）。
  s.f.sql.prepare('INSERT INTO noah_cabins(id, family_key, serial, owner_id, acquired_at) VALUES (?, ?, 2, ?, ?)').run(`${FAMILY}#odd`, FAMILY, 'squatter', s.f.time());
  const before = s.counts();
  const totals = async () => [await s.total('alice'), await s.total('maker'), await s.total(POOL_SYSTEM.tank)];
  const had = await totals();
  await s.fails(s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1000, requestId: s.rid(), now: s.f.time() }), 409, /今は買えませんでした/);
  assert.deepEqual(s.counts(), before);
  assert.equal(s.f.sql.prepare('SELECT COUNT(*) AS n FROM noah_cabin_trades').get().n, 0);
  assert.deepEqual(await totals(), had);
  await s.balanced();
});

void test('the same request sent again still works once and returns the same trade (after the seat-row fix)', async (t) => {
  const s = await setup(t);
  await s.open(100, 1000);
  await s.give('alice', 3000);
  const requestId = s.rid();
  const one = await s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1000, requestId, now: s.f.time() });
  const counts = s.counts();
  const two = await s.store.buyFirst({ familyKey: FAMILY, buyer: 'alice', priceNeurons: 1000, requestId, now: s.f.time() });
  assert.equal(two.already, true);
  assert.equal(two.trade.id, one.trade.id);
  assert.deepEqual(s.counts(), counts);
  assert.equal(await s.total('alice'), 2000);
  assert.equal(s.f.sql.prepare('SELECT serial, owner_id AS o FROM noah_cabins').get().o, 'alice');
  await s.balanced();
});
