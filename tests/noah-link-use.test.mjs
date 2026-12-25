// リンクのページ（/u/<名前>）から来て「使われた」数の試験（W-eve-link-page-1・W-eve-link-page-2・R-eve-link-page-02）。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { isNoahLinkStatsItem, noahLinkVia, noahLinkViaValue, parseNoahLinkVia } from '../lib/noah-link-page.ts';
import { noahLinkPageCountable } from '../lib/noah-link-page-view.ts';
import { createNoahLinkPageHitApi, NOAH_LINK_HITS_PER_MINUTE } from '../lib/noah-link-page-stats.ts';
import { createNoahLinkUseRecorder, NOAH_LINK_USE_KEEP_DAYS, NOAH_LINK_USE_SWEEP_LIMIT, noahLinkUseItem, noahLinkUseOpen, noahLinkUsesReady, sweepNoahLinkUses } from '../lib/noah-link-use.ts';
import { forgetNoahLinkVia, NOAH_LINK_VIA_HEADER, NOAH_LINK_VIA_TTL_MS, noahLinkViaHeaders, rememberNoahLinkVia } from '../lib/noah-link-via.ts';
import { createNoahLaunchApi } from '../lib/noah-launch.ts';
import { sha256Hex } from '../lib/noah-connect-requirements.ts';
import { buyer, launchFixture } from './helpers/noah-launch-fixture.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const NOW = Date.UTC(2026, 11, 25, 3);
const DAY = 24 * 60 * 60 * 1000;
const OWNER = 'page-owner-private-id';
const USER = 'visitor-private-id';
const SHA = 'a'.repeat(64), OTHER_SHA = 'b'.repeat(64), FAKE_SHA = 'c'.repeat(64);

// ---- 印の形 ----

void test('印: 下線の入った名前が残る。試行の札・大文字・短い・長い・使えない名前は null', () => {
  for (const handle of ['ab_c', 'a_b_c', 'sample', 'shop_', 'a12', 'a'.repeat(30)]) assert.equal(parseNoahLinkVia(noahLinkViaValue(handle)), handle);
  assert.equal(parseNoahLinkVia(new URL(noahLinkVia('/noah/x?a=1', 'a_b_c'), 'https://avoado.si').searchParams.get('via')), 'a_b_c');
  for (const value of ['trial-300', 'ab_c', 'u-abc', 'u_', 'u_ab', `u_${'a'.repeat(31)}`, 'U_abc', 'u_Abc', 'u_ abc', 'u_abc ', 'u_1abc', 'u__abc', 'u_a-bc', 'u_abc\n', 'u_\u212Aabc', 'u_noah', 'u_admin', '', null, undefined, 3, ['u_abc']])
    assert.equal(parseNoahLinkVia(value), null, JSON.stringify(value));
});

void test('印は、試行の札としては送られない（試行の入口の形は前のまま）', () => {
  const source = read('components/noah-trial-entry.tsx');
  assert.ok(source.includes('const SHAPE = /^[a-z0-9][a-z0-9-]{0,39}$/u;'));
  const shape = /^[a-z0-9][a-z0-9-]{0,39}$/u;
  for (const handle of ['abc', 'a_b_c', 'a'.repeat(30)]) assert.equal(shape.test(noahLinkViaValue(handle)), false);
  assert.match(source, /let known: string \| null = via && SHAPE\.test\(via\) \? via : null;/);
  // 持つ場所の名前も別。
  assert.ok(source.includes("const KEY = 'noah-trial-via';"));
  assert.ok(read('lib/noah-link-via.ts').includes("const KEY = 'noah-link-via';"));
});

// ---- 印を、この tab の中に持つ ----

function storage() {
  const values = new Map();
  return { values, getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); }, removeItem: key => { values.delete(key); } };
}
const AGENT = { agentId: 'agent-1', manifestSha256: SHA };

void test('持ち方: 印は Agent と一緒に持つ。別の Agent では見出しが空', () => {
  const store = storage();
  assert.equal(rememberNoahLinkVia('u_a_b_c', AGENT, NOW, store), true);
  const header = { [NOAH_LINK_VIA_HEADER]: 'u_a_b_c' };
  assert.deepEqual(noahLinkViaHeaders({ agentId: 'agent-1' }, NOW, store), header);
  assert.deepEqual(noahLinkViaHeaders({ manifestSha256: SHA }, NOW, store), header);
  assert.deepEqual(noahLinkViaHeaders({ agentId: 'agent-2' }, NOW, store), {});
  assert.deepEqual(noahLinkViaHeaders({ manifestSha256: OTHER_SHA }, NOW, store), {});
  assert.deepEqual(Object.keys(JSON.parse(store.values.get('noah-link-via'))).sort(), ['agentId', 'at', 'manifestSha256', 'via']);
  forgetNoahLinkVia(NOW, store);
  assert.deepEqual(noahLinkViaHeaders({ agentId: 'agent-1' }, NOW, store), {});
  // 依頼が受け付けられた後に、同じ印の付いた住所を開き直しても、次の依頼には付けない（数えるのは最初の依頼だけ）。
  assert.equal(rememberNoahLinkVia('u_a_b_c', AGENT, NOW + 1000, store), true);
  assert.deepEqual(noahLinkViaHeaders({ agentId: 'agent-1' }, NOW + 1000, store), {});
  assert.deepEqual(noahLinkViaHeaders({ manifestSha256: SHA }, NOW + 1000, store), {});
  // 残すのは、印・Agent・時刻・使った印だけ（人の番号は無い）。
  assert.deepEqual(Object.keys(JSON.parse(store.values.get('noah-link-via'))).sort(), ['agentId', 'at', 'manifestSha256', 'used', 'via']);
  // 24 時間を過ぎれば、同じ印でまた持てる。別のページの印なら、すぐ持てる。
  assert.equal(rememberNoahLinkVia('u_other', AGENT, NOW + 2000, store), true);
  assert.deepEqual(noahLinkViaHeaders({ agentId: 'agent-1' }, NOW + 2000, store), { 'X-Noah-Link-Via': 'u_other' });
  forgetNoahLinkVia(NOW + 2000, store);
  assert.equal(rememberNoahLinkVia('u_other', AGENT, NOW + 2000 + 24 * 60 * 60 * 1000, store), true);
  assert.equal(Object.keys(noahLinkViaHeaders({ agentId: 'agent-1' }, NOW + 2000 + 24 * 60 * 60 * 1000, store)).length, 1);
});

void test('持ち方: 24 時間で消える。開き直しても延びない', () => {
  assert.equal(NOAH_LINK_VIA_TTL_MS, DAY);
  const store = storage();
  rememberNoahLinkVia('u_abc', AGENT, NOW, store);
  rememberNoahLinkVia('u_abc', AGENT, NOW + DAY / 2, store);
  assert.equal(Object.keys(noahLinkViaHeaders({ agentId: 'agent-1' }, NOW + DAY - 1, store)).length, 1);
  assert.deepEqual(noahLinkViaHeaders({ agentId: 'agent-1' }, NOW + DAY, store), {});
  assert.deepEqual(noahLinkViaHeaders({ agentId: 'agent-1' }, NOW - 1, store), {});
});

void test('持ち方: 別の Agent の詳細へ移った後は、元の Agent へ戻っても使わない。同じ Agent を印なしで開き直した時は残る', () => {
  const store = storage(), other = { agentId: 'agent-2', manifestSha256: OTHER_SHA };
  rememberNoahLinkVia('u_abc', AGENT, NOW, store);
  assert.equal(rememberNoahLinkVia(null, AGENT, NOW + 1, store), false);
  assert.equal(Object.keys(noahLinkViaHeaders({ agentId: 'agent-1' }, NOW + 1, store)).length, 1);
  assert.equal(rememberNoahLinkVia(null, other, NOW + 2, store), false);
  for (const target of [{ agentId: 'agent-1' }, { agentId: 'agent-2' }, { manifestSha256: SHA }]) assert.deepEqual(noahLinkViaHeaders(target, NOW + 3, store), {});
  // ブラウザーの「戻る」で、印つきの住所をもう一度開いても、入れ直さない。
  rememberNoahLinkVia('u_abc', AGENT, NOW + 4, store);
  assert.deepEqual(noahLinkViaHeaders({ agentId: 'agent-1' }, NOW + 5, store), {});
});

void test('持ち方: 印でない via では何も持たない。壊れた中身・使えない保存先でも例外を出さない', () => {
  const store = storage();
  for (const via of [null, '', 'trial-300', 'u_Noah', 'u_noah']) assert.equal(rememberNoahLinkVia(via, AGENT, NOW, store), false);
  assert.equal(store.values.size, 0);
  for (const value of ['{', 'null', '1', '{"via":"u_abc"}', JSON.stringify({ via: 'evil\r\nX: 1', ...AGENT, at: NOW })]) {
    store.values.set('noah-link-via', value);
    assert.deepEqual(noahLinkViaHeaders({ agentId: 'agent-1' }, NOW, store), {}, value);
  }
  const fail = () => { throw new Error('blocked'); };
  const blocked = { getItem: fail, setItem: fail, removeItem: fail };
  assert.equal(rememberNoahLinkVia('u_abc', AGENT, NOW, blocked), false);
  assert.deepEqual(noahLinkViaHeaders({ agentId: 'agent-1' }, NOW, blocked), {});
  forgetNoahLinkVia(NOW, blocked);
  assert.equal(rememberNoahLinkVia('u_abc', AGENT, NOW, null), false);
  assert.deepEqual(noahLinkViaHeaders({ agentId: 'agent-1' }, NOW, null), {});
});

// ---- 数える（本物の migration で作った DB） ----

const migrate = (sqlite, name) => { for (const statement of read(`drizzle/${name}`).split('--> statement-breakpoint')) if (statement.trim()) sqlite.exec(statement); };

/** D1 と同じ呼び方。batch は、1 つの取引として入れる（1 つでも落ちたら、全部を戻す）。 */
function d1(sqlite) {
  const make = (sql, args = []) => ({
    bind: (...values) => make(sql, values),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    run: async () => sqlite.prepare(sql).run(...args),
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    now: () => sqlite.prepare(sql).run(...args),
  });
  return {
    prepare: sql => make(sql),
    batch: async statements => {
      sqlite.exec('BEGIN');
      try { const results = statements.map(statement => statement.now()); sqlite.exec('COMMIT'); return results; }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
}

function useFixture({ open = true, uses = true, stats = true, ...overrides } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  migrate(sqlite, '0021_sites_schema_convergence.sql');
  if (stats) migrate(sqlite, '0075_noah_link_page_stats.sql');
  if (uses) migrate(sqlite, '0107_noah_link_page_uses.sql');
  const add = sqlite.prepare("INSERT INTO sky_tool_packages (package_key, tool_id, version, user_id, manifest, manifest_sha256, status, created_at, updated_at) VALUES (?, ?, '1.0.0', 'author', '{}', ?, 'verified', 1, 1)");
  add.run('agent-1@1.0.0', 'agent-1', SHA);
  add.run('agent-off-page@1.0.0', 'agent-off-page', OTHER_SHA);
  const db = d1(sqlite), calls = { db: 0, page: 0, read: 0 };
  let now = NOW;
  const countable = noahLinkPageCountable({ agents: [{ id: 'agent-1', name: 'Agent 1', summary: '', href: '/noah' }], links: [], order: 'agents-first' });
  const recorder = createNoahLinkUseRecorder({
    open,
    db: () => { calls.db++; return db; },
    readPage: async handle => { calls.page++; return handle === 'a_b_c' ? { owner: OWNER, ownerHash: await sha256Hex(OWNER), countable } : null; },
    now: () => now,
    ...overrides,
  });
  const send = (use = {}, via = 'u_a_b_c') => recorder(new Request('https://avoado.si/api/noah/launch', {
    method: 'POST', body: JSON.stringify({ prompt: 'private prompt text' }),
    headers: { 'X-Forwarded-For': '203.0.113.9', Cookie: 'session=secret', 'User-Agent': 'Mozilla/5.0', ...(via === null ? {} : { [NOAH_LINK_VIA_HEADER]: via }) },
  }), () => { calls.read++; return use && { entry: 'launch', requestId: 'request-1', user: USER, manifestSha256: SHA, acceptedAt: now, ...use }; });
  const rows = () => sqlite.prepare('SELECT day, item, count FROM noah_link_page_stats ORDER BY day, item').all().map(row => ({ ...row }));
  const fingerprints = () => sqlite.prepare('SELECT count(*) AS n FROM noah_link_page_uses').get().n;
  return { sqlite, db, calls, send, rows, fingerprints, setNow: value => { now = value; } };
}
const used = count => [{ day: '2026-12-25', item: 'used:agent-1', count }];

void test('使われた: 同じ依頼を 2 回送っても 1。別の依頼・別の入口の依頼は、別に数える', async () => {
  const f = useFixture();
  await f.send();
  await f.send();
  assert.deepEqual(f.rows(), used(1));
  assert.equal(f.fingerprints(), 1);
  await f.send({ requestId: 'request-2' });
  assert.deepEqual(f.rows(), used(2));
  await f.send({ entry: 'delegation' });
  assert.deepEqual(f.rows(), used(3));
});

void test('使われた: 同じ依頼が同時に来ても 1。日をまたいだ再送でも増えない', async () => {
  const f = useFixture();
  await Promise.all(Array.from({ length: 8 }, () => f.send()));
  assert.deepEqual(f.rows(), used(1));
  f.setNow(NOW + 20 * 60 * 60 * 1000);
  await f.send({ acceptedAt: NOW });
  assert.deepEqual(f.rows(), used(1));
});

void test('使われた: にせの Agent・載っていない Agent・無いページ・持ち主自身の利用は 0', async () => {
  const f = useFixture();
  await f.send({ manifestSha256: FAKE_SHA });
  await f.send({ manifestSha256: OTHER_SHA });
  await f.send({}, 'u_someone');
  await f.send({ user: OWNER });
  await f.send(null);
  assert.deepEqual(f.rows(), []);
  assert.equal(f.fingerprints(), 0);
});

void test('使われた: 24 時間を過ぎた印と、別の Agent へ移った後の依頼では、数が増えない（印の持ち方から通しで）', async () => {
  const f = useFixture();
  const send = (requestId, manifestSha256, store) => f.send({ requestId, manifestSha256 }, noahLinkViaHeaders({ manifestSha256 }, NOW, store)[NOAH_LINK_VIA_HEADER] ?? null);
  const late = storage(), moved = storage(), fresh = storage();
  rememberNoahLinkVia('u_a_b_c', AGENT, NOW - DAY, late);
  await send('late', SHA, late);
  rememberNoahLinkVia('u_a_b_c', AGENT, NOW, moved);
  rememberNoahLinkVia(null, { agentId: 'agent-off-page', manifestSha256: OTHER_SHA }, NOW, moved);
  await send('moved', OTHER_SHA, moved);
  await send('back', SHA, moved);
  assert.deepEqual(f.rows(), []);
  // 同じ形の、時間の中の印なら 1 増える（上の 0 が、別の理由による物でない事）。
  rememberNoahLinkVia('u_a_b_c', AGENT, NOW, fresh);
  await send('fresh', SHA, fresh);
  assert.deepEqual(f.rows(), used(1));
});

void test('使われた: 見出しが無い・形が違う時は、DB にも依頼の記録にも触らない', async () => {
  const f = useFixture();
  for (const via of [null, '', 'trial-300', 'a_b_c', 'u_A_b_c', 'u_noah', 'u_a_b_c, u_a_b_c']) await f.send({}, via);
  assert.deepEqual(f.calls, { db: 0, page: 0, read: 0 });
  assert.deepEqual(f.rows(), []);
});

void test('使われた: 受け付けから 24 時間を過ぎた依頼の再送は 0', async () => {
  const f = useFixture();
  await f.send({ acceptedAt: NOW - DAY });
  assert.deepEqual(f.rows(), []);
  await f.send({ acceptedAt: NOW - DAY + 1 });
  assert.deepEqual(f.rows(), used(1));
});

void test("切り替え: 'on' の時だけ開く。閉じている時は DB に触らない", async () => {
  assert.equal(noahLinkUseOpen('on'), true);
  for (const value of ['1', 'true', '', 'ON', ' on', undefined, null, true]) assert.equal(noahLinkUseOpen(value), false, String(value));
  const f = useFixture({ open: false });
  await f.send();
  assert.deepEqual(f.calls, { db: 0, page: 0, read: 0 });
  assert.deepEqual(f.rows(), []);
  const server = read('lib/noah-link-use-server.ts');
  assert.match(server, /open: open\(\)/);
  assert.match(server, /if \(open\(\)\) await sweepNoahLinkUses/);
});

void test('記録が止まっていても、例外を外へ出さない。数だけが増えて指紋が無い、という半端も残らない', async () => {
  const missing = useFixture({ uses: false });
  await missing.send();
  assert.deepEqual(missing.rows(), []);
  assert.equal(await noahLinkUsesReady(missing.db), false);
  const noStats = useFixture({ stats: false });
  await noStats.send();
  assert.equal(noStats.fingerprints(), 0);
  assert.equal(await noahLinkUsesReady(noStats.db), true);
  const fail = () => { throw new Error('D1 unavailable'); };
  for (const broken of [{ db: fail }, { readPage: fail }, { readPage: async () => fail() }, { waitUntil: fail }]) await useFixture(broken).send();
  const recorder = createNoahLinkUseRecorder({ open: true, db: fail, readPage: fail });
  await recorder(new Request('https://avoado.si/', { headers: { [NOAH_LINK_VIA_HEADER]: 'u_a_b_c' } }), fail);
});

void test('応答を待たせない: waitUntil がある時は、数え終わる前に戻る', async () => {
  /** @type {Promise<unknown> | undefined} */
  let work;
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const f = useFixture({ waitUntil: value => { work = value; }, readPage: async () => { await held; return null; } });
  await f.send();
  assert.ok(work instanceof Promise);
  release();
  await work;
});

void test('1 分の上限: 1 つの住所で 600 を超えた分は数えない。次の 1 分はまた数える', async () => {
  const f = useFixture();
  assert.equal(NOAH_LINK_HITS_PER_MINUTE, 600);
  for (let n = 0; n < NOAH_LINK_HITS_PER_MINUTE + 5; n++) await f.send({ requestId: `request-${n}` });
  assert.deepEqual(f.rows(), used(NOAH_LINK_HITS_PER_MINUTE));
  assert.equal(f.fingerprints(), NOAH_LINK_HITS_PER_MINUTE);
  f.setNow(NOW + 60_000);
  await f.send({ requestId: 'next-minute' });
  assert.deepEqual(f.rows(), used(NOAH_LINK_HITS_PER_MINUTE + 1));
});

void test('残す物: 使った人の番号・IP・Cookie・依頼の文・依頼の番号が、どの表にも無い', async () => {
  const f = useFixture();
  await f.send();
  assert.deepEqual(f.rows(), used(1));
  const columns = f.sqlite.prepare('PRAGMA table_info(noah_link_page_uses)').all().map(column => column.name);
  assert.deepEqual(columns, ['use_hash', 'day']);
  const tables = f.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(row => row.name);
  const everything = tables.map(name => JSON.stringify(f.sqlite.prepare(`SELECT * FROM "${String(name)}"`).all())).join('\n');
  assert.ok(everything.includes('used:agent-1'));
  for (const secret of [USER, await sha256Hex(USER), OWNER, '203.0.113.9', 'session=secret', 'Mozilla', 'private prompt', 'request-1', 'a_b_c']) assert.ok(!everything.includes(secret), secret);
});

void test('公開の口: used:<番号> を送っても数が増えない', async () => {
  const f = useFixture();
  assert.equal(noahLinkUseItem('agent-1'), 'used:agent-1');
  for (const item of ['used:x', 'used:agent-1']) assert.equal(isNoahLinkStatsItem(item), false);
  // 載せる物の一覧に紛れていても、形の検査で止まる。
  const api = createNoahLinkPageHitApi({ db: () => f.db, readPage: async () => ({ ownerHash: 'f'.repeat(64), countable: new Set(['view', 'used:agent-1']) }), now: () => NOW });
  const hit = item => api(new Request('https://avoado.si/api/noah/link-page/hit', { method: 'POST', body: JSON.stringify({ handle: 'a_b_c', item }), headers: { 'User-Agent': 'Mozilla/5.0 (iPhone)' } }));
  assert.equal((await hit('used:agent-1')).status, 204);
  assert.deepEqual(f.rows(), []);
  await hit('view');
  assert.deepEqual(f.rows(), [{ day: '2026-12-25', item: 'view', count: 1 }]);
});

// ---- migration と、期限を過ぎた指紋 ----

void test('migration 0107: 2 回流しても定義が変わらない。両方の系列で同じ。足すだけ', () => {
  const name = '0107_noah_link_page_uses.sql';
  assert.equal(read(`drizzle/${name}`), read(`drizzle-main/${name}`));
  const statements = read(`drizzle/${name}`).replace(/^\s*--.*$/gmu, '');
  assert.doesNotMatch(statements, /\b(?:DROP|DELETE|UPDATE|ALTER|INSERT)\b/iu);
  const sqlite = new DatabaseSync(':memory:');
  const schema = () => sqlite.prepare('SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name').all().map(row => ({ ...row }));
  migrate(sqlite, name);
  const first = schema();
  migrate(sqlite, name);
  assert.deepEqual(schema(), first);
  assert.deepEqual(first.filter(row => row.sql).map(row => row.name), ['noah_link_page_uses_day', 'noah_link_page_uses']);
});

void test('掃除: 40 日を過ぎた指紋だけを、1 回に 500 行まで消す。数は消さない', async () => {
  assert.equal(NOAH_LINK_USE_KEEP_DAYS, 40);
  assert.equal(NOAH_LINK_USE_SWEEP_LIMIT, 500);
  const f = useFixture();
  const add = f.sqlite.prepare('INSERT INTO noah_link_page_uses (use_hash, day) VALUES (?, ?)');
  for (let n = 0; n < 620; n++) add.run(n.toString(16).padStart(64, '0'), '2026-11-14');
  add.run('e'.repeat(64), '2026-11-15');
  add.run('f'.repeat(64), '2026-12-25');
  f.sqlite.prepare("INSERT INTO noah_link_page_stats (owner_hash, day, item, count) VALUES (?, '2026-01-01', 'used:agent-1', 7)").run('f'.repeat(64));
  await sweepNoahLinkUses(f.db, NOW);
  assert.equal(f.fingerprints(), 122);
  await sweepNoahLinkUses(f.db, NOW);
  await sweepNoahLinkUses(f.db, NOW);
  assert.deepEqual(f.sqlite.prepare('SELECT day FROM noah_link_page_uses ORDER BY day').all().map(row => row.day), ['2026-11-15', '2026-12-25']);
  assert.deepEqual(f.rows(), [{ day: '2026-01-01', item: 'used:agent-1', count: 7 }]);
});

// ---- 依頼の入口 ----

void test('launch: つなぐだけ・失敗した依頼では数えない。受け付けた run だけを、サーバーの記録の値で渡す', async t => {
  const f = await launchFixture(t);
  assert.equal((await f.approved()).status, 200);
  const uses = [];
  const api = createNoahLaunchApi({ ...f.deps, linkUse: async (request, readUse) => { uses.push(await readUse()); } });
  const post = async body => api(await f.post(buyer, body, '/api/noah/launch'));
  const connect = { action: 'connect', id: randomUUID(), deviceId: f.base.deviceId, agentId: `release-${f.p.manifestSha256}` };
  assert.equal((await post(connect)).status, 202);
  const { command } = await f.poll();
  await f.finish(command, { state: 'succeeded', execution: { image: `sha256:${'a'.repeat(64)}` } });
  const run = { action: 'run', id: randomUUID(), deviceId: f.base.deviceId, connectionId: connect.id, prompt: 'Synthetic request' };
  assert.equal((await post({ ...run, connectionId: randomUUID() })).status, 409);
  assert.equal((await post({ ...run, prompt: ' ' })).status, 400);
  assert.deepEqual(uses, []);
  const accepted = await post(run);
  assert.equal(accepted.status, 202);
  const { createdAt } = await accepted.json();
  assert.deepEqual(uses, [{ entry: 'launch', requestId: run.id, user: buyer, manifestSha256: f.p.manifestSha256, acceptedAt: createdAt }]);
  assert.equal((await post({ action: 'stop', id: run.id })).status, 200);
  assert.equal(uses.length, 1);
  // 数える所が例外を出しても（その場でも、後からでも）、依頼は受け付けたまま。
  for (const linkUse of [() => { throw new Error('sync'); }, async () => { throw new Error('async'); }]) {
    const broken = createNoahLaunchApi({ ...f.deps, linkUse });
    assert.equal((await broken(await f.post(buyer, { ...run, id: randomUUID() }, '/api/noah/launch'))).status, 202);
  }
});

void test('launch から通しで: ページから来た依頼 1 件で 1 増え、同じ依頼の再送では増えない', async t => {
  const f = await launchFixture(t);
  assert.equal((await f.approved()).status, 200);
  const connection = await f.connect();
  for (const name of ['0075_noah_link_page_stats.sql', '0107_noah_link_page_uses.sql']) migrate(f.sqlite, name);
  const { tool_id: agentId } = f.sqlite.prepare('SELECT tool_id FROM sky_tool_packages WHERE manifest_sha256 = ?').get(f.p.manifestSha256);
  const linkUse = createNoahLinkUseRecorder({ open: true, db: () => f.db, readPage: async () => ({ owner: 'author-fixture', ownerHash: 'f'.repeat(64), countable: new Set([`agent:${agentId}`]) }) });
  const api = createNoahLaunchApi({ ...f.deps, linkUse });
  const body = { action: 'run', id: randomUUID(), deviceId: f.base.deviceId, connectionId: connection.id, prompt: 'Synthetic request' };
  const store = storage();
  rememberNoahLinkVia('u_a_b_c', { agentId, manifestSha256: f.p.manifestSha256 }, Date.now(), store);
  for (let n = 0; n < 2; n++) {
    const request = await f.post(buyer, body, '/api/noah/launch');
    for (const [name, value] of Object.entries(noahLinkViaHeaders({ manifestSha256: f.p.manifestSha256 }, Date.now(), store))) request.headers.set(name, value);
    assert.equal((await api(request)).status, 202);
  }
  assert.deepEqual(f.sqlite.prepare('SELECT item, count FROM noah_link_page_stats').all().map(row => ({ ...row })), [{ item: `used:${agentId}`, count: 1 }]);
});

void test('委任の入口: 承認が通って prepared になった後だけ数える。Agent の版は、サーバーの記録から渡す', () => {
  const source = read('app/api/sky/a2a-delegations/[id]/route.ts');
  assert.equal(source.split('noahLinkUseRecorder()').length, 2);
  const approve = source.indexOf('.approve(owner, id,'), count = source.indexOf('noahLinkUseRecorder()'), cancel = source.indexOf("input.action === 'cancel'");
  assert.ok(approve > 0 && approve < count && count < cancel);
  assert.match(source, /delegation\?\.state === 'prepared' && current\.packageRuntimeBindingId/);
  assert.match(source, /manifestSha256: binding\.manifestSha256/);
});
