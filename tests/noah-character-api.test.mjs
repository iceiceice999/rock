import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createNoahCharacterApi, NOAH_COIN_NEURONS } from '../lib/noah-character-api.ts';
import { createNoahCharacterStore } from '../lib/noah-character-store.ts';
import { screen } from './fixtures/noah/screen.mjs';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';

const migration = readFileSync(new URL('../drizzle/0082_noah_characters.sql', import.meta.url), 'utf8');
// 券の配りの印（noah_egg_ticket_grants）は 0087、しまった時刻の列は 0103 が足す。
const later = ['0087_noah_forecast_prizes.sql', '0103_noah_character_stored.sql']
  .map((name) => readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8'));
const base = 'https://noah.test';
const REVIEWER = 'reviewer-1';
// 2026-11-24（月の満ち欠けの 1 回りの 1 日目）から 2026-12-24 までが 1 つの期間。AT は、その 5 日目。
const AT = Date.UTC(2026, 10, 28, 3);

function setup(t, options = {}) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(migration);
  const schema = () => sql.prepare('SELECT name,sql FROM sqlite_schema ORDER BY name').all();
  const first = schema();
  sql.exec(migration);
  assert.deepEqual(schema(), first, 'running the migration twice changes nothing');
  for (const statement of later) sql.exec(statement);
  sql.exec('CREATE TABLE noah_connections(id TEXT PRIMARY KEY, owner_id TEXT, family_key TEXT)');
  sql.exec('CREATE TABLE noah_asks(id TEXT PRIMARY KEY, owner_id TEXT, state TEXT)');
  const wrap = (query, args = []) => ({
    query, args,
    bind: (...values) => wrap(query, values),
    async first() { return sql.prepare(query).get(...args) ?? null; },
    async all() { return { results: sql.prepare(query).all(...args) }; },
    async run() { return { meta: { changes: Number(sql.prepare(query).run(...args).changes) } }; },
  });
  const db = {
    prepare: (query) => wrap(query),
    // D1 の batch は 1 つのまとまりで、ほかの batch と混ざらない。ここでも await を挟まずに流す。
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const results = [];
        for (const [index, statement] of statements.entries()) {
          if (options.failAt === index) throw Error('Synthetic batch failure');
          results.push({ meta: { changes: Number(sql.prepare(statement.query).run(...statement.args).changes) } });
        }
        sql.exec('COMMIT');
        return results;
      } catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
  const state = { at: AT, rand: 0.5, randCalls: 0, grants: [], esim: new Set(), esimTicket: options.esimTicket, open: options.open ?? true, granted: options.granted };
  let ids = 0;
  const api = createNoahCharacterApi({
    db, now: () => state.at, uuid: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
    rand: () => { state.randCalls++; return state.rand; },
    get open() { return state.open; },
    authenticate: async (request) => {
      const user = request.headers.get('x-test-user');
      if (!user) throw Error('UNAUTHORIZED');
      return user;
    },
    reviewers: [REVIEWER],
    hasEsim: async (owner) => { if (state.esimDown) throw Error('esim store is down'); return state.esim.has(owner); },
    get esimTicket() { return state.esimTicket; },
    ...(options.puzzleOrder ? { puzzleOrder: options.puzzleOrder } : {}),
    grantNeurons: async (owner, run, coins) => {
      state.grants.push({ owner, run, coins });
      return { granted: state.granted ?? coins * NOAH_COIN_NEURONS };
    },
  });
  async function call(who, method, body, query = '') {
    const headers = { origin: base, 'content-type': 'application/json' };
    if (who) headers['x-test-user'] = who;
    const response = await api(new Request(`${base}/api/noah/characters${query}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) }));
    return { status: response.status, body: await response.json() };
  }
  const grantTickets = (who, count) => sql.prepare('INSERT INTO noah_egg_tickets VALUES(?,?,?) ON CONFLICT(owner_id) DO UPDATE SET tickets=excluded.tickets').run(who, count, AT);
  return { sql, db, state, call, grantTickets };
}

void test('closed: GET says open false, POST is 404, nothing is touched', async (t) => {
  const f = setup(t, { open: false });
  assert.deepEqual(await f.call('u1', 'GET'), { status: 200, body: { open: false } });
  assert.equal((await f.call('u1', 'POST', { action: 'puzzle.draw' })).status, 404);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_puzzle_progress').get().n, 0);
  assert.equal(f.state.randCalls, 0);
});

void test('open: GET shows the characters, odds and today\'s puzzle', async (t) => {
  const f = setup(t);
  assert.equal((await f.call(null, 'GET')).status, 401);
  const { status, body } = await f.call('u1', 'GET');
  assert.equal(status, 200);
  assert.equal(body.open, true);
  assert.equal(body.characters.length, 20);
  assert.equal(body.tickets, 0);
  assert.equal(body.odds[0].characters.length, 16);
  assert.ok(Math.abs(body.odds[0].rarities.reduce((a, r) => a + r.rate, 0) - 1) < 1e-12);
  assert.equal(body.puzzle.canDrawToday, true);
  assert.equal(body.puzzle.dayIndex, 5);
  assert.equal(body.puzzle.endsAt, Date.UTC(2026, 11, 24));
  assert.ok(body.characters.filter((c) => c.track === 'puzzle').some((c) => c.id === body.puzzle.characterId));
});

void test('puzzle: one piece a day, 409 the second time, nine pieces make the character, a held piece pays neurons', async (t) => {
  const f = setup(t);
  const first = await f.call('u1', 'POST', { action: 'puzzle.draw' });
  assert.equal(first.status, 200);
  assert.equal(first.body.duplicate, false);
  assert.equal(first.body.pieces, 1 << first.body.piece);
  assert.equal((await f.call('u1', 'POST', { action: 'puzzle.draw' })).status, 409);
  assert.equal((await f.call('u1', 'GET')).body.puzzle.canDrawToday, false);
  assert.equal(f.state.randCalls, 2, 'the random number is made once per POST request');
  // 別の人は、同じ日に引ける。
  assert.equal((await f.call('u2', 'POST', { action: 'puzzle.draw' })).status, 200);
  // 毎日引く（rand は 0.5）。14 日目までは、かぶりも出る。15 日目からは出ない。
  let completed = false, duplicates = 0;
  for (let day = 14; day <= 30 && !completed; day++) {
    f.state.at = Date.UTC(2026, 10, 23 + day, 3); // 期間の day 日目
    const draw = await f.call('u1', 'POST', { action: 'puzzle.draw' });
    assert.equal(draw.status, 200, `day ${day}`);
    if (draw.body.duplicate) { duplicates++; assert.ok(day <= 14); assert.equal(draw.body.granted, NOAH_COIN_NEURONS); assert.equal(draw.body.capped, false); }
    completed = draw.body.completed;
  }
  assert.ok(completed);
  const mine = (await f.call('u1', 'GET')).body;
  const puzzle = mine.characters.find((c) => c.id === mine.puzzle.characterId);
  assert.equal(puzzle.owned, true);
  assert.equal(f.sql.prepare("SELECT source FROM noah_character_items WHERE owner_id='u1'").get().source, 'puzzle');
  assert.equal(f.state.grants.length, duplicates);
  assert.ok(f.state.grants.every((g) => g.coins === 1 && g.run.startsWith('puzzle:')));
  f.state.at = Date.UTC(2026, 11, 23, 20); // 期間の 30 日目
  assert.equal((await f.call('u1', 'POST', { action: 'puzzle.draw' })).status, 409, 'a character already held cannot be drawn again');
  // 期間が変わると、新しいパズル。
  f.state.at = Date.UTC(2026, 11, 24, 1); // 次の期間の 1 日目
  const next = (await f.call('u1', 'GET')).body.puzzle;
  assert.notEqual(next.characterId, mine.puzzle.characterId);
  assert.equal(next.pieces, 0);
  assert.equal(next.canDrawToday, true);
});

void test('puzzle: a capped neuron grant is reported', async (t) => {
  const f = setup(t, { granted: 0 });
  f.state.rand = 0;
  await f.call('u1', 'POST', { action: 'puzzle.draw' });
  f.state.at += 86_400_000;
  const second = await f.call('u1', 'POST', { action: 'puzzle.draw' });
  assert.equal(second.body.duplicate, true);
  assert.deepEqual([second.body.granted, second.body.capped], [0, true]);
});

void test('egg: zero tickets is 409 and writes nothing', async (t) => {
  const f = setup(t);
  assert.equal((await f.call('u1', 'POST', { action: 'egg.draw' })).status, 409);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_egg_draws').get().n, 0);
});

void test('egg: a ticket hatches one egg, records it, keeps it, and a duplicate pays 20 coins of neurons', async (t) => {
  const f = setup(t);
  f.grantTickets('u1', 2);
  f.state.rand = 0.05; // ★2 の 1 体目
  const first = await f.call('u1', 'POST', { action: 'egg.draw' });
  assert.equal(first.status, 200);
  assert.equal(first.body.characterId, 'byakko-02-woodblock');
  assert.equal(first.body.duplicate, false);
  assert.equal(first.body.tickets, 1);
  assert.equal(first.body.nextMisses, 1);
  assert.equal(f.state.grants.length, 0);
  const second = await f.call('u1', 'POST', { action: 'egg.draw' });
  assert.equal(second.body.duplicate, true);
  assert.equal(second.body.granted, 20 * NOAH_COIN_NEURONS);
  assert.equal(second.body.granted, 480);
  assert.deepEqual(f.state.grants.map((g) => g.coins), [20]);
  assert.equal((await f.call('u1', 'POST', { action: 'egg.draw' })).status, 409);
  const draws = f.sql.prepare('SELECT paid_with,price_minor,duplicate,misses_before FROM noah_egg_draws ORDER BY created_at, misses_before').all();
  assert.equal(draws.length, 2);
  assert.ok(draws.every((d) => d.paid_with === 'ticket' && d.price_minor === 0));
  assert.equal(f.sql.prepare("SELECT tickets FROM noah_egg_tickets WHERE owner_id='u1'").get().tickets, 0);
  assert.equal(f.sql.prepare("SELECT misses FROM noah_egg_pity WHERE owner_id='u1'").get().misses, 2);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_character_items WHERE owner_id='u1'").get().n, 1);
});

void test('egg: the 30th draw without a star 3 is a star 3, and the count goes back to 0', async (t) => {
  const f = setup(t);
  f.grantTickets('u1', 100);
  f.state.rand = 0.99;
  let at = 0;
  for (let i = 1; i <= 30; i++) {
    const draw = await f.call('u1', 'POST', { action: 'egg.draw' });
    at = i;
    if (draw.body.rarity === 3) break;
  }
  assert.equal(at, 30);
  assert.equal(f.sql.prepare("SELECT misses FROM noah_egg_pity WHERE owner_id='u1'").get().misses, 0);
});

void test('egg: the egg never gives a puzzle character, whatever the number', async (t) => {
  const f = setup(t);
  f.grantTickets('u1', 400);
  const puzzleIds = new Set((await f.call('u1', 'GET')).body.characters.filter((c) => c.track === 'puzzle').map((c) => c.id));
  for (let i = 0; i < 400; i++) {
    f.state.rand = i / 400;
    const draw = await f.call('u1', 'POST', { action: 'egg.draw' });
    assert.equal(draw.status, 200);
    assert.ok(!puzzleIds.has(draw.body.characterId));
  }
  const held = f.sql.prepare("SELECT character_id FROM noah_character_items WHERE owner_id='u1'").all();
  assert.ok(held.every((row) => !puzzleIds.has(row.character_id)));
});

void test('egg: a batch that stops halfway leaves the ticket and the history unchanged', async (t) => {
  const f = setup(t, { failAt: 2 });
  f.grantTickets('u1', 1);
  const draw = await f.call('u1', 'POST', { action: 'egg.draw' });
  assert.equal(draw.status, 503);
  assert.equal(f.sql.prepare("SELECT tickets FROM noah_egg_tickets WHERE owner_id='u1'").get().tickets, 1);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_egg_draws').get().n, 0);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_character_items').get().n, 0);
  assert.equal(f.state.grants.length, 0);
});

void test('egg: the draw history cannot be changed or deleted', async (t) => {
  const f = setup(t);
  f.grantTickets('u1', 1);
  await f.call('u1', 'POST', { action: 'egg.draw' });
  assert.throws(() => f.sql.exec("UPDATE noah_egg_draws SET rarity=3"), /immutable egg draw/);
  assert.throws(() => f.sql.exec('DELETE FROM noah_egg_draws'), /immutable egg draw/);
  assert.throws(() => f.sql.exec("INSERT INTO noah_egg_draws VALUES('x','u','b','c',1,0,'cash',0,0,1)"), /CHECK/);
  assert.throws(() => f.sql.exec("INSERT INTO noah_egg_tickets VALUES('neg',-1,1)"), /CHECK/);
});

void test('wear: only held characters, and an Agent slot only for an Agent the person connected', async (t) => {
  const f = setup(t);
  f.grantTickets('u1', 1); f.state.rand = 0.05;
  assert.equal((await f.call('u1', 'POST', { action: 'wear', slot: 'companion', characterId: 'byakko-02-woodblock' })).status, 403);
  await f.call('u1', 'POST', { action: 'egg.draw' });
  const worn = await f.call('u1', 'POST', { action: 'wear', slot: 'companion', characterId: 'byakko-02-woodblock' });
  assert.deepEqual([worn.status, worn.body.worn], [200, { companion: 'byakko-02-woodblock' }]);
  assert.equal((await f.call('u1', 'POST', { action: 'wear', slot: 'agent:fam.1', characterId: 'byakko-02-woodblock' })).status, 403);
  f.sql.exec("INSERT INTO noah_connections VALUES ('c1','u1','fam.1'), ('c2','u2','fam.2')");
  assert.equal((await f.call('u1', 'POST', { action: 'wear', slot: 'agent:fam.1', characterId: 'byakko-02-woodblock' })).status, 200);
  assert.equal((await f.call('u1', 'POST', { action: 'wear', slot: 'agent:fam.2', characterId: 'byakko-02-woodblock' })).status, 403);
  assert.equal((await f.call('u1', 'POST', { action: 'wear', slot: 'bad slot', characterId: 'byakko-02-woodblock' })).status, 400);
  assert.equal((await f.call('u2', 'POST', { action: 'wear', slot: 'companion', characterId: 'byakko-02-woodblock' })).status, 403, 'another person does not hold it');
  const cleared = await f.call('u1', 'POST', { action: 'wear.clear', slot: 'companion' });
  assert.deepEqual(cleared.body.worn, { 'agent:fam.1': 'byakko-02-woodblock' });
});

void test('tickets: only a reviewer can give them, and a person cannot raise their own', async (t) => {
  const f = setup(t);
  const ask = (who, body) => f.call(who, 'POST', { action: 'tickets.grant', ownerId: 'u1', count: 3, reason: 'test', ...body });
  assert.equal((await ask('u1')).status, 403);
  assert.equal((await ask('u2')).status, 403);
  assert.equal((await ask(REVIEWER, { count: 0 })).status, 400);
  assert.equal((await ask(REVIEWER, { count: 1001 })).status, 400);
  assert.equal((await ask(REVIEWER, { reason: '' })).status, 400);
  assert.deepEqual((await ask(REVIEWER)).body, { tickets: 3 });
  assert.deepEqual((await ask(REVIEWER)).body, { tickets: 6 });
  assert.equal((await f.call('u1', 'GET')).body.tickets, 6);
});

void test('other origins and bad bodies are refused', async (t) => {
  const f = setup(t);
  const response = await createNoahCharacterApi({
    db: {}, now: () => AT, rand: () => 0, open: true, reviewers: [], grantNeurons: async () => ({ granted: 0 }), authenticate: async () => 'u1',
  })(new Request(`${base}/api/noah/characters`, { method: 'POST', headers: { origin: 'https://evil.test', 'content-type': 'application/json' }, body: '{}' }));
  assert.equal(response.status, 403);
  assert.equal((await f.call('u1', 'POST', { action: 'nope' })).status, 400);
});

void test('closed: the API works without a database handle at all', async () => {
  const api = createNoahCharacterApi({
    db: null, now: () => AT, rand: () => { throw Error('no random number when closed'); }, open: false, reviewers: [],
    grantNeurons: async () => { throw Error('no grant when closed'); },
    authenticate: async () => { throw Error('no sign-in check when closed'); },
  });
  const get = await api(new Request(`${base}/api/noah/characters`));
  assert.deepEqual([get.status, await get.json()], [200, { open: false }]);
  const post = await api(new Request(`${base}/api/noah/characters`, { method: 'POST', headers: { origin: base, 'content-type': 'application/json' }, body: '{"action":"egg.draw"}' }));
  assert.equal(post.status, 404);
});

void test('wear: real Agent family keys (with / and @) can be worn, odd slots cannot', async (t) => {
  const f = setup(t);
  f.grantTickets('u1', 1); f.state.rand = 0.05;
  await f.call('u1', 'POST', { action: 'egg.draw' });
  const keys = ['mcp-registry:ac.mizan/registry', 'bulk:io.github.foo@registry.example', 'repo:github.com/a/b'];
  for (const [index, key] of keys.entries()) f.sql.prepare('INSERT INTO noah_connections VALUES (?,?,?)').run(`c${index}`, 'u1', key);
  for (const key of keys) {
    assert.equal((await f.call('u1', 'POST', { action: 'wear', slot: `agent:${key}`, characterId: 'byakko-02-woodblock' })).status, 200, key);
  }
  for (const slot of ['agent:', 'agent:ab', 'agent:a b c', 'agent:a\nb', `agent:${'x'.repeat(401)}`, 'Companion', 'agent:ａｂｃ']) {
    assert.equal((await f.call('u1', 'POST', { action: 'wear', slot, characterId: 'byakko-02-woodblock' })).status, 400, slot);
  }
});

void test('egg: a stale "held or not" read cannot write a wrong duplicate mark', async (t) => {
  const f = setup(t);
  f.grantTickets('u1', 2);
  const store = createNoahCharacterStore(f.db);
  const hatch = (id, duplicate) => store.hatchEgg({
    id, owner: 'u1', banner: 'byakko-first', characterId: 'byakko-10-synth-record', rarity: 3, duplicate, missesBefore: 0, nextMisses: 0, now: AT,
  });
  assert.equal(await hatch('a', false), true);
  // 同時に来たもう 1 つは、まだ持っていないと読んだ。今は持っているので、書かない（券も減らない）。
  assert.equal(await hatch('b', false), false);
  assert.equal(f.sql.prepare("SELECT tickets FROM noah_egg_tickets WHERE owner_id='u1'").get().tickets, 1);
  assert.equal(await hatch('c', true), true);
  assert.deepEqual(f.sql.prepare('SELECT id,duplicate FROM noah_egg_draws ORDER BY id').all().map((row) => [row.id, row.duplicate]), [['a', 0], ['c', 1]]);
  assert.equal(f.sql.prepare("SELECT tickets FROM noah_egg_tickets WHERE owner_id='u1'").get().tickets, 0);
});

void test('egg: two hatches at once with one ticket give one character and never a negative count', async (t) => {
  const f = setup(t);
  f.grantTickets('u1', 1);
  f.state.rand = 0.5;
  const [a, b] = await Promise.all([f.call('u1', 'POST', { action: 'egg.draw' }), f.call('u1', 'POST', { action: 'egg.draw' })]);
  assert.deepEqual([a.status, b.status].sort((x, y) => x - y), [200, 409]);
  assert.equal(f.sql.prepare("SELECT tickets FROM noah_egg_tickets WHERE owner_id='u1'").get().tickets, 0);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_egg_draws').get().n, 1);
});

void test('puzzle: two draws at once on the same day write one piece', async (t) => {
  const f = setup(t);
  const [a, b] = await Promise.all([f.call('u1', 'POST', { action: 'puzzle.draw' }), f.call('u1', 'POST', { action: 'puzzle.draw' })]);
  assert.deepEqual([a.status, b.status].sort((x, y) => x - y), [200, 409]);
  const row = f.sql.prepare("SELECT pieces,duplicates FROM noah_puzzle_progress WHERE owner_id='u1'").get();
  assert.equal(row.duplicates, 0);
  assert.equal(row.pieces.toString(2).replaceAll('0', '').length, 1);
});

void test('acceptance: opening Home adds today\'s piece without a press, once, on two devices at once; nine pieces can be worn', async (t) => {
  const f = setup(t);
  // 本物の部品と、本物の入口をつなぐ。端末ごとに 1 つの画面。
  const device = () => screen({
    now: f.state.at, document: { hidden: false, visibilityState: 'visible' },
    fetch: async ({ method, body }) => f.call('u1', method, method === 'POST' ? body : null, method === 'GET' ? '?view=worn' : ''),
  });
  const open = async (ui) => { const page = ui.mount('components/noah-daily-piece.tsx', {}); await page.flush(); return page; };
  const count = () => f.sql.prepare("SELECT pieces,duplicates FROM noah_puzzle_progress WHERE owner_id='u1'").all()
    .reduce((sum, row) => sum + row.duplicates + row.pieces.toString(2).replaceAll('0', '').length, 0);
  const devices = [device(), device()];
  const pages = await Promise.all(devices.map(open));
  assert.equal(count(), 1);
  assert.equal(pages.filter((page) => /ピース\d/u.test(page.text())).length, 1, 'one device shows the notice, the other stays quiet');
  await open(devices[0]); await open(device());
  assert.equal(count(), 1, 'the second time on the same day adds nothing');
  // 券もお金も使わずに、毎日開くだけで 9 枚そろい、着せられる。
  let id = null;
  for (let day = 14; day <= 22 && !id; day++) {
    f.state.at = Date.UTC(2026, 10, 23 + day, 3);
    await open(device());
    const { puzzle } = (await f.call('u1', 'GET')).body;
    if (puzzle.completed) id = puzzle.characterId;
  }
  assert.ok(id);
  assert.deepEqual([ticketsOf(f, 'u1'), f.sql.prepare('SELECT COUNT(*) AS n FROM noah_egg_draws').get().n], [0, 0]);
  const worn = await f.call('u1', 'POST', { action: 'wear', slot: 'companion', characterId: id });
  assert.deepEqual([worn.status, worn.body.worn], [200, { companion: id }]);
});

void test('puzzle: a request from yesterday that arrives late cannot open a second piece today', async (t) => {
  const f = setup(t);
  const store = createNoahCharacterStore(f.db);
  const save = (day, duplicate) => store.savePuzzlePiece({ owner: 'u1', period: 1, characterId: 'byakko-01-pixel', before: 1, pieces: 1, duplicate, day, completed: false, now: AT });
  assert.equal(await save('2026-11-27', false), true);
  assert.equal(await save('2026-11-29', true), true); // かぶりなので、ピースの数は変わらない。
  assert.equal(await save('2026-11-28', true), false, 'the late one is not written');
  assert.equal(await save('2026-11-29', true), false, 'today is still used up');
  assert.deepEqual({ ...f.sql.prepare('SELECT pieces,duplicates,last_day FROM noah_puzzle_progress').get() }, { pieces: 1, duplicates: 1, last_day: '2026-11-29' });
});

void test('puzzle: tickets and hatched eggs never add a piece or another draw', async (t) => {
  const f = setup(t);
  f.grantTickets('u1', 5);
  const pieces = async () => (await f.call('u1', 'GET')).body.puzzle.pieces;
  assert.equal((await f.call('u1', 'POST', { action: 'egg.draw' })).status, 200);
  assert.equal(await pieces(), 0);
  assert.equal((await f.call('u1', 'POST', { action: 'puzzle.draw' })).status, 200);
  const after = await pieces();
  for (let i = 0; i < 4; i++) assert.equal((await f.call('u1', 'POST', { action: 'egg.draw' })).status, 200);
  assert.equal((await f.call('u1', 'POST', { action: 'puzzle.draw' })).status, 409);
  assert.equal(await pieces(), after);
});

void test('puzzle: an egg character listed in the puzzle order by mistake is skipped', async (t) => {
  const f = setup(t, { puzzleOrder: ['byakko-02-woodblock', 'byakko-01-pixel', 'byakko-10-synth-record'] });
  for (const month of [0, 1, 2, 3]) {
    f.state.at = Date.UTC(2027, month, 2);
    assert.equal((await f.call('u1', 'GET')).body.puzzle.characterId, 'byakko-01-pixel');
  }
});

const ticketsOf = (f, who) => f.sql.prepare('SELECT tickets FROM noah_egg_tickets WHERE owner_id=?').get(who)?.tickets ?? 0;
const grantRows = (f, who) => f.sql.prepare('SELECT ref,tickets FROM noah_egg_ticket_grants WHERE owner_id=? ORDER BY ref').all(who).map((row) => [row.ref, row.tickets]);
const WOODBLOCK = 'byakko-02-woodblock';

void test('tickets: the same grant number adds its tickets once, one after another or at once', async (t) => {
  const f = setup(t);
  const give = (body = {}) => f.call(REVIEWER, 'POST', { action: 'tickets.grant', ownerId: 'u1', count: 3, reason: 'test', ref: 'campaign:2026-12', ...body });
  assert.deepEqual((await give()).body, { granted: 3, tickets: 3 });
  assert.deepEqual((await give()).body, { granted: 0, tickets: 3 });
  assert.deepEqual((await give({ count: 9 })).body, { granted: 0, tickets: 3 }, 'the same number with another count adds nothing');
  // 同時に 2 回（別の番号）。
  const both = await Promise.all([give({ ref: 'campaign:2027-01' }), give({ ref: 'campaign:2027-01' })]);
  assert.deepEqual(both.map((r) => r.status), [200, 200]);
  assert.deepEqual(both.map((r) => r.body.granted).sort((a, b) => a - b), [0, 3]);
  assert.equal(ticketsOf(f, 'u1'), 6);
  // 番号は、人ごと。別の人には、同じ番号で 1 回配れる。
  assert.deepEqual((await give({ ownerId: 'u2' })).body, { granted: 3, tickets: 3 });
  assert.deepEqual(grantRows(f, 'u1'), [['campaign:2026-12', 3], ['campaign:2027-01', 3]]);
});

void test('tickets: a grant that stops halfway leaves no mark, so the same number can be sent again', async (t) => {
  const f = setup(t, { failAt: 1 });
  const grants = [{ ref: 'campaign:a', count: 2 }];
  await assert.rejects(createNoahCharacterStore(f.db).grantEggTicketsOnce('u1', grants, AT, () => 'n1'), /Synthetic/);
  assert.deepEqual([grantRows(f, 'u1'), ticketsOf(f, 'u1')], [[], 0]);
});

void test('tickets: a numbered grant is for reviewers only and refuses bad or reserved numbers', async (t) => {
  const f = setup(t);
  const give = (who, body) => f.call(who, 'POST', { action: 'tickets.grant', ownerId: 'u1', count: 1, reason: 'test', ref: 'campaign:a', ...body });
  assert.equal((await give('u1')).status, 403);
  assert.equal((await give(null)).status, 401);
  for (const ref of ['', 'a', 'A:upper', 'has space', 5, null, 'x'.repeat(121), 'gift:first-open', 'forecast-prize:2026-12']) {
    assert.equal((await give(REVIEWER, { ref })).status, 400, String(ref));
  }
  for (const body of [{ count: 0 }, { count: 1001 }, { count: 1.5 }, { count: '1' }, { reason: '' }, { ownerId: '' }]) {
    assert.equal((await give(REVIEWER, body)).status, 400, JSON.stringify(body));
  }
  assert.deepEqual([grantRows(f, 'u1'), ticketsOf(f, 'u1')], [[], 0]);
});

void test('tickets.claim: one ticket for each reason, once, however often it is sent', async (t) => {
  const f = setup(t);
  const claim = async (who = 'u1', extra = {}) => (await f.call(who, 'POST', { action: 'tickets.claim', ...extra })).body;
  assert.equal((await f.call(null, 'POST', { action: 'tickets.claim' })).status, 401);
  assert.equal((await f.call('u1', 'GET')).body.gifts, 1);
  // 同時に 2 回。枚数・相手・番号は、本人が送っても効かない。
  const both = await Promise.all([claim('u1', { count: 500, ref: 'mine', ownerId: 'u2' }), claim()]);
  assert.deepEqual(both.map((r) => r.granted).sort((a, b) => a - b), [0, 1]);
  assert.deepEqual([ticketsOf(f, 'u1'), ticketsOf(f, 'u2')], [1, 0]);
  assert.equal((await f.call('u1', 'GET')).body.gifts, 0);
  // 成果を受け取るまで、成果の券は届かない。
  f.sql.exec("INSERT INTO noah_asks VALUES('a1','u1','failed'),('a2','u1','running'),('a3','u2','succeeded')");
  assert.deepEqual(await claim(), { granted: 0, tickets: 1 });
  f.sql.exec("INSERT INTO noah_asks VALUES('a4','u1','succeeded'),('a5','u1','succeeded')");
  assert.equal((await f.call('u1', 'GET')).body.gifts, 1);
  assert.deepEqual(await claim(), { granted: 1, tickets: 2 });
  for (let i = 0; i < 3; i++) assert.deepEqual(await claim(), { granted: 0, tickets: 2 });
  assert.deepEqual(grantRows(f, 'u1'), [['gift:first-open', 1], ['gift:first-result', 1]]);
  // 理由が 2 つそろっている人は、1 回で両方届く。
  assert.deepEqual(await claim('u2'), { granted: 2, tickets: 2 });
});

void test('tickets.claim: starting an eSIM gives no ticket and leaves no mark unless its own switch is on', async (t) => {
  for (const options of [{}, { esimTicket: false }, { esimTicket: 'on' }]) {
    const f = setup(t, options);
    f.state.esim.add('u1');
    f.sql.exec("INSERT INTO noah_asks VALUES('a1','u1','succeeded')");
    assert.equal((await f.call('u1', 'GET')).body.gifts, 2);
    for (const granted of [2, 0]) assert.deepEqual((await f.call('u1', 'POST', { action: 'tickets.claim' })).body, { granted, tickets: 2 });
    assert.equal((await f.call('u1', 'GET')).body.gifts, 0);
    assert.deepEqual(grantRows(f, 'u1'), [['gift:first-open', 1], ['gift:first-result', 1]]);
  }
});

void test('tickets.claim: once the eSIM switch is on, the ticket comes once, also to a person who started before', async (t) => {
  const f = setup(t);
  const claim = async (call) => (await call('u1', 'POST', { action: 'tickets.claim' })).body;
  f.state.esim.add('u1');
  assert.deepEqual(await claim(f.call), { granted: 1, tickets: 1 });
  f.state.esimTicket = true;
  // eSIM を読めない時は、届いていないままにする。読めたら届く。
  f.state.esimDown = true;
  assert.deepEqual(await claim(f.call), { granted: 0, tickets: 1 });
  f.state.esimDown = false;
  assert.equal((await f.call('u1', 'GET')).body.gifts, 1);
  const both = await Promise.all([claim(f.call), claim(f.call)]);
  assert.deepEqual(both.map((r) => r.granted).sort((a, b) => a - b), [0, 1]);
  assert.deepEqual(await claim(f.call), { granted: 0, tickets: 2 });
  assert.deepEqual(grantRows(f, 'u1'), [['gift:esim-start', 1], ['gift:first-open', 1]]);
  // eSIM を始めていない人には、開けていても届かない。
  assert.deepEqual((await f.call('u2', 'POST', { action: 'tickets.claim' })).body, { granted: 1, tickets: 1 });
});

void test('the eSIM ticket switch is closed unless NOAH_CHARACTER_ESIM_TICKET is exactly on', () => {
  for (const [value, expected] of [[undefined, false], ['', false], ['off', false], ['true', false], ['ON', false], ['on', true]]) {
    const env = { NOAH_CHARACTERS: 'on', ...(value === undefined ? {} : { NOAH_CHARACTER_ESIM_TICKET: value }) };
    const server = loadRouteFixture(new URL('../lib/noah-character-server.ts', import.meta.url), new Map([
      ['cloudflare:workers', { env }], ['./esim-cloud-access', {}], ['./fund-store', { database: () => ({}) }],
      ['./noah-cloud-api', {}], ['./noah-cloud-contract', {}], ['./noah-reviewer', { noahReviewerAccess: () => ({}) }],
    ]));
    assert.equal(server.noahCharacterDependencies().esimTicket, expected, String(value));
  }
});

void test('store and restore: a stored character leaves the shelf and what it was worn on, and comes back the same', async (t) => {
  const f = setup(t);
  f.grantTickets('u1', 2); f.state.rand = 0.05;
  await f.call('u1', 'POST', { action: 'egg.draw' });
  f.sql.exec("INSERT INTO noah_connections VALUES ('c1','u1','fam.1')");
  for (const slot of ['companion', 'agent:fam.1']) assert.equal((await f.call('u1', 'POST', { action: 'wear', slot, characterId: WOODBLOCK })).status, 200);
  const row = () => f.sql.prepare("SELECT source,obtained_at,stored_at FROM noah_character_items WHERE owner_id='u1'").get();
  const shelf = async () => { const c = (await f.call('u1', 'GET')).body.characters.find((x) => x.id === WOODBLOCK); return [c.owned, c.stored]; };
  const obtained = row();
  assert.deepEqual(await shelf(), [true, false]);
  f.state.at += 1000;
  const put = await f.call('u1', 'POST', { action: 'store', characterId: WOODBLOCK });
  assert.deepEqual([put.status, put.body], [200, { stored: [WOODBLOCK], worn: {} }]);
  assert.deepEqual(await shelf(), [true, true]);
  // しまった物は着られない。もう一度しまっても、時刻は変わらない。
  const wear = await f.call('u1', 'POST', { action: 'wear', slot: 'companion', characterId: WOODBLOCK });
  assert.deepEqual([wear.status, wear.body], [409, { error: 'stored' }]);
  f.state.at += 1000;
  assert.equal((await f.call('u1', 'POST', { action: 'store', characterId: WOODBLOCK })).status, 200);
  assert.equal(row().stored_at, AT + 1000);
  // しまった物を引くと、かぶり。しまったまま。
  const again = await f.call('u1', 'POST', { action: 'egg.draw' });
  assert.deepEqual([again.body.characterId, again.body.duplicate, again.body.granted], [WOODBLOCK, true, 20 * NOAH_COIN_NEURONS]);
  assert.deepEqual(await shelf(), [true, true]);
  const back = await f.call('u1', 'POST', { action: 'restore', characterId: WOODBLOCK });
  assert.deepEqual([back.status, back.body], [200, { stored: [], worn: {} }]);
  assert.deepEqual(await shelf(), [true, false]);
  assert.deepEqual({ ...row() }, { ...obtained }, 'the same row comes back');
  assert.equal((await f.call('u1', 'POST', { action: 'wear', slot: 'companion', characterId: WOODBLOCK })).status, 200);
});

void test('store and restore: only what the person holds, and bad input is refused', async (t) => {
  const f = setup(t);
  f.grantTickets('u1', 1); f.state.rand = 0.05;
  await f.call('u1', 'POST', { action: 'egg.draw' });
  for (const action of ['store', 'restore']) {
    assert.equal((await f.call(null, 'POST', { action, characterId: WOODBLOCK })).status, 401);
    assert.equal((await f.call('u2', 'POST', { action, characterId: WOODBLOCK })).status, 403);
    for (const characterId of [undefined, 7, '', 'Bad Id', "x' OR 1=1"]) {
      assert.equal((await f.call('u1', 'POST', { action, characterId })).status, 400, String(characterId));
    }
  }
  assert.equal(f.sql.prepare('SELECT stored_at FROM noah_character_items').get().stored_at, null);
});

void test('store: wearing and storing at once never leaves a stored character worn', async (t) => {
  const f = setup(t);
  f.grantTickets('u1', 1); f.state.rand = 0.05;
  await f.call('u1', 'POST', { action: 'egg.draw' });
  for (const order of [['store', 'wear'], ['wear', 'store']]) {
    await f.call('u1', 'POST', { action: 'restore', characterId: WOODBLOCK });
    await Promise.all(order.map((action) => f.call('u1', 'POST', { action, slot: 'companion', characterId: WOODBLOCK })));
    const after = (await f.call('u1', 'GET')).body;
    assert.deepEqual(after.worn, {}, order.join());
    assert.equal(after.characters.find((c) => c.id === WOODBLOCK).stored, true);
  }
});

void test('egg: two hatches at once with three tickets take one ticket for each written draw', async (t) => {
  const f = setup(t);
  f.grantTickets('u1', 3);
  const answers = await Promise.all([f.call('u1', 'POST', { action: 'egg.draw' }), f.call('u1', 'POST', { action: 'egg.draw' })]);
  const written = answers.filter((r) => r.status === 200).length;
  assert.ok(written >= 1);
  assert.ok(answers.every((r) => r.status === 200 || (r.status === 409 && r.body.error === 'retry')));
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_egg_draws').get().n, written);
  assert.equal(ticketsOf(f, 'u1'), 3 - written);
});

void test('lastDraw: the newest egg can be read again after the answer was lost, and only by its owner', async (t) => {
  const f = setup(t);
  assert.equal((await f.call('u1', 'GET')).body.lastDraw, null);
  f.grantTickets('u1', 3);
  // 時刻が同じでも、最後に書いた物が出る（3 回目は ★3 で、天井の数が 0 に戻る）。
  for (const rand of [0.05, 0.05, 0]) {
    f.state.rand = rand;
    const draw = (await f.call('u1', 'POST', { action: 'egg.draw' })).body;
    assert.deepEqual((await f.call('u1', 'GET')).body.lastDraw, { characterId: draw.characterId, duplicate: draw.duplicate, at: AT });
  }
  assert.equal((await f.call('u2', 'GET')).body.lastDraw, null);
});

void test('view=worn: only the person\'s own looks, and whether today\'s piece is left', async (t) => {
  const f = setup(t);
  const look = async (who) => (await f.call(who, 'GET', null, '?view=worn')).body;
  assert.equal((await f.call(null, 'GET', null, '?view=worn')).status, 401);
  assert.deepEqual(await look('u1'), { open: true, worn: {}, canDrawToday: true });
  f.grantTickets('u1', 1); f.state.rand = 0.05;
  await f.call('u1', 'POST', { action: 'egg.draw' });
  await f.call('u1', 'POST', { action: 'wear', slot: 'companion', characterId: WOODBLOCK });
  const mine = await look('u1');
  assert.deepEqual(Object.keys(mine.worn), ['companion']);
  assert.deepEqual(Object.keys(mine.worn.companion).sort(), ['holder', 'id', 'image', 'name']);
  assert.equal(mine.worn.companion.id, WOODBLOCK);
  assert.deepEqual((await look('u2')).worn, {});
  // 読むだけでは引かない。引いたら false。日（UTC）が変わると、また true。
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_puzzle_progress').get().n, 0);
  await f.call('u1', 'POST', { action: 'puzzle.draw' });
  assert.equal((await look('u1')).canDrawToday, false);
  assert.equal((await look('u2')).canDrawToday, true);
  f.state.at = Date.UTC(2026, 10, 28, 23, 59, 59);
  assert.equal((await look('u1')).canDrawToday, false);
  f.state.at = Date.UTC(2026, 10, 29);
  assert.equal((await look('u1')).canDrawToday, true);
  // その期間のキャラクターを、もう持っている時は false（しまっていても）。
  const id = (await f.call('u1', 'GET')).body.puzzle.characterId;
  f.sql.prepare("INSERT INTO noah_character_items(owner_id,character_id,source,obtained_at,stored_at) VALUES('u1',?,'puzzle',1,2)").run(id);
  assert.equal((await look('u1')).canDrawToday, false);
  assert.equal((await f.call('u1', 'GET')).body.puzzle.canDrawToday, false);
});

void test('agents: the family name is shown, other people\'s connections stay out, and the key is enough without the intake tables', async (t) => {
  const f = setup(t);
  const connect = f.sql.prepare('INSERT INTO noah_connections VALUES(?,?,?)');
  for (const row of [['c1', 'u1', 'fam:one'], ['c2', 'u1', 'fam:one'], ['c3', 'u1', 'fam:unlisted'], ['c4', 'u2', 'fam:two']]) connect.run(...row);
  const agents = async (who) => (await f.call(who, 'GET')).body.agents;
  // 取り込みの表がまだ無い時は、名前だけが null。
  assert.deepEqual(await agents('u1'), [{ key: 'fam:one', name: null }, { key: 'fam:unlisted', name: null }]);
  f.sql.exec(readFileSync(new URL('../drizzle/0044_noah_intake.sql', import.meta.url), 'utf8'));
  f.sql.exec("INSERT OR IGNORE INTO noah_intake_sources(id) VALUES('mcp-registry')");
  // 家族の名前は、代表の候補の名前。代表でない候補の名前は出さない。
  for (const [id, family, name] of [['mcp-registry:one', 'fam:one', 'Agent One'], ['mcp-registry:one-b', 'fam:one', 'Not the representative'], ['mcp-registry:two', 'fam:two', 'Agent Two']]) {
    f.sql.prepare(`INSERT INTO noah_intake_candidates(id,source,external_key,family_id,group_key,name,record_sha256,record_json,state,first_seen_at,changed_at,seen_at,revision)
      VALUES(?,'mcp-registry',?,?,?,?,?,'{}','active',1,1,1,1)`).run(id, id, family, family, name, 'a'.repeat(64));
  }
  for (const [family, representative] of [['fam:one', 'mcp-registry:one'], ['fam:two', 'mcp-registry:two']]) {
    f.sql.prepare("INSERT INTO noah_intake_families(id,representative_id,members,level,badge_hint,updated_at,revision) VALUES(?,?,1,0,'unverified',1,1)").run(family, representative);
  }
  assert.deepEqual(await agents('u1'), [{ key: 'fam:one', name: 'Agent One' }, { key: 'fam:unlisted', name: null }]);
  assert.deepEqual(await agents('u2'), [{ key: 'fam:two', name: 'Agent Two' }]);
  assert.deepEqual(await agents('u3'), []);
});

void test('closed: the new actions and the worn view answer as before and write nothing', async (t) => {
  const f = setup(t, { open: false });
  assert.deepEqual(await f.call('u1', 'GET', null, '?view=worn'), { status: 200, body: { open: false } });
  for (const action of ['store', 'restore', 'tickets.claim', 'tickets.grant']) {
    assert.deepEqual(await f.call(REVIEWER, 'POST', { action, ownerId: 'u1', count: 1, reason: 'x', ref: 'campaign:a', characterId: WOODBLOCK }), { status: 404, body: { error: 'not_found' } });
  }
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_egg_ticket_grants').get().n, 0);
  assert.equal(f.state.randCalls, 0);
});
