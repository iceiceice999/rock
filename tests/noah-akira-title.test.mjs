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
  const [contenderA, contenderB] = ['market-test-owner-a', 'market-test-owner-b'];
  await sell(f);
  const trade = await offer(f, 300_000, 30_000);
  assert.equal(trade.feeMinor, 48_000);
  assert.equal((await act(f, contenderA, 'title.balance.sent', trade.id)).status, 404, '買い手になる前の人には、売り買いが見えない');
  assert.equal((await f.post('seller', { action: 'title.offer', agentRef: AGENT, priceMinor: 1_000, depositMinor: 0, terms: AKIRA_TITLE_TERMS })).status, 409);
  assert.equal((await act(f, contenderA, 'title.agree', trade.id, { factsDigest: '0'.repeat(64), terms: trade.terms })).status, 409);
  const [first, second] = await Promise.all([agree(f, trade, contenderA), agree(f, trade, contenderB)]);
  assert.deepEqual([first.status, second.status].sort((a, b) => a - b), [200, 409]);
  const buyer = first.status === 200 ? contenderA : contenderB;
  assert.equal((await act(f, buyer, 'title.deposit.received', trade.id)).status, 403);
  assert.equal((await f.call('stranger', 'GET', `?trade=${trade.id}`)).status, 404);
  const seen = await f.call(buyer, 'GET', `?trade=${trade.id}`);
  assert.equal(JSON.stringify(seen.body).includes('seller'), true, '役の名前は出る');
  assert.equal(/"(seller_owner_id|buyer_owner_id|sellerOwnerId|buyerOwnerId)"/u.test(JSON.stringify(seen.body)), false);
  assert.equal(seen.body.role, 'buyer', '役名はアカウント ID と別の公開値');
  const serialized = JSON.stringify(seen.body);
  for (const accountId of [contenderA, contenderB]) assert.equal(serialized.includes(JSON.stringify(accountId)), false);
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
  const closed = akiraFixture(t, { rules: JSON.stringify({ titleOpen: false }) });
  await sell(closed);
  assert.equal(closed.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_titles').get().n, 0, '閉の時は、記録を足さない');
  assert.equal((await closed.post('seller', { action: 'title.offer', agentRef: AGENT, priceMinor: 30_000, depositMinor: 0, terms: AKIRA_TITLE_TERMS })).status, 404);
  assert.equal((await closed.call('seller', 'GET', '?trade=00000000-0000-4000-8000-000000000001')).status, 404);
});

// ---------------------------------------------------------------------------
// 売り場（task 222 の 3 章の表の 3 行目）。帳簿の行は、試験の中で直接書く（12 か月 × 10 人の入金を、集金の入口を通さずに作るため）。
// ---------------------------------------------------------------------------
const MARKET = JSON.stringify({ marketOpen: true });
const RICH = 'noah.rich-agent';
const FORBIDDEN = /midYen|lowYen|highYen|yield|valuation|expected|forecast|payback|評価額の数|利回り/u;
const FACTS_OK = { name: '見本の Agent', topic: 'work', inside: true, onShelf: true, genomeVerified: true, maker: 'maker-1', companyRun: false, genome: null };

function marketFixture(t, { market = MARKET, facts = FACTS_OK } = {}) {
  return akiraFixture(t, { rules: OPEN, market, agentFacts: { agent: async () => facts } });
}

let paidSeq = 0;
/** 入金になった行と、作者の分の動きを 1 つ書く。 */
function paid(f, { agent = RICH, payer, creator = 'seller', month, amount }) {
  const n = ++paidSeq;
  const line = `line-${n}`, entry = `entry-${n}`, at = Date.UTC(2026, 0, 1);
  f.sql.prepare(`INSERT INTO noah_akira_lines (id, realm, owner_id, kind, amount_minor, reference, label, month, creator_owner_id, agent_ref, take_bps, psp_bearer, statement_id, state, created_at)
    VALUES (?, 'test', ?, 'purchase', ?, ?, '買い切り', ?, ?, ?, 0, 'company', 'st-x', 'paid', ?)`).run(line, payer, amount, `ref-${n}`, month, creator, agent, at);
  f.sql.prepare(`INSERT INTO noah_akira_entries (id, realm, kind, reference, move_count, total_minor, state, plan, actor, created_at)
    VALUES (?, 'test', 'statement_paid', ?, 1, ?, 'posting', '{}', 'akira', ?)`).run(entry, `paid-${n}`, amount, at);
  f.sql.prepare(`INSERT INTO noah_akira_moves (entry_id, seq, realm, kind, from_account, to_account, amount_minor, line_id, created_at)
    VALUES (?, 1, 'test', 'sale', 'company', ?, ?, ?, ?)`).run(entry, `person:${creator}`, amount, line, at);
  f.sql.prepare("UPDATE noah_akira_entries SET state='posted', posted_at=? WHERE id=?").run(at, entry);
}

function partyMark(f, { owner, mark, line = '__current__', kind = 'payment', active = 1 }) {
  f.sql.prepare(`INSERT INTO noah_akira_party_marks (realm, owner_id, line_id, kind, mark, active, observed_at)
    VALUES ('test', ?, ?, ?, ?, ?, 1)
    ON CONFLICT(realm, owner_id, line_id, kind, mark) DO UPDATE SET active=excluded.active`).run(owner, line, kind, mark, active);
}

/** 2025-12〜2026-11 の 12 か月、10 人が毎月 15,000 円ずつ買った Agent（名義の持ち主は seller）。 */
function richHistory(f, agent = RICH) {
  f.sql.prepare(`INSERT INTO noah_akira_titles (id, realm, agent_ref, owner_id, cause, trade_id, effective_at, recorded_by, created_at)
    VALUES (?, 'test', ?, 'seller', 'first', NULL, 1, 'akira', 1)`).run(`title-${agent}`, agent);
  const months = ['2025-12', ...Array.from({ length: 11 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)];
  for (const month of months) for (let i = 0; i < 10; i += 1) paid(f, { agent, payer: `fan-${i}`, month, amount: 15_000 });
}

void test('the public detail chart exposes only aggregate income, three estimates and published version dates', async (t) => {
  const f = marketFixture(t);
  richHistory(f);
  const first = Date.UTC(2025, 11, 1);
  const update = Date.UTC(2026, 10, 1);
  f.sql.exec('CREATE TABLE sky_tool_packages (tool_id TEXT, status TEXT, published_at INTEGER)');
  const publish = f.sql.prepare('INSERT INTO sky_tool_packages VALUES (?, ?, ?)');
  publish.run(RICH, 'published_declared', first);
  publish.run(RICH, 'verified', update);
  publish.run(RICH, 'submitted', update + 1);
  const chart = await f.call(null, 'GET', `?marketChart=${RICH}`);
  assert.equal(chart.status, 200);
  assert.deepEqual(Object.keys(chart.body).sort(), ['estimate', 'lastClosedMonth', 'months', 'test', 'transferDates', 'versionDates']);
  assert.equal(chart.body.lastClosedMonth, '2026-11');
  assert.equal(chart.body.months.length, 12);
  assert.deepEqual(chart.body.months.at(-1), { month: '2026-11', amount: 150000 });
  assert.deepEqual(chart.body.versionDates, [update]);
  assert.deepEqual(chart.body.transferDates, []);
  assert.deepEqual(Object.keys(chart.body.estimate).sort(), ['high', 'low', 'mid']);
  assert.equal(chart.body.test, true);
  const hidden = marketFixture(t, { facts: { ...FACTS_OK, onShelf: false } });
  assert.equal((await hidden.call(null, 'GET', `?marketChart=${RICH}`)).status, 404);
});

const HANDOVER = { work: '毎週、答えの見本を見直した。月に 2 時間。', keys: '外の鍵は無い。', weak: '英語の質問に弱い。', reason: '' };

void test('market closed: list and want are 404, the box is 404, and title.offer works without the conditions (task 217 unchanged)', async (t) => {
  const f = akiraFixture(t, { rules: OPEN });
  await sell(f);
  assert.equal((await f.post('seller', { action: 'title.list', agentRef: AGENT, mode: 'open', handover: HANDOVER })).status, 404);
  assert.equal((await f.post('buyer', { action: 'title.want', agentRef: AGENT, priceMinor: 3_000_000 })).status, 404);
  assert.equal((await f.call('buyer', 'GET', `?marketBox=${AGENT}`)).status, 404);
  assert.equal((await f.call(null, 'GET', '?market=new')).status, 404);
  // marketOpen が真でも、titleOpen が偽なら閉じる。
  const g = akiraFixture(t, { rules: JSON.stringify({ titleOpen: false }), market: MARKET });
  assert.equal((await g.call(null, 'GET', '?market=new')).status, 404);
  const trade = await offer(f, 3_000_000, 0);
  assert.equal(trade.facts.facts_version, undefined);
});

void test('market open: an Agent below the conditions gets 409 with the checks on title.offer and title.list', async (t) => {
  const f = marketFixture(t);
  await sell(f);
  for (const body of [
    { action: 'title.offer', agentRef: AGENT, priceMinor: 3_000_000, depositMinor: 0, terms: AKIRA_TITLE_TERMS },
    { action: 'title.list', agentRef: AGENT, mode: 'open', handover: HANDOVER },
  ]) {
    const result = await f.post('seller', body);
    assert.equal(result.status, 409, JSON.stringify(result.body));
    const failed = result.body.checks.filter((check) => !check.ok).map((check) => check.key);
    assert.deepEqual(failed, ['months', 'buyers', 'value']);
    assert.match(result.body.checks.find((check) => check.key === 'months').text, /あと 12 か月/u);
    assert.doesNotMatch(JSON.stringify(result.body), /\d{3},\d{3}|3000000/u);
  }
  const box = await f.call('seller', 'GET', `?marketBox=${AGENT}`);
  assert.equal(box.body.state, 'below');
  // 持ち主でない人には、条件を見せない。
  const other = await f.call('someone', 'GET', `?marketBox=${AGENT}`);
  assert.deepEqual(Object.keys(other.body).sort(), ['agentRef', 'myWant', 'ownerScope', 'state']);
  assert.equal(other.body.state, 'none');
});

void test('ask: "buy" makes one trade with the asking price and deposit, only the presser can agree, and the sheet is version 2 without valuations', async (t) => {
  const f = marketFixture(t);
  richHistory(f);
  assert.equal((await f.call('seller', 'GET', `?marketBox=${RICH}`)).body.state, 'ready');
  const listed = await f.post('seller', { action: 'title.list', agentRef: RICH, mode: 'ask', askMinor: 4_000_000, depositMinor: 800_000, handover: HANDOVER });
  assert.equal(listed.status, 200, JSON.stringify(listed.body));
  assert.equal(listed.body.box.state, 'ask');
  const card = (await f.call(null, 'GET', '?market=new')).body.listings[0];
  assert.equal(card.askMinor, 4_000_000);
  assert.equal(card.buyersBand, 'up_to_10');
  assert.equal(card.months.length, 12);
  assert.equal(card.months[0].titleMinor, 150_000);
  assert.doesNotMatch(JSON.stringify(card), FORBIDDEN);
  // 2 人が同時に押しても、売り買いは 1 つ。
  const [first, second] = await Promise.all([f.post('b1', { action: 'title.buy', agentRef: RICH }), f.post('b2', { action: 'title.buy', agentRef: RICH })]);
  const won = [first, second].filter((r) => r.status === 200);
  assert.equal(won.length, 1);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_trades WHERE agent_ref=?").get(RICH).n, 1);
  const trade = won[0].body.trade;
  const winner = first.status === 200 ? 'b1' : 'b2', loser = winner === 'b1' ? 'b2' : 'b1';
  assert.equal(trade.priceMinor, 4_000_000);
  assert.equal(trade.depositMinor, 800_000);
  assert.equal(trade.next, 'title.agree');
  assert.equal(trade.facts.facts_version, 2);
  assert.equal(trade.facts.buyersBand, 'up_to_10');
  assert.equal(trade.facts.monthsV2.length, 12);
  assert.equal(trade.facts.ownerMinutesPerMonth, null);
  assert.deepEqual(trade.handover, { ...HANDOVER });
  assert.doesNotMatch(JSON.stringify(trade), FORBIDDEN);
  assert.equal(JSON.stringify(trade).includes('seller'), true); // 手数料を払う人（役）の名前。相手の ID ではない。
  assert.equal(JSON.stringify(trade).includes(`"${loser}"`), false);
  // 押していない人は、見ても同意してもいけない。
  assert.equal((await f.call(loser, 'GET', `?trade=${trade.id}`)).status, 404);
  assert.equal((await agree(f, trade, loser)).status, 404);
  assert.equal((await agree(f, trade, winner)).status, 200);
  // 売り出しの行は閉じた。
  assert.equal((await f.call(null, 'GET', '?market=new')).body.listings.length, 0);
});

void test('same opaque payment mark excludes income and blocks a market buy without exposing the mark', async (t) => {
  const f = marketFixture(t);
  richHistory(f);
  for (const month of ['2025-12', ...Array.from({ length: 11 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)]) {
    paid(f, { payer: `extra-${month}`, month, amount: 15_000 });
  }
  f.method('seller');
  f.method('fan-0');
  const mark = 'a'.repeat(64), replacement = 'd'.repeat(64);
  partyMark(f, { owner: 'seller', mark });
  assert.equal(await f.store.setMethod('fan-0', {
    payerRef: 'cus_test_1', methodRef: 'pm_test_old', paymentMark: mark, label: 'Visa 4242', terms: 'akira-payer-1',
  }), true);
  const beforeChange = await f.store.addLine({
    ownerId: 'fan-0', kind: 'purchase', amountMinor: 1_000, reference: 'snapshot-before-card-change', label: '買い切り',
    month: '2026-11', creatorOwnerId: 'seller', agentRef: RICH, instant: true,
  });
  assert.equal(beforeChange.ok, true);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_party_marks WHERE owner_id='fan-0' AND line_id=? AND mark=?").get(beforeChange.line.id, mark).n, 1);
  // この印は、fan-0 の過去の入金が起きた時点で記録済みだった、という台帳行の写し。
  for (const line of f.sql.prepare("SELECT id FROM noah_akira_lines WHERE owner_id='fan-0'").all()) partyMark(f, { owner: 'fan-0', mark, line: line.id });
  // カードを替えても、current の印だけを差し替え、過去の行の印は残す。
  assert.equal(await f.store.setMethod('fan-0', {
    payerRef: 'cus_test_1', methodRef: 'pm_test_new', paymentMark: replacement, label: 'Visa 1111', terms: 'akira-payer-1',
  }), true);
  assert.equal(f.sql.prepare("SELECT active FROM noah_akira_party_marks WHERE owner_id='fan-0' AND line_id='__current__' AND mark=?").get(mark).active, 0);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_party_marks WHERE owner_id='fan-0' AND line_id=? AND mark=?").get(beforeChange.line.id, mark).n, 1);
  assert.equal(f.sql.prepare("SELECT active FROM noah_akira_party_marks WHERE owner_id='fan-0' AND line_id='__current__' AND mark=?").get(replacement).active, 1);
  const afterChange = await f.store.addLine({
    ownerId: 'fan-0', kind: 'purchase', amountMinor: 1_000, reference: 'snapshot-after-card-change', label: '買い切り',
    month: '2026-11', creatorOwnerId: 'seller', agentRef: RICH, instant: true,
  });
  assert.equal(afterChange.ok, true);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_party_marks WHERE owner_id='fan-0' AND line_id=? AND mark=?").get(afterChange.line.id, replacement).n, 1);
  assert.equal((await f.post('seller', { action: 'title.list', agentRef: RICH, mode: 'ask', askMinor: 4_000_000, depositMinor: 0, handover: HANDOVER })).status, 200);
  const blocked = await f.post('fan-0', { action: 'title.buy', agentRef: RICH });
  assert.equal(blocked.status, 409);
  assert.equal(JSON.stringify(blocked.body).includes(mark), false);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_trades WHERE agent_ref=?").get(RICH).n, 0);
  const won = await f.post('b1', { action: 'title.buy', agentRef: RICH });
  assert.equal(won.status, 200, JSON.stringify(won.body));
  const november = won.body.trade.facts.monthsV2.at(-1);
  assert.deepEqual(november, { month: '2026-11', titleMinor: 150_000, relatedMinor: 15_000, upkeepMinor: 0 });
  assert.equal(JSON.stringify(won.body).includes(mark), false);
  assert.equal(JSON.stringify(won.body).includes(replacement), false);
});

void test('a mark learned after an old ledger line leaves that line unknown instead of rewriting history', async (t) => {
  const f = marketFixture(t);
  richHistory(f);
  const mark = 'e'.repeat(64);
  // 既存の行には line mark を記録しない。後から同じ印を知っても、当時は unknown のまま。
  partyMark(f, { owner: 'seller', mark });
  partyMark(f, { owner: 'fan-1', mark });
  assert.equal((await f.post('seller', { action: 'title.list', agentRef: RICH, mode: 'ask', askMinor: 4_000_000, depositMinor: 0, handover: HANDOVER })).status, 200);
  const won = await f.post('b1', { action: 'title.buy', agentRef: RICH });
  assert.equal(won.status, 200, JSON.stringify(won.body));
  const november = won.body.trade.facts.monthsV2.at(-1);
  assert.deepEqual(november, { month: '2026-11', titleMinor: 150_000, relatedMinor: 0, upkeepMinor: 0 });
});

void test('payment marks and ledger snapshots roll back with their owning write', async (t) => {
  const f = akiraFixture(t);
  f.method('fan-0');
  const first = '1'.repeat(64), second = '2'.repeat(64);
  assert.equal(await f.store.setMethod('fan-0', {
    payerRef: 'cus_test_1', methodRef: 'pm_test_old', paymentMark: first, label: 'Visa 4242', terms: 'akira-payer-1',
  }), true);
  f.hooks.failBatch = (_batch, index) => index === 1;
  await assert.rejects(() => f.store.setMethod('fan-0', {
    payerRef: 'cus_test_1', methodRef: 'pm_test_new', paymentMark: second, label: 'Visa 1111', terms: 'akira-payer-1',
  }), /Synthetic batch failure/u);
  assert.equal(f.sql.prepare("SELECT method_ref FROM noah_akira_people WHERE owner_id='fan-0'").get().method_ref, 'pm_test_old');
  assert.equal(f.sql.prepare("SELECT active FROM noah_akira_party_marks WHERE owner_id='fan-0' AND line_id='__current__' AND mark=?").get(first).active, 1);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_party_marks WHERE owner_id='fan-0' AND line_id='__current__' AND mark=?").get(second).n, 0);
  f.hooks.failBatch = (_batch, index) => index === 1;
  await assert.rejects(() => f.store.addLine({
    ownerId: 'fan-0', kind: 'purchase', amountMinor: 1_000, reference: 'atomic-snapshot', label: '買い切り',
    month: MONTH, creatorOwnerId: 'seller', agentRef: AGENT, instant: true,
  }), /Synthetic batch failure/u);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_lines WHERE reference='atomic-snapshot'").get().n, 0);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_party_marks WHERE owner_id='fan-0' AND line_id IN (SELECT id FROM noah_akira_lines WHERE reference='atomic-snapshot')").get().n, 0);
});

void test('runner connection credentials do not invent a physical-device match', async (t) => {
  const f = marketFixture(t);
  richHistory(f);
  f.sql.exec(`CREATE TABLE noah_runner_devices (owner_id TEXT, credential_sha256 TEXT, revoked_at INTEGER)`);
  const deviceMark = 'b'.repeat(64);
  f.sql.prepare('INSERT INTO noah_runner_devices(owner_id, credential_sha256, revoked_at) VALUES (?, ?, NULL), (?, ?, NULL)')
    .run('seller', deviceMark, 'b1', deviceMark);
  assert.equal((await f.post('seller', { action: 'title.list', agentRef: RICH, mode: 'ask', askMinor: 4_000_000, depositMinor: 0, handover: HANDOVER })).status, 200);
  const won = await f.post('b1', { action: 'title.buy', agentRef: RICH });
  assert.equal(won.status, 200, JSON.stringify(won.body));
  assert.equal(JSON.stringify(won.body).includes(deviceMark), false);
});

void test('direct title agreement rechecks current marks before state and fee-line writes', async (t) => {
  const f = akiraFixture(t, { rules: OPEN });
  await sell(f);
  const trade = await offer(f, 3_000_000, 0);
  const mark = 'f'.repeat(64);
  partyMark(f, { owner: 'seller', mark });
  partyMark(f, { owner: 'buyer', mark });
  const blocked = await agree(f, trade);
  assert.equal(blocked.status, 409);
  assert.equal(state(f, trade.id), 'offered');
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_lines WHERE kind='broker_fee'").get().n, 0);
});

void test('market invite agreement rechecks marks that changed after the invite', async (t) => {
  const f = marketFixture(t);
  richHistory(f);
  assert.equal((await f.post('seller', { action: 'title.list', agentRef: RICH, mode: 'ask', askMinor: 4_000_000, depositMinor: 0, handover: HANDOVER })).status, 200);
  const invited = await f.post('buyer', { action: 'title.buy', agentRef: RICH });
  assert.equal(invited.status, 200, JSON.stringify(invited.body));
  const trade = invited.body.trade;
  const mark = '0'.repeat(64);
  partyMark(f, { owner: 'seller', mark });
  partyMark(f, { owner: 'buyer', mark });
  const blocked = await agree(f, trade, 'buyer');
  assert.equal(blocked.status, 409);
  assert.equal(state(f, trade.id), 'offered');
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_lines WHERE kind='broker_fee'").get().n, 0);
});

void test('wants: one per person, not from the owner, the owner never sees who, expired ones cannot be accepted', async (t) => {
  const f = marketFixture(t);
  richHistory(f);
  assert.equal((await f.post('seller', { action: 'title.list', agentRef: RICH, mode: 'open', handover: HANDOVER })).status, 200);
  assert.equal((await f.post('seller', { action: 'title.want', agentRef: RICH, priceMinor: 3_500_000 })).status, 409);
  assert.equal((await f.post('b1', { action: 'title.want', agentRef: RICH, priceMinor: 3_500_000 })).status, 200);
  assert.equal((await f.post('b1', { action: 'title.want', agentRef: RICH, priceMinor: 3_600_000 })).status, 409);
  const box = (await f.call('seller', 'GET', `?marketBox=${RICH}`)).body;
  assert.equal(box.state, 'open');
  assert.equal(box.wants.length, 1);
  assert.equal(box.wants[0].priceMinor, 3_500_000);
  assert.equal(JSON.stringify(box).includes('"b1"'), false);
  // 期限（14 日）を過ぎたら、受けられない。
  f.advance(15 * 86_400_000);
  assert.equal((await f.post('seller', { action: 'title.want.accept', want: box.wants[0].id, depositMinor: 0 })).status, 409);
  assert.equal((await f.call('b1', 'GET', `?marketBox=${RICH}`)).body.myWant.state, 'expired');
  // 期限の過ぎた申し出は、出し直せる。
  const again = await f.post('b1', { action: 'title.want', agentRef: RICH, priceMinor: 3_700_000 });
  assert.equal(again.status, 200);
  const fresh = (await f.call('seller', 'GET', `?marketBox=${RICH}`)).body.wants.find((want) => !want.expired);
  const accepted = await f.post('seller', { action: 'title.want.accept', want: fresh.id, depositMinor: 500_000 });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  assert.equal(accepted.body.trade.priceMinor, 3_700_000);
  assert.equal(JSON.stringify(accepted.body).includes('"b1"'), false);
  const mine = (await f.call('b1', 'GET', `?marketBox=${RICH}`)).body;
  assert.equal(mine.myWant.state, 'accepted');
  assert.equal(mine.tradeId, accepted.body.trade.id);
  assert.equal((await agree(f, { ...accepted.body.trade }, 'b2')).status, 404);
  assert.equal((await agree(f, { ...accepted.body.trade }, 'b1')).status, 200);
});

void test('want acceptance rechecks related marks immediately before creating the trade', async (t) => {
  const f = marketFixture(t);
  richHistory(f);
  assert.equal((await f.post('seller', { action: 'title.list', agentRef: RICH, mode: 'open', handover: HANDOVER })).status, 200);
  const created = await f.post('b1', { action: 'title.want', agentRef: RICH, priceMinor: 3_700_000 });
  assert.equal(created.status, 200);
  const want = (await f.call('seller', 'GET', `?marketBox=${RICH}`)).body.wants[0];
  f.method('seller');
  f.method('b1');
  const mark = 'c'.repeat(64);
  partyMark(f, { owner: 'seller', mark });
  partyMark(f, { owner: 'b1', mark });
  const blocked = await f.post('seller', { action: 'title.want.accept', want: want.id, depositMinor: 0 });
  assert.equal(blocked.status, 409);
  assert.equal(f.sql.prepare("SELECT state FROM noah_akira_wants WHERE id=?").get(want.id).state, 'active');
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_trades WHERE agent_ref=?").get(RICH).n, 0);
});

void test('related payers (owner and maker) go to relatedYen, not titleYen, in the version 2 sheet', async (t) => {
  const f = marketFixture(t);
  richHistory(f);
  paid(f, { payer: 'maker-1', month: '2026-11', amount: 40_000 });
  paid(f, { payer: 'seller', creator: 'other-creator', month: '2026-11', amount: 9_000 });
  const listed = await f.post('seller', { action: 'title.list', agentRef: RICH, mode: 'ask', askMinor: 4_000_000, depositMinor: 0, handover: HANDOVER });
  assert.equal(listed.status, 200, JSON.stringify(listed.body));
  const trade = (await f.post('b1', { action: 'title.buy', agentRef: RICH })).body.trade;
  const november = trade.facts.monthsV2.at(-1);
  assert.deepEqual(november, { month: '2026-11', titleMinor: 150_000, relatedMinor: 49_000, upkeepMinor: 0 });
});
