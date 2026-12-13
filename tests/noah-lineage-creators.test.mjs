// 祖先の作者を引く（作業票 290）。設計: docs/noah/pass-cabin-ark-20261213.md の 5.5。
// 合格条件: 代ごとの作者と血の割合が引ける（5 代まで・輪で止まる・同じ作者は足す・作者の無い親は入れない・問い合わせは代の数まで）。
// 名義の売り買いの 1 周で、売り手・会社・祖先の作者・タンクの合計が手数料に合い、入金の知らせが 2 回来ても 1 回だけ書く。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { akiraFixture } from './fixtures/noah/akira.mjs';
import { AKIRA_TITLE_TERMS } from '../lib/noah-akira-title.ts';
import { akiraLineageShares } from '../lib/noah-akira.ts';
import { eveCatalogLineage } from '../lib/eve-agent-lineage-catalog.ts';
import { eveCombinationFiles } from '../lib/eve-combination-catalog.ts';
import { noahGenomesFromLineage } from '../lib/noah-genome-lineage.ts';
import { noahFractionText } from '../lib/noah-genome.ts';
import {
  noahAgentParentsRecord, noahGenomeParentShares, noahLineageCreators, noahLineageCreatorsFrom, noahLineageCreatorsFromEdges,
  noahParentRowsFromGenomes,
} from '../lib/noah-lineage-creators.ts';

const SQL = readFileSync(new URL('../drizzle/0083_noah_agent_parents.sql', import.meta.url), 'utf8').replaceAll('--> statement-breakpoint', '');
const edge = (familyKey, parentFamilyKey, weightNum, weightDen, parentOwnerId = null, createdAt = 1) =>
  ({ familyKey, parentFamilyKey, weightNum, weightDen, parentOwnerId, createdAt });
const round = (generations) => generations.map((members) => members.map(({ ownerId, weight }) => [ownerId, Math.round(weight * 1e6) / 1e6]));

/** メモリの SQLite を、D1 の形（prepare・bind・first・all・run・batch）で包む。 */
function d1(t, { table = true } = {}) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  if (table) sql.exec(SQL);
  let queries = 0;
  const wrap = (query, args = []) => ({
    bind: (...values) => wrap(query, values),
    async first() { queries += 1; return sql.prepare(query).get(...args) ?? null; },
    async all() { queries += 1; return { results: sql.prepare(query).all(...args) }; },
    async run() { return { meta: { changes: Number(sql.prepare(query).run(...args).changes) } }; },
  });
  const db = {
    prepare: (query) => wrap(query),
    async batch(statements) {
      if (statements.length > 50) throw Error('D1 batch limit');
      sql.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        sql.exec('COMMIT');
        return results;
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { sql, db, queries: () => queries };
}

void test('no ancestors, one generation, and parents in the same generation split by blood', async () => {
  assert.deepEqual(await noahLineageCreatorsFromEdges('child', []), []);
  const one = await noahLineageCreatorsFromEdges('child', [edge('child', 'a', 1, 3, 'alice'), edge('child', 'b', 1, 6, 'bob')]);
  // 1/3 と 1/6 は、同じ代の中で 2/3 と 1/3（自分の単位の分は、親に入らない）。
  assert.deepEqual(round(one), [[['alice', 0.666667], ['bob', 0.333333]]]);
});

void test('five generations are read, the sixth is not, and the same creator in two generations stays in each', async () => {
  const chain = ['g0', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6'];
  const edges = chain.slice(0, -1).map((key, i) => edge(key, chain[i + 1], 1, 2, i === 1 || i === 3 ? 'same' : `owner-${i + 1}`));
  const found = await noahLineageCreatorsFromEdges('g0', edges);
  assert.equal(found.length, 5);
  assert.deepEqual(found.map((members) => members.map((member) => member.ownerId)), [['owner-1'], ['same'], ['owner-3'], ['same'], ['owner-5']]);
  assert.equal(found.flat().some((member) => member.ownerId === 'owner-6'), false, '6 代目は入らない');
  // そのまま 16% の内訳に渡せる（1 代前に 1/2、2 代前に 1/4…）。
  const shares = akiraLineageShares({ feeMinor: 16_000, shareBps: 5_000, generations: found });
  assert.deepEqual(shares.toOwners, [{ ownerId: 'owner-1', minor: 4_000 }, { ownerId: 'same', minor: 2_500 }, { ownerId: 'owner-3', minor: 1_000 }, { ownerId: 'owner-5', minor: 250 }]);
  assert.equal(shares.tankMinor + shares.companyMinor + shares.toOwners.reduce((sum, row) => sum + row.minor, 0), 16_000);
});

void test('the same creator twice in one generation is added, and a parent without an owner is left out (the rest goes to the tank)', async () => {
  const found = await noahLineageCreatorsFromEdges('child', [
    edge('child', 'a', 1, 4, 'alice'), edge('child', 'b', 1, 4, 'alice'), edge('child', 'c', 1, 4, null), edge('child', 'd', 1, 4, 'dave'),
  ]);
  assert.deepEqual(round(found), [[['alice', 0.5], ['dave', 0.25]]]);
  // 作者の owner が無い代も、間に残る（その代の分はタンク）。後ろの空の代だけ落とす。
  const gap = await noahLineageCreatorsFromEdges('child', [edge('child', 'x', 1, 1, null), edge('x', 'y', 1, 1, 'yuki'), edge('y', 'z', 1, 1, null)]);
  assert.deepEqual(round(gap), [[], [['yuki', 1]]]);
});

void test('a cycle stops, a shared ancestor is counted once at its earliest generation, and each generation is one query', async () => {
  const edges = [edge('a', 'b', 1, 2, 'bo'), edge('b', 'a', 1, 2, 'al'), edge('b', 'c', 1, 2, 'cy'), edge('c', 'b', 1, 1, 'bo'), edge('a', 'c', 1, 2, 'cy')];
  let calls = 0;
  const found = await noahLineageCreatorsFrom('a', async (keys) => { calls += 1; return edges.filter((row) => keys.includes(row.familyKey)); });
  assert.deepEqual(round(found), [[['bo', 0.5], ['cy', 0.5]]]);
  assert.ok(calls <= 5);
  // 親が多くても、1 代は 1 回の問い合わせ。
  const wide = Array.from({ length: 300 }, (_, i) => edge('root', `p${i}`, 1, 300, `o${i % 7}`));
  let wideCalls = 0;
  const many = await noahLineageCreatorsFrom('root', async (keys) => { wideCalls += 1; return wide.filter((row) => keys.includes(row.familyKey)); });
  assert.equal(wideCalls, 2, '1 代目と、2 代目を探す 1 回');
  assert.equal(many[0].length, 7);
  assert.ok(Math.abs(many[0].reduce((sum, member) => sum + member.weight, 0) - 1) < 1e-12);
});

void test('the DB reader asks once per generation, and a DB without the table reads as no ancestors', async (t) => {
  const { db, queries } = d1(t);
  assert.deepEqual(await noahAgentParentsRecord(db, { familyKey: 'kid', parents: [{ familyKey: 'mom', weight: { num: 2, den: 4 }, ownerId: 'm1' }], at: 5 }), { written: 1 });
  await noahAgentParentsRecord(db, { familyKey: 'mom', parents: [{ familyKey: 'gran', weight: { num: 1, den: 1 }, ownerId: 'g1' }], at: 6 });
  const read = noahLineageCreators(db);
  assert.deepEqual(round(await read('kid')), [[['m1', 1]], [['g1', 1]]]);
  assert.equal(queries(), 3, '2 代と、3 代目に親がいない事を確かめる 1 回');
  const empty = d1(t, { table: false });
  assert.deepEqual(await noahLineageCreators(empty.db)('kid'), []);
});

void test('recording parents is all-or-nothing, adds only, and never rewrites a written row', async (t) => {
  const { db, sql } = d1(t);
  const parents = [{ familyKey: 'a', weight: { num: 1, den: 2 }, ownerId: 'alice' }, { familyKey: 'b', weight: { num: 1, den: 3 }, ownerId: null }];
  assert.equal((await noahAgentParentsRecord(db, { familyKey: 'kid', parents, at: 1 })).written, 2);
  assert.equal((await noahAgentParentsRecord(db, { familyKey: 'kid', parents, at: 2 })).written, 0, '2 回目は何もしない');
  await noahAgentParentsRecord(db, { familyKey: 'kid', parents: [{ familyKey: 'a', weight: { num: 1, den: 1 }, ownerId: 'eve' }], at: 3 });
  assert.deepEqual({ ...sql.prepare("SELECT weight_num, weight_den, parent_owner_id, created_at FROM noah_agent_parents WHERE parent_family_key='a'").get() },
    { weight_num: 1, weight_den: 2, parent_owner_id: 'alice', created_at: 1 });
  // 合計が 1 を超える・自分が親・重みが 0 は、1 行も書かない。
  for (const bad of [
    [{ familyKey: 'x', weight: { num: 2, den: 3 }, ownerId: null }, { familyKey: 'y', weight: { num: 1, den: 2 }, ownerId: null }],
    [{ familyKey: 'other', weight: { num: 1, den: 2 }, ownerId: null }, { familyKey: 'new', weight: { num: 1, den: 2 }, ownerId: null }, { familyKey: 'new', weight: { num: 1, den: 9 }, ownerId: null }],
    [{ familyKey: 'new', weight: { num: 1, den: 2 }, ownerId: null }],
    [{ familyKey: 'z', weight: { num: 0, den: 2 }, ownerId: null }],
  ]) {
    const key = bad.length === 1 && bad[0].familyKey === 'new' ? 'new' : 'other-kid';
    await assert.rejects(noahAgentParentsRecord(db, { familyKey: key, parents: bad, at: 4 }), RangeError);
  }
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM noah_agent_parents').get().n, 2);
  assert.throws(() => sql.prepare("INSERT INTO noah_agent_parents VALUES ('q', 'q', 1, 1, NULL, 1)").run(), /CHECK/u);
});

void test('the registered combinations give parents and blood from the genome record, without guessing owners', () => {
  const genomes = noahGenomesFromLineage(eveCatalogLineage());
  const rentracks = noahGenomeParentShares(genomes.combination('affiliate:ai-tools:blog:rentracks'), genomes.lookup);
  assert.deepEqual(rentracks.map((row) => [row.familyKey, noahFractionText(row.share)]), [
    ['affiliate:ai-tools:blog', '1/6'], ['eve-part:ad-check', '1/6'], ['eve-part:keyword-research', '1/6'], ['eve-part:results-csv', '1/6'], ['eve-part:terms-reader', '1/3'],
  ]);
  const rows = noahParentRowsFromGenomes({ combinations: eveCombinationFiles(), genome: (id) => genomes.combination(id), lookup: genomes.lookup });
  assert.equal(rows.flatMap((row) => row.parents).every((parent) => parent.ownerId === null), true, '作者の対応を渡さない限り、owner は入れない');
  const mapped = noahParentRowsFromGenomes({
    combinations: eveCombinationFiles(), genome: (id) => genomes.combination(id), lookup: genomes.lookup, owners: (author) => (author === 'noellesugar99' ? 'owner-n' : null),
  });
  assert.equal(mapped.find((row) => row.familyKey === 'affiliate:ai-tools:blog:rentracks').parents.find((parent) => parent.familyKey === 'affiliate:ai-tools:blog').ownerId, 'owner-n');
});

// ---------------------------------------------------------------------------
// 名義の売り買いの 1 周（帳簿）
// ---------------------------------------------------------------------------

const AGENT = 'noah.agent-x';
const OPEN = JSON.stringify({ titleOpen: true });
const PASS = { J1: 0, J2: 0, J3: 0, J4: 0, J5: 0, J6: 0, J7: 0, J8: 0, J9: 0, J10: 0, J11: 0 };

async function tradeWithFee(f, price = 1_000_000) {
  const added = await f.store.addLine({ ownerId: 'fan', kind: 'purchase', amountMinor: 1_000, reference: 'p-first', label: '買い切り', month: '2026-12', creatorOwnerId: 'seller', agentRef: AGENT, instant: true });
  assert.equal(added.ok, true);
  const offered = await f.post('seller', { action: 'title.offer', agentRef: AGENT, priceMinor: price, depositMinor: 0, terms: AKIRA_TITLE_TERMS });
  assert.equal(offered.status, 200, JSON.stringify(offered.body));
  const trade = offered.body.trade;
  const agreed = await f.post('buyer', { action: 'title.agree', trade: trade.id, factsDigest: trade.factsDigest, terms: trade.terms });
  assert.equal(agreed.status, 200, JSON.stringify(agreed.body));
  return trade;
}
const feeLine = (f, trade) => f.sql.prepare('SELECT id, statement_id, detail FROM noah_akira_lines WHERE reference=?').get(`broker:${trade.id}`);

function withParents(f) {
  f.sql.exec(SQL);
  // 1 代前: 作者 alice（3/4）と、作者の分からない外の Agent（1/4）。2 代前: bob（alice の Agent の親）。売り手の seller も 2 代前にいる。
  const insert = f.sql.prepare('INSERT INTO noah_agent_parents VALUES (?, ?, ?, ?, ?, 1)');
  insert.run(AGENT, 'alice.agent', 3, 4, 'alice');
  insert.run(AGENT, 'outside', 1, 4, null);
  insert.run('alice.agent', 'bob.agent', 1, 2, 'bob');
  insert.run('alice.agent', 'seller.old', 1, 2, 'seller');
}

void test('one title sale: the fee goes to company, ancestor creators and the tank, and the sum always matches', async (t) => {
  const f = akiraFixture(t, { rules: OPEN });
  withParents(f);
  const trade = await tradeWithFee(f);
  assert.equal(trade.feeMinor, 160_000);
  const line = feeLine(f, trade);
  const lineage = JSON.parse(line.detail).lineage;
  // 遺伝子の作者の分 80,000。1 代前 40,000 → alice 30,000・タンク 10,000。2 代前 20,000 → bob 10,000・seller 10,000。残り 20,000 はタンク。
  assert.deepEqual(lineage, {
    shareBps: 5_000, tankMinor: 30_000, companyMinor: 80_000, ownersMinor: 50_000, booked: true,
    owners: [['alice', 30_000], ['bob', 10_000], ['seller', 10_000]],
  });
  assert.equal(lineage.tankMinor + lineage.companyMinor + lineage.ownersMinor, trade.feeMinor);
  const paid = await f.operator({ action: 'collect', statement: line.statement_id, rail: 'akira_test' });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  const b = f.balances();
  assert.equal(b['person:alice'], 30_000);
  assert.equal(b['person:bob'], 10_000);
  assert.equal(b['person:seller'], 10_000, '売り手が祖先でも、そのまま渡す');
  const credits = f.sql.prepare("SELECT SUM(m.amount_minor) AS n FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id WHERE e.kind='statement_paid' AND m.kind='credit' AND m.line_id=?").get(line.id).n;
  assert.equal(credits, 50_000);
  // 会社に残るのは、会社の 8% とタンク（110,000）から、決済の実費を引いた額。
  const fee = f.sql.prepare("SELECT SUM(m.amount_minor) AS n FROM noah_akira_moves m WHERE m.kind='psp_fee'").get().n ?? 0;
  assert.equal(b.company, 110_000 - fee);
  assert.equal(Object.values(b).reduce((sum, value) => sum + value, 0), 0);
  const audit = await f.store.audit();
  for (const [key, value] of Object.entries(PASS)) assert.equal(audit[key], value, key);
});

void test('a second paid notice and a stop in the middle still book the ancestors exactly once', async (t) => {
  const f = akiraFixture(t, { rules: OPEN });
  withParents(f);
  const trade = await tradeWithFee(f);
  const line = feeLine(f, trade);
  const collection = await f.store.startCollection(line.statement_id, { rail: 'akira_test', presence: 'off_session' });
  const settle = () => f.store.settleCollection(collection.id, { outcome: 'succeeded', providerRef: `akira_test:${collection.id}`, feeMinor: 0 });
  // 動きを書く途中の batch で止める → 取引は posting のまま、作者の口は増えない。
  let fail = true;
  f.hooks.failBatch = (_n, _i, query) => fail && query.includes('INSERT OR IGNORE INTO noah_akira_moves');
  await assert.rejects(settle());
  assert.equal(f.balances()['person:alice'] ?? 0, 0);
  fail = false;
  // 試験の台の batch は同時に 2 つ流せない（メモリの SQLite の制限）ので、知らせは順に 3 回。同時の 2 回目は、取引の (kind, reference) の一意で 1 つになる（post）。
  await settle();
  await settle();
  await settle();
  const b = f.balances();
  assert.equal(b['person:alice'], 30_000);
  assert.equal(b['person:bob'], 10_000);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_moves WHERE kind='credit' AND line_id=?").get(line.id).n, 3);
  assert.equal(Object.values(b).reduce((sum, value) => sum + value, 0), 0);
  assert.equal((await f.store.audit()).J6, 0);
});

void test('a closed share (0 bps) does not read ancestors and books nothing to them', async (t) => {
  const f = akiraFixture(t, { rules: JSON.stringify({ titleOpen: true, brokerLineageShareBps: 0 }) });
  withParents(f);
  const trade = await tradeWithFee(f);
  const line = feeLine(f, trade);
  assert.deepEqual(JSON.parse(line.detail).lineage, { shareBps: 0, tankMinor: 0, companyMinor: 160_000, ownersMinor: 0, booked: false });
  await f.operator({ action: 'collect', statement: line.statement_id, rail: 'akira_test' });
  assert.equal(f.balances()['person:alice'], undefined);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_moves WHERE kind='credit'").get().n, 0);
});

void test('refunding the fee keeps the ancestors paid, the company bears it, and no creator account goes negative', async (t) => {
  const f = akiraFixture(t, { rules: OPEN });
  withParents(f);
  const trade = await tradeWithFee(f);
  const line = feeLine(f, trade);
  const paid = await f.operator({ action: 'collect', statement: line.statement_id, rail: 'akira_test' });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  const before = f.balances();
  await f.store.refundLine(line.id, 'operator-1');
  const after = f.balances();
  for (const owner of ['alice', 'bob', 'seller']) assert.equal(after[`person:${owner}`], before[`person:${owner}`], `${owner} の口は戻らない`);
  for (const [account, value] of Object.entries(after)) if (account.startsWith('person:')) assert.ok(value >= 0 || account === 'person:buyer' || account === 'person:seller', account);
  assert.equal(after.company, before.company - 160_000, '会社が手数料の全額を戻す');
  assert.equal(Object.values(after).reduce((sum, value) => sum + value, 0), 0);
  const audit = await f.store.audit();
  assert.equal(audit.J1, 0);
});

void test('a malformed owners list in the fee line stops the paid notice and writes nothing', async (t) => {
  const f = akiraFixture(t, { rules: OPEN });
  withParents(f);
  const trade = await tradeWithFee(f);
  const line = feeLine(f, trade);
  const detail = JSON.parse(line.detail);
  detail.lineage.owners = [['alice', 'many']];
  f.sql.prepare('UPDATE noah_akira_lines SET detail=? WHERE id=?').run(JSON.stringify(detail), line.id);
  const collection = await f.store.startCollection(line.statement_id, { rail: 'akira_test', presence: 'off_session' });
  await assert.rejects(f.store.settleCollection(collection.id, { outcome: 'succeeded', providerRef: `akira_test:${collection.id}`, feeMinor: 0 }), /malformed/u);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_entries WHERE kind='statement_paid'").get().n, 0);
  assert.equal(f.sql.prepare("SELECT state FROM noah_akira_statements WHERE id=?").get(line.statement_id).state !== 'paid', true);
});

void test('only a missing table is swallowed; other DB errors are thrown', async () => {
  const failing = (message) => ({ prepare: () => ({ bind: () => ({ all: async () => { throw new Error(message); } }) }), batch: async () => [] });
  assert.deepEqual(await noahLineageCreators(failing('D1_ERROR: no such table: noah_agent_parents: SQLITE_ERROR'))('kid'), []);
  await assert.rejects(noahLineageCreators(failing('D1_ERROR: network connection lost'))('kid'), /network/u);
  await assert.rejects(noahLineageCreators(failing('D1_ERROR: no such table: noah_akira_lines'))('kid'), /noah_akira_lines/u);
});
