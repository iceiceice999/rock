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
import { eveLineageTable } from '../lib/eve-agent-lineage.ts';
import { akiraLineageSplit } from '../lib/noah-akira.ts';
import { NOAH_PUBLICATION_PARENT_SOURCES, noahRegisteredParentSource } from '../lib/noah-publication-parents.ts';
import { createNoahPublisherApi } from '../lib/noah-publisher.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { createSkyToolPackageDraft, parseSkyToolPackage } from '../lib/sky-tool-package.ts';
import { skyToolPackageStore } from '../lib/sky-tool-package-store.ts';
import { SKY_REVIEW_CHECKS, skyToolReviewStore } from '../lib/sky-tool-review.ts';

const SQL = readFileSync(new URL('../drizzle/0085_noah_agent_parents.sql', import.meta.url), 'utf8').replaceAll('--> statement-breakpoint', '');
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

// ---------------------------------------------------------------------------
// 公開の時に、親子の行を書く（W-noah-gene-1）
// ---------------------------------------------------------------------------

const PACKAGES = readFileSync(new URL('../drizzle/0021_sites_schema_convergence.sql', import.meta.url), 'utf8');

/** 公開の表（と、あれば親子の表）を持つ DB。D1 と同じに、batch は行（results）も返し、失敗したら全部戻す。 */
function publishing(t, { sql, table = true } = {}) {
  if (!sql) { sql = new DatabaseSync(':memory:'); t.after(() => sql.close()); }
  sql.exec(PACKAGES);
  if (table) sql.exec(SQL);
  const wrap = (query, args = []) => ({
    bind: (...values) => wrap(query, values),
    async first() { return sql.prepare(query).get(...args) ?? null; },
    async all() {
      const results = sql.prepare(query).all(...args);
      return { results, meta: { changes: Number(sql.prepare('SELECT changes() AS n').get().n) } };
    },
  });
  const db = {
    prepare: (query) => wrap(query),
    async batch(statements) {
      if (statements.length > 50) throw Error('D1 batch limit');
      sql.exec('BEGIN');
      try {
        const out = [];
        for (const statement of statements) out.push(await statement.all());
        sql.exec('COMMIT');
        return out;
      } catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
  return {
    sql, db,
    rows: () => sql.prepare('SELECT family_key, parent_family_key, weight_num, weight_den, parent_owner_id FROM noah_agent_parents ORDER BY family_key, parent_family_key').all().map((row) => Object.values(row)),
    status: (key) => sql.prepare('SELECT status FROM sky_tool_packages WHERE package_key=?').get(key).status,
  };
}
const manifestOf = (id, version = '1.0.0') => ({
  ...createSkyToolPackageDraft({ sourceKind: 'github', sourceUrl: 'https://github.com/example/test-agent', developerName: 'Fixture', developerId: 'fixture', license: 'MIT' }), id, version,
});
async function publish(db, owner, id, parentSources, version) {
  const store = skyToolPackageStore(db, { parentSources });
  const saved = await store.create(owner, manifestOf(id, version));
  return { saved, submit: () => store.publishDeclared(owner, saved.packageKey, saved.manifestSha256) };
}
const from = (map) => [async ({ toolId }) => map[toolId] ?? null];
const half = (familyKey, ownerId = null) => ({ familyKey, weight: { num: 1, den: 2 }, ownerId });

void test('publishing a registered combination writes its recorded parents and step Agents, with known makers only', async (t) => {
  const f = publishing(t);
  const rename = { 'affiliate:ai-tools:blog': 'test.blog', 'affiliate:ai-tools:blog:rentracks': 'test.rentracks' };
  const table = eveLineageTable(eveCombinationFiles().filter((file) => rename[file.id]).map((file) => ({
    ...file, id: rename[file.id], ...(file.parents ? { parents: file.parents.map((parent) => ({ ...parent, id: rename[parent.id] ?? parent.id })) } : {}),
  })));
  const sources = [noahRegisteredParentSource(() => table)];
  await (await publish(f.db, 'alice', 'test.blog', sources)).submit();
  assert.equal((await (await publish(f.db, 'bob', 'test.rentracks', sources)).submit()).status, 'published_declared');
  assert.deepEqual(f.rows().filter((row) => row[0] === 'test.rentracks'), [
    ['test.rentracks', 'eve-part:ad-check', 1, 6, null], ['test.rentracks', 'eve-part:keyword-research', 1, 6, null], ['test.rentracks', 'eve-part:results-csv', 1, 6, null],
    ['test.rentracks', 'eve-part:terms-reader', 1, 3, null], ['test.rentracks', 'test.blog', 1, 6, 'alice'],
  ]);
  // 記録の無い Agent は、親を作らずに公開できる。
  assert.equal((await (await publish(f.db, 'bob', 'test.plain')).submit()).status, 'published_declared');
  assert.equal(f.rows().some((row) => row[0] === 'test.plain'), false);
  assert.ok(NOAH_PUBLICATION_PARENT_SOURCES.length >= 1);
});

void test('sending the same publication twice, one after another or through the API, adds the parent rows once', async (t) => {
  const f = publishing(t);
  const child = await publish(f.db, 'bob', 'test.child', from({ 'test.child': [half('test.a', 'alice'), half('test.b')] }));
  assert.equal((await child.submit()).status, 'published_declared');
  assert.equal(await child.submit(), null, '2 回目は、もう提出前ではない');
  const authenticate = async () => 'bob';
  const again = await createNoahPublisherApi({ db: f.db, authenticate }).transition(new Request('https://noah.example/api/noah/publisher', {
    method: 'PATCH', headers: { origin: 'https://noah.example', 'content-type': 'application/json', 'x-rock-owner-scope': await ownerScopeFor('bob') },
    body: JSON.stringify({ action: 'submit', packageKey: child.saved.packageKey, manifestSha256: child.saved.manifestSha256, status: 'submitted' }),
  }));
  assert.equal(again.status, 200);
  assert.deepEqual(f.rows(), [['test.child', 'test.a', 1, 2, 'alice'], ['test.child', 'test.b', 1, 2, null]]);
  // ほかの人が公開しようとしても、公開も行も無い。
  const other = await publish(f.db, 'bob', 'test.other', from({ 'test.other': [half('test.a')] }));
  assert.equal(await skyToolPackageStore(f.db, { parentSources: from({ 'test.other': [half('test.a')] }) }).publishDeclared('mallory', other.saved.packageKey, other.saved.manifestSha256), null);
  assert.equal(f.status(other.saved.packageKey), 'submitted');
  assert.equal(f.rows().length, 2);
});

void test('when the parents cannot be written, neither the publication nor any row remains', async (t) => {
  const f = publishing(t);
  f.sql.exec("CREATE TRIGGER stop BEFORE INSERT ON noah_agent_parents WHEN NEW.parent_family_key='test.b' BEGIN SELECT RAISE(ABORT, 'synthetic'); END");
  const child = await publish(f.db, 'bob', 'test.child', from({ 'test.child': [half('test.a'), half('test.b')] }));
  await assert.rejects(child.submit(), /synthetic/u);
  assert.equal(f.status(child.saved.packageKey), 'submitted');
  assert.deepEqual(f.rows(), []);
  f.sql.exec('DROP TRIGGER stop');
  await child.submit();
  assert.equal(f.rows().length, 2, '直った後に、もう一度送れば公開できる');
  // 表が無い DB・出どころの失敗・親が多すぎる時も、公開しない。
  const bare = publishing(t, { table: false });
  const missing = await publish(bare.db, 'bob', 'test.child', from({ 'test.child': [half('test.a')] }));
  await assert.rejects(missing.submit(), /noah_agent_parents/u);
  assert.equal(bare.status(missing.saved.packageKey), 'submitted');
  const broken = await publish(f.db, 'bob', 'test.broken', [async () => { throw new Error('source down'); }]);
  await assert.rejects(broken.submit(), /source down/u);
  assert.equal(f.status(broken.saved.packageKey), 'submitted');
  const many = await publish(f.db, 'bob', 'test.many', from({ 'test.many': Array.from({ length: 46 }, (_, i) => ({ familyKey: `test.p${i}`, weight: { num: 1, den: 46 }, ownerId: null })) }));
  await assert.rejects(many.submit(), /45 まで/u);
  assert.equal(f.status(many.saved.packageKey), 'submitted');
  assert.equal(f.rows().length, 2);
});

void test('a review that publishes a submitted version directly writes the parents in the same transaction, a rejection writes none', async (t) => {
  const f = publishing(t);
  const parentSources = from({ 'test.child': [half('test.a', 'alice')], 'test.no': [half('test.a', 'alice')] });
  const review = (saved, decision) => skyToolReviewStore(f.db, { parentSources }).review('reviewer', {
    packageKey: saved.packageKey, manifestSha256: saved.manifestSha256, decision, sourceRevision: null, sourceSha256: null,
    checks: Object.fromEntries(SKY_REVIEW_CHECKS.map((key) => [key, decision === 'verified'])), evidenceUrls: [], notes: 'fixture', expiresAt: null,
  }, 5);
  await review((await publish(f.db, 'bob', 'test.no')).saved, 'rejected');
  assert.deepEqual(f.rows(), []);
  const { saved } = await publish(f.db, 'bob', 'test.child');
  f.sql.exec("CREATE TRIGGER stop BEFORE INSERT ON noah_agent_parents BEGIN SELECT RAISE(ABORT, 'synthetic'); END");
  await assert.rejects(review(saved, 'verified'), /synthetic/u);
  assert.equal(f.status(saved.packageKey), 'submitted');
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM sky_tool_package_reviews WHERE decision='verified'").get().n, 0);
  f.sql.exec('DROP TRIGGER stop');
  await review(saved, 'verified');
  assert.equal(f.status(saved.packageKey), 'verified');
  assert.deepEqual(f.rows(), [['test.child', 'test.a', 1, 2, 'alice']]);
});

void test('a published child pays the maker of its parent out of the 16%, even after the parent title was sold', async (t) => {
  const f = akiraFixture(t, { rules: OPEN });
  const p = publishing(t, { sql: f.sql });
  await (await publish(p.db, 'alice', 'test.parent')).submit();
  // 親の名義は carol に売られた。遺伝子の作者は、最初の持ち主の alice のまま。
  // 作者は、本番（live）の名義の記録だけから引く。
  const title = f.sql.prepare("INSERT INTO noah_akira_titles VALUES (?, 'live', 'test.parent', ?, ?, ?, ?, 'akira', ?)");
  title.run('t1', 'alice', 'first', null, 1, 1);
  title.run('t2', 'carol', 'trade', 'trade-1', 2, 2);
  f.sql.prepare("UPDATE sky_tool_packages SET user_id='carol' WHERE tool_id='test.parent'").run();
  await (await publish(p.db, 'seller', AGENT, from({ [AGENT]: [half('test.parent'), half('test.unknown')] }))).submit();
  assert.deepEqual(p.rows(), [[AGENT, 'test.parent', 1, 2, 'alice'], [AGENT, 'test.unknown', 1, 2, null]]);
  const trade = await tradeWithFee(f);
  assert.equal(trade.feeMinor, 160_000, '1,000,000 円の 16%');
  const line = feeLine(f, trade);
  const lineage = JSON.parse(line.detail).lineage;
  assert.deepEqual(lineage.owners, [['alice', 20_000]]);
  assert.equal(lineage.ownersMinor + lineage.tankMinor + lineage.companyMinor, trade.feeMinor);
  assert.equal((await f.operator({ action: 'collect', statement: line.statement_id, rail: 'akira_test' })).status, 200);
  assert.equal(f.balances()['person:alice'], 20_000);
});

void test('the parents are fixed by the first publication: a later version never adds, changes or removes a row', async (t) => {
  const f = publishing(t);
  const total = () => f.rows().reduce((sum, row) => sum + row[2] / row[3], 0);
  const wide = Array.from({ length: 45 }, (_, i) => ({ familyKey: `test.p${i}`, weight: { num: 1, den: 45 }, ownerId: 'late' }));
  const first = await publish(f.db, 'bob', 'test.child', from({ 'test.child': [half('test.a', 'alice'), half('test.b')] }));
  // 2 つの公開が、どちらも親の行が無いうちに準備を終えてから、続けて来る形。先に流れた方の親だけが、全部入る。
  const second = await publish(f.db, 'bob', 'test.child', from({ 'test.child': [half('test.a', 'mallory'), half('test.c', 'carol')] }), '2.0.0');
  const ready = [];
  const batch = f.db.batch.bind(f.db);
  f.db.batch = (statements) => new Promise((resolve, reject) => { ready.push(() => batch(statements).then(resolve, reject)); });
  const both = [first.submit()];
  while (ready.length < 1) await new Promise((resolve) => { setImmediate(resolve); });
  both.push(second.submit());
  while (ready.length < 2) await new Promise((resolve) => { setImmediate(resolve); });
  assert.deepEqual(f.rows(), []);
  f.db.batch = batch;
  for (const run of ready) await run();
  assert.deepEqual((await Promise.all(both)).map((row) => row.status), ['published_declared', 'published_declared']);
  const fixed = [['test.child', 'test.a', 1, 2, 'alice'], ['test.child', 'test.b', 1, 2, null]];
  assert.deepEqual(f.rows(), fixed);
  assert.equal(total(), 1);
  // 後の版で親が丸ごと変わっても（45 でも）、公開はできて、行は最初のまま。同じ公開をもう一度送っても同じ。
  const third = await publish(f.db, 'bob', 'test.child', from({ 'test.child': wide }), '3.0.0');
  assert.equal((await third.submit()).status, 'published_declared');
  assert.equal(await third.submit(), null);
  assert.equal(await first.submit(), null);
  assert.deepEqual(f.rows(), fixed);
  assert.equal(total(), 1);
  // ほかの子の行は、関係なく入る。45 の親も、1 回で全部入る。
  await (await publish(f.db, 'bob', 'test.wide', from({ 'test.wide': wide }))).submit();
  assert.equal(f.rows().filter((row) => row[0] === 'test.wide').length, 45);
});

void test('a title in the test realm never makes its owner the recorded maker', async (t) => {
  const f = akiraFixture(t, { rules: OPEN });
  const p = publishing(t, { sql: f.sql });
  await (await publish(p.db, 'alice', 'test.parent')).submit();
  const title = f.sql.prepare("INSERT INTO noah_akira_titles VALUES (?, 'test', ?, ?, 'first', NULL, 1, 'akira', 1)");
  title.run('t1', 'test.parent', 'trial-owner');
  title.run('t2', 'test.only-trial', 'trial-owner');
  await (await publish(p.db, 'bob', 'test.child', from({ 'test.child': [half('test.parent'), half('test.only-trial')] }))).submit();
  assert.deepEqual(p.rows(), [['test.child', 'test.only-trial', 1, 2, null], ['test.child', 'test.parent', 1, 2, 'alice']]);
});

void test('the ids registered today do not fit the publication id, and an id that fits gets its rows from the real sources', async (t) => {
  const fits = (id) => { try { return parseSkyToolPackage(manifestOf(id)).id === id; } catch (error) { assert.match(error.message, /Tool ID/u); return false; } };
  assert.equal(fits('test.child'), true, '同じ仕様で、合う id は通る');
  for (const id of ['affiliate:ai-tools:blog', 'affiliate:ai-tools:blog:rentracks', 'affiliate:ai-agent-cloud:blog:a8']) assert.equal(fits(id), false, id);
  // 合う id が登録に入ったら、差し替えなしの出どころで、記録どおりの行ができる。
  const genomes = noahGenomesFromLineage(eveCatalogLineage());
  const recorded = noahParentRowsFromGenomes({ combinations: eveCombinationFiles(), genome: (id) => genomes.combination(id), lookup: genomes.lookup });
  assert.ok(recorded.length >= 3);
  const f = publishing(t);
  for (const { familyKey, parents } of recorded) {
    if (!fits(familyKey)) continue;
    t.diagnostic(`公開の識別名に合う登録が入った: ${familyKey}（lib/noah-publication-parents.ts の注釈を直す）`);
    await (await publish(f.db, 'bob', familyKey, NOAH_PUBLICATION_PARENT_SOURCES)).submit();
    assert.deepEqual(f.rows().filter((row) => row[0] === familyKey).map((row) => row.slice(1, 4)),
      parents.map((parent) => [parent.familyKey, parent.weight.num, parent.weight.den]));
  }
});

void test('a quality number on units, parents or generations never changes the shares', async (t) => {
  const genomes = noahGenomesFromLineage(eveCatalogLineage());
  const genome = genomes.combination('affiliate:ai-tools:blog:rentracks');
  const paid = async (quality) => {
    const graded = (g) => g && { ...g, quality, active: g.active.map((gene, i) => ({ ...gene, quality: quality * (i + 1) })) };
    const f = publishing(t);
    const parents = noahGenomeParentShares(graded(genome), (ref) => graded(genomes.lookup(ref)))
      .map(({ familyKey, share }, i) => ({ familyKey, weight: { num: Number(share.n), den: Number(share.d) }, ownerId: `maker-${i}`, quality: quality * (i + 1) }));
    await (await publish(f.db, 'bob', 'test.child', from({ 'test.child': parents }))).submit();
    const generations = (await noahLineageCreators(f.db)('test.child')).map((members) => members.map((member, i) => ({ ...member, quality: quality * (i + 1) })));
    return akiraLineageSplit({ feeMinor: 160_000, shareBps: 5_000, generations, maxOwners: 20 });
  };
  const low = await paid(1);
  assert.ok(low.ownersMinor > 0);
  assert.deepEqual(await paid(100), low);
});

void test('R-noah-gene-08: the share and the number of generations are set in one file, and both say 候補', async () => {
  const [config, akira, creators] = ['noah-akira-config', 'noah-akira', 'noah-lineage-creators'].map((name) => readFileSync(new URL(`../lib/${name}.ts`, import.meta.url), 'utf8'));
  const before = (words) => { const at = config.indexOf(words); assert.ok(at > 0, words); return config.slice(Math.max(0, at - 260), at); };
  for (const words of ['export const AKIRA_LINEAGE_GENERATIONS = 5;', 'brokerLineageShareBps: 5_000,']) assert.match(before(words), /候補/u, words);
  for (const source of [akira, creators]) assert.doesNotMatch(source, /LINEAGE_GENERATIONS\s*=\s*\d/u);
  const { AKIRA_LINEAGE_GENERATIONS } = await import('../lib/noah-akira-config.ts');
  assert.deepEqual([(await import('../lib/noah-akira.ts')).AKIRA_LINEAGE_GENERATIONS, (await import('../lib/noah-lineage-creators.ts')).NOAH_LINEAGE_GENERATIONS], [AKIRA_LINEAGE_GENERATIONS, AKIRA_LINEAGE_GENERATIONS]);
});
