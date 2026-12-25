// 応援（作業票 284）。明細に 1 行 → 寄港日の月の明細でまとめて 1 回の請求 → 作った人に実費を引いた額（会社の取り分 0） → お礼のニューロン。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { akiraFixture, REVIEWER } from './fixtures/noah/akira.mjs';
import { readPoolConfig, POOL_SYSTEM } from '../lib/noah-compute-pool-config.ts';
import { createPointsLedger } from '../lib/noah-compute-points.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import {
  NOAH_SUPPORT_MAX_MINOR, NOAH_SUPPORT_THANKS_DAILY_CAP, noahSupportAmountOk, noahSupportChargeMinor, noahSupportThanksNeurons, NOAH_SUPPORT_PSP_BPS, parseNoahSupportFlag,
} from '../lib/noah-support.ts';

const POOL_SQL = readFileSync(new URL('../drizzle/0067_noah_compute_pool.sql', import.meta.url), 'utf8');
const SUPPORT_SQL = readFileSync(new URL('../drizzle/0086_noah_supports.sql', import.meta.url), 'utf8');
const PUBLIC_SQL = readFileSync(new URL('../drizzle/0103_noah_public_agents.sql', import.meta.url), 'utf8');
const POOL = readPoolConfig({ NOAH_COMPUTE_POOL: 'on' });
const AGENT = 'tool-agent-1';
const CREATOR = 'creator-1';
const FAN = 'fan-1';
const DAY = 86_400_000;
let requests = 0;
const request = () => `10000000-0000-4000-8000-${String(++requests).padStart(12, '0')}`;

function facts(map = { [AGENT]: CREATOR }) {
  return { agent: async (ref) => ({ maker: map[ref] ?? null, companyRun: ref === 'company-agent' }) };
}

function supportFixture(t, options = {}) {
  const f = akiraFixture(t, { agentFacts: facts(options.makers), support: options.support === undefined ? { open: true, pool: POOL } : options.support, testRules: options.testRules });
  f.sql.exec(POOL_SQL.replaceAll('--> statement-breakpoint', ''));
  if (options.table !== false) f.sql.exec(SUPPORT_SQL.replaceAll('--> statement-breakpoint', ''));
  if (options.publicTable !== false) f.sql.exec(PUBLIC_SQL.replaceAll('--> statement-breakpoint', ''));
  const give = (who, amount, agentRef = AGENT, id = request(), extra = {}) => f.post(who, { action: 'support.create', request: id, agentRef, amount, ...extra });
  const ready = async (who, capMinor = 3_000) => {
    f.method(who);
    assert.equal((await f.post(who, { action: 'settings', capMinor })).status, 200);
  };
  const ledger = createPointsLedger(f.db, POOL);
  const neurons = async (who) => (await ledger.balance(await ownerScopeFor(who), f.deps.now())).total;
  const grants = async (who) => f.sql.prepare("SELECT amount, ref, counterparty FROM noah_compute_point_ops WHERE owner_scope=? AND kind='grant' ORDER BY created_at, rowid").all(await ownerScopeFor(who));
  return { ...f, give, ready, neurons, grants };
}

void test('the thanks formula: floor(yen ÷ 157 ÷ 0.000011 × 1%)', () => {
  assert.equal(noahSupportThanksNeurons(1), 5);
  assert.equal(noahSupportThanksNeurons(100), 579);
  assert.equal(noahSupportThanksNeurons(500), 2_895);
  assert.equal(noahSupportThanksNeurons(NOAH_SUPPORT_MAX_MINOR), 579_038);
  assert.equal(noahSupportThanksNeurons(0), 0);
  assert.equal(noahSupportAmountOk(1), true);
  assert.equal(noahSupportAmountOk(0), false);
  assert.equal(noahSupportAmountOk(1.5), false);
  assert.equal(noahSupportAmountOk(NOAH_SUPPORT_MAX_MINOR + 1), false);
  assert.equal(parseNoahSupportFlag({}), false);
  assert.equal(parseNoahSupportFlag({ NOAH_SUPPORT: 'true' }), false);
  assert.equal(parseNoahSupportFlag({ NOAH_SUPPORT: 'on' }), true);
});

void test('closed: the entrance is 404 and nothing is written', async (t) => {
  for (const options of [{ support: { open: false, pool: POOL } }, { support: null }, { table: false }]) {
    const f = supportFixture(t, options);
    await f.ready(FAN);
    assert.equal((await f.call(FAN, 'GET', `?support=${AGENT}`)).status, 404);
    assert.equal((await f.give(FAN, 100)).status, 404);
    assert.equal((await f.post(FAN, { action: 'support.summary', agentRef: AGENT })).status, 404);
    assert.equal((await f.operator({ action: 'support.settle' })).status, 404);
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_lines').get().n, 0);
  }
  // アキラ決済が閉じている時も、閉じる。
  const closed = akiraFixture(t, { open: false, agentFacts: facts(), support: { open: true, pool: POOL } });
  closed.sql.exec(SUPPORT_SQL.replaceAll('--> statement-breakpoint', ''));
  assert.equal((await closed.call(FAN, 'GET', `?support=${AGENT}`)).status, 404);
  assert.equal((await closed.post(FAN, { action: 'support.create', request: request(), agentRef: AGENT, amount: 100 })).status, 404);
});

void test('1 yen becomes one open line with the company take 0 and the fee on the creator', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN);
  const created = await f.give(FAN, 1);
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.equal(created.body.support.state, 'pending');
  assert.equal(created.body.support.thanksNeurons, 5);
  const lines = f.sql.prepare('SELECT * FROM noah_akira_lines').all();
  assert.equal(lines.length, 1);
  assert.deepEqual(
    { kind: lines[0].kind, amount: lines[0].amount_minor, creator: lines[0].creator_owner_id, take: lines[0].take_bps, bearer: lines[0].psp_bearer, state: lines[0].state, statement: lines[0].statement_id },
    { kind: 'purchase', amount: 1, creator: CREATOR, take: 0, bearer: 'creator', state: 'open', statement: null },
  );
  assert.equal(JSON.parse(lines[0].detail).support, true);
  // その場で請求しない（明細も、集金も無い）。
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_statements').get().n, 0);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_collections').get().n, 0);
  const summary = (await f.call(FAN, 'GET', `?support=${AGENT}`)).body;
  assert.deepEqual({ total: summary.totalMinor, people: summary.people, mine: summary.mineMinor, can: summary.canSupport }, { total: 1, people: 1, mine: 1, can: true });
  // 次の月の寄港日は、まだ知らせる時ではない。日も、日の手がかりも返さない（R-noah-port-day-02）。
  assert.equal(Object.keys(summary).some((key) => /portday/iu.test(key)), false);
});

void test('the same request twice writes one support; a different body with the same id is refused', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN);
  const id = request();
  assert.equal((await f.give(FAN, 300, AGENT, id)).status, 200);
  const again = await f.give(FAN, 300, AGENT, id);
  assert.equal(again.status, 200);
  assert.equal(again.body.duplicate, true);
  assert.equal((await f.give(FAN, 301, AGENT, id)).status, 409);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supports').get().n, 1);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_lines').get().n, 1);
});

void test('own agent and an agent without a creator are 403; over the limits is 409', async (t) => {
  const f = supportFixture(t, { makers: { [AGENT]: CREATOR, 'company-agent': 'eve' } });
  await f.ready(CREATOR);
  await f.ready(FAN);
  assert.equal((await f.give(CREATOR, 100)).status, 403);
  assert.equal((await f.give(FAN, 100, 'outside-agent')).status, 403);
  assert.equal((await f.give(FAN, 100, 'company-agent')).status, 403);
  assert.equal((await f.give(FAN, NOAH_SUPPORT_MAX_MINOR + 1)).status, 409);
  assert.equal((await f.give(FAN, 3_001)).status, 409);
  assert.equal((await f.give(FAN, 0)).status, 400);
  assert.equal((await f.give(FAN, 1.5)).status, 400);
  // 月の上限が無い人は、応援できない。
  const other = 'fan-2';
  f.method(other);
  assert.equal((await f.give(other, 100)).status, 409);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_lines').get().n, 0);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supports').get().n, 0);
  const summary = (await f.call(CREATOR, 'GET', `?support=${AGENT}`)).body;
  assert.deepEqual({ can: summary.canSupport, reason: summary.reason }, { can: false, reason: 'own_agent' });
});

void test('two supports at the same time never pass the monthly cap together', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN, 3_000);
  const results = await Promise.all([f.give(FAN, 2_000), f.give(FAN, 2_000), f.give(FAN, 2_000)]);
  assert.deepEqual(results.map(r => r.status).sort((a, b) => a - b), [200, 409, 409]);
  assert.equal(f.sql.prepare("SELECT COALESCE(SUM(amount_minor), 0) AS n FROM noah_akira_lines WHERE state <> 'void'").get().n, 2_000);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supports').get().n, 1);
});

void test('a failed batch writes neither the line nor the support', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN);
  f.hooks.failBatch = (_n, _index, query) => query.includes('INSERT INTO noah_supports');
  assert.equal((await f.give(FAN, 100)).status, 503);
  f.hooks.failBatch = null;
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_lines').get().n, 0);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supports').get().n, 0);
});

void test('cancel works before the charge and not after', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN);
  const first = (await f.give(FAN, 200)).body.support;
  assert.equal((await f.post('stranger', { action: 'support.cancel', support: first.id })).status, 404);
  const cancelled = await f.post(FAN, { action: 'support.cancel', support: first.id });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.support.state, 'cancelled');
  assert.equal(cancelled.body.summary.totalMinor, 0);
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_lines').get().state, 'void');
  assert.equal((await f.post(FAN, { action: 'support.cancel', support: first.id })).body.duplicate, true);

  // 請求の手続き（明細）に入った後は、取り消せない。
  const second = (await f.give(FAN, 900)).body.support;
  f.advance(40 * DAY);
  assert.equal((await f.operator({ action: 'close', month: '2026-12' })).status, 200);
  assert.equal((await f.post(FAN, { action: 'support.cancel', support: second.id })).status, 409);
  const statement = f.sql.prepare("SELECT id FROM noah_akira_statements WHERE cause='month'").get();
  assert.equal((await f.operator({ action: 'collect', statement: statement.id, rail: 'akira_test' })).status, 200);
  assert.equal((await f.call(FAN, 'GET', `?support=${AGENT}`)).status, 200);
  assert.equal((await f.post(FAN, { action: 'support.cancel', support: second.id })).status, 409);
});

void test('one cycle: support → statement → port-day charge → creator receives minus fee → thanks once', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN);
  // ほかの後払いの行（使った分）と一緒に、1 つの明細にまとまる。eSIM の月額は、契約の日に別の明細で集めるので、ここには混ざらない。
  assert.equal((await f.operator({ action: 'line.add', ownerId: FAN, kind: 'agent_usage', amount: 300, reference: 'use-1', label: 'use', month: '2026-12', creatorOwnerId: 'creator-2' })).status, 200);
  const support = (await f.give(FAN, 500)).body.support;
  f.advance(40 * DAY);
  const closed = await f.operator({ action: 'close', month: '2026-12' });
  assert.equal(closed.body.formed, 1);
  const statements = f.sql.prepare('SELECT * FROM noah_akira_statements').all();
  assert.equal(statements.length, 1);
  assert.equal(statements[0].line_count, 2);
  assert.equal(statements[0].total_minor, 800);
  // 期限は、寄港日から数える（寄港日にまとめて請求する）。
  assert.ok(statements[0].due_at >= Date.UTC(2027, 0, 22));
  const collected = await f.operator({ action: 'collect', statement: statements[0].id, rail: 'akira_test' });
  assert.equal(collected.status, 200);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_collections').get().n, 1);

  const line = f.sql.prepare("SELECT * FROM noah_akira_lines WHERE kind='purchase'").get();
  const moves = f.sql.prepare('SELECT kind, amount_minor FROM noah_akira_moves WHERE line_id=?').all(line.id);
  const sum = (kind) => moves.filter(m => m.kind === kind).reduce((a, m) => a + m.amount_minor, 0);
  assert.equal(sum('market_take'), 0);
  const feeShare = sum('psp_share');
  assert.ok(feeShare > 0 && feeShare < 500, String(feeShare));
  const balances = f.balances();
  assert.equal(balances[`person:${CREATOR}`], 500 - feeShare);
  // 全部の口の合計は 0。
  assert.equal(Object.values(balances).reduce((a, b) => a + b, 0), 0);

  // お礼は、請求の後に 1 回だけ。2 回読んでも、運営が回しても、1 回。
  assert.equal(await f.neurons(FAN), 0);
  const summary = (await f.call(FAN, 'GET', `?support=${AGENT}`)).body;
  assert.equal(summary.mine[0].state, 'charged');
  await f.call(FAN, 'GET', `?support=${AGENT}`);
  assert.equal((await f.operator({ action: 'support.settle' })).status, 200);
  assert.equal(await f.neurons(FAN), 2_895);
  const grants = await f.grants(FAN);
  assert.equal(grants.length, 1);
  assert.equal(grants[0].counterparty, POOL_SYSTEM.treasury);
  const row = f.sql.prepare('SELECT * FROM noah_supports WHERE id=?').get(support.id);
  assert.equal(row.thanks_given, 2_895);
  assert.ok(row.thanks_at);
  // 作った人には、お礼は行かない。
  assert.equal(await f.neurons(CREATOR), 0);
});

void test('thanks above the daily cap are given over the next days, once a day', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN, 30_000);
  await f.give(FAN, 3_000);
  // 未請求が 1,000 円に届いたので、寄港日を待たずに明細ができている（作業票 278）。
  const statement = f.sql.prepare("SELECT id FROM noah_akira_statements WHERE cause='threshold'").get();
  await f.operator({ action: 'collect', statement: statement.id, rail: 'akira_test' });
  const want = noahSupportThanksNeurons(3_000);
  assert.equal(want, 17_371);
  await f.operator({ action: 'support.settle' });
  await f.operator({ action: 'support.settle' });
  assert.equal(await f.neurons(FAN), NOAH_SUPPORT_THANKS_DAILY_CAP);
  f.advance(DAY);
  await f.operator({ action: 'support.settle' });
  await f.operator({ action: 'support.settle' });
  assert.equal(await f.neurons(FAN), want);
  assert.equal((await f.grants(FAN)).length, 2);
  f.advance(DAY);
  await f.operator({ action: 'support.settle' });
  assert.equal((await f.grants(FAN)).length, 2);
  // 渡した後も、台帳の 3 つの式が通る。お礼の口は、人に送れず、180 日で切れる。
  const audit = await createPointsLedger(f.db, POOL).audit();
  assert.equal(audit.balanced, true);
  assert.equal(audit.issued, want);
  const lots = f.sql.prepare("SELECT giftable, amount, expires_at, created_at FROM noah_compute_point_lots WHERE owner_scope=?").all(await ownerScopeFor(FAN));
  assert.ok(lots.length > 0 && lots.every(l => l.giftable === 0 && l.expires_at - l.created_at === POOL.earnedDays * DAY));
  assert.equal(POOL.earnedDays, 180);
});

void test('a fan already at the daily cap does not block thanks for people behind (60 and 250 rows ahead)', async (t) => {
  for (const ahead of [60, 250]) {
    const f = supportFixture(t);
    const OTHER = 'fan-2';
    await f.ready(FAN, 30_000);
    await f.give(FAN, 3_000);
    const statement = f.sql.prepare("SELECT id FROM noah_akira_statements WHERE cause='threshold'").get();
    await f.operator({ action: 'collect', statement: statement.id, rail: 'akira_test' });
    await f.operator({ action: 'support.settle' });
    // FAN は今日の上限に当たっていて、行はまだ渡し終えていない。
    assert.equal(await f.neurons(FAN), NOAH_SUPPORT_THANKS_DAILY_CAP);
    const first = f.sql.prepare('SELECT settled_at FROM noah_supports').get().settled_at;
    // 同じ FAN の行を、合わせて ahead 件になるまで、先頭に並べる。後ろに別の人の行を 1 件。
    const insert = f.sql.prepare(`INSERT INTO noah_supports (id, owner_id, family_key, creator_owner_id, amount_minor, line_id, state, thanks_neurons, thanks_given, created_at, settled_at)
      VALUES (?, ?, ?, ?, 100, ?, 'charged', 500, 0, ?, ?)`);
    for (let n = 1; n < ahead; n += 1) insert.run(`a-${String(n).padStart(4, '0')}`, FAN, AGENT, CREATOR, `line-a-${n}`, first, first);
    insert.run('z-other', OTHER, AGENT, CREATOR, 'line-z-other', first, first + 1);
    const count = f.sql.prepare("SELECT COUNT(*) AS n FROM noah_supports WHERE state='charged' AND thanks_at IS NULL").get().n;
    assert.equal(count, ahead + 1);

    // 1 回の settle で、後ろの人にお礼が渡る。
    assert.equal((await f.operator({ action: 'support.settle' })).status, 200);
    assert.equal(await f.neurons(OTHER), 500, `ahead=${ahead}`);
    const other = f.sql.prepare("SELECT thanks_given, thanks_at FROM noah_supports WHERE id='z-other'").get();
    assert.equal(other.thanks_given, 500);
    assert.ok(other.thanks_at);
    // 上限に当たった人には、それ以上渡らない。どの行も、渡した数がお礼の数を超えない。
    assert.equal(await f.neurons(FAN), NOAH_SUPPORT_THANKS_DAILY_CAP);
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supports WHERE thanks_given > thanks_neurons').get().n, 0);
    const audit = await createPointsLedger(f.db, POOL).audit();
    assert.equal(audit.balanced, true);
    assert.equal(audit.issued, NOAH_SUPPORT_THANKS_DAILY_CAP + 500);
  }
});

void test('with the pool closed, charged supports wait for thanks and get them later', async (t) => {
  const f = supportFixture(t, { support: { open: true, pool: null } });
  await f.ready(FAN);
  await f.give(FAN, 100);
  f.advance(40 * DAY);
  await f.operator({ action: 'close', month: '2026-12' });
  // 100 円だけの明細は、最小の請求額（50 円）より上なので集める。
  const statement = f.sql.prepare("SELECT id FROM noah_akira_statements WHERE cause='month'").get();
  await f.operator({ action: 'collect', statement: statement.id, rail: 'akira_test' });
  await f.operator({ action: 'support.settle' });
  const row = f.sql.prepare('SELECT state, thanks_given, thanks_at FROM noah_supports').get();
  assert.deepEqual({ ...row }, { state: 'charged', thanks_given: 0, thanks_at: null });
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_compute_point_ops').get().n, 0);
  assert.ok(REVIEWER);
});

void test('the support panel: every text is in the dictionary of 6 languages, and no investment words', async () => {
  const { NOAH_SUPPORT_MESSAGES } = await import('../lib/noah-i18n-support.ts');
  const source = readFileSync(new URL('../components/noah-support-line.tsx', import.meta.url), 'utf8');
  const used = [...source.matchAll(/\bt\('([^']+)'/g)].map(m => m[1]);
  const choices = [...source.matchAll(/'([^']*[぀-ヿ一-鿿][^']*)'/g)].map(m => m[1]).filter(text => !text.includes('/'));
  for (const text of new Set([...used, ...choices])) {
    assert.ok(Object.hasOwn(NOAH_SUPPORT_MESSAGES, text), text);
    assert.equal(NOAH_SUPPORT_MESSAGES[text].length, 5, text);
  }
  for (const text of [...Object.keys(NOAH_SUPPORT_MESSAGES), ...Object.values(NOAH_SUPPORT_MESSAGES).flat()]) {
    assert.doesNotMatch(text, /投資|配当|もうか|儲|invest|dividend|profit/iu, text);
  }
  // 閉じている時（入口が 200 でない時）は、何も描かない。
  assert.match(source, /if \(!summary\) return null;/);
  assert.match(source, /response\.status !== 200\) return;/);
});

void test('rate switch (2026-12-11 decision): new creator lines take 0%; a line made at 10% keeps its split; lines without a creator stay 100%', async (t) => {
  const { createNoahAkiraStore } = await import('../lib/noah-akira-store.ts');
  const { akiraRulesForTest, AKIRA_DECIDED } = await import('../lib/noah-akira-config.ts');
  const f = akiraFixture(t);
  f.method('payer');
  await f.store.saveSettings('payer', { capMinor: 5_000 });
  assert.equal(AKIRA_DECIDED.takeBps, 0);
  const before = createNoahAkiraStore({ ...f.deps, rules: akiraRulesForTest({ takeBps: 1_000 }), realm: 'test' });
  const old = await before.addLine({ ownerId: 'payer', kind: 'agent_usage', amountMinor: 300, reference: 'old', label: 'old', month: '2026-12', creatorOwnerId: 'maker-a' });
  const now = await f.store.addLine({ ownerId: 'payer', kind: 'agent_usage', amountMinor: 300, reference: 'new', label: 'new', month: '2026-12', creatorOwnerId: 'maker-b' });
  const plan = await f.store.addLine({ ownerId: 'payer', kind: 'plan', amountMinor: 300, reference: 'plan', label: 'plan', month: '2026-12' });
  assert.deepEqual([old.line.take_bps, old.line.psp_bearer], [1_000, 'company']);
  assert.deepEqual([now.line.take_bps, now.line.psp_bearer], [0, 'creator']);
  assert.equal(plan.line.take_bps, 10_000);
  const formed = await f.store.formStatement({ ownerId: 'payer', cause: 'threshold' });
  await f.store.simulateCollection(formed.statement.id);
  const take = (lineId) => f.sql.prepare("SELECT COALESCE(SUM(amount_minor), 0) AS n FROM noah_akira_moves WHERE kind='market_take' AND line_id=?").get(lineId).n;
  assert.equal(take(old.line.id), 30);
  assert.equal(take(now.line.id), 0);
  const b = f.balances();
  assert.equal(b['person:maker-a'], 270);
  assert.ok(b['person:maker-b'] > 270 && b['person:maker-b'] < 300);
  assert.equal(Object.values(b).reduce((a, c) => a + c, 0), 0);
});

// 公益の Agent の印と、応援を全部作った人へ渡す道（R-noah-payments-04、W-noah-payments-5 の 1 段目）。
const REASON = '学校で無料で使える教材の Agent のため';
const mark = (f, action = 'public.mark', agentRef = AGENT, reason = REASON) => f.operator({ action, agentRef, reason });

void test('public mark: only the operator, only with a maker, once at a time; the history stays', async (t) => {
  const f = supportFixture(t, { makers: { [AGENT]: CREATOR, 'company-agent': 'eve' } });
  for (const who of [FAN, CREATOR]) assert.equal((await f.post(who, { action: 'public.mark', agentRef: AGENT, reason: REASON })).status, 404);
  for (const ref of ['company-agent', 'outside-agent']) assert.equal((await mark(f, 'public.mark', ref)).status, 409, ref);
  assert.equal((await mark(f, 'public.mark', AGENT, '短い')).status, 400);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_public_agents').get().n, 0);
  const both = await Promise.all([mark(f), mark(f)]);
  assert.deepEqual(both.map((r) => r.status), [200, 200]);
  assert.deepEqual(both.map((r) => r.body.duplicate).sort((a, b) => Number(a) - Number(b)), [false, true]);
  assert.equal((await f.call(FAN, 'GET', `?support=${AGENT}`)).body.publicGood, true);
  assert.equal((await mark(f, 'public.unmark')).body.duplicate, false);
  assert.equal((await mark(f, 'public.unmark')).body.duplicate, true);
  assert.equal((await f.call(FAN, 'GET', `?support=${AGENT}`)).body.publicGood, false);
  assert.equal((await mark(f)).status, 200);
  const rows = f.sql.prepare('SELECT marked_by, removed_by FROM noah_public_agents ORDER BY rowid').all().map((r) => ({ ...r }));
  assert.deepEqual(rows, [{ marked_by: REVIEWER, removed_by: REVIEWER }, { marked_by: REVIEWER, removed_by: null }]);
});

void test('public mark: closed while support is closed or the table is missing, and ordinary support still works', async (t) => {
  const closed = supportFixture(t, { support: { open: false, pool: POOL } });
  assert.equal((await mark(closed)).status, 404);
  const f = supportFixture(t, { publicTable: false });
  await f.ready(FAN);
  assert.equal((await mark(f)).status, 404);
  assert.equal((await f.give(FAN, 100)).status, 200);
  assert.equal((await f.give(FAN, 100, AGENT, request(), { coverFee: true })).status, 409);
  assert.equal((await f.call(FAN, 'GET', `?support=${AGENT}`)).body.publicGood, false);
});

void test('covering the fee on a public Agent: the maker receives at least the support, the company takes 0, and the books balance', async (t) => {
  const { AKIRA_DECIDED } = await import('../lib/noah-akira-config.ts');
  assert.equal(NOAH_SUPPORT_PSP_BPS, AKIRA_DECIDED.testFeeBps);
  for (const [amount, charged] of [[1, 2], [999, 1_037], [28_900, 29_980]]) {
    assert.equal(noahSupportChargeMinor(amount, true), charged);
    const f = supportFixture(t);
    await f.ready(FAN, 30_000);
    assert.equal((await mark(f)).status, 200);
    const id = request();
    const created = await f.give(FAN, amount, AGENT, id, { coverFee: true });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    assert.deepEqual([created.body.support.amountMinor, created.body.support.chargedMinor, created.body.summary.totalMinor], [amount, charged, amount]);
    assert.equal(created.body.support.thanksNeurons, noahSupportThanksNeurons(amount));
    // 送り直しは、印が外れた後でも 1 回分。切り替えが違えば断る。
    await mark(f, 'public.unmark');
    assert.equal((await f.give(FAN, amount, AGENT, id, { coverFee: true })).body.duplicate, true);
    assert.equal((await f.give(FAN, amount, AGENT, id)).status, 409);
    const line = f.sql.prepare('SELECT * FROM noah_akira_lines').get();
    assert.deepEqual([line.amount_minor, line.take_bps, line.psp_bearer], [charged, 0, 'creator']);
    // 1 円の時は最小の請求額（50 円）に届くよう、ほかの作った人の使った分と一緒の明細にする。
    if (amount === 1) assert.equal((await f.operator({ action: 'line.add', ownerId: FAN, kind: 'agent_usage', amount: 300, reference: 'use-1', label: 'use', month: '2026-12', creatorOwnerId: 'creator-2' })).status, 200);
    f.advance(40 * DAY);
    await f.operator({ action: 'close', month: '2026-12' });
    const statement = f.sql.prepare('SELECT id FROM noah_akira_statements').get();
    assert.equal((await f.operator({ action: 'collect', statement: statement.id, rail: 'akira_test' })).status, 200);
    const balances = f.balances();
    assert.ok(balances[`person:${CREATOR}`] >= amount, `${amount}: ${balances[`person:${CREATOR}`]}`);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_moves WHERE line_id=? AND kind='market_take'").get(line.id).n, 0);
    assert.equal(Object.values(balances).reduce((a, b) => a + b, 0), 0);
  }
});

void test('covering the fee: even when the real fee is above the estimate, the maker never receives less than the support', async () => {
  const { akiraSplit } = await import('../lib/noah-akira.ts');
  for (const amount of [1, 2, 26, 27, 500, 99_999, NOAH_SUPPORT_MAX_MINOR]) {
    const amountMinor = noahSupportChargeMinor(amount, true);
    const line = { kind: 'purchase', creatorOwnerId: 'm', takeBps: 0, pspBearer: 'creator' };
    const split = akiraSplit({
      lines: [{ ...line, id: 'covered', amountMinor, feeShareMaxMinor: amountMinor - amount }, { ...line, id: 'plain', amountMinor: 1_000 }],
      offsetMinor: 0, collectMinor: amountMinor + 1_000, feeMinor: Math.ceil((amountMinor + 1_000) * 0.1),
    });
    const [covered, plain] = split.rows;
    assert.ok(covered.creatorNetMinor >= amount, `${amount}: ${covered.creatorNetMinor}`);
    if (amount >= 500) assert.equal(covered.creatorNetMinor, amount, '実額が見込みを超えた分は、作った人から引かない');
    assert.equal(plain.feeShareMinor, plain.feePartMinor, 'ほかの行の実費の持ち方は、今までと同じ');
    assert.equal(split.takeMinor, 0);
    assert.equal(split.creatorsMinor + split.companyNetMinor + split.feeMinor, split.totalMinor);
  }
});

/** 印を付けた Agent へ、実費を上乗せした 1,000 円の応援（請求 1,038 円）を 1 件、入金まで進める。 */
async function collectedCoveredSupport(t, options) {
  const f = supportFixture(t, options);
  await f.ready(FAN);
  assert.equal((await mark(f)).status, 200);
  const created = await f.give(FAN, 1_000, AGENT, request(), { coverFee: true });
  assert.deepEqual([created.status, created.body.support?.chargedMinor], [200, 1_038]);
  f.advance(40 * DAY);
  assert.equal((await f.operator({ action: 'close', month: '2026-12' })).status, 200);
  const statement = f.sql.prepare('SELECT id FROM noah_akira_statements').get();
  assert.equal((await f.operator({ action: 'collect', statement: statement.id, rail: 'akira_test' })).status, 200);
  return { ...f, line: f.sql.prepare('SELECT id FROM noah_akira_lines').get().id };
}
const booksTotal = (balances) => Object.values(balances).reduce((a, b) => a + b, 0);

void test('covering the fee, through the store: a real fee above the estimate is paid by the company, not the maker', async (t) => {
  // 実費 10% は 104 円、見込みは 38 円。超えた 66 円は会社が持つ。
  const f = await collectedCoveredSupport(t, { testRules: { testFeeBps: 1_000 } });
  const balances = f.balances();
  assert.equal(balances[`person:${CREATOR}`], 1_000);
  assert.equal(balances.company, -66);
  assert.equal(booksTotal(balances), 0);
});

// 今の決まりどおり、返金の時の実費は受け取る側が持つ（R-noah-payments-03）。変える時は決まりを先に直す。
void test('refunding a covered support: under the current rule the receiving side bears the fee (R-noah-payments-03)', async (t) => {
  const f = await collectedCoveredSupport(t);
  const paid = f.balances();
  assert.equal(paid[`person:${CREATOR}`], 1_001);
  assert.equal(booksTotal(paid), 0);
  // 試験の集金（akira_test）は運営の返金の入口が断るため、帳簿の返金を直接呼ぶ。
  assert.equal((await f.store.refundLine(f.line, REVIEWER)).line.state, 'refunded');
  const balances = f.balances();
  assert.equal(balances[`person:${CREATOR}`], -37);
  assert.equal(booksTotal(balances), 0);
});

void test('covering the fee: refused without the mark or with a wrong value; the monthly cap counts the real charge', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN, 1_000);
  assert.equal((await f.give(FAN, 100, AGENT, request(), { coverFee: true })).status, 409);
  await mark(f);
  for (const coverFee of ['true', 1, null]) assert.equal((await f.give(FAN, 100, AGENT, request(), { coverFee })).status, 400);
  assert.equal((await f.give(FAN, 990, AGENT, request(), { coverFee: true })).status, 409, '応援 990 円の請求は 1,027 円');
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_lines').get().n, 0);
  assert.equal((await f.give(FAN, 990, AGENT, request(), { coverFee: false })).status, 200);
  assert.equal(f.sql.prepare('SELECT detail FROM noah_akira_lines').get().detail, '{"support":true}', '切の時の行は、今までと同じ');
  for (const detail of [{ coverFee: true }, { support: true, coverFee: true }, { support: true, coverFee: true, supportMinor: 11 }, { support: true, coverFee: true, supportMinor: 0 }]) {
    await assert.rejects(f.store.addLine({ ownerId: FAN, kind: 'purchase', amountMinor: 10, reference: 'direct', label: '応援', month: '2026-12', creatorOwnerId: CREATOR, detail }), /応援の額を確かめてください/u);
  }
});

void test('the support panel: the fee switch shows only on a public Agent, is off by default, and sends coverFee only when on', async () => {
  const { screen } = await import('./fixtures/noah/screen.mjs');
  const summary = { totalMinor: 0, people: 0, mineMinor: 0, mine: [], canSupport: true, reason: null, maxMinor: NOAH_SUPPORT_MAX_MINOR, publicGood: true, ownerScope: 'owner-v1:test' };
  const mount = async (body) => {
    const ui = screen({ fetch: async (call) => ({ body: call.method === 'GET' ? body : { summary: body } }) });
    const page = ui.mount('components/noah-support-line.tsx', { agentRef: AGENT });
    await page.flush();
    await page.click('応援する');
    return { ui, page, box: () => page.find('input').find((node) => node.props.type === 'checkbox') };
  };
  assert.equal((await mount({ ...summary, publicGood: false })).box(), undefined);
  const { ui, page, box } = await mount(summary);
  const submit = async () => { await page.submit(page.find('form')[0]); await page.flush(); };
  assert.equal(box().props.checked, false);
  assert.match(page.text(), /公益の Agent/u);
  assert.match(page.text(), /作った人の受け取りから引きます/u);
  assert.doesNotMatch(page.text(), /請求額は/u);
  await submit();
  await page.click('応援する');
  box().props.onChange({ target: { checked: true } });
  await page.flush();
  assert.match(page.text(), /請求額は .*104 です（応援 .*100・決済の実費の見込み .*4）/u);
  await submit();
  assert.deepEqual(ui.calls.filter((call) => call.method === 'POST').map((call) => [call.body.amount, call.body.coverFee]), [[100, undefined], [100, true]]);
  await page.click('応援する');
  assert.equal(box().props.checked, false, '送った後は、切に戻る');
});

void test('no text about public Agents promises a tax treatment', async () => {
  const { NOAH_SUPPORT_MESSAGES } = await import('../lib/noah-i18n-support.ts');
  const texts = [...Object.keys(NOAH_SUPPORT_MESSAGES), ...Object.values(NOAH_SUPPORT_MESSAGES).flat()];
  for (const text of texts) assert.doesNotMatch(text, /控除|非課税|免税|税|\btax|deduct|세금|공제|impuest|deducib|ضريب/iu, text);
});

void test('after the mark is removed, new support goes back to the ordinary path; only the operator can remove it', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN);
  await mark(f);
  for (const who of [FAN, CREATOR]) assert.equal((await f.post(who, { action: 'public.unmark', agentRef: AGENT, reason: REASON })).status, 404);
  assert.equal((await f.call(FAN, 'GET', `?support=${AGENT}`)).body.publicGood, true);
  assert.equal((await mark(f, 'public.unmark')).status, 200);
  assert.equal((await f.give(FAN, 500, AGENT, request(), { coverFee: true })).status, 409);
  const plain = await f.give(FAN, 500);
  assert.deepEqual([plain.status, plain.body.support.amountMinor, plain.body.support.chargedMinor], [200, 500, 500]);
  const line = f.sql.prepare('SELECT amount_minor, take_bps, psp_bearer, detail FROM noah_akira_lines').get();
  assert.deepEqual({ ...line }, { amount_minor: 500, take_bps: 0, psp_bearer: 'creator', detail: '{"support":true}' });
});

void test('the public Agent migration: both copies match, only adds, and running it twice changes nothing', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  assert.equal(readFileSync(new URL('../drizzle-main/0103_noah_public_agents.sql', import.meta.url), 'utf8'), PUBLIC_SQL);
  const statements = PUBLIC_SQL.split('--> statement-breakpoint').map((part) => part.replace(/^\s*--.*$/gmu, '').trim());
  assert.equal(statements.length, 2);
  for (const statement of statements) assert.match(statement, /^CREATE (TABLE|UNIQUE INDEX) IF NOT EXISTS /u);
  const db = new DatabaseSync(':memory:');
  const schema = () => db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY type, name').all().map((row) => ({ ...row }));
  db.exec(PUBLIC_SQL);
  const first = schema();
  db.exec(PUBLIC_SQL);
  assert.deepEqual(schema(), first);
  db.close();
});
