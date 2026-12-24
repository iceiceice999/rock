// 「最初の入金」は、売り場を問わない、照合済みの着金 1 件（docs/precedents/rulings/noah-free-paid.md の W-noah-free-paid-1・2、R-noah-free-paid-01・03）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createNoahFirstEarningApi } from '../lib/noah-first-earning-api.ts';
import { noahFirstEarningStore } from '../lib/noah-first-earning.ts';
import { NOAH_LOCALES, NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { fixture } from './fixtures/noah/intake.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const origin = 'https://noah.test', path = '/api/noah/first-earning';
const seller = 'first-seller', reviewer = 'pilot-reviewer', other = 'other-seller';
const read = (name) => readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8');
const DATE = '2026-11-20';

async function setup(t, { evidence = true, akira = false } = {}) {
  const f = fixture(t);
  f.sql.exec(read('0060_noah_first_earning.sql'));
  if (evidence) for (let i = 0; i < 2; i++) f.sql.exec(read('0096_noah_income_evidence.sql')); // 2 回流しても同じ。
  if (akira) for (const name of ['0072_noah_akira_market.sql', '0086_noah_supports.sql']) f.sql.exec(read(name));
  const pilot = createNoahFirstEarningApi({ db: f.db, now: f.time, authenticate: async (request) => request.headers.get('X-Test-User'), open: true, reviewers: [reviewer] });
  const call = async (who, input, target) => {
    const response = await pilot(new Request(origin + path + (target ? `?scope=${encodeURIComponent(target)}` : ''), {
      ...(input ? { method: 'POST', body: JSON.stringify(input) } : {}),
      headers: { 'X-Test-User': who, Origin: origin, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(who) },
    }));
    return { status: response.status, body: await response.json() };
  };
  const scopes = { [seller]: await ownerScopeFor(seller), [other]: await ownerScopeFor(other) };
  const status = async (who = seller) => (await call(who)).body.firstEarning;
  const act = async (action, values = {}, who = seller) => call(reviewer, { action, scope: scopes[who], revision: (await status(who))?.revision, ...values });
  for (const who of [seller, other]) assert.equal((await act('enroll', {}, who)).status, 200);
  const receipts = () => f.sql.prepare('SELECT venue, kind, amount_yen, verified_by, voided_at IS NOT NULL AS voided FROM noah_first_earning_receipts ORDER BY rowid').all().map((row) => ({ ...row }));
  return { f, call, act, status, receipts, scopes, store: noahFirstEarningStore(f.db) };
}
const paid = { venue: 'lancers', kind: 'payout', reference: 'payout-0001', amountYen: 4200, bankDate: DATE, checked: true };

void test('one verified payment from a marketplace other than Coconala becomes the first earning, and says who verified it', async (t) => {
  const w = await setup(t);
  const result = await w.act('receipt', paid);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.deepEqual([result.body.firstEarning.stage, result.body.firstEarning.amountYen, result.body.firstEarning.bankDate, result.body.firstEarning.source], ['bank_confirmed', 4200, DATE, { venue: 'lancers', kind: 'payout' }]);
  assert.deepEqual(w.receipts(), [{ venue: 'lancers', kind: 'payout', amount_yen: 4200, verified_by: await ownerScopeFor(reviewer), voided: 0 }]);
  // 生の番号は残さない。
  assert.doesNotMatch(JSON.stringify(w.f.sql.prepare('SELECT * FROM noah_first_earning_receipts').all()), /payout-0001/u);
});

void test('the same payment counts once: resent, sent as another kind, sent at the same time, or claimed by another person', async (t) => {
  const w = await setup(t);
  const revision = (await w.status()).revision;
  const twice = await Promise.all([w.act('receipt', { ...paid, revision }), w.act('receipt', { ...paid, revision })]);
  assert.ok(twice.every((result) => result.status === 200), JSON.stringify(twice.map((result) => result.body)));
  assert.equal((await w.act('receipt', { ...paid, revision })).status, 200);
  assert.equal((await w.act('receipt', { ...paid, kind: 'bank', reference: 'PAYOUT-0001' })).status, 200);
  assert.equal(w.receipts().length, 1);
  assert.equal((await w.status()).revision, revision + 1);
  assert.equal((await w.act('receipt', { ...paid, amountYen: 9999 })).status, 409);
  const stolen = await w.act('receipt', paid, other);
  assert.equal(stolen.status, 409);
  assert.match(stolen.body.error, /記録済み/u);
  assert.equal((await w.status(other)).stage, 'preparing');
  // 売り場が違えば、同じ番号でも別の着金。
  assert.equal((await w.act('receipt', { ...paid, venue: 'crowdworks' }, other)).status, 200);
});

void test('a claim by the person, an order, and an unverified or malformed receipt never count', async (t) => {
  const w = await setup(t);
  const revision = (await w.status()).revision;
  assert.equal((await w.call(seller, { action: 'receipt', revision, ...paid })).status, 403);
  assert.equal((await w.call(seller, { action: 'receipt', revision, scope: w.scopes[seller], ...paid })).status, 403);
  for (const [patch, status] of [[{ checked: false }, 403], [{ kind: 'order' }, 400], [{ kind: 'claim' }, 400], [{ venue: 'ラン サーズ' }, 400], [{ venue: '' }, 400], [{ venue: 'akira' }, 400], [{ venue: 'akira-support' }, 400],
    [{ reference: 'x' }, 400], [{ amountYen: 0 }, 400], [{ amountYen: 1.5 }, 400], [{ amountYen: 1_000_000_001 }, 400], [{ bankDate: '2026-02-30' }, 400], [{ bankDate: '2099-01-01' }, 400]]) {
    assert.equal((await w.act('receipt', { ...paid, ...patch })).status, status, JSON.stringify(patch));
  }
  assert.deepEqual([(await w.status()).stage, w.receipts().length], ['preparing', 0]);
  // 審査者が自分の着金を確かめる事はできない。
  const mine = await ownerScopeFor(reviewer);
  assert.equal((await w.call(reviewer, { action: 'enroll', scope: mine })).status, 200);
  assert.equal((await w.call(reviewer, { action: 'receipt', scope: mine, revision: 1, ...paid })).status, 403);
  assert.throws(() => w.f.sql.prepare("INSERT INTO noah_first_earning_receipts VALUES ('x', ?, 'lancers', 'bank', ?, NULL, NULL, 'op', 1, NULL)").run(w.scopes[seller], 'a'.repeat(64)), /CHECK/u);
});

void test('the Coconala path writes its order and its bank deposit as evidence; a returned or cancelled case withdraws it', async (t) => {
  const w = await setup(t);
  const step = async (action, values) => assert.equal((await w.act(action, values)).status, 200, action);
  const mine = async (action, values = {}) => assert.equal((await w.call(seller, { action, revision: (await w.status()).revision, ...values })).status, 200, action);
  await step('contract', { reference: 'coconala-1' });
  await step('cancel');
  await step('restart');
  await step('contract', { reference: 'coconala-1' });
  await mine('deliver');
  await step('payoutPending');
  await mine('reportBank', { amountYen: 3900, bankDate: DATE });
  assert.deepEqual(w.receipts().map((row) => [row.kind, row.voided]), [['order', 1], ['order', 0]], '本人の報告は証拠にならない');
  await step('verifyBank', { reference: 'case-0001', checked: true });
  assert.deepEqual((await w.status()).source, { venue: 'coconala', kind: 'bank' });
  assert.deepEqual(w.receipts().at(-1), { venue: 'coconala', kind: 'bank', amount_yen: 3900, verified_by: await ownerScopeFor(reviewer), voided: 0 });
  await step('returnBank');
  assert.equal(w.receipts().filter((row) => row.kind === 'bank' && !row.voided).length, 0);
  // 戻した後は、同じ着金を、もう 1 回確かめられる。
  assert.equal((await w.act('receipt', { ...paid, venue: 'coconala', kind: 'bank', reference: 'case-0001', amountYen: 3900 })).status, 200);
  assert.equal(w.receipts().filter((row) => row.kind === 'bank' && !row.voided).length, 1);
});

void test('without the evidence table the Coconala case still works and other venues are refused without a change', async (t) => {
  const w = await setup(t, { evidence: false });
  assert.equal((await w.act('receipt', paid)).status, 503);
  assert.equal((await w.act('contract', { reference: 'coconala-9' })).status, 200);
  assert.equal((await w.status()).stage, 'contracted');
});

const payout = (f, id, owner, patch = {}) => {
  const row = { realm: 'live', state: 'paid', paid_by: 'operator-9', provider_ref: `bank:${id}`, settled_at: Date.UTC(2026, 10, 19, 16), month: '2026-10', ...patch };
  f.sql.prepare(`INSERT INTO noah_akira_payouts (id, realm, owner_id, month, amount_minor, cost_share_minor, net_minor, rail, state, provider_ref, paid_by, created_at, settled_at)
    VALUES (?, ?, ?, ?, 5000, 0, 5000, 'bank_manual', ?, ?, ?, 1, ?)`).run(id, row.realm, owner, row.month, row.state, row.provider_ref, row.paid_by, row.settled_at);
};

void test('a settled Akira payout counts by itself, once; test money, unsettled payouts, self-recorded payouts and other people\'s do not', async (t) => {
  const w = await setup(t, { akira: true });
  payout(w.f, 'p-test', seller, { realm: 'test' });
  payout(w.f, 'p-pending', seller, { state: 'pending', provider_ref: null, paid_by: null, settled_at: null, month: '2026-08' });
  payout(w.f, 'p-self', seller, { paid_by: seller, month: '2026-09' });
  payout(w.f, 'p-other', 'someone-else');
  assert.equal((await w.status()).stage, 'preparing');
  payout(w.f, 'p-real', seller, { month: '2026-10' });
  await Promise.all([w.status(), w.status(), w.status()]);
  const state = await w.status();
  assert.deepEqual([state.stage, state.amountYen, state.bankDate, state.source], ['bank_confirmed', 5000, '2026-11-20', { venue: 'akira', kind: 'payout' }]);
  assert.deepEqual(w.receipts().map((row) => [row.venue, row.verified_by]), [['akira', 'akira-ledger']]);
  // 担当者が戻した受け取りは、開き直しても、もう 1 回数えない。次の払い出しは数える。
  assert.equal((await w.act('returnBank')).status, 200);
  assert.equal((await w.status()).stage, 'payout_pending');
  payout(w.f, 'p-next', seller, { month: '2026-11', settled_at: Date.UTC(2026, 11, 1) });
  assert.equal((await w.status()).stage, 'bank_confirmed');
  // 登録していない人の分は、何も作らない。
  payout(w.f, 'p-free', 'not-enrolled');
  assert.equal(await w.status('not-enrolled'), null);
});

void test('support that was actually paid counts for the maker; a pending or cancelled one does not', async (t) => {
  const w = await setup(t, { akira: true });
  const support = (id, state, lineState, realm = 'live') => {
    w.f.sql.exec('PRAGMA foreign_keys=OFF');
    w.f.sql.prepare(`INSERT INTO noah_akira_lines (id, realm, owner_id, kind, amount_minor, reference, label, month, creator_owner_id, agent_ref, take_bps, psp_bearer, detail, statement_id, state, created_at)
      VALUES (?, ?, 'fan', 'purchase', 500, ?, '応援', '2026-11', ?, 'agent-1', 0, 'creator', '{"support":true}', ?, ?, 1)`).run(`line-${id}`, realm, `support:${id}`, seller, lineState === 'open' ? null : 's-1', lineState);
    w.f.sql.prepare(`INSERT INTO noah_supports (id, owner_id, family_key, creator_owner_id, amount_minor, line_id, state, thanks_neurons, created_at, settled_at) VALUES (?, 'fan', 'agent-1', ?, 500, ?, ?, 0, 1, ?)`)
      .run(id, seller, `line-${id}`, state, state === 'charged' ? Date.UTC(2026, 10, 18) : null);
  };
  support('one', 'pending', 'open');
  support('two', 'cancelled', 'void');
  support('three', 'charged', 'paid', 'test');
  support('four', 'charged', 'refunded');
  assert.equal((await w.status()).stage, 'preparing');
  support('five', 'charged', 'paid');
  assert.deepEqual([(await w.status()).stage, (await w.status()).source.venue, w.receipts().length], ['bank_confirmed', 'akira-support', 1]);
});

void test('the screen says the trial ends and every feature stays, never that anything stops working', async () => {
  const progress = (patch) => ({ stage: 'contracted', revision: 3, usedMs: 9_000_000, limitMs: 9_000_000, availableMs: 0, amountYen: null, bankDate: null, source: null, offerPaidPlan: false, ...patch });
  const page = async (firstEarning, extra = {}) => {
    const ui = screen({ fetch: async () => ({ body: { ownerScope: `owner-v1:${'a'.repeat(64)}`, reviewer: false, firstEarning } }), ...extra });
    const mounted = ui.mount('components/noah-first-earning.tsx');
    await mounted.tick(0);
    return { ui, mounted };
  };
  const line = 'eSIM と同じ体験のお試しは、ここまでです。無料の画面に戻ります。機能はそのまま使えます。';
  const confirmed = { stage: 'bank_confirmed', amountYen: 4200, bankDate: DATE, offerPaidPlan: true };
  for (const state of [progress(), progress({ ...confirmed, source: { venue: 'lancers', kind: 'payout' } })]) {
    const text = (await page(state)).mounted.text();
    assert.ok(text.includes(line), text);
    assert.doesNotMatch(text, /使えなくなり|使えません|止まります/u);
  }
  assert.ok(!(await page(progress({ availableMs: 60_000 }))).mounted.text().includes(line));
  // 応援は、まだ口座に入っていないので「口座に入りました」と書かない。
  const support = (await page(progress({ ...confirmed, source: { venue: 'akira-support', kind: 'payout' } }))).mounted.text();
  assert.match(support, /あなたへの応援 .+ の支払いを確かめました/u);
  assert.doesNotMatch(support, /口座に入りました/u);
  for (const locale of NOAH_LOCALES.filter((item) => item !== 'ja')) assert.notEqual(noahTranslate(locale, line), line, locale);
  assert.ok(Object.hasOwn(NOAH_MESSAGES, 'ほかの売り場の着金を確かめる'));
});

void test('the reviewer sends a receipt from any marketplace with its venue, number, amount and date', async () => {
  const scope = `owner-v1:${'b'.repeat(64)}`;
  const state = { stage: 'preparing', revision: 4, usedMs: 0, limitMs: 9_000_000, availableMs: 60_000, amountYen: null, bankDate: null, source: null, offerPaidPlan: false };
  const ui = screen({ fetch: async () => ({ body: { ownerScope: `owner-v1:${'a'.repeat(64)}`, reviewer: true, firstEarning: state } }) });
  const page = ui.mount('components/noah-first-earning.tsx');
  await page.tick(0);
  await page.change(page.find('input')[0], scope);
  await page.submit(page.find('form')[0]);
  const [form] = page.find('form').filter((node) => node.props['aria-label'] === 'ほかの売り場の着金を確かめる');
  await page.submit(form, { venue: 'lancers', kind: 'payout', reference: 'payout-0001', amount: '4200', date: DATE, checked: 'on' });
  assert.deepEqual(ui.calls.find((item) => item.method === 'POST').body, { action: 'receipt', revision: 4, scope, venue: 'lancers', kind: 'payout', reference: 'payout-0001', amountYen: 4200, bankDate: DATE, checked: true });
});
