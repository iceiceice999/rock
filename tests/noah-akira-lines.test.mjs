// アキラ決済の、月額と使った分の行と、定期便の取り込み（task 216 の手順 12）。定期便の台とアキラ決済の表を、同じ DB に流す。
import assert from 'node:assert/strict';
import test from 'node:test';

import { teikibinFixture, REVIEWER as TEIKIBIN_REVIEWER } from './fixtures/noah/teikibin.mjs';
import { AKIRA_SQL } from './fixtures/noah/akira.mjs';
import { parseAkiraRules } from '../lib/noah-akira-config.ts';
import { createNoahAkiraStore } from '../lib/noah-akira-store.ts';
import { akiraLineReference, createNoahAkiraLines, akiraContractDueAt, akiraContractPlan } from '../lib/noah-akira-lines.ts';

const DAY = 86_400_000;
const CONSENT = { terms: 'plan-terms-1', agreedAt: 1 };

function setup(t, options = {}) {
  const tk = teikibinFixture(t);
  tk.sql.exec(AKIRA_SQL.replaceAll('--> statement-breakpoint', ''));
  const rules = parseAkiraRules(JSON.stringify({ creditOpen: options.creditOpen ?? true, ...options.rules }));
  const store = createNoahAkiraStore({ db: tk.db, now: tk.deps.now, rules, realm: options.realm ?? 'test' });
  const port = options.noTeikibin ? null : { planDeductionFor: tk.store.planDeductionFor, markPaid: tk.store.markPaid };
  const lines = createNoahAkiraLines(store, { db: tk.db, now: tk.deps.now, teikibin: port });
  const method = (owner, cap = 0) => {
    tk.sql.prepare(`INSERT INTO noah_akira_people (realm, owner_id, offset_opt, monthly_cap_minor, payer_ref, method_ref, method_label, payer_terms, payer_agreed_at, created_at, updated_at)
      VALUES ('test', ?, 1, ?, 'cus_1', 'pm_1', 'Visa 4242', 'akira-payer-2', 1, 1, 1)`).run(owner, cap);
  };
  const balances = () => Object.fromEntries(tk.sql.prepare(`SELECT account, SUM(delta) AS balance FROM (
      SELECT m.to_account AS account, m.amount_minor AS delta FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id WHERE e.state='posted'
      UNION ALL SELECT m.from_account, -m.amount_minor FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id WHERE e.state='posted'
    ) GROUP BY account`).all().map((row) => [row.account, row.balance]));
  return { tk, store, lines, method, balances };
}

/** 2026-11 を締める。alice は有料の同意（差し引き 3,000・現金 2,000）、bob は現金だけ。 */
async function closeNovember(tk) {
  await tk.member('alice');
  await tk.member('bob');
  await tk.post('alice', { action: 'plan', optIn: true });
  await tk.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 10_000, source: 'noah', reference: 'n-1' });
  const closed = await tk.close('2026-11', { dividend: 10_000, price: 3000 });
  assert.equal(closed.status, 200);
  return Object.fromEntries(tk.sql.prepare('SELECT p.owner_id, p.code, l.cash_minor, l.paid_plan FROM noah_teikibin_lines l JOIN noah_teikibin_people p ON p.id=l.person_id').all().map((row) => [row.owner_id, row]));
}

void test('line references have one shape each, repeat for the same input, and refuse more than 200 characters', () => {
  assert.equal(akiraLineReference({ kind: 'plan', planKey: 'noah-pro', ownerId: 'u1', month: '2026-12' }), 'plan:noah-pro:u1:2026-12');
  assert.equal(akiraLineReference({ kind: 'cloud_usage', ownerId: 'u1', day: '2026-12-04' }), 'cloud:u1:2026-12-04');
  assert.equal(akiraLineReference({ kind: 'agent_usage', agentKey: 'tool-a', ownerId: 'u1', day: '2026-12-04' }), 'usage:tool-a:u1:2026-12-04');
  assert.throws(() => akiraLineReference({ kind: 'agent_usage', agentKey: 'a'.repeat(190), ownerId: 'u1', day: '2026-12-04' }), /番号が長すぎます/u);
  assert.throws(() => akiraLineReference({ kind: 'plan', planKey: 'BAD KEY', ownerId: 'u1', month: '2026-12' }), /月額の鍵/u);
});

void test('plans need consent, are added once, refuse a different amount, ignore the usage cap, and are never charged twice with teikibin (R30)', async (t) => {
  const { tk, lines, method } = setup(t);
  const plan = (owner, amount = 800, extra = {}) => lines.accruePlan({ ownerId: owner, planKey: 'noah-pro', month: '2026-12', amountMinor: amount, label: '月額', consent: CONSENT, ...extra });
  method('carol', 0);
  assert.deepEqual(await plan('carol', 800, { consent: null }), { ok: false, reason: 'consent_required' });
  assert.equal((await plan('carol')).ok, true, '月の上限が 0 円の人にも、月額は足せる');
  assert.equal((await plan('carol')).duplicate, true);
  await assert.rejects(plan('carol', 900), /同じ番号/u);
  await assert.rejects(lines.accruePlan({ ownerId: 'carol', planKey: 'noah-pro', month: '2027-01', amountMinor: 800, label: '月額', consent: CONSENT }), /先の月/u);
  assert.equal(tk.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_lines WHERE kind='plan'").get().n, 1);

  // 有料の同意があり、前の月がまだ締めていない人は待つ。
  await tk.member('alice');
  await tk.post('alice', { action: 'plan', optIn: true });
  method('alice');
  assert.deepEqual(await plan('alice'), { ok: false, reason: 'teikibin_not_closed' });
});

void test('planDeductionFor gives none, wait, deducted and not_deducted, and the plan line follows it', async (t) => {
  const { tk, lines, method } = setup(t);
  assert.equal(await tk.store.planDeductionFor('nobody', '2026-12'), 'none');
  await tk.member('dave');
  await tk.post('dave', { action: 'plan', optIn: true });
  assert.equal(await tk.store.planDeductionFor('dave', '2026-12'), 'wait');
  const rows = await closeNovember(tk);
  assert.equal(rows.alice.paid_plan, 1);
  assert.equal(await tk.store.planDeductionFor('alice', '2026-12'), 'deducted');
  assert.equal(await tk.store.planDeductionFor('dave', '2026-12'), 'deducted');
  assert.equal(await tk.store.planDeductionFor('bob', '2026-12'), 'none');
  // bob は締めの後に有料に同意した。前の月の行は差し引いていない。
  await tk.post('bob', { action: 'plan', optIn: true });
  assert.equal(await tk.store.planDeductionFor('bob', '2026-12'), 'not_deducted');
  for (const owner of ['alice', 'dave', 'bob', 'carl']) method(owner);
  const plan = (owner) => lines.accruePlan({ ownerId: owner, planKey: 'noah-pro', month: '2026-12', amountMinor: 800, label: '月額', consent: CONSENT });
  assert.deepEqual(await plan('alice'), { ok: false, reason: 'paid_by_teikibin' });
  assert.deepEqual(await plan('dave'), { ok: false, reason: 'paid_by_teikibin' });
  assert.equal((await plan('bob')).ok, true, '締めた後に差し引かれなかった人には、行ができる');
  assert.equal((await plan('carl')).ok, true, '定期便の受け取る人でない人には、行ができる');

  const closed = setup(t, { noTeikibin: true });
  closed.method('erin');
  assert.equal((await closed.lines.accruePlan({ ownerId: 'erin', planKey: 'noah-pro', month: '2026-12', amountMinor: 800, label: '月額', consent: CONSENT })).ok, true, '定期便が閉の時は、行ができる');
});

void test('usage: finished days only, one line per day, over-cap usage is not billed, and mayUse only reads', async (t) => {
  // 月ごとの上限の数え方だけを見る。寄港日まで待つ間の、まだ払っていない額の上限は、tests/noah-akira-collect.test.mjs で見る。
  const { tk, lines, method } = setup(t, { rules: { portDayOnly: false } });
  method('user', 1_000);
  const add = (day, used, extra = {}) => lines.accrueUsage({ ownerId: 'user', kind: 'cloud_usage', day, usedMinor: used, label: 'クラウド', ...extra });
  await assert.rejects(add('2026-12-05', 10), /その日が終わってから/u);
  await assert.rejects(lines.accrueUsage({ ownerId: 'user', kind: 'agent_usage', day: '2026-12-01', usedMinor: 10, label: 'Agent' }), /作った人/u);
  assert.equal((await add('2026-12-01', 900)).ok, true);
  assert.equal((await add('2026-12-01', 900)).duplicate, true, '同じ人・同じ日は 1 行');
  const over = await add('2026-12-02', 300);
  assert.equal(over.line.amount_minor, 100);
  assert.equal(JSON.parse(over.line.detail).overCapMinor, 200);
  assert.deepEqual(await add('2026-12-03', 50), { ok: false, reason: 'cap_reached', overCapMinor: 50 });
  const agent = await lines.accrueUsage({ ownerId: 'user', kind: 'agent_usage', day: '2026-12-01', usedMinor: 10, label: 'Agent', agentRef: 'tool-a', creatorOwnerId: 'maker' });
  assert.deepEqual(agent, { ok: false, reason: 'cap_reached', overCapMinor: 10 });
  tk.advance(31 * DAY);
  assert.equal((await add('2027-01-02', 50)).ok, true, '月が変わると、また足せる');

  const before = tk.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_lines').get().n;
  assert.deepEqual(await lines.mayUse('user', { kind: 'cloud_usage', amountMinor: 100 }), { ok: true });
  assert.deepEqual(await lines.mayUse('user', { kind: 'cloud_usage', amountMinor: 1_000 }), { ok: false, reason: 'cap_exceeded' });
  assert.deepEqual(await lines.mayUse('nocap', { kind: 'cloud_usage', amountMinor: 1 }), { ok: false, reason: 'cap_required' });
  assert.deepEqual(await lines.mayUse('nocap', { kind: 'plan', amountMinor: 800 }), { ok: false, reason: 'method_required' });
  tk.sql.prepare("UPDATE noah_akira_people SET restricted_at=1, restricted_reason='past_due' WHERE owner_id='user'").run();
  assert.deepEqual(await lines.mayUse('user', { kind: 'plan', amountMinor: 800 }), { ok: false, reason: 'payment_required' });
  assert.equal(tk.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_lines').get().n, before, '何も書かない');
});

void test('teikibin cash is credited once, after the teikibin line is marked paid, resumes after a stop, and pays a plan by offset', async (t) => {
  // 定期便の行を振込済みにするのは、本物の帳簿だけ（試験用の帳簿は tests/noah-teikibin-claims.test.mjs で確かめる）。
  const { tk, store, lines, balances } = setup(t, { realm: 'live' });
  const rows = await closeNovember(tk);
  // bob の行は、運営が先に銀行振込で払った。
  await tk.operator({ action: 'paid', month: '2026-11', code: rows.bob.code, payoutRef: 'bank-transfer-1' });
  assert.equal((await tk.operator({ action: 'paid', month: '2026-11', code: rows.alice.code, payoutRef: 'akira:2026-11:x' })).status, 400, 'akira: の番号は、手では入れられない');

  // 帳簿の書き込みを失敗させる（定期便の行は、もう払い済み）。
  let fail = true;
  const original = store.post;
  store.post = async (input) => { if (fail) throw Error('Synthetic stop'); return original(input); };
  await assert.rejects(lines.creditTeikibin('2026-11', TEIKIBIN_REVIEWER), /Synthetic stop/u);
  store.post = original;
  fail = false;
  assert.equal(await lines.auditJ17(), 1);
  const line = tk.sql.prepare('SELECT payout_state, payout_ref FROM noah_teikibin_lines l JOIN noah_teikibin_people p ON p.id=l.person_id WHERE p.owner_id=?').get('alice');
  assert.deepEqual({ ...line }, { payout_state: 'paid', payout_ref: `akira:2026-11:${rows.alice.code}` });
  await lines.creditTeikibin('2026-11', TEIKIBIN_REVIEWER);
  await lines.creditTeikibin('2026-11', TEIKIBIN_REVIEWER);
  assert.equal(await lines.auditJ17(), 0);
  const b = balances();
  assert.equal(b['person:alice'], rows.alice.cash_minor);
  assert.equal(b['person:bob'] ?? 0, 0, '銀行振込で払った行は、取り込まない');
  assert.equal(Object.values(b).reduce((sum, value) => sum + value, 0), 0);
  const view = await tk.call('alice', 'GET');
  assert.equal(view.body.months[0].payoutVia, 'balance');
  assert.doesNotMatch(JSON.stringify(view.body), /akira:/u, '番号は、利用者に返さない');

  // 取り込んだ残高で、800 円の月額が相殺だけで払える。
  const added = await lines.accruePlan({ ownerId: 'alice', planKey: 'noah-pro', month: '2026-12', amountMinor: 800, label: '月額', consent: CONSENT });
  assert.deepEqual(added, { ok: false, reason: 'paid_by_teikibin' }, 'alice は定期便で差し引いたので、月額の行はできない');
  tk.sql.prepare("INSERT INTO noah_akira_people (realm, owner_id, offset_opt, monthly_cap_minor, created_at, updated_at) VALUES ('live', 'alice', 1, 0, 1, 1) ON CONFLICT(realm, owner_id) DO NOTHING").run();
  const usage = await store.addLine({ ownerId: 'alice', kind: 'purchase', amountMinor: 800, reference: 'buy-1', label: '買い切り', month: '2026-12', instant: true });
  const statement = await store.formStatement({ ownerId: 'alice', cause: 'instant', lineIds: [usage.line.id] });
  assert.equal(statement.statement.collect_minor, 0);
  await store.payByBalance(statement.statement.id);
  assert.equal(balances()['person:alice'], rows.alice.cash_minor - 800);
  assert.equal(balances()['psp:stripe'] ?? 0, 0, '決済会社の口は動かない');
});

void test('creator share: the recorded amount only, once; other or voided entries are refused; closed credit writes nothing', async (t) => {
  const { tk, lines, balances } = setup(t);
  await tk.operator({ action: 'entry', month: '2026-11', kind: 'creator_share', amount: 1_500, source: 'noah', reference: 'cs-1' });
  await tk.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 9_000, source: 'noah', reference: 'in-1' });
  const entry = (reference) => tk.sql.prepare('SELECT id FROM noah_teikibin_entries WHERE reference=?').get(reference).id;
  await lines.creditCreatorShare({ ownerId: 'maker', entryId: entry('cs-1'), note: '定期便の作った人の分', actor: 'op' });
  await lines.creditCreatorShare({ ownerId: 'maker', entryId: entry('cs-1'), note: '定期便の作った人の分', actor: 'op' });
  assert.equal(balances()['person:maker'], 1_500);
  await assert.rejects(lines.creditCreatorShare({ ownerId: 'maker', entryId: entry('in-1'), note: '定期便の作った人の分', actor: 'op' }), /作った人の分の記録ではありません/u);
  tk.sql.prepare('UPDATE noah_teikibin_entries SET voided_at=1, voided_by=?, void_reason=? WHERE id=?').run('op', 'test', entry('cs-1'));
  await assert.rejects(lines.creditCreatorShare({ ownerId: 'other', entryId: entry('cs-1'), note: '定期便の作った人の分', actor: 'op' }), /作った人の分の記録ではありません/u);

  const closed = setup(t, { creditOpen: false });
  await closeNovember(closed.tk);
  await assert.rejects(closed.lines.creditTeikibin('2026-11', 'op'), /まだ開いていません/u);
  await assert.rejects(closed.lines.creditCreatorShare({ ownerId: 'maker', entryId: 'x'.repeat(10), note: '定期便の作った人の分', actor: 'op' }), /まだ開いていません/u);
  assert.equal(closed.tk.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_entries').get().n, 0);
  assert.equal(closed.tk.sql.prepare("SELECT COUNT(*) AS n FROM noah_teikibin_lines WHERE payout_ref LIKE 'akira:%'").get().n, 0);
});

void test('eSIM contract day: the day of the contract in Japan time, the last day in short months, the moment itself in the first month', () => {
  const agreedAt = Date.parse('2026-12-31T00:30:00+09:00');
  assert.equal(akiraContractDueAt('2026-12', agreedAt), agreedAt);
  for (const [month, day] of [['2027-01', '31'], ['2027-02', '28'], ['2027-04', '30'], ['2028-02', '29'], ['2027-12', '31']]) {
    assert.equal(akiraContractDueAt(month, agreedAt), Date.parse(`${month}-${day}T00:00:00+09:00`), month);
  }
  assert.deepEqual(['esim', 'esim-800', 'esim-', 'esimulator', 'noah-pro', 'my-esim', null].map(akiraContractPlan), [true, true, true, false, false, false, false]);
});
