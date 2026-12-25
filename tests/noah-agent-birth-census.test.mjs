// 今いる個体の表（作業票 201 の 3.8）: 何体目・最初の 1 体・珍しさ。台帳の行から、1 日に 1 回数え直す。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNoahBirthCensusStore } from '../lib/noah-agent-birth-census.ts';
import { noahBirthCensus, noahBirthStanding, noahBirthStandingText, noahBirthTraits, NOAH_CENSUS_MIN } from '../lib/noah-agent-birth-rarity.ts';
import { createNoahBirthStore } from '../lib/noah-agent-birth-store.ts';
import { noahCensus, noahRankTop, noahRarity } from '../lib/noah-agent-worth.ts';
import { entry, fixture, markListed, page } from './fixtures/noah/intake.mjs';

const ddl = (name) => readFileSync(new URL(`../drizzle/${name}.sql`, import.meta.url), 'utf8');
const BIRTHS = ddl('0122_noah_agent_births'), CENSUS = ddl('0123_noah_agent_census');
const TOPICS = ['media', 'dev', 'money', 'other'];
const face = (i, change = {}) => ({ line: `p:mcp-registry:test.provider/agent-${i}`, born: '2026-12-05', topic: TOPICS[i % 4], seed: '', maker: 'agent:x', seq: i, present: true, ...change });
const many = (count, change = () => ({})) => Array.from({ length: count }, (_, i) => face(i + 1, change(i + 1)));
const kindOf = (row) => noahBirthTraits(row).find((trait) => trait.key === 'kind').value;

void test('何体目・最初の 1 体は、台帳の番号の順。渡す順にも、取り下げにも、よらない', () => {
  const rows = many(60), census = noahBirthCensus(rows), seen = new Map();
  for (const row of rows) {
    const kind = kindOf(row), order = (seen.get(kind) ?? 0) + 1;
    seen.set(kind, order);
    const standing = noahBirthStanding(census, row);
    assert.deepEqual([standing.order, standing.first], [order, order === 1], row.line);
  }
  assert.ok([...seen.values()].some((count) => count >= 3));
  assert.deepEqual(noahBirthCensus([...rows].reverse()), census);
  // 最初の 1 体が取り下げられても、次の個体は「最初」にならない。今いる数と、形質の数からは外れる。
  const gone = noahBirthCensus(many(60, (i) => ({ present: i !== 1 })));
  assert.deepEqual([gone.kinds, gone.total, gone.absent], [census.kinds, 59, [1]]);
  assert.deepEqual(noahBirthStanding(gone, rows[0]), { order: 1, first: true, bits: null, rarityTop: null });
  assert.equal(Object.entries(gone.counts).filter(([key]) => key.startsWith('kind=')).reduce((sum, [, count]) => sum + count, 0), 59);
  // 数えた後に生まれた個体は、まだ答えが無い。
  assert.equal(noahBirthStanding(census, face(61)), null);
  assert.deepEqual([noahBirthStandingText({ order: 1, first: true }), noahBirthStandingText({ order: 3, first: false })],
    ['この動物の組み合わせの、最初の 1 体です。', 'この動物の組み合わせは、Noah で 3 体目です。']);
});

void test('珍しさは、自分を抜いた表で数えた値と順位に合う。20 体より少ない間は出さない', () => {
  const rows = many(45), census = noahBirthCensus(rows), traits = rows.map(noahBirthTraits);
  const bits = traits.map((own, index) => Number(noahRarity(own, noahCensus(traits.filter((_, other) => other !== index))).bits.toFixed(6)));
  for (const [index, row] of rows.entries()) {
    const standing = noahBirthStanding(census, row);
    assert.equal(standing.bits, bits[index]);
    assert.equal(standing.rarityTop, noahRankTop(bits[index], bits.filter((_, other) => other !== index)));
  }
  assert.ok(new Set(bits).size > 1);
  const few = many(NOAH_CENSUS_MIN - 1), enough = many(NOAH_CENSUS_MIN);
  assert.deepEqual([noahBirthStanding(noahBirthCensus(few), few[0]).rarityTop, noahBirthStanding(noahBirthCensus(few), few[0]).order], [null, 1]);
  assert.notEqual(noahBirthStanding(noahBirthCensus(enough), enough[0]).rarityTop, null);
  // 今いる数で見る（台帳に 20 行あっても、載っているのが 19 体なら出さない）。
  const hidden = many(NOAH_CENSUS_MIN, (i) => ({ present: i > 1 }));
  assert.equal(noahBirthStanding(noahBirthCensus(hidden), hidden[5]).rarityTop, null);
});

void test('姿を作れない行は、落とさずに数だけ残す。行が無い時は、空の表', () => {
  const census = noahBirthCensus([face(1), face(2, { line: `p:${'x'.repeat(300)}` }), face(3, { line: 'eve-combination' })]);
  assert.deepEqual([census.total, census.skipped], [1, 2]);
  assert.equal(noahBirthStanding(census, face(2, { line: `p:${'x'.repeat(300)}` })), null);
  assert.deepEqual([noahBirthCensus([]).total, noahBirthCensus([]).bits], [0, []]);
});

void test('migration は、2 回流しても定義が変わらない。drizzle と drizzle-main は同じ。行は 1 つだけ', (t) => {
  const f = fixture(t), schema = () => JSON.stringify(f.sql.prepare('SELECT type,name,sql FROM sqlite_master ORDER BY name').all());
  f.sql.exec(CENSUS);
  const once = schema();
  f.sql.exec(CENSUS);
  assert.equal(schema(), once);
  assert.equal(readFileSync(new URL('../drizzle-main/0123_noah_agent_census.sql', import.meta.url), 'utf8'), CENSUS);
  const insert = (id, day, json) => f.sql.prepare('INSERT INTO noah_agent_census VALUES(?,?,?,?)').run(id, day, 1, json);
  assert.throws(() => insert('other', '2026-12-05', '{}'), /constraint/u);
  assert.throws(() => insert('births', 'today', '{}'), /constraint/u);
  assert.throws(() => insert('births', '2026-12-05', '{'), /constraint/u);
});

/** 台帳と表がある世界。25 の系列が載っている。 */
async function world(t, births = true) {
  const f = fixture(t, async () => page(Array.from({ length: 25 }, (_, i) => entry(i + 1))), { births });
  f.sql.exec(BIRTHS); f.sql.exec(CENSUS);
  await f.store.sync();
  for (let i = 1; i <= 25; i += 1) markListed(f, i);
  return { ...f, census: createNoahBirthCensusStore({ db: f.db, now: f.time }), saved: () => f.sql.prepare('SELECT * FROM noah_agent_census').all().map((row) => ({ ...row })) };
}
const reads = (f) => f.queries.filter((query) => /FROM noah_agent_births b WHERE b\.seq/u.test(query)).length;

void test('数え直しは、UTC の 1 日に 1 回。隠した系列は今いる数に入れない。結果に個体の名前は入らない', async (t) => {
  const f = await world(t);
  await createNoahBirthStore({ db: f.db, now: f.time }).copyListed();
  f.sql.prepare('DELETE FROM noah_agent_census').run();
  f.sql.prepare('UPDATE noah_intake_families SET hidden_at=1 WHERE id=?').run('mcp-registry:test.provider/agent-3');
  assert.equal(await f.census.read(), null);
  const first = await f.census.rollupIfDue();
  assert.deepEqual([first.total, first.absent.length, first.skipped], [24, 1, 0]);
  assert.deepEqual(await f.census.read(), first);
  assert.equal(await f.census.rollupIfDue(), null);
  assert.ok(!f.saved()[0].census_json.includes('test.provider'));
  f.sql.prepare('UPDATE noah_intake_families SET hidden_at=NULL').run();
  f.advance(24 * 3600_000);
  assert.equal((await f.census.rollupIfDue()).total, 25);
  assert.equal(f.saved().length, 1);
  // 遅れて終わった古い数え直しは、新しい結果を上書きしない。
  const kept = f.saved();
  await createNoahBirthCensusStore({ db: f.db, now: () => f.time() - 1000 }).rollup();
  assert.deepEqual(f.saved(), kept);
});

void test('巡回が、その日の 1 回だけ数え直す。失敗しても巡回は成功のまま。切り替えが閉じている間は、数えない', async (t) => {
  const f = await world(t);
  f.advance(25 * 3600_000);
  assert.equal((await f.store.sync()).error, undefined);
  assert.equal((await f.census.read()).total, 25);
  // 同じ日の、次の巡回では、台帳を読み直さない。
  const before = reads(f), day = f.saved()[0].day;
  f.advance(6 * 3600_000);
  assert.equal(new Date(f.time()).toISOString().slice(0, 10), day);
  assert.equal((await f.store.sync()).error, undefined);
  assert.equal(reads(f), before);
  // 表が無い（migration を当てていない）時も、巡回は成功のまま。
  f.sql.exec('DROP TABLE noah_agent_census');
  f.advance(25 * 3600_000);
  assert.equal((await f.store.sync()).error, undefined);
  assert.notEqual(f.source().last_success_at, null);

  const g = await world(t, false);
  g.advance(25 * 3600_000);
  assert.equal((await g.store.sync()).error, undefined);
  assert.deepEqual([g.saved(), g.queries.concat(g.batches.flat()).some((query) => /noah_agent_(census|births)/u.test(query))], [[], false]);
});
