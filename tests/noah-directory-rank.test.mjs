// 並び「ランキング」（docs/precedents/rulings/noah-home.md の W-noah-home-5・R-noah-home-06・R-noah-home-12）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOAH_DIRECTORY_ORDERS, readNoahDirectory, searchNoahDirectory, selectNoahDirectory } from '../lib/noah-agent-directory.ts';
import { createNoahDirectoryApi } from '../lib/noah-agent-directory-api.ts';
import { NOAH_RANK, noahRankNumbers, noahRankSlot, readNoahRankPeople, rollupNoahRankIfDue, withNoahRankPeople } from '../lib/noah-directory-rank.ts';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { world, familyId, hostOf, uuid } from './fixtures/noah/connect-world.mjs';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';

const DAY = 86_400_000, HOUR = 3_600_000;
const MIGRATION = readFileSync(new URL('../drizzle/0143_noah_rank_counts.sql', import.meta.url), 'utf8');
const servers = count => Object.fromEntries(Array.from({ length: count }, (_, n) => [hostOf(n + 1), mcpServer({ tools: [tool('lookup')] })]));
/** 台帳に count 個の Agent がある世界。集計の表は、本番と同じ migration で作る（table が偽なら、まだ当てていない本番）。 */
async function ranked(t, count, { table = true } = {}) {
  const w = await world(t, servers(count));
  if (table) w.f.sql.exec(MIGRATION);
  let serial = 0;
  /** その人が、その Agent に、その時刻につないだ事にする（接続の行を、通った状態で直に入れる。数え方だけを確かめるため）。 */
  const connect = (owner, agent, at, { disconnected = false, state = 'connected' } = {}) => {
    const hash = 'a'.repeat(64);
    w.f.sql.prepare(`INSERT INTO noah_connections(id,owner_id,family_key,agent_id,digest,request_sha256,connect_json,connect_sha256,plan_sha256,place,state,consent_json,price_json,cost_taps,cost_typed,revision,created_at,updated_at,connected_at,disconnected_at)
      VALUES(?,?,?,?,?,?,'{}',?,?,'provider',?,'{}','{}',0,0,1,?,?,?,?)`)
      .run(uuid(++serial), owner, familyId(agent), familyId(agent), 'digest', hash, hash, hash, disconnected ? 'disconnected' : state, at, at, state === 'connected' || disconnected ? at : null, disconnected ? at + 1 : null);
  };
  const counts = () => Object.fromEntries(w.f.sql.prepare(`SELECT c.family_key, c.people FROM noah_rank_counts c JOIN noah_rank_rollups r ON r.id='connected' AND r.ready_slot=c.slot ORDER BY c.family_key`).all()
    .map(row => [row.family_key, row.people]));
  return { w, connect, counts, now: w.f.time() };
}
const people = (...pairs) => Object.fromEntries(pairs.map(([agent, count]) => [familyId(agent), count]));

void test('並べ方の名前は rank。値段の順は無い', () => {
  assert.deepEqual([...NOAH_DIRECTORY_ORDERS], ['hot', 'new', 'month', 'rank']);
  assert.ok(!NOAH_DIRECTORY_ORDERS.some(order => /price|value|worth/.test(order)));
});

void test('同じ人が 2 回つないでも 1 と数える。切った接続も、つないだ 1 人。まだ通っていない接続は数えない', async t => {
  const { w, connect, counts, now } = await ranked(t, 3);
  const at = now - 2 * DAY;
  connect('user-a', 1, at - HOUR, { disconnected: true });
  connect('user-a', 1, at);                        // 同じ人が、切ってから、もう一度つないだ
  connect('user-b', 1, at);
  connect('user-c', 2, at, { disconnected: true }); // つないで、切った
  connect('user-d', 3, at, { state: 'failed' });    // 通らなかった
  assert.deepEqual(await rollupNoahRankIfDue({ db: w.f.db, now: () => now }), { counted: 2 });
  assert.deepEqual(counts(), people([1, 2], [2, 1]));
  // 表にあるのは数だけ（人の ID を置かない）。
  const columns = w.f.sql.prepare("SELECT name FROM pragma_table_info('noah_rank_counts')").all().map(row => row.name);
  assert.deepEqual(columns, ['slot', 'family_key', 'people']);
});

void test('数えるのは、回の始まりまでの 30 日。端の値: ちょうど 30 日前は入り、その 1 ミリ秒前と、回が始まった後は入らない', async t => {
  const { w, connect, counts, now } = await ranked(t, 3);
  const { startsAt } = noahRankSlot(now), from = startsAt - NOAH_RANK.windowDays * DAY;
  connect('user-a', 1, from);
  connect('user-b', 1, from - 1);
  connect('user-c', 2, startsAt - 1);
  connect('user-d', 3, startsAt);
  await rollupNoahRankIfDue({ db: w.f.db, now: () => now });
  assert.deepEqual(counts(), people([1, 1], [2, 1]));
  assert.equal(NOAH_RANK.windowDays, 30);
});

void test('運営者の接続は数えない。ID で登録した人も、本人の印で登録した人も除く', async t => {
  const { w, connect, counts, now } = await ranked(t, 3);
  const at = now - DAY;
  for (const owner of ['user-a', 'user-b', 'staff-id', 'staff-scope']) connect(owner, 1, at);
  connect('staff-id', 2, at);                       // 運営者だけがつないだ Agent は、0 人（行を持たない）
  connect('staff-scope', 3, at); connect('user-a', 3, at);
  const scope = await ownerScopeFor('staff-scope');
  await rollupNoahRankIfDue({ db: w.f.db, now: () => now, operators: { ids: 'staff-id', scopes: scope } });
  assert.deepEqual(counts(), people([1, 2], [3, 1]));
  // 運営者が 100 人を超えても、数え方は同じ（問い合わせを分ける）。
  const many = await ranked(t, 1);
  for (let n = 0; n < 205; n++) many.connect('staff-' + n, 1, many.now - DAY);
  many.connect('user-a', 1, many.now - DAY);
  await rollupNoahRankIfDue({ db: many.w.f.db, now: () => many.now, operators: { ids: Array.from({ length: 205 }, (_, n) => 'staff-' + n).join(',') } });
  assert.deepEqual(many.counts(), people([1, 1]));
});

void test('ブラウザだけの人は、何回 Cookie を捨ててつないでも、数に入らない（1 人で順位を上げられない）', async t => {
  const { w, connect, counts, now } = await ranked(t, 3);
  const at = now - DAY, browser = n => 'noah-browser:' + n.toString(16).padStart(64, '0');
  for (let n = 0; n < 6; n++) connect(browser(n), 1, at);            // 1 人が、Cookie を 6 回捨ててつないだ
  for (const owner of ['user-a', 'user-b']) connect(owner, 2, at);   // サインインした 2 人
  connect('user-a', 3, at); connect(browser(0), 3, at);              // サインインした人の分だけを数える
  // 運営者の引き算（ID でも、本人の印でも）をしても同じ。ブラウザだけの人を、運営者の ID に書いても、2 重に引かない。
  for (const operators of [undefined, { ids: 'staff-id,' + browser(0) }, { scopes: await ownerScopeFor('staff-id') + ',' + await ownerScopeFor(browser(0)) }]) {
    w.f.sql.exec('DELETE FROM noah_rank_rollups');
    const db = { prepare: sql => w.f.db.prepare(sql), batch: statements => w.f.db.batch(statements) };
    assert.deepEqual(await rollupNoahRankIfDue({ db, now: () => now, operators }), { counted: 2 });
    assert.deepEqual(counts(), people([2, 2], [3, 1]));
  }
});

void test('画面を開くたびには数えない。同じ回は 1 回だけで、同時の要求でも 1 つだけが数える。次の回になったら数え直す', async t => {
  const { w, connect, counts, now } = await ranked(t, 2);
  connect('user-a', 1, now - DAY);
  // 同時の 5 つの要求（別の実行環境。DB の入口の物が別）。
  const alias = () => ({ prepare: sql => w.f.db.prepare(sql), batch: statements => w.f.db.batch(statements) });
  const results = await Promise.all(Array.from({ length: 5 }, () => rollupNoahRankIfDue({ db: alias(), now: () => now })));
  assert.equal(results.filter(result => result.counted !== null).length, 1);
  assert.deepEqual(counts(), people([1, 1]));
  // 同じ回の間に増えた接続は、次の回まで数に入らない（読み直しても、順が変わらない）。
  connect('user-b', 2, now - DAY);
  assert.deepEqual(await rollupNoahRankIfDue({ db: alias(), now: () => now + 60_000 }), { counted: null });
  assert.deepEqual(counts(), people([1, 1]));
  // 同じ実行環境は、同じ回に DB へ聞き直さない。
  let asked = 0;
  const counting = { prepare: sql => { asked += 1; return w.f.db.prepare(sql); }, batch: statements => w.f.db.batch(statements) };
  await rollupNoahRankIfDue({ db: counting, now: () => now });
  const once = asked;
  await rollupNoahRankIfDue({ db: counting, now: () => now + 1000 });
  assert.equal(asked, once);
  // 次の回（1 日に 4 回 = 6 時間ごと。候補）。
  assert.equal(NOAH_RANK.slotsPerDay, 4);
  const next = noahRankSlot(now).startsAt + 6 * HOUR + 1;
  assert.deepEqual(await rollupNoahRankIfDue({ db: alias(), now: () => next }), { counted: 2 });
  assert.deepEqual(counts(), people([1, 1], [2, 1]));
  // 古い回の行は残さない。
  assert.equal(w.f.sql.prepare('SELECT COUNT(DISTINCT slot) AS n FROM noah_rank_counts').get().n, 1);
});

void test('途中で止まった回の数は読まない。10 分たてば、ほかの要求がやり直す。つなぐ人がいなくなった Agent の行は消える', async t => {
  const { w, connect, counts, now } = await ranked(t, 2);
  connect('user-a', 1, now - 29 * DAY);
  await rollupNoahRankIfDue({ db: w.f.db, now: () => now });
  assert.deepEqual(counts(), people([1, 1]));
  // 次の回の数え直しが、印を取った直後に止まった（書いた行は途中まで）。
  const next = noahRankSlot(now).startsAt + 6 * HOUR + 1, slot = noahRankSlot(next).slot;
  w.f.sql.prepare("UPDATE noah_rank_rollups SET slot=?, started_at=? WHERE id='connected'").run(slot, next);
  w.f.sql.prepare('INSERT INTO noah_rank_counts(slot,family_key,people) VALUES(?,?,?)').run(slot, familyId(2), 99);
  assert.deepEqual(counts(), people([1, 1]), '一覧が読むのは、数え終えた前の回');
  assert.deepEqual(Object.fromEntries(await readNoahRankPeople(w.f.db)), people([1, 1]));
  const fresh = () => ({ prepare: sql => w.f.db.prepare(sql), batch: statements => w.f.db.batch(statements) });
  assert.deepEqual(await rollupNoahRankIfDue({ db: fresh(), now: () => next + NOAH_RANK.retryMs - 1 }), { counted: null }, 'まだ、数えている途中かもしれない');
  // 10 分たった。やり直す。29 日前の接続は、次の日の回では 30 日より前になっているので、ここではまだ入る。
  assert.deepEqual(await rollupNoahRankIfDue({ db: fresh(), now: () => next + NOAH_RANK.retryMs }), { counted: 1 });
  assert.deepEqual(counts(), people([1, 1]), '途中の行（99 人）は残らない');
  // 2 日後: 30 日より前になった接続は数えない。行が無くなる。
  await rollupNoahRankIfDue({ db: fresh(), now: () => now + 2 * DAY });
  assert.deepEqual(counts(), {});
  assert.equal(w.f.sql.prepare('SELECT COUNT(*) AS n FROM noah_rank_counts').get().n, 0);
});

void test('途中で失敗した時と、ほかの要求が数えている時は、同じ実行環境でも、10 分後にもう一度試す。数え終えたら、同じ回は聞き直さない', async t => {
  const { w, connect, counts, now } = await ranked(t, 1);
  connect('user-a', 1, now - DAY);
  const at = noahRankSlot(now).startsAt + 1000;
  let fail = true, asked = 0;
  const db = { prepare: sql => { asked += 1; if (fail && /GROUP BY family_key/.test(sql)) throw Error('一時的な失敗'); return w.f.db.prepare(sql); }, batch: statements => w.f.db.batch(statements) };
  await assert.rejects(rollupNoahRankIfDue({ db, now: () => at }), /一時的な失敗/);
  fail = false;
  // 10 分たつまでは、DB に聞かない。
  const before = asked;
  assert.deepEqual(await rollupNoahRankIfDue({ db, now: () => at + NOAH_RANK.retryMs - 1 }), { counted: null });
  assert.equal(asked, before);
  assert.deepEqual(await rollupNoahRankIfDue({ db, now: () => at + NOAH_RANK.retryMs }), { counted: 1 });
  assert.deepEqual(counts(), people([1, 1]));
  const done = asked;
  for (const minutes of [21, 60, 300]) assert.deepEqual(await rollupNoahRankIfDue({ db, now: () => at + minutes * 60_000 }), { counted: null });
  assert.equal(asked, done, '数え終えた実行環境は、同じ回に聞き直さない');
  // ほかの要求が数えている（そして、途中で止まった）時: 待っていた実行環境も、10 分後に自分でやり直せる。
  const next = noahRankSlot(now).startsAt + 6 * HOUR + 1, other = { prepare: sql => w.f.db.prepare(sql), batch: statements => w.f.db.batch(statements) };
  w.f.sql.prepare("UPDATE noah_rank_rollups SET slot=?, started_at=? WHERE id='connected'").run(noahRankSlot(next).slot, next);
  assert.deepEqual(await rollupNoahRankIfDue({ db: other, now: () => next + 5000 }), { counted: null });
  assert.deepEqual(await rollupNoahRankIfDue({ db: other, now: () => next + 5000 + NOAH_RANK.retryMs }), { counted: 1 });
});

void test('長く止まっていた要求が後から動いても、数え終えた回の行を消さず、書き直さない。次の回が始まっていたら、切り替えない', async t => {
  // 止まる所: 行を消す前・行を書く前・切り替える前。その間に、ほかの要求が、同じ回をやり直し終えるか、次の回を数え終える。
  for (const stopAt of ['delete', 'insert', 'switch']) for (const later of [NOAH_RANK.retryMs, 6 * HOUR]) {
    const name = stopAt + ' ' + String(later), { w, connect, counts, now } = await ranked(t, 1);
    for (let n = 0; n < 1200; n++) w.f.sql.prepare(`INSERT INTO noah_connections(id,owner_id,family_key,agent_id,digest,request_sha256,connect_json,connect_sha256,plan_sha256,place,state,consent_json,price_json,cost_taps,cost_typed,revision,created_at,updated_at,connected_at)
      VALUES(?,?,?,?,?,?,'{}',?,?,'provider','connected','{}','{}',0,0,1,?,?,?)`).run(uuid(5000 + n), 'user-a', 'fam-' + n, 'fam-' + n, 'digest', ...Array(3).fill('a'.repeat(64)), now - DAY, now - DAY, now - DAY);
    connect('user-b', 1, now - DAY);
    const at = noahRankSlot(now).startsAt + 1000, seen = [];
    const other = async () => {
      const fresh = { prepare: sql => w.f.db.prepare(sql), batch: statements => w.f.db.batch(statements) };
      assert.deepEqual(await rollupNoahRankIfDue({ db: fresh, now: () => at + later }), { counted: 1201 }, name);
    };
    const written = () => w.f.sql.prepare('SELECT slot, family_key, people FROM noah_rank_counts ORDER BY slot, family_key').all().map(row => ({ ...row }));
    let stopped = false, after;
    const stop = async kind => { if (stopped || kind !== stopAt) return; stopped = true; await other(); after = { counts: counts(), rows: written() }; };
    const kinds = new WeakMap();
    const slow = {
      prepare: sql => { const statement = w.f.db.prepare(sql), kind = sql.startsWith('DELETE FROM noah_rank_counts WHERE slot = ?') ? 'delete' : sql.startsWith('INSERT INTO noah_rank_counts') ? 'insert' : sql.startsWith('UPDATE noah_rank_rollups') ? 'switch' : '';
        return { bind: (...args) => { const bound = statement.bind(...args); kinds.set(bound, kind); if (kind !== 'delete') return bound;
          return { run: async () => { await stop('delete'); return bound.run(); } }; } }; },
      batch: async statements => { await stop(kinds.get(statements[0])); const result = await w.f.db.batch(statements); if (stopped) seen.push((await readNoahRankPeople(w.f.db)).size); return result; },
    };
    await rollupNoahRankIfDue({ db: slow, now: () => at });
    assert.ok(stopped, name);
    assert.equal(Object.keys(after.counts).length, 1201, name);
    assert.ok(seen.every(size => size === 1201), name + ': 途中で、一覧が読む行が減った ' + seen.join(','));
    assert.deepEqual(counts(), after.counts, name);
    assert.deepEqual(written(), after.rows, name + ': 遅れた要求が、行を足したり消したりした');
    assert.equal(w.f.sql.prepare('SELECT ready_slot FROM noah_rank_rollups').get().ready_slot, noahRankSlot(at + later).slot, name);
  }
  // 同じ回を、ほかの要求が受け持ち直して、まだ数えている途中: 遅れた要求は、途中の数を一覧に出さない。
  const { w, connect, now } = await ranked(t, 1), at = noahRankSlot(now).startsAt + 1000;
  connect('user-a', 1, now - DAY);
  await rollupNoahRankIfDue({ now: () => at, db: { prepare: sql => w.f.db.prepare(sql), batch: async statements => {
    w.f.sql.prepare('UPDATE noah_rank_rollups SET started_at = ?').run(at + NOAH_RANK.retryMs);
    return w.f.db.batch(statements);
  } } });
  assert.deepEqual({ ...w.f.sql.prepare('SELECT ready_slot, (SELECT COUNT(*) FROM noah_rank_counts) AS written FROM noah_rank_rollups').get() }, { ready_slot: null, written: 0 });
});

void test('追い越されて切り替えられなかった要求は、数え終えたと覚えない。追い越した側も途中で止まった時は、10 分後に自分でやり直せる', async t => {
  for (const when of ['行を書く前', '行を書いた後']) {
    const { w, connect, counts, now } = await ranked(t, 1), at = noahRankSlot(now).startsAt + 1000;
    connect('user-a', 1, now - DAY);
    let overtaken = false;
    const db = { prepare: sql => w.f.db.prepare(sql), batch: async statements => {
      if (overtaken) return w.f.db.batch(statements);
      // ほかの要求が受け持ち直して、そのまま途中で止まった。
      overtaken = true;
      const overtake = () => { w.f.sql.prepare('UPDATE noah_rank_rollups SET started_at = ?').run(at + 1); };
      if (when === '行を書く前') overtake();
      const result = await w.f.db.batch(statements);
      if (when === '行を書いた後') overtake();
      return result;
    } };
    assert.deepEqual(await rollupNoahRankIfDue({ db, now: () => at }), { counted: null }, '書いていない時は、数えたと言わない');
    assert.deepEqual(counts(), {});
    assert.deepEqual(await rollupNoahRankIfDue({ db, now: () => at + NOAH_RANK.retryMs - 1 }), { counted: null });
    assert.deepEqual(await rollupNoahRankIfDue({ db, now: () => at + NOAH_RANK.retryMs + 1 }), { counted: 1 }, when);
    assert.deepEqual(counts(), people([1, 1]));
  }
});

void test('何も入っていない DB に migration を 2 回流しても、定義が変わらない。足すだけ', async t => {
  const { w } = await ranked(t, 1);
  const schema = () => w.f.sql.prepare("SELECT name, sql FROM sqlite_master WHERE name LIKE 'noah_rank_%' ORDER BY name").all().map(row => String(row.name) + ':' + String(row.sql));
  const before = schema(), others = w.f.sql.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name NOT LIKE 'noah_rank_%' AND name NOT LIKE 'sqlite_%'").get().n;
  w.f.sql.exec(MIGRATION);
  assert.deepEqual(schema(), before);
  assert.equal(before.filter(row => row.includes('CREATE TABLE')).length, 2);
  assert.equal(w.f.sql.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name NOT LIKE 'noah_rank_%' AND name NOT LIKE 'sqlite_%'").get().n, others);
  assert.doesNotMatch(MIGRATION.replace(/--[^\n]*/g, ''), /\b(?:DROP|DELETE|ALTER|UPDATE|RENAME)\b/i);
  for (const statement of MIGRATION.replace(/--[^\n]*/g, '').split(';').map(part => part.trim()).filter(Boolean)) assert.match(statement, /^CREATE (?:TABLE|INDEX|UNIQUE INDEX) IF NOT EXISTS /);
  // 人数は 1 以上だけ。印の行は 1 つだけ。
  assert.throws(() => w.f.sql.prepare("INSERT INTO noah_rank_counts(slot,family_key,people) VALUES('s','f',0)").run());
  assert.throws(() => w.f.sql.prepare("INSERT INTO noah_rank_rollups(id,slot,started_at) VALUES('other','s',1)").run());
});

// ここから、並びと順位（通信も保存もしない式）。
const NOW = Date.UTC(2026, 11, 25, 9);
const collected = (i, extra = {}) => ({ id: 'github-' + i, source: 'github', name: 'Tool ' + i, summary: 'Works with documents', author: 'maker',
  url: 'https://github.com/a/tool-' + i, sourceUrl: 'https://github.com/a/tool-' + i, observedAt: NOW, expiresAt: NOW + DAY, ...extra });
const bucket = items => ({ get: async key => key.endsWith('/github.json') ? { json: async () => ({ schema: 'noah-collection/1', source: 'github', collectedAt: NOW, items }) } : null });
const empty = { prepare: () => ({ first: async () => null, all: async () => ({ results: [] }) }) };
/** count 枚の一覧。n 枚目のカードは、系列 fam-n を持つ（Noah の中でつなげる Agent）。 */
async function directory(count) {
  const entries = await readNoahDirectory({ db: empty, listed: true, now: () => NOW, bucket: bucket(Array.from({ length: count }, (_, i) => collected(i))) });
  return entries.map((entry, n) => ({ ...entry, families: ['fam-' + n] }));
}
const names = entries => entries.map(entry => entry.card.name);

void test('つないだ人の数が多い順。同じ数は id の順で、読む順が変わっても並びは変わらない。つないだ人がいない物は後ろ', async () => {
  const entries = await directory(8);
  const counted = withNoahRankPeople(entries, new Map([['fam-3', 5], ['fam-1', 9], ['fam-6', 5], ['fam-2', 1]]));
  const order = selectNoahDirectory(counted, '', '', 'rank', NOW);
  const byId = (a, b) => a.card.id.localeCompare(b.card.id);
  const tied = [counted[3], counted[6]].sort(byId), rest = [0, 4, 5, 7].map(n => counted[n]).sort(byId);
  assert.deepEqual(names(order), names([counted[1], ...tied, counted[2], ...rest]));
  assert.deepEqual(names(selectNoahDirectory([...counted].reverse(), '', '', 'rank', NOW)), names(order));
  assert.deepEqual(names(selectNoahDirectory(counted, 'noah', '', 'rank', NOW)), names(order), '「接続できる」で絞っても同じ順');
  // 順位: 同じ数は同じ順位で、次はその分だけ飛ぶ。0 人には付けない。
  const ranks = noahRankNumbers(order);
  assert.deepEqual(order.map(entry => ranks.get(entry.card.feedbackId) ?? null), [1, 2, 2, 4, null, null, null, null]);
  // 数がまだ無い（表が空・まだ当てていない）時は、id の順で、順位は 1 つも付かない。
  const plain = selectNoahDirectory(withNoahRankPeople(entries, new Map()), '', '', 'rank', NOW);
  assert.deepEqual(names(plain), names([...entries].sort(byId)));
  assert.equal(noahRankNumbers(plain).size, 0);
  assert.deepEqual(selectNoahDirectory([], '', '', 'rank', NOW), []);
});

void test('1 件に系列が 2 つある時は、多い方の数を使う（足さない。同じ人を 2 回数えない）', async () => {
  const [entry] = await directory(1);
  const [both] = withNoahRankPeople([{ ...entry, families: ['fam-a', 'fam-b'] }], new Map([['fam-a', 3], ['fam-b', 2]]));
  assert.equal(both.people, 3);
  const [none] = withNoahRankPeople([{ ...entry, families: [] }], new Map([['fam-a', 3]]));
  assert.equal(none.people, undefined);
});

void test('検索の結果でも、つないだ人の数が多い順。同じ数の中は、合い方の順（今と同じ）。ほかの並べ方の検索は変わらない', async () => {
  const entries = (await directory(6)).map((entry, n) => ({ ...entry, card: { ...entry.card, name: n === 4 ? 'Tool documents documents' : entry.card.name } }));
  const counted = withNoahRankPeople(entries, new Map([['fam-2', 7], ['fam-5', 3]]));
  const hot = searchNoahDirectory(counted, '', 'documents', 'hot', NOW).entries;
  const rank = searchNoahDirectory(counted, '', 'documents', 'rank', NOW).entries;
  assert.deepEqual(names(rank).slice(0, 2), ['Tool 2', 'Tool 5']);
  // 0 人どうしは、おすすめ順の検索と同じ並び（合い方の順）。
  const zero = list => names(list).filter(name => !['Tool 2', 'Tool 5'].includes(name));
  assert.equal(zero(rank)[0], zero(hot)[0]);
  const sorted = list => names(list).sort((a, b) => a.localeCompare(b));
  assert.deepEqual(sorted(rank), sorted(hot), '出る物は同じ');
  assert.deepEqual(names(searchNoahDirectory(entries, '', 'documents', 'hot', NOW).entries), names(hot), '人数を入れても、ほかの並べ方は変わらない');
  const ranks = noahRankNumbers(rank);
  assert.deepEqual(rank.map(entry => ranks.get(entry.card.feedbackId) ?? null), [1, 2, null, null, null, null]);
});

// ここから、一覧の入口（GET /api/noah/discover?order=rank）。
async function api(t, { count = 45, table = true, owner = null, reviewers = [], rankOperators } = {}) {
  const w = await world(t, []);
  if (table) w.f.sql.exec(MIGRATION);
  let entries = await directory(count);
  const now = { value: NOW };
  const handler = createNoahDirectoryApi({ db: w.f.db, authenticate: async () => { if (!owner) throw Error('UNAUTHORIZED'); return owner; }, reviewers, now: () => now.value,
    flags: parseNoahFlags({ NOAH_INTAKE_PUBLIC: 'true' }), directory: async () => entries, ...(rankOperators ? { rankOperators } : {}) });
  const get = async query => { const response = await handler(new Request('https://noah.test/api/noah/discover?' + query)); return { status: response.status, ...await response.json() }; };
  /** 今の回を数え終えた事にして、系列ごとの人数を置く（この回の間は、一覧を読んでも数え直さない）。 */
  const put = counts => {
    const { slot } = noahRankSlot(now.value);
    w.f.sql.exec("DELETE FROM noah_rank_counts; DELETE FROM noah_rank_rollups;");
    w.f.sql.prepare("INSERT INTO noah_rank_rollups(id,slot,started_at,ready_slot) VALUES('connected',?,?,?)").run(slot, now.value, slot);
    for (const [family, count] of Object.entries(counts)) w.f.sql.prepare('INSERT INTO noah_rank_counts(slot,family_key,people) VALUES(?,?,?)').run(slot, family, count);
  };
  const all = async query => { const seen = []; let page = await get(query); seen.push(...page.items);
    while (page.nextCursor) { page = await get(query + '&cursor=' + page.nextCursor); assert.equal(page.status, 200); seen.push(...page.items); } return seen; };
  return { w, get, put, all, now, change: next => { entries = next(entries); } };
}

void test('続きの頁で、同じカードが 2 回出ず、1 枚も抜けない。順位は頁をまたいで続き、上から小さい順', async t => {
  const { put, all, get } = await api(t);
  put(Object.fromEntries(Array.from({ length: 30 }, (_, n) => ['fam-' + n, 40 - Math.floor(n / 3)])));
  const first = await get('order=rank');
  assert.equal(first.total, 45);
  const seen = await all('order=rank');
  assert.equal(seen.length, 45);
  assert.equal(new Set(seen.map(card => card.feedbackId)).size, 45);
  const ranks = seen.map(card => card.rank ?? null);
  assert.deepEqual(ranks.slice(0, 7), [1, 1, 1, 4, 4, 4, 7]);
  assert.equal(ranks.filter(rank => rank !== null).length, 30);
  assert.ok(ranks.slice(30).every(rank => rank === null), 'つないだ人がいないカードに、順位は無い');
  for (let n = 1; n < 30; n++) assert.ok(ranks[n] >= ranks[n - 1]);
  // 人数そのものは、返さない（順位だけ）。
  assert.ok(seen.every(card => !('people' in card)));
  // 動く表紙を一番上に集めるのは、おすすめ順の時だけ。
  assert.ok(seen.every(card => !card.homeVideo));
});

void test('並びの印に、並べ方の名前と順位が入る。並びか順位が変わったら、続きの頁で読み直しを知らせる。ほかの並べ方の印は変わらない', async t => {
  const { put, get } = await api(t);
  const before = { hot: (await get('order=hot')).nextCursor, fresh: (await get('order=new')).nextCursor, month: (await get('order=month')).nextCursor };
  put({ 'fam-1': 5, 'fam-2': 3, 'fam-3': 3 });
  const first = await get('order=rank');
  assert.deepEqual(first.items.slice(0, 3).map(card => card.rank), [1, 2, 2]);
  assert.equal((await get('order=rank&cursor=' + first.nextCursor)).status, 200, '同じ並びなら続きを読める');
  assert.equal((await get('order=new&cursor=' + first.nextCursor)).status, 409, 'ほかの並べ方の続きには使えない');
  // 並びは同じで、順位だけが変わった（3 人 → 4 人）。
  put({ 'fam-1': 5, 'fam-2': 4, 'fam-3': 3 });
  const again = await get('order=rank');
  assert.deepEqual(again.items.map(card => card.id), first.items.map(card => card.id));
  const stale = await get('order=rank&cursor=' + first.nextCursor);
  assert.equal(stale.status, 409);
  assert.equal(stale.restart, true);
  // 並びが変わった。
  put({ 'fam-3': 9 });
  assert.equal((await get('order=rank&cursor=' + again.nextCursor)).status, 409);
  // おすすめ順・出た順・この 1 か月の印と中身は、集計の表があっても、数が変わっても、同じ。
  assert.deepEqual({ hot: (await get('order=hot')).nextCursor, fresh: (await get('order=new')).nextCursor, month: (await get('order=month')).nextCursor }, before);
  assert.ok((await get('order=hot')).items.every(card => !('rank' in card)));
});

void test('検索・ジャンル・提供元で絞っている時は、並びはランキングの順のままで、順位の数字は出さない。絞っていない時だけ出す', async t => {
  const { put, get } = await api(t);
  put({ 'fam-7': 9, 'fam-3': 5, 'fam-20': 2 });
  const all = await get('order=rank');
  assert.deepEqual(all.items.slice(0, 4).map(card => card.rank ?? null), [1, 2, 3, null]);
  const top = all.items.slice(0, 3).map(card => card.id);
  for (const filter of ['q=documents', 'source=github', 'topic=' + all.items[0].topic]) {
    const page = await get('order=rank&' + filter);
    assert.deepEqual(page.items.slice(0, 3).map(card => card.id), top, filter);
    assert.ok(page.items.every(card => !('rank' in card)), filter);
  }
  // 空白だけの検索は、絞っていないのと同じ。
  assert.equal((await get('order=rank&q=%20')).items[0].rank, 1);
});

void test('並びが同じでも、ほかの並べ方の続きには使えない（並びの印に、並べ方の名前が入る）', async t => {
  const { get } = await api(t);
  const pages = Object.fromEntries(await Promise.all(['rank', 'new'].map(async order => [order, await get('source=github&order=' + order)])));
  assert.deepEqual(pages.rank.items.map(card => card.id), pages.new.items.map(card => card.id), '並びは同じ');
  assert.ok(pages.rank.nextCursor && pages.new.nextCursor);
  for (const [order, other] of [['rank', 'new'], ['new', 'rank']]) {
    assert.equal((await get('source=github&order=' + order + '&cursor=' + pages[order].nextCursor)).status, 200);
    assert.equal((await get('source=github&order=' + order + '&cursor=' + pages[other].nextCursor)).status, 409);
  }
});

void test('集計の表がまだ無い本番でも、一覧は止まらない。ランキングは順位なしで id の順。ほかの並べ方の返事は 1 文字も変わらない', async t => {
  const without = await api(t, { table: false }), withTable = await api(t);
  for (const query of ['order=hot', 'order=new', 'order=month', 'order=hot&lang=ja', 'order=hot&q=tool']) {
    assert.deepEqual(await without.get(query), await withTable.get(query), query);
  }
  const page = await without.get('order=rank');
  assert.equal(page.status, 200);
  assert.equal(page.total, 45);
  assert.ok(page.items.every(card => !('rank' in card)));
  assert.deepEqual(page.items.map(card => card.id), page.items.map(card => card.id).sort((a, b) => a.localeCompare(b)));
  assert.equal((await without.all('order=rank')).length, 45);
});

void test('一覧を読む要求が、後で数え直す。運営者（登録の印）の接続は順位に入らない。日本語の小さな Agent には順位が無い', async t => {
  const scope = await ownerScopeFor('staff-scope');
  const { w, get, now } = await api(t, { count: 6, rankOperators: { ids: 'staff-id', scopes: scope } });
  const hash = 'a'.repeat(64);
  let serial = 0;
  const connect = (owner, family) => w.f.sql.prepare(`INSERT INTO noah_connections(id,owner_id,family_key,agent_id,digest,request_sha256,connect_json,connect_sha256,plan_sha256,place,state,consent_json,price_json,cost_taps,cost_typed,revision,created_at,updated_at,connected_at)
    VALUES(?,?,?,?,?,?,'{}',?,?,'provider','connected','{}','{}',0,0,1,?,?,?)`).run(uuid(++serial), owner, family, family, 'digest', hash, hash, hash, NOW - DAY, NOW - DAY, NOW - DAY);
  for (const owner of ['user-a', 'user-b']) connect(owner, 'fam-4');
  for (const owner of ['user-a', 'staff-id', 'staff-scope']) connect(owner, 'fam-2');
  for (const owner of ['staff-id', 'staff-scope']) connect(owner, 'fam-0');
  // 1 回目の要求は、まだ数えていない一覧を返し、その後で数える（次の要求から順位が出る）。
  assert.ok((await get('order=hot')).items.every(card => !('rank' in card)));
  const page = await get('order=rank&lang=ja');
  const top = page.items.filter(card => card.rank).map(card => [card.id, card.rank]);
  assert.deepEqual(top, [['fam-4', 1], ['fam-2', 2]].map(([family, rank]) => [page.items.find(card => card.name === 'Tool ' + family.slice(4)).id, rank]));
  assert.ok(page.items.filter(card => card.instant).every(card => !('rank' in card)));
  assert.ok(page.items.some(card => card.instant), '日本語の一覧には、小さな Agent が入る');
  // 回が変わるまでは、何回開いても数え直さない。
  connect('user-c', 'fam-0');
  now.value += 60_000;
  assert.deepEqual((await get('order=rank')).items.filter(card => card.rank).length, 2);
});
