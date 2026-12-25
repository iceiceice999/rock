// 管理者用の Agent の棚（W-noah-eye-9・R-noah-eye-16。受入の条件 10）。手元の記憶の中の D1 だけで確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import { createNoahAgentStageStore, NOAH_OPERATOR_AGENTS } from '../lib/noah-agent-stages.ts';
import { createNoahOperatorDesk } from '../lib/noah-operator-desk.ts';
import { noahIsOperator } from '../lib/noah-operator.ts';
import { noahValuation } from '../lib/noah-agent-worth.ts';
import { valuationLine, valuationRows } from '../lib/eye/operations.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const ORIGIN = 'https://noah.test', API = ORIGIN + '/api/noah/eve-revenue';
const OPERATOR = 'operator-1', OTHER = 'operator-2', NOW = Date.UTC(2026, 11, 25, 3, 0, 0);
const file = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const DDL = file('drizzle/0106_noah_agent_stages.sql');
const LISTED = { id: 'listed-agent', name: '掲載中', note: '', ready: true, listing: 'pkg@1' };

function world(t, { table = true, listed = async () => true } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  if (table) sql.exec(DDL);
  const { db } = d1(sql);
  const w = { sql, who: OPERATOR, touched: 0, listed };
  const desk = createNoahOperatorDesk({
    operator: async () => (w.who && await noahIsOperator(w.who, { NOAH_REVIEWER_USER_IDS: `${OPERATOR},${OTHER}` }) ? w.who : null),
    automation: async () => { w.touched++; return []; },
    store: () => { w.touched++; return createNoahAgentStageStore({ db }); },
    listed: (key) => w.listed(key),
    agents: [...NOAH_OPERATOR_AGENTS, LISTED], now: () => NOW,
  });
  const answer = async (request) => { const r = await desk(request); return { status: r.status, body: await r.json() }; };
  w.get = (view) => answer(new Request(`${API}?view=${view}`));
  w.post = async (body, headers = {}) => answer(new Request(API + '?view=shelf', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { origin: ORIGIN, 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(w.who ?? ''), ...headers } }));
  w.raise = (agentId, from, to, headers) => w.post({ action: 'raise', agentId, from, to, confirm: true }, headers);
  w.rows = () => sql.prepare('SELECT * FROM noah_agent_stages ORDER BY raised_at, stage').all().map((r) => ({ ...r }));
  w.agent = async (id) => (await w.get('shelf')).body.agents.find((a) => a.id === id);
  return w;
}

void test('migration: 2 回流しても定義が変わらず、2 つの置き場所が同じ。消す文が無い', (t) => {
  assert.equal(file('drizzle-main/0106_noah_agent_stages.sql'), DDL);
  assert.doesNotMatch(DDL.replace(/^--.*$/gm, ''), /\b(DROP|DELETE|UPDATE|ALTER)\b/i);
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  const shape = () => JSON.stringify(sql.prepare('SELECT name, sql FROM sqlite_master ORDER BY name').all());
  sql.exec(DDL); const first = shape(); sql.exec(DDL); assert.equal(shape(), first);
});

void test('棚: 3 つの Agent が「自分たちだけ」から始まる。設計中の物は上げられない', async (t) => {
  const w = world(t), { status, body } = await w.get('shelf');
  assert.equal(status, 200);
  assert.deepEqual(body.agents.slice(0, 3).map((a) => [a.id, a.stage, a.stageLabel, a.next?.stage ?? null]),
    [['eve-revenue', 'self', '自分たちだけ', 'invited'], ['agent-valuation', 'self', '自分たちだけ', 'invited'], ['field-finder', 'self', '自分たちだけ', null]]);
  assert.match(body.agents[2].note, /設計中。まだ動かせません/);
  assert.deepEqual([(await w.raise('field-finder', 'self', 'invited')).status, w.rows().length], [409, 0]);
});

void test('受入 10: 運営者でない人には、どの口も・無い口も、同じ 404。何も読まない', async (t) => {
  const w = world(t);
  for (const who of [null, 'member-1', 'noah-browser:' + OPERATOR]) {
    w.who = who;
    const answers = [await w.get('shelf'), await w.get('automation'), await w.get('nothing'), await w.raise('eve-revenue', 'self', 'invited')];
    for (const a of answers) assert.deepEqual(a, { status: 404, body: { error: 'not_found' } });
  }
  assert.equal(w.touched, 0);
  assert.equal(w.rows().length, 0);
  // 本人の確かめが落ちた時も、同じ 404。
  const broken = createNoahOperatorDesk({ operator: async () => { throw Error('auth'); } });
  assert.equal((await broken(new Request(API + '?view=shelf'))).status, 404);
});

void test('上げる: いつ・だれが上げたかが残る。上げた人の番号は返さない', async (t) => {
  const w = world(t), done = await w.raise('eve-revenue', 'self', 'invited');
  assert.deepEqual([done.status, done.body.changed], [200, true]);
  assert.deepEqual(w.rows(), [{ agent_id: 'eve-revenue', stage: 'invited', listing_key: null, raised_by: await ownerScopeFor(OPERATOR), raised_at: NOW }]);
  const mine = await w.agent('eve-revenue');
  assert.deepEqual([mine.stage, mine.raisedAt, mine.raisedByMe], ['invited', NOW, true]);
  w.who = OTHER;
  assert.equal((await w.agent('eve-revenue')).raisedByMe, false);
  assert.doesNotMatch(JSON.stringify((await w.get('shelf')).body), new RegExp(OPERATOR));
  assert.equal((await w.agent('agent-valuation')).stage, 'self');
});

void test('同時に 2 回押しても、1 段だけ・1 行だけ', async (t) => {
  const w = world(t);
  const both = await Promise.all([w.raise('listed-agent', 'self', 'invited'), w.raise('listed-agent', 'self', 'invited')]);
  assert.deepEqual(both.map((a) => a.status), [200, 200]);
  assert.equal(both.filter((a) => a.body.changed).length, 1);
  assert.equal(w.rows().length, 1);
  const again = await w.raise('listed-agent', 'self', 'invited');
  assert.deepEqual([again.status, again.body.changed, w.rows().length], [200, false, 1]);
  assert.equal((await w.agent('listed-agent')).stage, 'invited');
});

void test('段は飛ばせない・下げられない・古い画面からは上がらない', async (t) => {
  const w = world(t);
  for (const [from, to] of [['self', 'public'], ['invited', 'self'], ['public', 'self'], ['self', 'self'], ['public', 'public'], ['x', 'invited'], ['self', '__proto__']]) assert.equal((await w.raise('listed-agent', from, to)).status, 400);
  // 段を偽っても、前の段の行が無ければ上がらない。
  assert.equal((await w.raise('listed-agent', 'invited', 'public')).status, 409);
  // 保存の文だけを呼んでも、飛ばせない。
  assert.equal(await createNoahAgentStageStore({ db: d1(w.sql).db }).raise({ agentId: 'listed-agent', stage: 'public', listing: 'pkg@1', raisedBy: await ownerScopeFor(OPERATOR), raisedAt: NOW }), false);
  assert.equal(w.rows().length, 0);
  await w.raise('listed-agent', 'self', 'invited'); await w.raise('listed-agent', 'invited', 'public');
  assert.equal((await w.raise('listed-agent', 'self', 'invited')).status, 409);
  assert.deepEqual([(await w.agent('listed-agent')).stage, w.rows().length], ['public', 2]);
});

void test('一般は、掲載の検査を通った物だけ', async (t) => {
  const w = world(t, { listed: async () => false });
  await w.raise('eve-revenue', 'self', 'invited'); await w.raise('listed-agent', 'self', 'invited');
  for (const id of ['eve-revenue', 'listed-agent']) {
    assert.deepEqual((await w.raise(id, 'invited', 'public')), { status: 409, body: { error: 'not-listed' } });
    const view = await w.agent(id); assert.equal(view.next, null); assert.match(view.blocked, /掲載の検査/);
  }
  // 検査が読めない時は、上げない。棚は読める。
  w.listed = async () => { throw Error('D1 down'); };
  assert.equal((await w.raise('listed-agent', 'invited', 'public')).status, 503);
  assert.equal((await w.get('shelf')).status, 200);
  const seen = []; w.listed = async (key) => { seen.push(key); return true; };
  assert.equal((await w.raise('listed-agent', 'invited', 'public')).status, 200);
  assert.deepEqual([...new Set(seen)], ['pkg@1']);
  assert.equal(w.rows().at(-1).listing_key, 'pkg@1');
});

void test('表が無い本番でも、棚は読めて、上げる操作だけが断られる', async (t) => {
  const w = world(t, { table: false }), { status, body } = await w.get('shelf');
  assert.deepEqual([status, body.recordReady], [200, false]);
  assert.ok(body.agents.every((a) => a.stage === 'self' && a.next === null));
  assert.match(body.agents[0].blocked, /表がまだ無い/);
  assert.deepEqual(await w.raise('eve-revenue', 'self', 'invited'), { status: 503, body: { error: 'setup-required' } });
});

void test('書く口: よその頁・違う本人・壊れた中身・確かめ無しを断る', async (t) => {
  const w = world(t), ok = { action: 'raise', agentId: 'eve-revenue', from: 'self', to: 'invited' };
  assert.equal((await w.raise('eve-revenue', 'self', 'invited', { origin: 'https://evil.test' })).status, 403);
  assert.equal((await w.raise('eve-revenue', 'self', 'invited', { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await w.raise('eve-revenue', 'self', 'invited', { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await w.raise('eve-revenue', 'self', 'invited', { [OWNER_SCOPE_HEADER]: await ownerScopeFor(OTHER) })).status, 409);
  for (const body of ['{', '[]', 'null', { ...ok }, { ...ok, confirm: true, agentId: 'nobody' }]) assert.equal((await w.post(body)).status, 400);
  assert.equal((await w.post({ ...ok, confirm: true, pad: 'x'.repeat(600) })).status, 413);
  assert.equal(w.rows().length, 0);
});

void test('査定額: 試算と書き、約束の額にしない。出せない時に 0 円と書かない', () => {
  const good = noahValuation({ monthlyNetYen: Array(12).fill(10000), topBuyerShare: null }), none = noahValuation({ monthlyNetYen: [], topBuyerShare: null });
  assert.equal(good.ok, true); assert.equal(none.ok, false);
  const rows = valuationRows([{ agentId: 'a', version: 2, title: '新', worth: { whole: good } }, { agentId: 'a', version: 1, title: '旧', worth: { whole: good } }, { agentId: 'b', version: 1, title: '乙', worth: { whole: none } }]);
  assert.deepEqual(rows.map((r) => [r.title, r.midYen]), [['新', good.midYen], ['乙', null]]);
  assert.match(valuationLine(rows[0]), /試算 [\d,]+ 円（幅 /);
  assert.doesNotMatch(valuationLine(rows[1]), /\d+ 円/);
  assert.match(file('lib/eye/operations.ts'), /売れる額や、受け取れる額の約束ではありません/);
});

void test('入口: view がある時だけ棚の口へ、無い時は今までの収益 Agent の口へ', async () => {
  const route = loadRouteFixture(new URL('../app/api/noah/eve-revenue/route.ts', import.meta.url), new Map([
    ['@/lib/eve-revenue-server', { revenueRequest: async () => new Response('revenue') }],
    ['@/lib/noah-operator-desk-server', { operatorDeskRequest: async () => new Response('desk') }],
  ]));
  for (const call of [route.GET, route.POST]) {
    assert.equal(await (await call(new Request(API))).text(), 'revenue');
    assert.equal(await (await call(new Request(API + '?view=shelf'))).text(), 'desk');
  }
});
