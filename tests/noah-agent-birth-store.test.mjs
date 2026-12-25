// 生まれの記録の台帳を、読む・書く所（作業票 201 の 3.3〜3.5・3.7）。手元の SQLite に、本番と同じ migration を流して確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noahAgentBirth, noahBirthProblems } from '../lib/noah-agent-birth.ts';
import { createNoahBirthStore, noahAgentBirthsOpen } from '../lib/noah-agent-birth-store.ts';
import { createNoahBoardsStore } from '../lib/noah-boards-store.ts';
import { createIntakeStore } from '../lib/noah-intake-store.ts';
import { noahIntakeExport, noahIntakeImport } from '../lib/noah-intake-import.ts';
import { NOAH_SPECIES_LIST } from '../lib/noah-creature-dex.ts';
import { noahInnate } from '../lib/noah-creature.ts';
import { noahAgentGenome } from '../lib/noah-genome-lineage.ts';
import { noahPinTopic } from '../lib/noah-pins.ts';
import { backfillNoahBirths } from '../scripts/noah-agent-births-backfill.mjs';
import { checkNoahGenomes } from '../scripts/noah-genome-check.mjs';
import { entry, fixture, markListed, page } from './fixtures/noah/intake.mjs';
import { mcpServer, network, tool } from './fixtures/noah/mcp-server.mjs';
import { familyId, hostOf, uuid, world as connectWorld } from './fixtures/noah/connect-world.mjs';
import { noahToolSha256 } from '../lib/noah-form.ts';

const DDL = readFileSync(new URL('../drizzle/0122_noah_agent_births.sql', import.meta.url), 'utf8');
const id = (i) => `mcp-registry:test.provider/agent-${i}`, line = (i) => `p:${id(i)}`;
const input = (name, change = {}) => ({ line: name, born: '2026-12-05', topic: 'media', maker: 'agent:x', ...change });
const rows = (f) => f.sql.prepare('SELECT * FROM noah_agent_births ORDER BY seq').all();
const listed = (f) => f.sql.prepare('SELECT id FROM noah_intake_families WHERE listed=1 ORDER BY id').all().map((row) => row.id);
function world(t, entries = [], extra = { births: true }) {
  const f = fixture(t, async () => page(entries), extra);
  f.sql.exec(DDL);
  return { ...f, births: createNoahBirthStore({ db: f.db, now: f.time }) };
}
/** 握手が通った物として書く（系列の行は、まだ載せない）。 */
const handshook = (f, i) => { markListed(f, i); f.sql.prepare('UPDATE noah_intake_families SET listed=0,level=0 WHERE id=?').run(id(i)); };
const nextDay = (f) => { f.advance(25 * 3600_000); };

void test('migration は、2 回流しても定義が変わらない。drizzle と drizzle-main は同じ', (t) => {
  const f = world(t), schema = () => JSON.stringify(f.sql.prepare('SELECT type,name,sql FROM sqlite_master ORDER BY name').all());
  const once = schema();
  f.sql.exec(DDL);
  assert.equal(schema(), once);
  assert.equal(readFileSync(new URL('../drizzle-main/0122_noah_agent_births.sql', import.meta.url), 'utf8'), DDL);
});

void test('ensure は 2 回呼んでも 1 行。違う値を渡しても、行は変わらない', async (t) => {
  const f = world(t);
  const first = await f.births.ensure(input('p:a'));
  assert.match(first.seed, /^[0-9a-f]{32}$/u);
  assert.deepEqual({ ...await f.births.ensure(input('p:a', { born: '2027-01-01', topic: 'dev', maker: 'eve', existing: true })) }, { ...first });
  assert.deepEqual([rows(f).length, await f.births.birthOf('p:none')], [1, null]);
  const old = await f.births.ensure(input('p:old', { existing: true })), other = await f.births.ensure(input('p:b'));
  assert.equal(old.seed, '');
  assert.notEqual(other.seed, first.seed);
  // 途中で 1 度に書ける数を越えても、番号と hash がつながる。同じ名前が 2 回あっても 1 行。
  await f.births.ensureMany([...Array.from({ length: 95 }, (_, i) => input(`p:many-${i}`)), input('p:many-0')]);
  assert.equal(rows(f).length, 98);
  assert.deepEqual(noahBirthProblems(rows(f)), []);
});

void test('行は、直せない・消せない・置き換えられない・飛ばして足せない', async (t) => {
  const f = world(t), row = await f.births.ensure(input('p:a'));
  assert.throws(() => f.sql.exec("UPDATE noah_agent_births SET topic='dev'"), /append-only/u);
  assert.throws(() => f.sql.exec('DELETE FROM noah_agent_births'), /append-only/u);
  const insert = (verb, value) => f.sql.prepare(`${verb} INTO noah_agent_births VALUES(?,?,?,?,?,?,?,?,?)`).run(value.line, value.born, value.topic, value.seed, value.maker, value.seq, value.prev_sha256, value.row_sha256, 1);
  assert.throws(() => insert('INSERT OR REPLACE', { ...row, topic: 'dev' }), /out of order/u);
  assert.throws(() => insert('INSERT', { ...row, line: 'p:b', seq: 3, prev_sha256: row.row_sha256, row_sha256: 'b'.repeat(64) }), /out of order/u);
  assert.throws(() => insert('INSERT', { ...row, line: 'p:b', seq: 2, prev_sha256: 'c'.repeat(64), row_sha256: 'b'.repeat(64) }), /out of order/u);
  assert.deepEqual(rows(f).map((item) => ({ ...item })), [{ ...row }]);
});

void test('同時に書いて番号がぶつかっても、やり直して両方入る。ほかの失敗は、そのまま失敗にする', async (t) => {
  const f = world(t);
  let raced = 0;
  f.hooks.beforeBatch = () => {
    if (raced) return;
    raced += 1;
    // 番号を読んだ後、書く前に、別の要求が 1 行を足した。
    const saved = f.sql.prepare('INSERT INTO noah_agent_births VALUES(?,?,?,?,?,?,?,?,?)');
    saved.run('p:rival', '2026-12-05', 'dev', '', 'eve', 1, '0'.repeat(64), 'a'.repeat(64), 1);
  };
  await f.births.ensure(input('p:a'));
  assert.deepEqual(rows(f).map((item) => [item.line, item.seq, item.prev_sha256]), [['p:rival', 1, '0'.repeat(64)], ['p:a', 2, 'a'.repeat(64)]]);
  // 2 つの要求が、同じ最後の行を読んでから書く。手元の SQLite は接続が 1 つなので、batch だけを順番にする（D1 も、書く batch は 1 つずつ）。
  let queue = Promise.resolve();
  const db = { prepare: (query) => f.db.prepare(query), batch: (statements) => { const run = queue.then(() => f.db.batch(statements)); queue = run.catch(() => {}); return run; } };
  const at = f.batches.length;
  await Promise.all(['p:e', 'p:f'].map((name) => createNoahBirthStore({ db, now: f.time }).ensure(input(name))));
  assert.equal(f.batches.length - at, 3, '1 つは番号がぶつかって、やり直した');
  const both = await Promise.all([1, 2].map(() => createNoahBirthStore({ db, now: f.time }).ensure(input('p:c'))));
  assert.deepEqual({ ...both[0] }, { ...both[1] });
  f.hooks.fail = (query) => /noah_agent_births/u.test(query);
  await assert.rejects(f.births.ensure(input('p:d')), /Synthetic/u);
  assert.equal(rows(f).length, 5);
});

void test('名寄せで新しく載る系列は、台帳に行ができてから載る。行ができなければ、載らない', async (t) => {
  const f = world(t, [entry(1), entry(2)]);
  await f.store.sync();
  handshook(f, 1);
  nextDay(f);
  f.hooks.fail = (query) => /INSERT INTO noah_agent_births/u.test(query);
  assert.ok((await f.store.sync()).error);
  assert.deepEqual([listed(f), rows(f).length], [[], 0]);
  f.hooks.fail = undefined;
  nextDay(f);
  assert.equal((await f.store.sync()).error, undefined);
  assert.deepEqual([listed(f), rows(f).map((row) => row.line)], [[id(1)], [line(1)]]);
  // 次の日の名寄せでも、行は同じ。
  const before = JSON.stringify(rows(f));
  nextDay(f); await f.store.sync();
  assert.deepEqual([listed(f), JSON.stringify(rows(f))], [[id(1)], before]);
});

void test('巡回の握手で新しく載る系列も、台帳に行ができてから載る。行ができなければ、握手の結果も書かれない', async (t) => {
  const net = network({ 'registry.modelcontextprotocol.io': async () => page([entry(1)]), 'agent-1.example.com': mcpServer({ tools: [tool('search', true)] }).fetch });
  const f = fixture(t, net.fetch, { births: true });
  f.sql.exec(DDL);
  await f.store.sync();
  f.hooks.fail = (query) => /INSERT INTO noah_agent_births/u.test(query);
  await assert.rejects(f.store.probeDue(f.time() + 25_000), /Synthetic/u);
  assert.deepEqual([listed(f), rows(f).length, f.check(1).level], [[], 0, 0]);
  f.hooks.fail = undefined;
  nextDay(f);
  assert.equal((await f.store.probeDue(f.time() + 25_000)).ok, 1);
  assert.deepEqual([listed(f), rows(f).map((row) => row.line)], [[id(1)], [line(1)]]);
});

void test('取り込みと、取り下げの戻しでも、載せる前に行ができる。行ができなければ、何も入らない', async (t) => {
  const source = fixture(t, async () => page([entry(1), entry(2)]));
  await source.store.sync(); markListed(source, 1);
  const file = await noahIntakeExport(source.db, source.time());
  const f = world(t);
  f.hooks.fail = (query) => /INSERT INTO noah_agent_births/u.test(query);
  await assert.rejects(noahIntakeImport(f.db, file, f.time(), { births: true }), /Synthetic/u);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_intake_families').get().n, 0);
  f.hooks.fail = undefined;
  await noahIntakeImport(f.db, file, f.time(), { births: true });
  assert.deepEqual([listed(f), rows(f).map((row) => row.line)], [[id(1)], [line(1)]]);

  const g = world(t, [entry(1)]);
  await g.store.sync(); markListed(g, 1);
  const revision = () => g.sql.prepare('SELECT revision FROM noah_intake_families WHERE id=?').get(id(1)).revision;
  await g.store.moderate('withdraw', id(1), revision());
  assert.equal(rows(g).length, 0);
  await g.store.moderate('restore', id(1), revision());
  assert.deepEqual([listed(g), rows(g).map((row) => row.line)], [[id(1)], [line(1)]]);
});

void test('切り替えが閉じている間は、台帳の表が無くても、今までどおり動く', async (t) => {
  assert.deepEqual([undefined, '', 'true', 'on'].map(noahAgentBirthsOpen), [false, false, false, true]);
  const f = fixture(t, async () => page([entry(1)]));
  await f.store.sync(); handshook(f, 1); nextDay(f);
  assert.equal((await f.store.sync()).error, undefined);
  const { items } = await f.store.list(null, new URLSearchParams());
  assert.deepEqual([items.length, 'birth' in items[0], 'topic' in items[0]], [1, false, false]);
  assert.ok(!f.queries.concat(f.batches.flat()).some((query) => query.includes('noah_agent_births')));
});

void test('写しは、時刻・id の順で、2 回回しても同じ。種（たね）は空で、姿は前と同じ。点検は、合わない所 0', async (t) => {
  const f = world(t, [entry(1), entry(2), entry(3)]);
  await f.store.sync();
  for (const i of [1, 2, 3]) markListed(f, i);
  f.sql.prepare('UPDATE noah_intake_candidates SET first_seen_at=? WHERE id=?').run(Date.UTC(2026, 11, 3), id(1));
  f.sql.prepare('UPDATE noah_intake_candidates SET first_seen_at=? WHERE id IN (?,?)').run(Date.UTC(2026, 10, 2), id(2), id(3));
  assert.deepEqual(await backfillNoahBirths(f.db, { now: f.time }), { listed: 3, added: 3, held: 0, changedLooks: 0 });
  assert.deepEqual(rows(f).map((row) => [row.line, row.born, row.seed]), [[line(2), '2026-12-01', ''], [line(3), '2026-12-01', ''], [line(1), '2026-12-03', '']]);
  const saved = JSON.stringify(rows(f));
  assert.deepEqual(await backfillNoahBirths(f.db, { now: f.time }), { listed: 3, added: 0, held: 3, changedLooks: 0 });
  assert.equal(JSON.stringify(rows(f)), saved);
  const check = await checkNoahGenomes(f.db);
  assert.deepEqual([check.rows, check.problems, check.tooLong], [3, 0, 0]);
  // 台帳の外から中身を変えられた時（trigger を外した時）は、点検が見つける。
  f.sql.exec("DROP TRIGGER noah_agent_births_no_update; UPDATE noah_agent_births SET topic='dev' WHERE seq=2");
  assert.ok((await checkNoahGenomes(f.db)).problems > 0);
});

void test('一覧・詳細・ホームのカードの分野は、台帳の分野。名前や説明が変わっても変わらない。読むだけでは、行はできない', async (t) => {
  const f = world(t, [entry(1), entry(2)]);
  await f.store.sync(); markListed(f, 1); markListed(f, 2);
  const row = await f.births.ensure(input(line(1), { topic: 'media' }));
  assert.notEqual(noahPinTopic('test.provider/agent-1', 'Public registry fixture'), 'media');
  const { items } = await createIntakeStore(f.deps).list(null, new URLSearchParams()), one = items.find((item) => item.id === id(1)), two = items.find((item) => item.id === id(2));
  assert.deepEqual([one.topic, one.birth, two.topic, two.birth], ['media', { born: row.born, seed: row.seed }, undefined, undefined]);
  const detail = await f.store.detail(id(1), null, false);
  assert.deepEqual([detail.topic, detail.birth], [one.topic, one.birth]);
  const reads = f.queries.filter((query) => /FROM noah_agent_births/u.test(query)).length;
  const pins = (await createNoahBoardsStore({ db: f.db, now: f.time, births: true }).pins([id(1), id(2)], null));
  assert.deepEqual(pins.map((pin) => pin.topic), ['media', noahPinTopic(two.name, two.summary)]);
  assert.equal(f.queries.filter((query) => /FROM noah_agent_births/u.test(query)).length, reads + 1, 'まとめて 1 回で読む');
  assert.equal(rows(f).length, 1);
});

// ここから: 写し（scripts/noah-agent-births-backfill.mjs）の前に、切り替えを開けた時。
const bodies = (f) => rows(f).map(({ line: name, born, topic, seed, maker, seq }) => ({ line: name, born, topic, seed, maker, seq }));
/** 台帳が空のまま、count 件の系列がもう載っている状態。見つけた日は、ばらばら（図鑑を開く前の日も入る）。 */
async function legacy(t, count, extra) {
  const entries = Array.from({ length: count }, (_, i) => entry(i + 1, { description: ['Write music and video', 'Fix code on GitHub', 'Send an invoice'][i % 3] }));
  const f = world(t, entries, extra);
  await f.store.sync();
  for (let i = 1; i <= count; i += 1) {
    markListed(f, i);
    f.sql.prepare('UPDATE noah_intake_candidates SET first_seen_at=? WHERE id=?').run(Date.UTC(2026, 10, 25 + (i % 12)), id(i));
  }
  f.sql.prepare('UPDATE noah_intake_sources SET last_full_at=NULL').run();
  while (f.time() < Date.UTC(2026, 11, 20)) nextDay(f);
  return { ...f, entries };
}

void test('写しの前に開けても、載っている 50 の系列は 1 つも消えず、行は写しの道具と同じ。図鑑を変えても姿は同じ', async (t) => {
  const f = await legacy(t, 50), g = await legacy(t, 50), before = listed(f);
  assert.equal(before.length, 50);
  // 途中のどの書き込みの前後でも、一覧から下がっていない。
  let least = 50;
  f.hooks.beforeBatch = () => { least = Math.min(least, listed(f).length); };
  assert.equal((await f.store.sync()).error, undefined);
  f.hooks.beforeBatch = undefined;
  assert.deepEqual([least, listed(f)], [50, before]);
  await backfillNoahBirths(g.db, { now: g.time });
  assert.equal(rows(f).length, 50);
  assert.ok(new Set(rows(f).map((row) => row.born)).size > 1 && rows(f).every((row) => row.seed === ''));
  assert.deepEqual(bodies(f), bodies(g));
  assert.deepEqual(noahBirthProblems(rows(f)), []);
  // 後から写しの道具を流しても、増えない。姿も前と同じ。
  assert.deepEqual(await backfillNoahBirths(f.db, { now: f.time }), { listed: 50, added: 0, held: 50, changedLooks: 0 });
  // 図鑑に後の日の種を足し、カードの分野が変わっても、台帳の行から出る姿は同じ。
  const later = [...NOAH_SPECIES_LIST, ...[...new Set(NOAH_SPECIES_LIST.map((item) => item.family))].map((family) => ({ ...NOAH_SPECIES_LIST.find((item) => item.family === family), id: `new-${family}`, since: '2027-01-01' }))];
  for (const row of rows(f)) {
    const name = row.line.slice(2), look = (topic, list) => noahInnate(noahAgentGenome(name, noahAgentBirth({ id: name, topic }, row)), list);
    assert.deepEqual(look('other', later), look(row.topic, NOAH_SPECIES_LIST));
  }
});

void test('写しの前に開けた後の名寄せでも、新しく載る系列は、書いてから載る（今日の日付と種（たね）がつく）', async (t) => {
  const f = await legacy(t, 3);
  handshook(f, 3);
  let early = false;
  f.hooks.beforeBatch = () => { early ||= listed(f).includes(id(3)) && !rows(f).some((row) => row.line === line(3)); };
  assert.equal((await f.store.sync()).error, undefined);
  assert.equal(early, false);
  const by = new Map(rows(f).map((row) => [row.line, row]));
  assert.deepEqual([listed(f), by.get(line(1)).seed, by.get(line(2)).seed], [[id(1), id(2), id(3)], '', '']);
  assert.match(by.get(line(3)).seed, /^[0-9a-f]{32}$/u);
  assert.equal(by.get(line(3)).born, new Date(f.time()).toISOString().slice(0, 10));
});

void test('前からいる系列を写せない時・時間が足りない時は、名寄せをせず、一覧はそのまま。次の合図が続きをやる', async (t) => {
  const f = await legacy(t, 50), before = listed(f);
  f.hooks.fail = (query) => /INSERT INTO noah_agent_births/u.test(query);
  assert.ok((await f.store.sync()).error);
  assert.deepEqual([listed(f), rows(f).length], [before, 0]);
  f.hooks.fail = undefined;
  assert.deepEqual(await f.births.copyListed({ more: () => false }), { added: 0, done: false });
  nextDay(f);
  assert.equal((await f.store.sync()).error, undefined);
  assert.deepEqual([listed(f), rows(f).length], [before, 50]);
});

void test('写しの前に、一覧から下がる・入れ直される・取り下げられる系列も、前からいる個体として書かれる', async (t) => {
  const old = (f, i) => { const row = rows(f).find((item) => item.line === line(i)); return [row?.seed, row?.born]; };
  const seen = (f, i) => f.sql.prepare('SELECT first_seen_at AS at FROM noah_intake_candidates WHERE id=?').get(id(i)).at;
  const born = (f, i) => { const day = new Date(seen(f, i)).toISOString().slice(0, 10); return day < '2026-12-01' ? '2026-12-01' : day; };
  // 台帳の接続先が変わった（巡回の頁の保存で下がる）。
  const f = await legacy(t, 8);
  f.entries[7] = entry(8, { remotes: [{ type: 'streamable-http', url: 'https://moved.example.com/mcp' }] });
  await f.store.sync();
  assert.deepEqual([listed(f).includes(id(8)), old(f, 8)], [false, ['', born(f, 8)]]);
  // 握手が、許可を求められた（巡回の握手で下がる）。
  const net = network({ 'registry.modelcontextprotocol.io': async () => page([entry(1)]), 'agent-1.example.com': async () => new Response('', { status: 401 }) });
  const p = fixture(t, net.fetch, { births: true });
  p.sql.exec(DDL);
  await p.store.sync(); markListed(p, 1);
  await p.store.probeDue(p.time() + 25_000);
  assert.deepEqual([listed(p), old(p, 1)], [[], ['', '2026-12-01']]);
  // 手元からの取り込みが、もう載っている系列に当たった。
  const file = await noahIntakeExport(f.db, f.time()), g = await legacy(t, 8);
  await noahIntakeImport(g.db, file, g.time(), { births: true });
  assert.deepEqual([rows(g).length > 0, rows(g).every((row) => row.seed === '')], [true, true]);
  // 取り下げて、戻した。
  const h = await legacy(t, 8), revision = () => h.sql.prepare('SELECT revision FROM noah_intake_families WHERE id=?').get(id(8)).revision;
  await h.store.moderate('withdraw', id(8), revision());
  await h.store.moderate('restore', id(8), revision());
  assert.deepEqual([listed(h).includes(id(8)), old(h, 8)], [true, ['', born(h, 8)]]);
});

void test('全件の巡回で見えなくなった系列も、取り下げる前に、前からいる個体として写す。写せなければ、取り下げない', async (t) => {
  const f = await legacy(t, 20), gone = f.entries.pop(), before = listed(f);
  f.hooks.fail = (query) => /INSERT INTO noah_agent_births/u.test(query);
  assert.ok((await f.store.sync()).error);
  assert.deepEqual([listed(f), rows(f).length, f.candidate(20).state], [before, 0, 'active']);
  f.hooks.fail = undefined;
  // 取り下げを書く時には、もう行がある。
  let early = false;
  f.hooks.beforeBatch = (statements) => { early ||= statements.some(({ query }) => /SET state='withdrawn'/u.test(query)) && !rows(f).some((row) => row.line === line(20)); };
  nextDay(f);
  assert.equal((await f.store.sync()).error, undefined);
  f.hooks.beforeBatch = undefined;
  const row = rows(f).find((item) => item.line === line(20)), saved = JSON.stringify(rows(f));
  assert.deepEqual([early, listed(f).includes(id(20)), f.candidate(20).state, row.seed, row.born, rows(f).length], [false, false, 'withdrawn', '', '2026-12-03', 20]);
  // 台帳に戻って、載り直しても、同じ行のまま。
  f.entries.push(gone); nextDay(f);
  await f.store.sync(); handshook(f, 20); nextDay(f);
  assert.equal((await f.store.sync()).error, undefined);
  assert.deepEqual([listed(f).includes(id(20)), JSON.stringify(rows(f))], [true, saved]);
});

// ここから: 利用者の操作から始まる道（つなぐ・頼む）。切り替えは、系列が載った後に開ける（open）。
const definition = tool('lookup', true, { inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string' } } } });
async function user(t) {
  const server = mcpServer({ tools: [definition] }), w = await connectWorld(t, { [hostOf(1)]: server }), a = w.as('owner-a');
  w.f.sql.exec(DDL);
  assert.equal((await a.connect(familyId(1), uuid(1))).body.state, 'connected');
  const toolSha256 = await noahToolSha256({ name: definition.name, description: definition.description, inputSchema: definition.inputSchema, readOnly: true });
  return { w, server, open: () => { w.f.deps.births = true; },
    connect: (n) => w.as(`owner-${n}`).connect(familyId(1), uuid(n)),
    ask: (n) => { w.f.advance(1000); return w.as('owner-a').ask({ id: uuid(n), connectionId: uuid(1), form: { tool: 'lookup', toolSha256, input: { query: 'q' } } }); },
    /** 系列と握手の表の、並びのくじ以外。 */
    state: () => { const { shuffle: _shuffle, ...family } = w.family(1); return { family, check: { ...w.check(1) } }; } };
}
const failBirths = (f) => { f.hooks.fail = (query) => /INSERT INTO noah_agent_births/u.test(query); };
const touchedBirths = (f) => f.queries.concat(f.batches.flat()).some((query) => query.includes('noah_agent_births'));

for (const status of [401, 402]) void test(`利用者の握手が ${status} を受けて下げる系列も、下げる前に、前からいる個体として写す`, async (t) => {
  const u = await user(t), closed = await user(t), stuck = await user(t);
  u.open(); stuck.open();
  for (const one of [u, closed, stuck]) { one.server.options.status = status; one.w.f.advance(3600_000); }
  let early = false;
  u.w.f.hooks.beforeBatch = () => { early ||= u.w.family(1).listed === 0 && rows(u.w.f).length === 0; };
  const reply = await u.connect(2);
  assert.equal(reply.body.state, 'failed');
  assert.deepEqual([early, u.w.family(1).listed, rows(u.w.f).map((row) => [row.line, row.born, row.seed])], [false, 0, [[line(1), '2026-12-01', '']]]);
  // 切り替えが閉じている時は、台帳に触らず、系列と握手の表に書く値は同じ。
  assert.equal((await closed.connect(2)).body.error, reply.body.error);
  assert.deepEqual([closed.state(), touchedBirths(closed.w.f)], [u.state(), false]);
  // 台帳に書けない時は、下げない。握手の表も前のまま。本人への答えは同じ。
  const before = stuck.state();
  failBirths(stuck.w.f);
  assert.equal((await stuck.connect(2)).body.error, reply.body.error);
  assert.deepEqual([stuck.state(), stuck.w.family(1).listed, rows(stuck.w.f).length], [before, 1, 0]);
  // 載り直しても、行は同じ（新しい種（たね）がつかない）。
  const saved = JSON.stringify(rows(u.w.f));
  u.server.options.status = undefined;
  u.w.f.advance(31 * 24 * 3600_000);
  assert.equal(await u.w.patrol(), 1);
  assert.deepEqual([u.w.family(1).listed, JSON.stringify(rows(u.w.f))], [1, saved]);
});

void test('一覧から外れていた系列が、頼んで動いて載る時も、台帳に行ができてから載る。行ができなければ、載らない', async (t) => {
  const u = await user(t), closed = await user(t), stuck = await user(t);
  for (const one of [u, closed, stuck]) {
    // 切り替えを開ける前に、応答が 2 回続けて無くて、一覧から外れていた。
    one.server.options.status = 503;
    for (let round = 0; round < 2; round += 1) { one.w.f.advance(31 * 24 * 3600_000); assert.equal(await one.w.patrol(), 1); }
    one.server.options.status = undefined;
    assert.equal(one.w.family(1).listed, 0);
  }
  u.open(); stuck.open();
  let early = false;
  u.w.f.hooks.beforeBatch = () => { early ||= u.w.family(1).listed === 1 && rows(u.w.f).length === 0; };
  await u.ask(10);
  assert.deepEqual([early, u.w.asked().at(-1).state, u.w.family(1).listed, rows(u.w.f).map((row) => row.line)], [false, 'succeeded', 1, [line(1)]]);
  assert.match(rows(u.w.f)[0].seed, /^[0-9a-f]{32}$/u);
  await closed.ask(10);
  assert.deepEqual([closed.state(), touchedBirths(closed.w.f)], [u.state(), false]);
  // 台帳に書けない時: 依頼は成功のまま、一覧には載らない。次の名寄せが、台帳に書いてから載せる。
  failBirths(stuck.w.f);
  await stuck.ask(10);
  assert.deepEqual([stuck.w.asked().at(-1).state, stuck.w.family(1).listed, stuck.w.check(1).level, rows(stuck.w.f).length], ['succeeded', 0, 2, 0]);
  stuck.w.f.hooks.fail = undefined;
  nextDay(stuck.w.f);
  assert.equal((await stuck.w.sync()).error, undefined);
  assert.deepEqual([stuck.w.family(1).listed, rows(stuck.w.f).length], [1, 1]);
});
