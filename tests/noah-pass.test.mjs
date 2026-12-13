// Pass（つなげると付く番号つきの券。task 279）: 番号は「その Agent に何番目につなげた人か」。外しても変わらず、戻っても同じ。
// 純関数（lib/noah-pass.ts）と、本物の表（本番と同じ migration）を引く 1 回の問い合わせ（readNoahPass）と、詳細・接続の入口の返事を確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { noahPassCount, noahPassFromRow, noahPassNumber } from '../lib/noah-pass.ts';
import { readNoahPass } from '../lib/noah-connect.ts';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';
import { NOAH_PASS_MESSAGES } from '../lib/noah-i18n-pass.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';
import { world, familyId, hostOf, uuid } from './fixtures/noah/connect-world.mjs';

const row = (ownerId, connectedAt, id) => ({ ownerId, connectedAt, id });
const MINUTE = 61_000;

void test('number: 1 person, 3 people, the same time, a cut person, a returned person, the same person twice', () => {
  assert.equal(noahPassNumber([], 'a'), null, 'nobody yet');
  assert.equal(noahPassCount([]), 0);
  assert.equal(noahPassNumber([row('a', 100, 'r1')], 'a'), 1, 'one person is No.1');
  const three = [row('c', 300, 'r3'), row('a', 100, 'r1'), row('b', 200, 'r2')];
  assert.deepEqual(['a', 'b', 'c'].map((o) => noahPassNumber(three, o)), [1, 2, 3], 'the order of the rows does not matter');
  assert.equal(noahPassCount(three), 3);
  assert.equal(noahPassNumber(three, 'nobody'), null);
  // 同じ時刻の時は、その人の一番古い行の id の文字の順。
  const tie = [row('x', 100, 'r-b'), row('y', 100, 'r-a'), row('z', 100, 'r-c')];
  assert.deepEqual(['y', 'x', 'z'].map((o) => noahPassNumber(tie, o)), [1, 2, 3]);
  // つないだ事の無い行（connected_at が無い）は、数えない。
  const pending = [...three, row('d', null, 'r4')];
  assert.equal(noahPassNumber(pending, 'd'), null);
  assert.equal(noahPassCount(pending), 3);
  // 切った行も、行として残っている。同じ人が戻った行（新しい時刻）があっても、番号は、その人の一番古い行で決まる。
  const returned = [row('a', 100, 'r1'), row('b', 200, 'r2'), row('c', 300, 'r3'), row('b', 900, 'r9')];
  assert.deepEqual(['a', 'b', 'c'].map((o) => noahPassNumber(returned, o)), [1, 2, 3]);
  assert.equal(noahPassCount(returned), 3, 'two rows of one person are one Pass');
  // 同じ人が 2 回つなげても、同じ時刻でも、1 枚。
  const twice = [row('a', 100, 'r1'), row('a', 100, 'r0'), row('b', 100, 'r5')];
  assert.equal(noahPassCount(twice), 2);
  assert.equal(noahPassNumber(twice, 'a'), 1);
  assert.equal(noahPassNumber(twice, 'b'), 2);
});

void test('row reader: an unknown person gets no number; garbage in gives zero', () => {
  assert.deepEqual(noahPassFromRow({ holders: 5, number: 3, mine: 1 }), { number: 3, holders: 5 });
  assert.deepEqual(noahPassFromRow({ holders: 5, number: 1, mine: 0 }), { number: null, holders: 5 });
  assert.deepEqual(noahPassFromRow(null), { number: null, holders: 0 });
  assert.deepEqual(noahPassFromRow({ holders: -1, number: 0, mine: 1 }), { number: null, holders: 0 });
});

async function connected(t) {
  const definition = tool('lookup', true, { description: 'Looks up a player.', inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string', maxLength: 200 } } } });
  const w = await world(t, { [hostOf(1)]: mcpServer({ tools: [definition] }), [hostOf(2)]: mcpServer({ tools: [definition] }) });
  let n = 0;
  const connect = async (owner, family = 1) => {
    w.f.advance(MINUTE);
    return w.as(owner).connect(familyId(family), uuid(700 + ++n));
  };
  const pass = (owner, family = 1) => readNoahPass(w.f.deps.db, familyId(family), owner);
  return { w, connect, pass };
}

void test('the table: numbers by who connected first; cutting keeps the number; coming back gives the same number; the count is people, not live connections', async (t) => {
  const { w, connect, pass } = await connected(t);
  assert.deepEqual(await pass('owner-a'), { number: null, holders: 0 }, 'nobody has connected');
  const a = await connect('owner-a'), b = await connect('owner-b'), c = await connect('owner-c');
  for (const reply of [a, b, c]) assert.equal(reply.body.state, 'connected');
  assert.deepEqual(await pass('owner-a'), { number: 1, holders: 3 });
  assert.deepEqual(await pass('owner-b'), { number: 2, holders: 3 });
  assert.deepEqual(await pass('owner-c'), { number: 3, holders: 3 });
  assert.deepEqual(await pass('owner-z'), { number: null, holders: 3 }, 'a person who never connected');
  assert.deepEqual(await pass(null), { number: null, holders: 3 }, 'an unknown person gets the count only');
  assert.deepEqual(await pass('owner-a', 2), { number: null, holders: 0 }, 'another Agent has its own count');

  // B が切る: 番号も枚数も変わらない。
  const cut = await w.as('owner-b').act(b.body.id, 'disconnect', b.body.revision);
  assert.equal(cut.body.state, 'disconnected');
  assert.deepEqual(await pass('owner-b'), { number: 2, holders: 3 });
  // 戻る（新しい接続の行）: 同じ番号、枚数は増えない。
  assert.equal((await connect('owner-b')).body.state, 'connected');
  assert.deepEqual(await pass('owner-b'), { number: 2, holders: 3 });
  assert.equal(w.rows('owner_id = ?', 'owner-b').length, 2, 'two rows, one Pass');
  // 4 人目は 4 番。
  assert.equal((await connect('owner-d')).body.state, 'connected');
  assert.deepEqual(await pass('owner-d'), { number: 4, holders: 4 });
  assert.deepEqual(await pass('owner-a'), { number: 1, holders: 4 }, 'a later person does not move an earlier number');
});

void test('the table: the same time is decided by the id of the first row', async (t) => {
  const { w, connect, pass } = await connected(t);
  for (const owner of ['owner-a', 'owner-b', 'owner-c']) await connect(owner);
  // 3 人とも同じ時刻にして、id の順を、本物の行から読む。
  w.f.sql.prepare('UPDATE noah_connections SET connected_at = 5000').run();
  const byId = w.rows().map((r) => [r.id, r.owner_id]).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
  for (const [index, [, owner]] of byId.entries()) assert.deepEqual(await pass(owner), { number: index + 1, holders: 3 }, owner);
  // 純関数と、同じ答え。
  const rows = w.rows().map((r) => row(r.owner_id, r.connected_at, r.id));
  for (const owner of ['owner-a', 'owner-b', 'owner-c']) assert.equal(noahPassNumber(rows, owner), (await pass(owner)).number);
});

void test('the table: a connection that never reached "connected" holds no Pass; the query is one statement', async (t) => {
  const { w, connect, pass } = await connected(t);
  await connect('owner-a');
  w.f.sql.prepare("UPDATE noah_connections SET connected_at = NULL, state = 'failed', error = 'x' WHERE owner_id = 'owner-a'").run();
  assert.deepEqual(await pass('owner-a'), { number: null, holders: 0 });
  await connect('owner-b');
  assert.deepEqual(await pass('owner-b'), { number: 1, holders: 1 });
  const before = w.f.queries.length;
  await pass('owner-b');
  assert.equal(w.f.queries.length - before, 1, 'one query, not one per person');
});

void test('the doors: the detail carries the count and my number (not other people); the connect reply carries the Pass once connected', async (t) => {
  const { w, connect } = await connected(t);
  await connect('owner-a');
  const b = await connect('owner-b');
  assert.deepEqual(b.body.pass, { number: 2, holders: 2 }, 'the reply to connect');
  assert.deepEqual((await w.as('owner-b').get(b.body.id)).body.pass, { number: 2, holders: 2 }, 'the reply to a read');
  const detail = (user) => w.browser({ user })({ url: `/api/noah/intake?id=${encodeURIComponent(familyId(1))}`, method: 'GET' });
  const mine = await detail('owner-b');
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.body.pass, { number: 2, holders: 2 });
  assert.deepEqual((await detail(null)).body.pass, { number: null, holders: 2 }, 'not signed in: the count only');
  assert.deepEqual((await detail('owner-new')).body.pass, { number: null, holders: 2 });
  const text = JSON.stringify(mine.body);
  assert.ok(!text.includes('owner-a'), 'no other person appears');
  // 切った後の接続の返事には、Pass を添えない（つないでいる時だけ）。
  const cut = await w.as('owner-b').act(b.body.id, 'disconnect', b.body.revision);
  assert.equal('pass' in cut.body, false);
});

void test('the words: every Pass line has all five translations, with the same {holes}, and is in the dictionary Noah reads', () => {
  const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort((a, b) => a.localeCompare(b)).join(',');
  for (const [source, translations] of Object.entries(NOAH_PASS_MESSAGES)) {
    assert.equal(translations.length, 5, source);
    for (const translation of translations) assert.equal(holes(translation), holes(source), `${source} → ${translation}`);
    for (const [index, locale] of ['en', 'zh-CN', 'ko', 'es', 'ar'].entries()) {
      assert.equal(noahTranslate(locale, source, { number: 17, count: '1,204' }), translations[index].replaceAll('{number}', '17').replaceAll('{count}', '1,204'), `${locale}: ${source}`);
    }
  }
  assert.equal(noahTranslate('ja', 'Pass No.{number} ・ この Agent の Pass は {count} 枚', { number: 17, count: '1,204' }), 'Pass No.17 ・ この Agent の Pass は 1,204 枚');
});
