// Eye の「運転」に出す、負の解決の 7 つの数（W-eve-need-resolution-4）の試験。手元の記憶の中の D1 だけで確かめる。
// 数え方・「少ない」・人の印が出ない事・表が無い時・運営者でない人に返さない事・ほかの並びを止めない事。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { EYE_NEED_DAYS, EYE_NEED_LATE_HOURS, EYE_NEED_MIN_PEOPLE, EYE_NEED_PRESS_GOAL, eyeNeedResponse, eyeNeedText, readEyeNeed } from '../lib/noah-eye-need.ts';
import { showOperations } from '../lib/eye/operations.ts';

const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 25, 3, 0, 0), OPERATOR = 'operator-1';
const DDL = readFileSync(new URL('../drizzle/0111_eve_need_builds.sql', import.meta.url), 'utf8');
const hash = (text) => Buffer.from(text).toString('hex').padEnd(64, '0').slice(0, 64);
const ok = (value) => ({ state: 'ok', value }), few = { state: 'few' }, none = { state: 'none' };
const SEC = 1000, MIN = 60 * SEC, LATE = EYE_NEED_LATE_HOURS * 60 * MIN;
const NO_EFFORT = { presses: none, overPresses: none, wait: none, waitType: none, waitBuilt: none, late: none };

function world(t, { table = true } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  if (table) sql.exec(DDL);
  const { db } = d1(sql);
  let n = 0;
  const add = (owner, { need = 'a', ago = 40, state = 'offered', via = 'built', type = 'time.act.work.weekly', wait = null, presses = null, ended = 0 } = {}) => {
    const at = NOW - ago * DAY; n += 1;
    sql.prepare(`INSERT INTO eve_need_builds (id, owner_id, signature_hash, day, request_key, type_key, state, via, agent_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(`id-${n}`, owner, hash(need), new Date(at).toISOString().slice(0, 10), hash(`request-${n}`), type, state, via, `agent-${n}`, at, at + ended);
    if (wait !== null) sql.prepare('UPDATE eve_need_builds SET offered_at = ? WHERE id = ?').run(at + wait, `id-${n}`);
    if (presses !== null) sql.prepare('UPDATE eve_need_builds SET presses = ? WHERE id = ?').run(presses, `id-${n}`);
  };
  const call = (account = OPERATOR, database = db) => eyeNeedResponse(new Request('https://noah.test/api/noah/eye?need=1'), { db: database, account: async () => account, operator: async (owner) => owner === OPERATOR, now: () => NOW });
  return { sql, db, add, call };
}
/** 6 人。届けた 6（型 2・使う 5・断った 1）、待ち 1。使うの 5 のうち、30 日の間にまた起きたのは 1。 */
function sample(w) {
  w.add('person-1', { state: 'accepted', via: 'type' });
  w.add('person-2', { state: 'accepted', via: 'type' });
  w.add('person-3', { state: 'accepted' });
  w.add('person-4', { state: 'accepted' });
  w.add('person-5', { state: 'accepted' });
  w.add('person-6', { state: 'declined' });
  w.add('person-1', { ago: 11, state: 'queued', via: null }); // 29 日後の同じ負 → また起きた
  w.add('person-2', { ago: 9, state: 'queued', via: null }); // 31 日後 → 数えない
  w.add('person-3', { need: 'b', ago: 20, state: 'queued', via: null }); // 違う負 → 数えない
  w.add('person-6', { ago: 20, state: 'failed', via: null }); // 断った後 → 数えない
}

void test('前からある 4 つの数が、決めた数え方と合う（期間の外の行は入れない）', async (t) => {
  const w = world(t); sample(w);
  w.add('person-7', { ago: EYE_NEED_DAYS + 1, state: 'accepted', via: 'type' });
  const report = await readEyeNeed(w.db, NOW);
  assert.deepEqual(report.asked, ok(10));
  assert.deepEqual(report.rates, { byType: ok(33), used: ok(83), again: ok(20) });
  assert.deepEqual(report.kinds, [{ kind: 'time', byType: ok(33), used: ok(83), again: ok(20) }]);
});

void test('5 人より少ない所は「少ない」だけで、数が返事に無い。5 人ちょうどは出す', async (t) => {
  assert.equal(EYE_NEED_MIN_PEOPLE, 5);
  const w = world(t);
  for (let i = 1; i <= 4; i += 1) for (const need of ['a', 'b', 'c']) w.add(`person-${i}`, { need, state: 'accepted' });
  const small = await (await w.call()).text();
  assert.deepEqual(JSON.parse(small), { ready: true, asked: few, rates: { byType: few, used: few, again: few }, effort: { ...NO_EFFORT, presses: few, overPresses: few }, kinds: [{ kind: 'time', byType: few, used: few, again: few }] });
  assert.doesNotMatch(small, /\d/);
  // 別の種類の 1 人を足すと、全体は 5 人になる。種類ごとは、どちらも少ないまま。
  w.add('person-5', { type: 'money.act.any.any', state: 'offered' });
  const report = await readEyeNeed(w.db, NOW);
  assert.deepEqual(report.asked, ok(13));
  assert.deepEqual(report.rates, { byType: ok(0), used: ok(92), again: few }); // 使うを押したのは 4 人
  assert.deepEqual(report.kinds, [{ kind: 'time', byType: few, used: few, again: few }, { kind: 'money', byType: few, used: few, again: none }]);
  // 種類ごとには件数を返さない（全体から引くと、少ない種類の件数が分かるため）。
  for (const kind of report.kinds) assert.deepEqual(Object.keys(kind).sort(), ['again', 'byType', 'kind', 'used']);
});

void test('返事に、人の印・負の印・頼みの印・Agent の印・知らない型の鍵の値が入らない', async (t) => {
  const w = world(t); sample(w);
  for (let i = 1; i <= 5; i += 1) w.add(`person-${i}`, { need: 'x', type: i % 2 ? null : 'secret-value.any', state: 'offered' });
  const response = await w.call(), text = await response.text();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  for (const row of w.sql.prepare('SELECT * FROM eve_need_builds').all())
    for (const value of [row.id, row.owner_id, row.signature_hash, row.request_key, row.agent_id, row.type_key]) if (value) assert.equal(text.includes(value), false, value);
  assert.doesNotMatch(text, /owner|signature|request|agent|secret/);
  assert.deepEqual(JSON.parse(text).kinds.map((row) => row.kind), ['time', 'other']);
});

void test('分母が 0 の時は「まだ数えられません」。表が無い時・D1 が無い時も例外にしない', async (t) => {
  const empty = await readEyeNeed(world(t).db, NOW);
  assert.deepEqual(empty, { ready: true, asked: none, rates: { byType: none, used: none, again: none }, effort: NO_EFFORT, kinds: [] });
  assert.equal(eyeNeedText(empty).main.match(/まだ数えられません/g).length, 10);
  const w = world(t, { table: false });
  for (const response of [await w.call(), await w.call(OPERATOR, null)]) {
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ready: false });
  }
  const broken = await w.call(OPERATOR, { prepare() { throw new Error('D1 down: person-1'); } });
  assert.equal(broken.status, 503);
  assert.deepEqual(await broken.json(), { error: 'unavailable' });
});

void test('押した回数: 使い始めた行だけの平均（小数 1 桁）と、目当てを超えた行の数', async (t) => {
  assert.equal(EYE_NEED_PRESS_GOAL, 2);
  const w = world(t);
  for (const [i, presses] of [2, 2, 2, 3, 5, 2].entries()) w.add(`person-${i}`, { state: 'accepted', presses });
  w.add('person-6', { state: 'offered', presses: 9 }); // まだ使い始めていない → 数えない
  w.add('person-7', { state: 'declined', presses: 9 });
  const { effort } = await readEyeNeed(w.db, NOW);
  assert.deepEqual([effort.presses, effort.overPresses], [ok(2.7), ok(2)]); // 16 / 6
});

void test('届くまでの時間: 真ん中の値は、件数が奇数なら真ん中の 1 つ、偶数なら真ん中の 2 つの平均。型と作った物を分ける', async (t) => {
  const w = world(t);
  for (const [i, wait] of [5, 1, 2, 3, 90].entries()) w.add(`person-${i}`, { via: 'type', wait: wait * SEC });
  w.add('person-9', { state: 'queued', via: null }); // 届いていない → 入れない
  let report = await readEyeNeed(w.db, NOW);
  assert.deepEqual([report.effort.wait, report.effort.waitType, report.effort.waitBuilt], [ok(3), ok(3), none]);
  for (const [i, wait] of [8, 40, 10, 12, 4].entries()) w.add(`person-${i}`, { need: 'b', wait: wait * MIN });
  report = await readEyeNeed(w.db, NOW);
  assert.deepEqual([report.effort.wait, report.effort.waitType, report.effort.waitBuilt], [ok(165), ok(3), ok(600)]); // 全体 10 件: 90 秒と 240 秒の平均
  const { main } = eyeNeedText(report);
  assert.match(main, /真ん中の値）　3分\n型で済んだ物が届くまで　3秒\n作った物が届くまで　10分/);
});

void test('24 時間の境目: ちょうどは数えず、1 ミリ秒超えは数える（届いた・待ち・作れなかった）', async (t) => {
  assert.equal(EYE_NEED_LATE_HOURS, 24);
  const w = world(t), day = LATE / DAY, over = (LATE + 1) / DAY;
  w.add('person-1', { wait: LATE });
  w.add('person-2', { state: 'queued', via: null, ago: day });
  w.add('person-3', { state: 'building', via: null, ago: day });
  w.add('person-4', { state: 'trial', ago: day });
  w.add('person-5', { state: 'failed', via: null, ended: LATE });
  w.add('person-6', { state: 'offered' }); // 届いた時刻が無い → 時間が分からないので入れない
  assert.deepEqual((await readEyeNeed(w.db, NOW)).effort.late, ok(0));
  const late = [{ state: 'accepted', wait: LATE + 1 }, { state: 'declined', wait: LATE + 1 }, { state: 'queued', via: null, ago: over }, { state: 'building', via: null, ago: over }, { state: 'trial', ago: over }, { state: 'failed', via: null, ended: LATE + 1 }];
  for (const [i, row] of late.entries()) {
    w.add('person-1', { need: `late-${i}`, ...row });
    assert.deepEqual((await readEyeNeed(w.db, NOW)).effort.late, ok(i + 1), row.state);
  }
});

void test('足した 3 つも、5 人より少ない所は「少ない」だけ。人の印も返事に無い', async (t) => {
  const w = world(t);
  for (let i = 1; i <= 4; i += 1) for (const need of ['a', 'b']) w.add(`person-${i}`, { need, state: 'accepted', via: 'type', presses: 3, wait: LATE + 1 });
  const small = await (await w.call()).text();
  assert.deepEqual(JSON.parse(small).effort, { presses: few, overPresses: few, wait: few, waitType: few, waitBuilt: none, late: few });
  assert.doesNotMatch(small, /\d/);
  assert.equal(eyeNeedText(JSON.parse(small)).main.match(/少ない/g).length, 9);
  // 作った物の 1 人を足すと、全体は 5 人になる。分けた所と、使い始めた人は、少ないまま。
  w.add('person-5', { wait: MIN });
  const text = await (await w.call()).text();
  assert.deepEqual(JSON.parse(text).effort, { presses: few, overPresses: few, wait: ok(LATE / SEC), waitType: few, waitBuilt: few, late: ok(8) });
  assert.doesNotMatch(text, /owner|person|signature|request|agent/);
});

void test('列だけがまだ無い時は、足した 3 つだけ「まだ数えられません」。前からある 4 つは出る', async (t) => {
  for (const gone of [['offered_at'], ['presses'], ['offered_at', 'presses']]) {
    const w = world(t);
    for (const column of gone) w.sql.exec(`ALTER TABLE eve_need_builds DROP COLUMN ${column}`);
    sample(w);
    const report = await readEyeNeed(w.db, NOW);
    assert.deepEqual(report.effort, NO_EFFORT);
    assert.deepEqual([report.asked, report.rates.used], [ok(10), ok(83)]);
  }
});

void test('運営者でない人には返さない。表にも触らない', async (t) => {
  const w = world(t);
  const db = { prepare() { assert.fail('D1'); } };
  for (const [account, status] of [[null, 401], ['person-1', 403]]) {
    const response = await w.call(account, db);
    assert.equal(response.status, status);
    assert.deepEqual(Object.keys(await response.json()), ['error']);
  }
  // 入口は「運転」と同じ確かめ（revenueAccount と noahIsOperator）を渡す。
  const server = readFileSync(new URL('../lib/noah-eye-server.ts', import.meta.url), 'utf8');
  assert.match(server, /eyeNeedResponse\(request, \{ db: config\.DB, account: revenueAccount, operator: owner => noahIsOperator\(owner, config\) \}\)/);
});

/** 「運転」の画面を動かすだけの、小さい DOM。 */
class El {
  constructor(tag) { this.tag = tag; this.children = []; this.own = ''; this.className = ''; this.classList = { add: () => {} }; }
  set textContent(value) { this.own = value; this.children = []; }
  get textContent() { return this.own + this.children.map((child) => child.textContent).join('\n'); }
  get firstChild() { return this.children[0] ?? null; }
  appendChild(child) { this.children.push(child); return child; }
  insertBefore(child, before) { this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, child); return child; }
  replaceChildren(...children) { this.children = children; }
  contains(child) { return this === child || this.children.some((item) => item.contains(child)); }
  setAttribute() {}
  add(child) { this.children.push(child); }
}
async function operations(t, needResponse) {
  const before = { document: globalThis.document, Option: globalThis.Option, fetch: globalThis.fetch };
  t.after(() => Object.assign(globalThis, before));
  const page = { createElement: (tag) => new El(tag) };
  globalThis.document = page;
  globalThis.Option = class extends El { constructor(text) { super('option'); this.own = text; } };
  let seen = false;
  globalThis.fetch = async (url) => {
    if (url === '/api/noah/eye?need=1') { seen = true; return needResponse(); }
    if (url === '/api/noah/shared-compute/pool/ops') return Response.json({ mode: 'on', peopleActive: 7 });
    assert.equal(url, '/api/noah/eve-revenue');
    return Response.json({ ownerScope: 's', running: true, state: '確認中', turns: 3, due: null, results: [] });
  };
  const root = new El('div'), stop = showOperations(root);
  for (let i = 0; i < 100 && !(seen && root.textContent.includes('負の解決')); i += 1) await new Promise((done) => setTimeout(done, 5));
  await new Promise((done) => setTimeout(done, 5));
  const text = root.textContent; stop();
  return text;
}

void test('画面: 今ある並びに 7 つの数が出る。読めない時も、表が無い時も、ほかの数は出る', async (t) => {
  const w = world(t); sample(w);
  const full = await operations(t, () => w.call());
  assert.match(full, /頼まれた負　10件\n作らずに型で済んだ　33%\n「使う」が押された　83%\n30日の間に同じ負がまた起きた　20%/);
  assert.match(full, /使い始めるまでに本人が押した　1回\n押した回数が2回を超えた　0件\n頼んでから届くまで（真ん中の値）　まだ数えられません\n/);
  assert.match(full, /24時間を超えた頼み　少ない/);
  assert.match(full, /候補/);
  assert.match(full, /負の種類ごと\n手間がかかる/);
  const bare = world(t, { table: false });
  for (const [answer, words] of [[() => bare.call(), 'まだ数えられません'], [() => new Response('oops', { status: 503 }), '取得できません'], [() => { throw new Error('offline'); }, '取得できません']]) {
    const text = await operations(t, answer);
    assert.match(text, /参加 7人/);
    assert.match(text, /3周/);
    assert.ok(text.includes(words), text);
  }
  assert.doesNotMatch(full, /person-|agent-\d/);
});
