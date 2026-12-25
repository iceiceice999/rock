// アキラ決済の払い出し（task 214 の手順 15）。決済会社は、試験の中の偽の fetch。設定は渡さず、payoutOpen だけ上書きする。
import assert from 'node:assert/strict';
import test from 'node:test';

import { akiraFixture, REVIEWER } from './fixtures/noah/akira.mjs';
import { akiraStripe } from '../lib/noah-akira-stripe.ts';
import { createNoahAkiraPayout } from '../lib/noah-akira-payout.ts';

const DAY = 86_400_000;
const KEY = 'sk_test_AkiraPayoutFixtureOnly';
const MONTH = '2026-12';
// 寄港日の決まり（2026-12-13）は、下の「寄港日」の試験で確かめる。ほかの試験は、日に関わらず動かすため portDayOnly を切る。
const OPEN = JSON.stringify({ payoutOpen: true, portDayOnly: false });

/** 偽の決済会社。state.transfer で送金の答え（ok・timeout・decline）を決める。 */
function fakeStripe() {
  const state = { transfer: 'ok', creates: 0, transfers: [], ready: true, amountDelta: 0 };
  async function fetcher(url, init = {}) {
    const u = new URL(url);
    const method = init.method ?? 'GET';
    const body = new URLSearchParams(init.body ?? '');
    if (u.pathname.startsWith('/v1/accounts/')) {
      return Response.json({ id: u.pathname.split('/').pop(), charges_enabled: state.ready, payouts_enabled: state.ready, details_submitted: true, capabilities: { transfers: state.ready ? 'active' : 'inactive' } });
    }
    if (u.pathname === '/v1/transfers' && method === 'POST') {
      state.creates++;
      if (state.transfer === 'decline') return Response.json({ error: { message: 'insufficient funds' } }, { status: 400 });
      const transfer = { id: `tr_${state.transfers.length + 1}`, amount: Number(body.get('amount')), currency: 'jpy', destination: body.get('destination'), transfer_group: body.get('transfer_group'), livemode: false, reversed: false };
      state.transfers.push(transfer);
      if (state.transfer === 'timeout') throw new Error('timeout');
      return Response.json(transfer);
    }
    if (u.pathname === '/v1/transfers' && method === 'GET') {
      const group = u.searchParams.get('transfer_group');
      return Response.json({ data: state.transfers.filter((item) => item.transfer_group === group) });
    }
    const read = u.pathname.match(/^\/v1\/transfers\/(tr_\w+)$/u);
    if (read) {
      const found = state.transfers.find((item) => item.id === read[1]);
      return Response.json({ ...found, amount: found.amount + state.amountDelta });
    }
    return new Response(null, { status: 404 });
  }
  return { state, fetcher };
}

function setup(t, options = {}) {
  const fake = fakeStripe();
  const stripe = options.noStripe ? null : akiraStripe({ secretKey: KEY, realm: 'test', origin: 'https://noah.test' }, fake.fetcher);
  const f = akiraFixture(t, { rules: options.rules ?? OPEN, stripe, portDaySeed: options.portDaySeed });
  f.sql.exec('CREATE TABLE IF NOT EXISTS sky_commerce_sellers (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, mode TEXT NOT NULL, account_id TEXT, created_at INTEGER NOT NULL)');
  const payout = createNoahAkiraPayout(f.store, { db: f.db, now: f.deps.now, stripe });
  return { f, fake, payout };
}

const seller = (f, owner, account = `acct_${owner.replace(/\W/gu, '')}`) => f.sql.prepare("INSERT INTO sky_commerce_sellers VALUES (?, ?, 'test', ?, 1)").run(`s-${owner}`, owner, account);
const credit = (f, owner, amountMinor, reference = `c-${owner}-${amountMinor}`) => f.store.post({
  kind: 'credit', reference, actor: 'test', totalMinor: amountMinor,
  moves: [{ seq: 1, kind: 'credit', from: 'company', to: `person:${owner}`, amountMinor, lineId: null }],
});
const agree = (f, owner) => f.store.agreePayout(owner, 'akira-payout-1');
const nextMonth = (f) => f.advance(31 * DAY);
const total = (f) => Object.values(f.balances()).reduce((sum, value) => sum + value, 0);
const payoutRow = (f, owner) => f.sql.prepare('SELECT * FROM noah_akira_payouts WHERE owner_id=?').get(owner);

async function audited(f, payout) {
  const audit = await f.store.audit();
  for (const key of ['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'J10', 'J11']) assert.equal(audit[key], 0, key);
  assert.equal(await payout.auditJ18(), 0, 'J18');
}

void test('preview: the O1 case, 3,000 yen pays (share 457, net 2,543), 2,999 carries, consent and destination are required', async (t) => {
  const { f, payout } = setup(t);
  for (const owner of ['o1', 'min', 'below', 'noconsent', 'nowhere', 'negative']) if (owner !== 'nowhere') seller(f, owner);
  await credit(f, 'o1', 10_000);
  await credit(f, 'min', 3_000);
  await credit(f, 'below', 2_999);
  await credit(f, 'noconsent', 5_000);
  await credit(f, 'nowhere', 5_000);
  for (const owner of ['o1', 'min', 'below', 'nowhere']) await agree(f, owner);
  nextMonth(f);
  await credit(f, 'o1', 2_345, 'after-cutoff');
  const preview = await payout.payoutPreview(MONTH);
  const by = Object.fromEntries(preview.people.map((row) => [row.ownerRef, row]));
  assert.deepEqual([by.o1.action, by.o1.amountMinor, by.o1.costShareMinor, by.o1.netMinor], ['pay', 10_000, 475, 9_525], '締めの後の受け取りは払わない');
  assert.deepEqual([by.min.amountMinor, by.min.costShareMinor, by.min.netMinor], [3_000, 457, 2_543]);
  assert.equal(by.below.reason, 'below_minimum');
  assert.equal(by.noconsent.reason, 'consent_required');
  assert.equal(by.nowhere.reason, 'destination_required');
  assert.equal(preview.payCount, 2);
  await assert.rejects(payout.payoutPreview('2027-01'), /月が終わってから/u);
  await payout.payoutRun(MONTH, { actor: 'op' });
  assert.equal(payoutRow(f, 'noconsent'), undefined, '同意の無い人の行は、できない');
  assert.equal(payoutRow(f, 'min').consent_terms, 'akira-payout-1');
  await agree(f, 'noconsent');
  assert.equal((await payout.payoutPreview(MONTH)).people.find((row) => row.ownerRef === 'noconsent').action, 'pay');
  await audited(f, payout);
});

void test('hold, send once, paid: the balance moves into the hold, Stripe receives the net, the share goes to the company, and running twice adds nothing', async (t) => {
  const { f, fake, payout } = setup(t);
  seller(f, 'payee');
  await credit(f, 'payee', 10_000);
  await agree(f, 'payee');
  nextMonth(f);
  await payout.payoutRun(MONTH, { actor: 'op' });
  await payout.payoutRun(MONTH, { actor: 'op' });
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_payouts').get().n, 1);
  const row = payoutRow(f, 'payee');
  assert.equal(f.balances()['person:payee'], 0);
  assert.equal(f.balances()[`hold:payout:${row.id}`], 10_000);
  await payout.payoutSend(row.id, { actor: 'op' });
  await payout.payoutSend(row.id, { actor: 'op' });
  assert.equal(fake.state.creates, 1, '送金の依頼は 1 回');
  assert.equal(payoutRow(f, 'payee').state, 'paid');
  const b = f.balances();
  assert.equal(b['psp:stripe'], 9_525);
  assert.equal(b[`hold:payout:${row.id}`] ?? 0, 0);
  assert.equal(total(f), 0);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_entries WHERE kind IN ('payout_hold', 'payout_paid')").get().n, 2);
  await audited(f, payout);
});

void test('unknown transfers are read back, never sent again; declined transfers release the hold and can be retried', async (t) => {
  const { f, fake, payout } = setup(t);
  for (const owner of ['a', 'b', 'c', 'd']) { seller(f, owner); await credit(f, owner, 10_000); await agree(f, owner); }
  nextMonth(f);
  await payout.payoutRun(MONTH, { actor: 'op' });
  const id = (owner) => payoutRow(f, owner).id;

  fake.state.transfer = 'timeout';
  await payout.payoutSend(id('a'), { actor: 'op' });
  assert.equal(payoutRow(f, 'a').state, 'unknown');
  await payout.payoutCheck(id('a'), { actor: 'op' });
  assert.equal(payoutRow(f, 'a').state, 'paid', '送金が 1 件あれば paid');

  // 決済会社に記録が無い（送金が届いていない）時。
  fake.state.transfer = 'ok';
  f.sql.prepare("UPDATE noah_akira_payouts SET state='unknown', settled_at=? WHERE id=?").run(f.deps.now(), id('b'));
  const creates = fake.state.creates;
  await payout.payoutCheck(id('b'), { actor: 'op' });
  assert.equal(payoutRow(f, 'b').state, 'unknown', '10 分以内は待つ');
  f.advance(11 * 60_000);
  await payout.payoutCheck(id('b'), { actor: 'op' });
  assert.equal(payoutRow(f, 'b').state, 'failed');
  assert.equal(f.balances()['person:b'], 10_000, '預かりが戻る');
  assert.equal(fake.state.creates, creates, '送り直していない');

  fake.state.transfer = 'decline';
  await payout.payoutSend(id('c'), { actor: 'op' });
  assert.equal(payoutRow(f, 'c').state, 'failed');
  assert.equal(f.balances()['person:c'], 10_000);
  fake.state.transfer = 'ok';
  await payout.payoutRetry(id('c'), { actor: 'op' });
  assert.equal(payoutRow(f, 'c').attempt, 2);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_entries WHERE reference=?").get(`payout:${id('c')}:2`).n, 1);
  await payout.payoutSend(id('c'), { actor: 'op' });
  assert.equal(payoutRow(f, 'c').state, 'paid');
  assert.equal(fake.state.transfers.at(-1).transfer_group, `akira-payout:${id('c')}:2`);

  // 止める・戻す。
  await payout.payoutHold(id('d'), true);
  await assert.rejects(payout.payoutSend(id('d'), { actor: 'op' }), /送金できません/u);
  await payout.payoutHold(id('d'), false);
  await payout.payoutSend(id('d'), { actor: 'op' });
  assert.equal(total(f), 0);
  await audited(f, payout);
});

void test('negative balances, own minimums, closed payouts and a broken ledger write nothing', async (t) => {
  const { f, payout } = setup(t);
  seller(f, 'neg');
  seller(f, 'own');
  await f.store.post({ kind: 'adjust', reference: 'neg-1', actor: 'test', totalMinor: 500, moves: [{ seq: 1, kind: 'adjust', from: 'person:neg', to: 'company', amountMinor: 500, lineId: null }] });
  await credit(f, 'own', 5_000);
  await agree(f, 'own');
  await assert.rejects(f.store.saveSettings('own', { payoutMinMinor: 2_000 }), /最低額/u);
  await f.store.saveSettings('own', { payoutMinMinor: 10_000 });
  nextMonth(f);
  const preview = await payout.payoutPreview(MONTH);
  assert.equal(preview.people.some((row) => row.ownerRef === 'neg'), false, '残高が負の人は、払う人に入らない');
  assert.equal(preview.people.find((row) => row.ownerRef === 'own').reason, 'below_minimum');
  await payout.payoutRun(MONTH, { actor: 'op' });
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_payouts').get().n, 0);

  const closed = setup(t, { rules: JSON.stringify({ payoutOpen: false }) });
  seller(closed.f, 'x');
  await credit(closed.f, 'x', 9_000);
  await assert.rejects(closed.payout.payoutRun(MONTH, { actor: 'op' }), /まだ開いていません/u);
  assert.equal((await closed.f.post('someone', { action: 'payout.run', month: MONTH })).status, 404, '審査者でない人は 404');

  const broken = setup(t);
  seller(broken.f, 'y');
  await credit(broken.f, 'y', 9_000);
  await agree(broken.f, 'y');
  // 帳簿の裏で、行を払った事にする（J3 が合わなくなる）。
  const added = await broken.f.store.addLine({ ownerId: 'z', kind: 'purchase', amountMinor: 300, reference: 'broken-1', label: '買い切り', month: MONTH, instant: true });
  assert.equal(added.ok, true, JSON.stringify(added));
  await broken.f.store.formStatement({ ownerId: 'z', cause: 'instant', lineIds: [added.line.id] });
  broken.f.sql.prepare("UPDATE noah_akira_lines SET state='paid' WHERE id=?").run(added.line.id);
  assert.notEqual((await broken.f.store.audit()).J3, 0);
  nextMonth(broken.f);
  await assert.rejects(broken.payout.payoutRun(MONTH, { actor: 'op' }), /帳簿の確かめが合いません/u);
});

void test('bank transfers: the operator records the reference and the real fee; a smaller real fee is returned, a larger one is not taken', async (t) => {
  const { f, payout } = setup(t, { rules: JSON.stringify({ payoutOpen: true, portDayOnly: false, payoutBankFeeMinor: 330 }) });
  for (const owner of ['m1', 'm2', 'zero']) await payout.setManual(owner, true);
  await credit(f, 'm1', 10_000);
  await credit(f, 'm2', 10_000);
  for (const owner of ['m1', 'm2']) await agree(f, owner);
  nextMonth(f);
  await payout.payoutRun(MONTH, { actor: 'op' });
  const m1 = payoutRow(f, 'm1');
  assert.deepEqual([m1.rail, m1.cost_share_minor, m1.net_minor], ['bank_manual', 330, 9_670]);
  assert.match(await payout.exportCsv(MONTH), new RegExp(`${m1.id},m1,9670`, 'u'));
  await assert.rejects(payout.payoutPaid(m1.id, { ref: 'furikomi-1', actor: 'op' }), /手数料の実額/u);
  await payout.payoutPaid(m1.id, { ref: 'furikomi-1', feeMinor: 220, actor: 'op' });
  assert.equal(f.balances()['person:m1'], 110, '差の 110 円が戻る');
  assert.equal(f.balances()['bank:manual'], 9_670 + 220);
  await assert.rejects(payout.payoutPaid(payoutRow(f, 'm2').id, { ref: 'furikomi-1', feeMinor: 0, actor: 'op' }), /もう使われています/u);
  const before = f.balances().company;
  await payout.payoutPaid(payoutRow(f, 'm2').id, { ref: 'furikomi-2', feeMinor: 440, actor: 'op' });
  assert.equal(f.balances()['person:m2'] ?? 0, 0, '受け取る人から、足して取らない');
  assert.equal(f.balances().company - before, 330 - 440, '会社が 110 円を持つ');
  assert.equal(total(f), 0);

  // 分担が 0 円の人（銀行振込の実費が 0）は、同意が無くても払える。
  const free = setup(t);
  await free.payout.setManual('zero', true);
  await credit(free.f, 'zero', 4_000);
  nextMonth(free.f);
  await free.payout.payoutRun(MONTH, { actor: 'op' });
  assert.deepEqual([payoutRow(free.f, 'zero').cost_share_minor, payoutRow(free.f, 'zero').consent_terms], [0, null]);
  await audited(f, payout);
});

void test('Stripe fee for the month: 35 yen above the real fee is split 18 and 17, once; a different amount is refused; a larger real fee returns nothing', async (t) => {
  const { f, payout } = setup(t, { rules: JSON.stringify({ payoutOpen: true, portDayOnly: false, payoutStripeBps: 0, payoutStripeMonthlyMinor: 0, payoutStripePerPayoutMinor: 475 }) });
  const shares = { p1: 475, p2: 460 };
  for (const owner of Object.keys(shares)) { seller(f, owner); await credit(f, owner, 10_000); await agree(f, owner); }
  nextMonth(f);
  await payout.payoutRun(MONTH, { actor: 'op' });
  // p2 の分担を 460 にする（行を作った後の値で、送金と帳簿が同じになるように、送る前に直す）。
  const p2 = payoutRow(f, 'p2');
  f.sql.prepare('UPDATE noah_akira_payouts SET cost_share_minor=460, net_minor=9540 WHERE id=?').run(p2.id);
  for (const owner of Object.keys(shares)) await payout.payoutSend(payoutRow(f, owner).id, { actor: 'op' });
  const month = new Date(f.deps.now() + 9 * 3_600_000).toISOString().slice(0, 7);
  const result = await payout.payoutFee({ month, actualMinor: 900, note: '決済会社の請求から写した', actor: 'op' });
  assert.deepEqual(result, { sharesMinor: 935, actualMinor: 900, returnedMinor: 35, returned: 2 });
  const ids = Object.keys(shares).map((owner) => [owner, payoutRow(f, owner).id]).sort((a, b) => (a[1] < b[1] ? -1 : 1));
  const parts = ids.map(([owner]) => f.balances()[`person:${owner}`]);
  assert.deepEqual(parts.sort((a, b) => b - a), [18, 17]);
  assert.deepEqual(await payout.payoutFee({ month, actualMinor: 900, note: '決済会社の請求から写した', actor: 'op' }), result);
  await assert.rejects(payout.payoutFee({ month, actualMinor: 901, note: '決済会社の請求から写した', actor: 'op' }), /もう書いてあります/u);
  assert.equal(await payout.auditJ18(), 0);
  // 実額が分担より多い月は、戻さない。
  const later = new Date(f.deps.now() + 9 * 3_600_000 - 40 * DAY).toISOString().slice(0, 7);
  assert.deepEqual(await payout.payoutFee({ month: later, actualMinor: 1_000, note: '決済会社の請求から写した', actor: 'op' }), { sharesMinor: 0, actualMinor: 1_000, returnedMinor: 0, returned: 0 });
});

void test('reconcile finds one changed amount; the test rail pays without network', async (t) => {
  const { f, fake, payout } = setup(t);
  seller(f, 'r1');
  await credit(f, 'r1', 10_000);
  await agree(f, 'r1');
  nextMonth(f);
  await payout.payoutRun(MONTH, { actor: 'op' });
  await payout.payoutSend(payoutRow(f, 'r1').id, { actor: 'op' });
  const month = new Date(f.deps.now() + 9 * 3_600_000).toISOString().slice(0, 7);
  assert.deepEqual((await payout.reconcile(month)).mismatched, []);
  fake.state.amountDelta = 1;
  assert.deepEqual((await payout.reconcile(month)).mismatched, [{ kind: 'payout', ref: 'tr_1', field: 'amount' }]);

  const local = setup(t, { noStripe: true });
  seller(local.f, 't1');
  await credit(local.f, 't1', 10_000);
  await agree(local.f, 't1');
  nextMonth(local.f);
  await local.payout.payoutRun(MONTH, { actor: 'op' });
  const row = payoutRow(local.f, 't1');
  assert.equal(row.rail, 'akira_test');
  await local.payout.payoutSend(row.id, { actor: 'op' });
  assert.equal(payoutRow(local.f, 't1').state, 'paid');
  assert.equal(local.f.balances()['psp:akira_test'], 9_525);
  await audited(local.f, local.payout);
});

void test('the API: quote and payouts for the user, operator-only actions, J18 in the audit, and no bank account numbers anywhere', async (t) => {
  const { f, payout } = setup(t);
  seller(f, 'user-1');
  await credit(f, 'user-1', 10_000);
  const view = await f.call('user-1', 'GET', '');
  assert.deepEqual(view.body.me.payoutQuote, { rail: 'stripe_connect', amountMinor: 10_000, costMinor: 475, netMinor: 9_525, minMinor: 3_000 });
  assert.equal((await f.post('user-1', { action: 'payout.preview', month: MONTH })).status, 404);
  await f.post('user-1', { action: 'payout.agree', agreed: true, terms: 'akira-payout-1' });
  nextMonth(f);
  assert.equal((await f.operator({ action: 'payout.run', month: MONTH })).status, 200);
  const list = await f.call(REVIEWER, 'GET', `?payouts=${MONTH}`);
  assert.equal(list.body.payouts.length, 1);
  assert.equal((await f.call('user-1', 'GET', `?payouts=${MONTH}`)).status, 404);
  const audit = await f.call(REVIEWER, 'GET', '?audit=1');
  assert.equal(audit.body.audit.J18, 0);
  const mine = await f.call('user-1', 'GET', '');
  assert.equal(mine.body.payouts.length, 1);
  assert.equal(mine.body.payouts[0].state, 'pending');
  const rows = JSON.stringify(f.sql.prepare('SELECT * FROM noah_akira_payouts').all());
  assert.doesNotMatch(rows, /口座|account_number|routing/u);
  await audited(f, payout);
});

// ---------------------------------------------------------------------------
// 寄港日（task 278 の 1.2）。払い出しの実行は寄港日だけ。下書きは、いつでも見られる。
// ---------------------------------------------------------------------------
void test('portDayOnly: the run stops on an ordinary day and passes on a port day; the preview is always open and shows the port day only from 72 hours before', async (t) => {
  const { f, payout } = setup(t, { rules: JSON.stringify({ payoutOpen: true }) });
  assert.equal(f.rules.portDayOnly, true);
  seller(f, 'a');
  await credit(f, 'a', 9_000);
  await agree(f, 'a');
  nextMonth(f);
  const opens = Date.UTC(2027, 0, 22);
  const preview = await payout.payoutPreview(MONTH);
  assert.deepEqual(preview.portDay, { announced: false });
  assert.equal(preview.payCount, 1);
  await assert.rejects(payout.payoutRun(MONTH, { actor: 'op' }), (error) => {
    assert.equal(error.status, 409);
    assert.match(error.message, /寄港日にだけ/u);
    assert.doesNotMatch(error.message, /\d{4}-\d{2}|22|満月/u);
    return true;
  });
  f.advance(opens - 3 * DAY - 1 - f.deps.now());
  assert.deepEqual((await payout.payoutPreview(MONTH)).portDay, { announced: false });
  f.advance(1);
  assert.deepEqual((await payout.payoutPreview(MONTH)).portDay, { announced: true, opensAt: opens, closesAt: opens + 2 * DAY });
  await assert.rejects(payout.payoutRun(MONTH, { actor: 'op' }), /次の寄港日: 2027-01-22（UTC）/u);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_payouts').get().n, 0);
  f.advance(opens - 1 - f.deps.now());
  await assert.rejects(payout.payoutRun(MONTH, { actor: 'op' }), /寄港日/u);
  f.advance(1);
  assert.equal((await payout.payoutRun(MONTH, { actor: 'op' })).made, 1);
  f.advance(2 * DAY - 1);
  assert.equal((await payout.payoutRun(MONTH, { actor: 'op' })).made, 0, '閉じる 1 ミリ秒前までは通る');
  f.advance(1);
  await assert.rejects(payout.payoutRun(MONTH, { actor: 'op' }), /寄港日/u);
  assert.equal((await payout.payoutPreview(MONTH)).payCount, 0, '下書きは、閉じた後も見られる');
});

void test('port day: pressing twice, and at the same time, inside the window pays each of 30 people once; nothing is sent outside it', async (t) => {
  const { f, fake, payout } = setup(t, { rules: JSON.stringify({ payoutOpen: true }) });
  for (let i = 0; i < 30; i++) {
    seller(f, `p${i}`);
    await credit(f, `p${i}`, 9_000);
    await agree(f, `p${i}`);
  }
  f.advance(Date.UTC(2027, 0, 22) - f.deps.now());
  await Promise.all([payout.payoutRun(MONTH, { actor: 'op' }), payout.payoutRun(MONTH, { actor: 'op' })]);
  assert.equal((await payout.payoutRun(MONTH, { actor: 'op' })).made, 0);
  assert.deepEqual({ ...f.sql.prepare('SELECT COUNT(*) AS n, COUNT(DISTINCT owner_id) AS people FROM noah_akira_payouts').get() }, { n: 30, people: 30 });
  const ids = f.sql.prepare('SELECT id FROM noah_akira_payouts ORDER BY id').all().map((row) => row.id);
  // 半分だけ送って、途中で止まった。同じ物を 2 回押しても、送金は 1 回。
  for (const id of ids.slice(0, 15)) {
    await payout.payoutSend(id, { actor: 'op' });
    await payout.payoutSend(id, { actor: 'op' });
  }
  assert.equal(fake.state.creates, 15);
  // 窓が閉じた後は、残りを送らない。行は待ったまま残る。
  f.advance(2 * DAY);
  for (const id of ids.slice(15)) await assert.rejects(payout.payoutSend(id, { actor: 'op' }), /送金は、寄港日にだけ/u);
  assert.equal(fake.state.creates, 15);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_payouts WHERE state='pending'").get().n, 15);
  // 次の寄港日（2 月 13 日）に、続きから送れる。
  f.advance(Date.UTC(2027, 1, 13) - f.deps.now());
  for (const id of ids) await payout.payoutSend(id, { actor: 'op' });
  assert.equal(fake.state.creates, 30);
  assert.equal(new Set(fake.state.transfers.map((item) => item.transfer_group)).size, 30);
  await audited(f, payout);
});

void test('port day: a missed month is not lost; the next port day pays it once', async (t) => {
  const { f, payout } = setup(t, { rules: JSON.stringify({ payoutOpen: true }) });
  seller(f, 'a');
  await credit(f, 'a', 9_000);
  await agree(f, 'a');
  f.advance(Date.UTC(2027, 1, 13, 5) - f.deps.now()); // 1 月 22 日の寄港日は、だれも押さなかった。
  assert.equal((await payout.payoutRun('2027-01', { actor: 'op' })).made, 1);
  assert.equal((await payout.payoutRun(MONTH, { actor: 'op' })).made, 0, '前の月の分も、もう一緒に出ている');
  assert.equal(payoutRow(f, 'a').amount_minor, 9_000);
  await audited(f, payout);
});

void test('port day: with no seed (or a short one) payouts stay closed on every day, even when portDayOnly is off', async (t) => {
  for (const portDaySeed of [null, '', 'abcdefghijklmnopqrstuvwxyz01234', 'x'.repeat(40)]) {
    for (const portDayOnly of [true, false]) {
      const { f, payout } = setup(t, { rules: JSON.stringify({ payoutOpen: true, portDayOnly }), portDaySeed });
      seller(f, 'a');
      await credit(f, 'a', 9_000);
      await agree(f, 'a');
      nextMonth(f);
      assert.deepEqual((await payout.payoutPreview(MONTH)).portDay, { announced: false });
      for (let day = 0; day < 31; day++) {
        await assert.rejects(payout.payoutRun(MONTH, { actor: 'op' }), (error) => error.status === 503 && /NOAH_PORT_DAY_SEED/u.test(error.message));
        f.advance(DAY);
      }
      assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_payouts').get().n, 0);
    }
  }
});

void test('port day: the user API, the operator API and the bank table hide the day before 72 hours and show it after', async (t) => {
  const { f } = setup(t, { rules: JSON.stringify({ payoutOpen: true }) });
  const opens = Date.UTC(2027, 0, 22);
  const replies = async () => JSON.stringify([
    (await f.call('user-1', 'GET')).body, (await f.call(REVIEWER, 'GET')).body,
    (await f.operator({ action: 'payout.preview', month: MONTH })).body, (await f.operator({ action: 'payout.run', month: MONTH })).body,
    (await f.call(REVIEWER, 'GET', `?export=${MONTH}`)).body, (await f.call(REVIEWER, 'GET', `?payouts=${MONTH}`)).body,
    (await f.call(REVIEWER, 'GET', `?statements=${MONTH}`)).body, (await f.call(REVIEWER, 'GET', '?audit=1')).body,
  ]);
  const days = [String(opens), String(opens + 2 * DAY), '2027-01-22', '2027-01-24'];
  for (const at of [Date.UTC(2027, 0, 5), opens - 3 * DAY - 1, opens - 3 * DAY, opens + 2 * DAY]) {
    f.advance(at - f.deps.now());
    if (at === opens - 3 * DAY) {
      assert.deepEqual((await f.call('user-1', 'GET')).body.portDay, { announced: true, opensAt: opens, closesAt: opens + 2 * DAY });
      assert.match(await replies(), /2027-01-22/u);
      assert.equal((await f.call(REVIEWER, 'GET', `?export=${MONTH}`)).status, 409);
      continue;
    }
    assert.deepEqual((await f.call('user-1', 'GET')).body.portDay, { announced: false });
    const text = await replies();
    for (const day of at < opens ? days : ['2027-02-13', String(Date.UTC(2027, 1, 13))]) assert.equal(text.includes(day), false, `${new Date(at).toISOString()} に ${day}`);
  }
});
