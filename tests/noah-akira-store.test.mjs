// アキラ決済の帳簿の保存（task 211 の手順 7）。見本 P4・P5 は docs/noah/akira-payment-design.md の 18 章。
import assert from 'node:assert/strict';
import test from 'node:test';

import { akiraFixture, SAMPLE_RULES, NOW, REVIEWER } from './fixtures/noah/akira.mjs';
import { AKIRA_DECIDED } from '../lib/noah-akira-config.ts';
import { akiraMerchantRoute } from '../lib/noah-akira-store.ts';
import { akiraSplit } from '../lib/noah-akira.ts';

const MONTH = '2026-12';
const PASS = { J1: 0, J2: 0, J3: 0, J4: 0, J5: 0, J6: 0, J7: 0, J8: 0, J9: 0, J10: 0, J11: 0, J12: null, J13: null, J14: null, J15: null, J16: null, J17: null };

async function payer(f, owner = 'payer', cap = 5_000) {
  f.method(owner);
  await f.store.saveSettings(owner, { capMinor: cap });
}

/** P4・P5 の 4 行。しきい値 1,000 円に、4 行目で届く順に足す。 */
async function fourLines(f, owner = 'payer', prefix = 'p4') {
  const add = (kind, amountMinor, reference, creatorOwnerId) => f.store.addLine({
    ownerId: owner, kind, amountMinor, reference: `${prefix}-${reference}`, label: reference, month: MONTH, creatorOwnerId,
  });
  assert.equal((await add('plan', 800, 'plan')).ok, true);
  assert.equal((await add('cloud_usage', 123, 'cloud')).ok, true);
  assert.equal((await add('agent_usage', 70, 'agent-b', 'creator-b')).statement, null);
  const last = await add('agent_usage', 500, 'agent-a', 'creator-a');
  assert.equal(last.ok, true);
  assert.ok(last.statement, 'しきい値で明細ができる');
  return last.statement;
}

void test('P4: a full cycle through the test processor balances every account', async (t) => {
  const f = akiraFixture(t, { rules: SAMPLE_RULES });
  await payer(f);
  const statement = await fourLines(f);
  assert.equal(statement.cause, 'threshold');
  assert.equal(statement.total_minor, 1_493);
  assert.equal(statement.offset_minor, 0);
  assert.equal(statement.collect_minor, 1_493);
  const result = await f.store.simulateCollection(statement.id);
  assert.equal(result.statement.state, 'paid');
  assert.equal(result.collection.fee_minor, 54);
  const b = f.balances();
  assert.equal(b['person:creator-a'], 482);
  assert.equal(b['person:creator-b'], 67);
  assert.equal(b.company, 890);
  assert.equal(b['psp:akira_test'], -1_439);
  assert.equal(b['person:payer'] ?? 0, 0);
  assert.equal(Object.values(b).reduce((sum, value) => sum + value, 0), 0);
  const lines = f.sql.prepare('SELECT state FROM noah_akira_lines').all().map(row => row.state);
  assert.deepEqual(lines, ['paid', 'paid', 'paid', 'paid']);
  assert.deepEqual(await f.store.audit(), PASS);
});

void test('P5: the balance offsets first and only the rest is collected', async (t) => {
  const f = akiraFixture(t, { rules: SAMPLE_RULES });
  await payer(f);
  await f.store.adjust({ from: 'company', to: 'person:payer', amountMinor: 600, reference: 'adjust-p5', note: '見本 P5 の残高を作る直し', actor: 'operator-1' });
  const statement = await fourLines(f);
  assert.equal(statement.offset_minor, 600);
  assert.equal(statement.collect_minor, 893);
  const holding = f.balances();
  assert.equal(holding[`hold:statement:${statement.id}`], 600);
  assert.equal(holding['person:payer'], 0);
  await f.store.simulateCollection(statement.id);
  const b = f.balances();
  assert.equal(b['person:payer'], 0);
  assert.equal(b['person:creator-a'], 489);
  assert.equal(b['person:creator-b'], 69);
  assert.equal(b[`hold:statement:${statement.id}`], 0);
  assert.equal(Object.values(b).reduce((sum, value) => sum + value, 0), 0);
  assert.deepEqual(await f.store.audit(), PASS);
});

void test('a statement fully covered by the balance is paid without a collection', async (t) => {
  const f = akiraFixture(t, { rules: SAMPLE_RULES });
  await f.store.adjust({ from: 'company', to: 'person:rich', amountMinor: 5_000, reference: 'adjust-rich', note: '残高だけで払う試験の直し', actor: 'operator-1' });
  const added = await f.store.addLine({ ownerId: 'rich', kind: 'plan', amountMinor: 1_000, reference: 'plan-rich', label: '月額', month: MONTH });
  assert.equal(added.ok, true);
  assert.equal(added.statement.collect_minor, 0);
  const pspBefore = f.balances()['psp:akira_test'] ?? 0;
  const paid = await f.store.payByBalance(added.statement.id);
  assert.equal(paid.statement.state, 'paid');
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_collections').get().n, 0);
  assert.equal(f.balances()['psp:akira_test'] ?? 0, pspBefore);
  assert.equal(f.balances()['person:rich'], 4_000);
  assert.deepEqual(await f.store.audit(), PASS);
});

void test('tiny totals without balance are carried to the next statement', async (t) => {
  const f = akiraFixture(t);
  await payer(f, 'small');
  await f.store.addLine({ ownerId: 'small', kind: 'cloud_usage', amountMinor: 30, reference: 'tiny-1', label: '従量', month: MONTH });
  const formed = await f.store.formStatement({ ownerId: 'small', cause: 'threshold' });
  assert.equal(formed.carried, true);
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_lines').get().state, 'open');
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_statements').get().n, 0);
});

void test('the same event is written once and a different body is refused', async (t) => {
  const f = akiraFixture(t, { rules: SAMPLE_RULES });
  await payer(f);
  const line = { ownerId: 'payer', kind: 'plan', amountMinor: 800, reference: 'plan-once', label: '月額', month: MONTH };
  const first = await f.store.addLine(line);
  const again = await f.store.addLine(line);
  assert.equal(again.duplicate, true);
  assert.equal(again.line.id, first.line.id);
  await assert.rejects(f.store.addLine({ ...line, amountMinor: 801 }), { status: 409 });
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_lines').get().n, 1);

  await payer(f, 'payer-2');
  const statement = await fourLines(f, 'payer-2', 'once');
  const { collection } = await f.store.simulateCollection(statement.id);
  const before = f.balances();
  const entries = f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_entries').get().n;
  const twice = await f.store.settleCollection(collection.id, { outcome: 'succeeded', feeMinor: collection.fee_minor });
  assert.equal(twice.duplicate, true);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_entries').get().n, entries);
  assert.deepEqual(f.balances(), before);
});

void test('a payment entry stopped half way does not count and resumes from its plan', async (t) => {
  const f = akiraFixture(t, { rules: SAMPLE_RULES });
  await payer(f);
  const statement = await fourLines(f);
  const collection = await f.store.startCollection(statement.id, { rail: 'akira_test', presence: 'off_session' });
  const before = f.balances();
  f.hooks.failBatch = (_n, index, query) => query.includes('INSERT OR IGNORE INTO noah_akira_moves') && index === 3;
  await assert.rejects(f.store.settleCollection(collection.id, { outcome: 'succeeded', feeMinor: 54 }));
  assert.deepEqual(f.balances(), before);
  assert.equal(f.sql.prepare("SELECT state FROM noah_akira_entries WHERE kind='statement_paid'").get().state, 'posting');
  f.hooks.failBatch = undefined;
  const done = await f.store.settleCollection(collection.id, { outcome: 'succeeded', feeMinor: 54 });
  assert.equal(done.statement.state, 'paid');
  assert.equal(f.sql.prepare("SELECT state FROM noah_akira_entries WHERE kind='statement_paid'").get().state, 'posted');
  assert.equal(f.balances()['person:creator-a'], 482);
  assert.deepEqual(await f.store.audit(), PASS);
});

void test('one active statement per person', async (t) => {
  const f = akiraFixture(t, { rules: SAMPLE_RULES });
  await payer(f);
  const statement = await fourLines(f);
  await f.store.addLine({ ownerId: 'payer', kind: 'plan', amountMinor: 900, reference: 'plan-next', label: '月額', month: MONTH });
  const again = await f.store.formStatement({ ownerId: 'payer', cause: 'threshold' });
  assert.equal(again.existing, true);
  assert.equal(again.statement.id, statement.id);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_statements').get().n, 1);
});

void test('lines that cannot be charged are refused without writing', async (t) => {
  const f = akiraFixture(t);
  const usage = (owner, amountMinor, reference) => f.store.addLine({ ownerId: owner, kind: 'cloud_usage', amountMinor, reference, label: '従量', month: MONTH });
  f.method('no-cap');
  assert.deepEqual(await usage('no-cap', 10, 'cap-0'), { ok: false, reason: 'cap_required' });
  await payer(f, 'capped', 100);
  assert.deepEqual(await usage('capped', 101, 'cap-over'), { ok: false, reason: 'cap_exceeded' });
  await payer(f, 'stopped', 1_000);
  f.sql.prepare("UPDATE noah_akira_people SET restricted_at=?, restricted_reason='past_due' WHERE owner_id='stopped'").run(NOW);
  assert.deepEqual(await usage('stopped', 10, 'stopped-1'), { ok: false, reason: 'payment_required' });
  await f.store.saveSettings('nomethod', { capMinor: 1_000 });
  assert.deepEqual(await usage('nomethod', 10, 'nomethod-1'), { ok: false, reason: 'method_required' });
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_lines').get().n, 0);
});

void test('failed collection leaves the statement past due and void returns the hold', async (t) => {
  const f = akiraFixture(t, { rules: SAMPLE_RULES });
  await payer(f);
  await f.store.adjust({ from: 'company', to: 'person:payer', amountMinor: 600, reference: 'adjust-void', note: '取り消しの試験の残高を作る', actor: 'operator-1' });
  const statement = await fourLines(f);
  const before = f.balances();
  const failed = await f.store.simulateCollection(statement.id, { outcome: 'failed' });
  assert.equal(failed.statement.state, 'past_due');
  assert.deepEqual(f.sql.prepare('SELECT DISTINCT state FROM noah_akira_lines').all().map(row => row.state), ['billed']);
  assert.deepEqual(f.balances(), before);
  const voided = await f.store.voidStatement(statement.id, { reason: '試験の取り消し', actor: 'operator-1' });
  assert.equal(voided.statement.state, 'void');
  assert.deepEqual(f.sql.prepare('SELECT DISTINCT state FROM noah_akira_lines').all().map(row => row.state), ['open']);
  assert.equal(f.balances()['person:payer'], 600);
  assert.equal(f.balances()[`hold:statement:${statement.id}`], 0);
  assert.deepEqual(await f.store.audit(), PASS);
});

void test('moves and posted entries cannot be changed', async (t) => {
  const f = akiraFixture(t);
  await f.store.adjust({ from: 'company', to: 'person:x', amountMinor: 100, reference: 'adjust-lock', note: '変えられない事を見る直し', actor: 'operator-1' });
  assert.throws(() => f.sql.prepare('UPDATE noah_akira_moves SET amount_minor=1').run(), /AKIRA_MOVE_IMMUTABLE/u);
  assert.throws(() => f.sql.prepare('DELETE FROM noah_akira_moves').run(), /AKIRA_MOVE_IMMUTABLE/u);
  assert.throws(() => f.sql.prepare("UPDATE noah_akira_entries SET note='changed'").run(), /AKIRA_ENTRY_IMMUTABLE/u);
});

void test('live store refuses the test processor and does not see test rows', async (t) => {
  const f = akiraFixture(t, { rules: SAMPLE_RULES });
  await payer(f);
  const statement = await fourLines(f);
  const { createNoahAkiraStore } = await import('../lib/noah-akira-store.ts');
  const live = createNoahAkiraStore({ ...f.deps, realm: 'live' });
  await assert.rejects(live.simulateCollection(statement.id), { status: 409 });
  assert.equal((await live.listStatements({})).items.length, 0);
  assert.equal((await live.listLines({})).items.length, 0);
  assert.equal((await f.store.listLines({})).items.length, 4);
});

void test('audit catches a move written behind the ledger', async (t) => {
  const f = akiraFixture(t, { rules: SAMPLE_RULES });
  await payer(f);
  const statement = await fourLines(f);
  await f.store.simulateCollection(statement.id);
  assert.deepEqual(await f.store.audit(), PASS);
  const entry = f.sql.prepare("SELECT id FROM noah_akira_entries WHERE kind='statement_paid'").get();
  f.sql.exec('DROP TRIGGER noah_akira_moves_insert_guard');
  f.sql.prepare(`INSERT INTO noah_akira_moves (entry_id, seq, realm, kind, from_account, to_account, amount_minor, created_at)
    VALUES (?, 99, 'test', 'sale', 'person:payer', 'person:creator-a', 5, ?)`).run(entry.id, NOW);
  const audit = await f.store.audit();
  assert.ok(audit.J1 !== 0 || audit.J2 !== 0);
});

void test('closing a finished month forms one statement per person once', async (t) => {
  const f = akiraFixture(t);
  for (const owner of ['m1', 'm2']) {
    await payer(f, owner);
    await f.store.addLine({ ownerId: owner, kind: 'cloud_usage', amountMinor: 300, reference: `${owner}-nov`, label: '従量', month: '2026-11' });
  }
  await assert.rejects(f.store.closeMonth(MONTH, { actor: 'operator-1' }), { status: 409 });
  const closed = await f.store.closeMonth('2026-11', { actor: 'operator-1' });
  assert.equal(closed.formed, 2);
  const again = await f.store.closeMonth('2026-11', { actor: 'operator-1' });
  assert.equal(again.formed, 0);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_statements WHERE cause='month'").get().n, 2);
});

void test('decided rules: offset on, cap 0 until saved, 30,000 cap, due in 14 days, instant lines outside', async (t) => {
  const f = akiraFixture(t);
  assert.equal(f.rules.capDefaultMinor, 3_000);
  const fresh = await f.store.person('new-person');
  assert.equal(fresh.offset, true);
  assert.equal(fresh.capMinor, 0);
  f.method('new-person');
  assert.deepEqual(
    await f.store.addLine({ ownerId: 'new-person', kind: 'cloud_usage', amountMinor: 10, reference: 'new-usage', label: '従量', month: MONTH }),
    { ok: false, reason: 'cap_required' },
  );
  assert.equal((await f.store.saveSettings('new-person', { capMinor: 30_000 })).capMinor, 30_000);
  await assert.rejects(f.store.saveSettings('new-person', { capMinor: 30_001 }), { status: 400 });

  const instant = await f.store.addLine({ ownerId: 'new-person', kind: 'purchase', amountMinor: 300, reference: 'instant-1', label: '買い切り', month: '2026-11', creatorOwnerId: 'maker', instant: true });
  assert.equal(instant.ok, true);
  assert.equal(await f.store.usageOf('new-person', '2026-11'), 0);
  const usage = await f.store.addLine({ ownerId: 'new-person', kind: 'cloud_usage', amountMinor: 1_000, reference: 'usage-1', label: '従量', month: MONTH });
  // しきい値の明細も、寄港日まで待つ（2026-12-25、W-noah-port-day-7）。集める前の仮の期限は、次の月の、いちばん遅い寄港日（25 日）から。
  assert.equal(usage.statement.due_at, Date.UTC(2027, 0, 25) + AKIRA_DECIDED.graceDays * 86_400_000);
  assert.equal(usage.statement.line_count, 1);
  assert.equal(await f.store.usageOf('new-person', MONTH), 1_000);
  const closed = await f.store.closeMonth('2026-11', { actor: 'operator-1' });
  assert.equal(closed.formed, 0);
  assert.equal(f.sql.prepare("SELECT state FROM noah_akira_lines WHERE reference='instant-1'").get().state, 'open');
});

// ---------------------------------------------------------------------------
// 決済の実費を持つ人（task 278 の 1.3）。会社の取り分が 0% の行だけ、既定で受け取る側が持つ。
// ---------------------------------------------------------------------------
async function bearerOf(testRules, creatorOwnerId) {
  const f = akiraFixture({ after() {} }, { testRules });
  const added = await f.store.addLine({ ownerId: 'fan', kind: 'purchase', amountMinor: 3_000, reference: 'ref-1', label: '買い切り', month: MONTH, creatorOwnerId, agentRef: creatorOwnerId ? 'noah.agent-q@1.0.0' : undefined, instant: true });
  assert.equal(added.ok, true);
  return f.sql.prepare('SELECT psp_bearer, take_bps FROM noah_akira_lines WHERE id=?').get(added.line.id);
}

void test('pspBearerZeroTake: 0% take with a creator -> the creator bears it; take above 0% or no creator -> the company', async () => {
  assert.equal(AKIRA_DECIDED.pspBearerZeroTake, 'creator');
  assert.deepEqual({ ...(await bearerOf({ takeBps: 0 }, 'maker')) }, { psp_bearer: 'creator', take_bps: 0 });
  assert.deepEqual({ ...(await bearerOf({ takeBps: 1_000 }, 'maker')) }, { psp_bearer: 'company', take_bps: 1_000 });
  assert.deepEqual({ ...(await bearerOf({ takeBps: 0 }, null)) }, { psp_bearer: 'company', take_bps: 10_000 });
  assert.equal((await bearerOf({ takeBps: 0, pspBearerZeroTake: 'company' }, 'maker')).psp_bearer, 'company');
});

void test('自社売上の受取予定は決済確定に一度だけ付く。試験と本人の画面から実口座には進まない', async t => {
  const f = akiraFixture(t, { rules: SAMPLE_RULES });
  await payer(f);
  const { statement } = await f.store.addLine({
    ownerId: 'payer', kind: 'plan', amountMinor: 1500, reference: 'plan-route', label: '月額', month: MONTH,
  });
  assert.equal((await f.store.originalMerchantRoutes([statement])).size, 0);
  const result = await f.store.simulateCollection(statement.id);
  const repeated = await f.store.settleCollection(result.collection.id, { outcome: 'succeeded', feeMinor: result.collection.fee_minor });
  assert.equal(repeated.duplicate, true);
  const routes = await f.store.originalMerchantRoutes([result.statement]);
  assert.deepEqual(routes.get(statement.id), {
    v: 1, target: 'test_only', currency: 'jpy', amountMinor: 1500 - result.collection.fee_minor, status: 'unconnected',
  });
  assert.equal(f.sql.prepare("SELECT count(*) n FROM noah_akira_entries WHERE kind='statement_paid'").get().n, 1);
  const operator = await f.call(REVIEWER, 'GET', '?statements=' + MONTH);
  assert.equal(operator.status, 200);
  assert.deepEqual(operator.body.statements[0].originalMerchantRoute, routes.get(statement.id));
  assert.equal((await f.call('payer', 'GET', '?statements=' + MONTH)).status, 404);
  assert.equal(JSON.stringify(await f.store.userStatement('payer', statement.id)).includes('test_only'), false);
  assert.deepEqual(await f.store.audit(), PASS);
});

void test('自社商品と月額と仲介料だけを指定口座へ分類し、作者分・実費・相殺を外す', () => {
  const route = (parts, offsetMinor = 0, feeMinor = 0, lineage = 0) => {
    const lines = parts.map(([kind, amountMinor, creatorOwnerId = null, surcharge], i) => ({
      id: String(i), kind, creatorOwnerId, amountMinor, takeBps: 0, pspBearer: 'creator', surcharge,
    }));
    const collectMinor = lines.reduce((sum, line) => sum + line.amountMinor, 0) - offsetMinor;
    return akiraMerchantRoute('live', lines, akiraSplit({ lines, offsetMinor, collectMinor, feeMinor }), lineage);
  };
  assert.deepEqual(route([['purchase', 1000], ['plan', 1000], ['broker_fee', 1000], ['agent_usage', 1000, 'creator']], 400, 100, 100),
    { v: 1, target: 'avokado_us_bank', currency: 'jpy', amountMinor: 2525, status: 'unconnected' });
  assert.equal(route([['purchase', 100, 'author'], ['agent_usage', 200, 'author'], ['cloud_usage', 100]]), null);
  assert.equal(route([['purchase', 200]], 200), null);
  assert.equal(route([['broker_fee', 200]], 100, 0, 150), null);
  assert.equal(route([['purchase', 100, 'author', 'base'], ['purchase', 10, null, 'fee']], 0, 10), null);
});
