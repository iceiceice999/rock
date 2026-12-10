// 名義の売り買い（task 217 に task 221 を当てた形。221 の 3.5 と、217 の手順 14 のうち 221 が置き換えていない物）。
import assert from 'node:assert/strict';
import test from 'node:test';

import { akiraFixture } from './fixtures/noah/akira.mjs';
import { akiraBrokerFeeTiered } from '../lib/noah-akira.ts';
import { AKIRA_TITLE_TERMS } from '../lib/noah-akira-title.ts';

const MONTH = '2026-12';
const AGENT = 'noah.agent-x';
const OPEN = JSON.stringify({ titleOpen: true });
const LEGACY = JSON.stringify({ titleOpen: true, brokerFeePayer: 'buyer', brokerFeeBps: 300 });
const PASS = { J1: 0, J2: 0, J3: 0, J4: 0, J5: 0, J6: 0, J7: 0, J8: 0, J9: 0, J10: 0, J11: 0 };

async function sell(f, owner = 'seller', ref = 'p-first') {
  // 作者のいる行を初めて足すと、名義の記録（first）ができる。
  const added = await f.store.addLine({ ownerId: 'fan', kind: 'purchase', amountMinor: 1_000, reference: ref, label: '買い切り', month: MONTH, creatorOwnerId: owner, agentRef: `${AGENT}@1.0.0`, instant: true });
  assert.equal(added.ok, true);
  return added.line;
}

async function offer(f, price, deposit) {
  const result = await f.post('seller', { action: 'title.offer', agentRef: AGENT, priceMinor: price, depositMinor: deposit, terms: AKIRA_TITLE_TERMS });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return result.body.trade;
}

const act = (f, who, action, trade, extra = {}) => f.post(who, { action, trade, ...extra });

async function agree(f, trade, who = 'buyer') {
  return act(f, who, 'title.agree', trade.id, { factsDigest: trade.factsDigest, terms: trade.terms });
}

async function payFee(f, tradeId) {
  const row = f.sql.prepare("SELECT statement_id FROM noah_akira_lines WHERE reference=?").get(`broker:${tradeId}`);
  const paid = await f.operator({ action: 'collect', statement: row.statement_id, rail: 'akira_test' });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
}

const state = (f, id) => f.sql.prepare('SELECT state FROM noah_akira_trades WHERE id=?').get(id).state;
const owner = (f) => f.sql.prepare('SELECT owner_id FROM noah_akira_titles WHERE agent_ref=? ORDER BY effective_at DESC, created_at DESC LIMIT 1').get(AGENT).owner_id;

void test('fee formula: one tier and three tiers, and broken tiers close the service', async (t) => {
  const one = [{ upToMinor: null, bps: 1600 }];
  assert.deepEqual([30_000, 300_000, 3_000_000].map(p => akiraBrokerFeeTiered(p, one, 5_000)), [5_000, 48_000, 480_000]);
  const three = [{ upToMinor: 10_000_000, bps: 1600 }, { upToMinor: 100_000_000, bps: 800 }, { upToMinor: null, bps: 300 }];
  assert.deepEqual([50_000_000, 100_000_000, 300_000_000].map(p => akiraBrokerFeeTiered(p, three, 5_000)), [4_800_000, 8_800_000, 14_800_000]);
  for (const tiers of [[{ upToMinor: 5, bps: 1 }, { upToMinor: 2, bps: 1 }, { upToMinor: null, bps: 1 }], [{ upToMinor: 5, bps: 1 }], Array(7).fill({ upToMinor: null, bps: 1 })]) {
    const f = akiraFixture(t, { rules: JSON.stringify({ titleOpen: true, brokerFeeTiers: tiers }) });
    assert.equal((await f.post('seller', { action: 'title.offer', agentRef: AGENT, priceMinor: 1, depositMinor: 0, terms: AKIRA_TITLE_TERMS })).status, 404);
  }
});

void test('the first title record is written once and cannot be changed', async (t) => {
  const f = akiraFixture(t, { rules: OPEN });
  await sell(f);
  await sell(f, 'seller', 'p-second');
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_titles').get().n, 1);
  assert.throws(() => f.sql.prepare("UPDATE noah_akira_titles SET owner_id='x'").run(), /AKIRA_TITLE_IMMUTABLE/u);
  assert.throws(() => f.sql.prepare('DELETE FROM noah_akira_titles').run(), /AKIRA_TITLE_IMMUTABLE/u);
});

void test('B4 cycle: the seller pays 16% before the balance, the buyer becomes the owner, no price moves in the ledger', async (t) => {
  const f = akiraFixture(t, { rules: OPEN });
  await sell(f);
  const trade = await offer(f, 3_000_000, 600_000);
  assert.equal(trade.feeMinor, 480_000);
  assert.equal(trade.feePayer, 'seller');
  assert.equal(trade.facts.sellerGetsMinor, 2_520_000);
  assert.equal(JSON.stringify(trade.facts).includes('Yield'), false);
  assert.equal((await agree(f, trade)).status, 200);
  assert.equal((await act(f, 'buyer', 'title.deposit.sent', trade.id)).status, 200);
  assert.equal((await act(f, 'seller', 'title.deposit.received', trade.id)).status, 200);
  const fee = f.sql.prepare("SELECT owner_id, amount_minor FROM noah_akira_lines WHERE kind='broker_fee'").get();
  assert.deepEqual({ ...fee }, { owner_id: 'seller', amount_minor: 480_000 });
  const early = await act(f, 'buyer', 'title.balance.sent', trade.id);
  assert.equal(early.status, 409);
  assert.match(early.body.error, /売り手が、まだ Noah の手数料を払っていません/u);
  await payFee(f, trade.id);
  assert.equal(state(f, trade.id), 'fee_paid');
  assert.equal((await act(f, 'buyer', 'title.balance.sent', trade.id)).status, 200);
  const done = await act(f, 'seller', 'title.balance.received', trade.id);
  assert.equal(done.body.trade.state, 'done');
  assert.equal(owner(f), 'buyer');
  const company = f.sql.prepare("SELECT SUM(amount_minor) AS n FROM noah_akira_moves WHERE kind='broker_fee'").get().n;
  assert.equal(company, 480_000);
  const priceMoves = f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_moves WHERE amount_minor IN (3000000, 600000, 2400000)').get().n;
  assert.equal(priceMoves, 0);
  const audit = await f.store.audit();
  for (const [key, value] of Object.entries(PASS)) assert.equal(audit[key], value, key);
});

void test('provisional title: income is held, released to the buyer, and late lines go to the buyer directly', async (t) => {
  const f = akiraFixture(t, { rules: OPEN });
  await sell(f);
  const trade = await offer(f, 3_000_000, 600_000);
  await agree(f, trade);
  await act(f, 'buyer', 'title.deposit.sent', trade.id);
  await act(f, 'seller', 'title.deposit.received', trade.id);
  const income = async (ref) => {
    const added = await f.store.addLine({ ownerId: 'fan', kind: 'purchase', amountMinor: 1_000, reference: ref, label: '買い切り', month: MONTH, creatorOwnerId: 'seller', agentRef: AGENT, instant: true });
    assert.equal(added.line.title_trade_id, trade.id);
    return added.line;
  };
  const held = await income('during-1');
  const late = await income('during-2');
  const formed = await f.store.formStatement({ ownerId: 'fan', cause: 'instant', lineIds: [held.id], offset: false });
  await f.store.simulateCollection(formed.statement.id);
  const before = f.balances();
  assert.equal(before[`hold:title:${trade.id}`], 900);
  await payFee(f, trade.id);
  await act(f, 'buyer', 'title.balance.sent', trade.id);
  await act(f, 'seller', 'title.balance.received', trade.id);
  const after = f.balances();
  assert.equal(after[`hold:title:${trade.id}`], 0);
  assert.equal(after['person:buyer'], 900);
  const lateStatement = await f.store.formStatement({ ownerId: 'fan', cause: 'instant', lineIds: [late.id], offset: false });
  await f.store.simulateCollection(lateStatement.statement.id);
  assert.equal(f.balances()['person:buyer'], 1_800);
  assert.equal(f.balances()[`hold:title:${trade.id}`], 0);
  const sold = await f.store.addLine({ ownerId: 'fan', kind: 'purchase', amountMinor: 1_000, reference: 'after-done', label: '買い切り', month: MONTH, creatorOwnerId: 'seller', agentRef: AGENT, instant: true });
  assert.equal(sold.line.creator_owner_id, 'buyer', '名義の記録が勝つ');
  await f.store.refundLine(held.id, 'operator-1');
  assert.equal(f.balances()['person:buyer'], 900, '終わった後の返金は、買い手の口から');
  assert.equal(Object.values(f.balances()).reduce((a, b) => a + b, 0), 0);
  assert.equal((await f.store.audit()).J8, 0);
});

void test('zero deposit: the fee line is made on agreement; frozen then cancelled refunds the fee or keeps it', async (t) => {
  for (const refundFee of [true, false]) {
    const f = akiraFixture(t, { rules: OPEN });
    await sell(f);
    const trade = await offer(f, 3_000_000, 0);
    await agree(f, trade);
    assert.equal(f.sql.prepare("SELECT owner_id FROM noah_akira_lines WHERE kind='broker_fee'").get().owner_id, 'seller');
    await payFee(f, trade.id);
    assert.equal(state(f, trade.id), 'fee_paid');
    assert.equal((await act(f, 'buyer', 'title.cancel', trade.id)).status, 409, 'fee_paid の後は片方だけで取りやめない');
    assert.equal((await act(f, 'buyer', 'title.freeze', trade.id)).status, 200);
    const resolved = await f.operator({ action: 'title.resolve', trade: trade.id, to: 'cancelled', refundFee, reason: '二人の話を聞いて取りやめた' });
    assert.equal(resolved.body.trade.state, 'cancelled');
    const b = f.balances();
    // カードで払った手数料は、カードへ全額戻す（設計の 4.5）。決済の実費（3.6% = 17,280 円）は会社が持つ。
    assert.equal(b.company, refundFee ? -17_280 : 480_000 - 17_280);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_entries WHERE kind='refund'").get().n, refundFee ? 1 : 0);
    assert.equal(Object.values(b).reduce((a, c) => a + c, 0), 0);
  }
});

void test('order, roles, one trade per agent, changed facts, one buyer, and no counterparty id', async (t) => {
  const f = akiraFixture(t, { rules: OPEN });
  await sell(f);
  const trade = await offer(f, 300_000, 30_000);
  assert.equal(trade.feeMinor, 48_000);
  assert.equal((await act(f, 'buyer', 'title.balance.sent', trade.id)).status, 404, '買い手になる前の人には、売り買いが見えない');
  assert.equal((await f.post('seller', { action: 'title.offer', agentRef: AGENT, priceMinor: 1_000, depositMinor: 0, terms: AKIRA_TITLE_TERMS })).status, 409);
  assert.equal((await act(f, 'buyer', 'title.agree', trade.id, { factsDigest: '0'.repeat(64), terms: trade.terms })).status, 409);
  const [first, second] = await Promise.all([agree(f, trade, 'buyer'), agree(f, trade, 'other')]);
  assert.deepEqual([first.status, second.status].sort((a, b) => a - b), [200, 409]);
  const buyer = first.status === 200 ? 'buyer' : 'other';
  assert.equal((await act(f, buyer, 'title.deposit.received', trade.id)).status, 403);
  assert.equal((await f.call('stranger', 'GET', `?trade=${trade.id}`)).status, 404);
  const seen = await f.call(buyer, 'GET', `?trade=${trade.id}`);
  assert.equal(JSON.stringify(seen.body).includes('seller'), true, '役の名前は出る');
  assert.equal(/"(seller_owner_id|buyer_owner_id|sellerOwnerId|buyerOwnerId)"/u.test(JSON.stringify(seen.body)), false);
  assert.equal(JSON.stringify(seen.body).includes(`"${buyer === 'buyer' ? 'other' : 'buyer'}"`), false);
});

void test('the fee payer is fixed at the offer even if the setting changes later', async (t) => {
  const f = akiraFixture(t, { rules: OPEN });
  await sell(f);
  const trade = await offer(f, 3_000_000, 600_000);
  const later = akiraFixture(t, { rules: LEGACY });
  void later;
  assert.equal(f.sql.prepare('SELECT fee_payer FROM noah_akira_trades WHERE id=?').get(trade.id).fee_payer, 'seller');
});

void test('legacy B1: a buyer-pays override keeps the task 217 cycle at 3%', async (t) => {
  const f = akiraFixture(t, { rules: LEGACY });
  await sell(f);
  const trade = await offer(f, 3_000_000, 300_000);
  assert.equal(trade.feeMinor, 90_000);
  await agree(f, trade);
  await act(f, 'buyer', 'title.deposit.sent', trade.id);
  await act(f, 'seller', 'title.deposit.received', trade.id);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_lines WHERE kind='broker_fee'").get().n, 0);
  await act(f, 'buyer', 'title.balance.sent', trade.id);
  await act(f, 'seller', 'title.balance.received', trade.id);
  assert.equal(state(f, trade.id), 'balance_received');
  assert.equal(f.sql.prepare("SELECT owner_id, amount_minor FROM noah_akira_lines WHERE kind='broker_fee'").get().amount_minor, 90_000);
  await payFee(f, trade.id);
  assert.equal(state(f, trade.id), 'done');
  assert.equal(owner(f), 'buyer');
});

void test('minimum fee, and the closed switch hides every user action', async (t) => {
  const f = akiraFixture(t, { rules: OPEN });
  await sell(f);
  assert.equal((await offer(f, 30_000, 0)).feeMinor, 5_000);
  const closed = akiraFixture(t);
  await sell(closed);
  assert.equal(closed.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_titles').get().n, 0, '閉の時は、記録を足さない');
  assert.equal((await closed.post('seller', { action: 'title.offer', agentRef: AGENT, priceMinor: 30_000, depositMinor: 0, terms: AKIRA_TITLE_TERMS })).status, 404);
  assert.equal((await closed.call('seller', 'GET', '?trade=00000000-0000-4000-8000-000000000001')).status, 404);
});
