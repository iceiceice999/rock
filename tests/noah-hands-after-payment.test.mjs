// 入金を読み戻す手（W-noah-job-fetch-3 の 1 つ目）。売り場の入金の記録と、本人の口座の着金を照らす。読むだけ。
// 手元の記憶の中の D1 と、偽の売り場・偽の銀行だけで確かめる。実在の売り場・銀行への通信は 0。口座の番号は、どこにも入れない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { afterFixture, sampleDesk, payArgs, handLine, reply, DDL, SAMPLE_PAYERS, proposal, SOURCE, KEY, TODAY, OWNER, OTHER, AGENT, AGENT2, NOW, MIN, DAY } from './fixtures/noah/hands-after.mjs';
import { NOAH_HAND_LEDGER, handArgs, handTarget, handDestination, designHands } from '../lib/noah-hands.ts';
import { NOAH_AFTER_LIMITS, NOAH_VENUE_PAYERS, afterDigester, afterPaymentOutcome, depositRange, foreignPayout, noahAfterHandRule, readPayout, reconcilePayment, validDeposit, validPayout } from '../lib/noah-hands-after.ts';
import { createOrderPaymentExecutor } from '../lib/noah-hands-executors.ts';
import { createNoahHandsAfterStore } from '../lib/noah-hands-after-store.ts';
import { setOutcome, markSent } from '../lib/noah-proposal-scoring.ts';

const READBACK = (order) => handLine('earn.payment.readback', payArgs(order));
/** 売り場の入金の記録（売上 5,000 円・手数料 1,100 円・払い出し 3,900 円）。番号は、試験用に作った文字。 */
const PAYOUT = (over = {}) => ({ reference: 'payout-test-1', currency: 'JPY', grossYen: 5000, feeYen: 1100, netYen: 3900, paidOn: '2026-12-10', ...over });
const DEPOSIT = (over = {}) => ({ reference: 'deposit-test-1', currency: 'JPY', amountYen: 3900, postedOn: '2026-12-12', payer: SAMPLE_PAYERS[0], ...over });
/** Agent に届いた、手の結果の文（次の回の入力から読む）。 */
async function results(f) {
  await f.round(reply('say: no'));
  return f.context().wokenBy.filter((w) => w.source === 'hand_result').map((w) => JSON.parse(w.text));
}
const summaryOf = (event) => JSON.parse(event.summary);

void test('台帳: 入金を読み戻す手は ready・読む手。引数は source と order だけ（受注を指さない頼みは source だけ）。2 回出さない鍵は作らない', () => {
  const entry = NOAH_HAND_LEDGER['earn.payment.readback'];
  assert.deepEqual([entry.kind, entry.status], ['read', 'ready']);
  assert.ok(entry.prompt.includes('Read-only') && entry.args.includes('"order"'));
  assert.deepEqual(handArgs('earn.payment.readback', payArgs('coconala_7')), { source: SOURCE, order: 'coconala_7' });
  // 受注を指さない頼みは、最初の入金の記録を読む形（tests/noah-hands-readback.test.mjs）。order の鍵があるのに形が合わない時は、そちらに落とさずに拒む。
  assert.deepEqual(handArgs('earn.payment.readback', { source: SOURCE }), { source: SOURCE });
  assert.equal(handDestination('earn.payment.readback', payArgs()), SOURCE);
  assert.equal(handTarget('earn.payment.readback', payArgs()), null);
  // 知らない売り場・形の違う番号・余分な鍵（額や番号を、モデルが書き込めない）は拒む。
  for (const bad of [
    { source: 'other-board', order: 'coconala_1' }, { source: SOURCE, order: 'COCONALA_1' }, { source: SOURCE, order: 'coconala_01' }, { source: SOURCE, order: 'crowdworks_1' },
    { source: SOURCE, order: undefined }, { source: SOURCE, order: '' }, { source: SOURCE, order: null }, { order: 'coconala_1' }, { ...payArgs(), amountYen: 5000 }, { ...payArgs(), reference: 'x' }, { ...payArgs(), reconciled: true }, null, [],
  ]) assert.equal(handArgs('earn.payment.readback', bad), null, JSON.stringify(bad));
  assert.deepEqual(designHands(['earn.payment.readback', 'earn.sources.read']), ['earn.sources.read', 'earn.payment.readback']);
});

void test('決まり: 表にある売り場だけ通る。表に無い売り場と、機械で読まない売り場（read: none）は unknown', () => {
  assert.equal(noahAfterHandRule('earn.payment.readback', 'coconala-requests'), 'allowed');
  assert.equal(noahAfterHandRule('earn.payment.readback', 'crowdworks-jobs'), 'allowed');
  assert.equal(noahAfterHandRule('earn.payment.readback', 'mercor-jobs'), 'unknown');
  assert.equal(noahAfterHandRule('earn.payment.readback', 'elsewhere'), 'unknown');
  // 受注の後の手でない手には、答えない（今ある決まり lib/noah-hands-rule.ts の持ち分）。
  assert.equal(noahAfterHandRule('earn.proposal.send', 'coconala-requests'), 'unknown');
});

void test('照らし方: 額が同じで、払い出した日から 14 日の内の着金が、ちょうど 1 つの時だけ照合済み', () => {
  const p = PAYOUT();
  assert.deepEqual(reconcilePayment(p, [DEPOSIT()], SAMPLE_PAYERS, TODAY), { state: 'reconciled', deposit: DEPOSIT() });
  assert.deepEqual(reconcilePayment(p, [], SAMPLE_PAYERS, TODAY), { state: 'waiting' });
  // 額が 1 円でも違う・払い出しより前・14 日より後・今日より先は、合わない。
  for (const d of [DEPOSIT({ amountYen: 3901 }), DEPOSIT({ amountYen: 5000 }), DEPOSIT({ postedOn: '2026-12-09' }), DEPOSIT({ postedOn: '2026-12-25' }), DEPOSIT({ postedOn: '2026-12-14' })]) {
    assert.equal(reconcilePayment(p, [d], SAMPLE_PAYERS, TODAY).state, 'waiting', JSON.stringify(d));
  }
  assert.equal(reconcilePayment(p, [DEPOSIT({ postedOn: '2026-12-24' })], SAMPLE_PAYERS, '2026-12-25').state, 'reconciled');
  assert.equal(NOAH_AFTER_LIMITS.depositDays, 14);
  // 期間の端（今日が、期間の終わりより後の時）: 払い出した日と 14 日目は入る。前の日と 15 日目は入らない。月・年・うるう年をまたいでも同じ。
  for (const [paidOn, last, after, before, today] of [
    ['2026-12-10', '2026-12-24', '2026-12-25', '2026-12-09', '2027-01-20'], ['2026-12-20', '2027-01-03', '2027-01-04', '2026-12-19', '2027-01-20'],
    ['2028-02-16', '2028-03-01', '2028-03-02', '2028-02-15', '2028-03-20'], ['2027-02-15', '2027-03-01', '2027-03-02', '2027-02-14', '2027-03-20'],
  ]) {
    const at = (postedOn) => reconcilePayment(PAYOUT({ paidOn }), [DEPOSIT({ postedOn })], SAMPLE_PAYERS, today).state;
    assert.deepEqual([at(paidOn), at(last), at(after), at(before)], ['reconciled', 'reconciled', 'waiting', 'waiting'], paidOn);
  }
  // 同じ額の着金が 2 つある時は、どちらかを決めない（付けない）。同じ番号が 2 回来た時は、1 つに数える。
  assert.equal(reconcilePayment(p, [DEPOSIT(), DEPOSIT({ reference: 'deposit-test-2' })], SAMPLE_PAYERS, TODAY).state, 'ambiguous');
  assert.equal(reconcilePayment(p, [DEPOSIT(), DEPOSIT()], SAMPLE_PAYERS, TODAY).state, 'reconciled');
  // 同じ番号で中身（日・額）が違う 2 行は、どちらが本当かを決めない。
  assert.equal(reconcilePayment(p, [DEPOSIT(), DEPOSIT({ postedOn: '2026-12-11' })], SAMPLE_PAYERS, TODAY).state, 'unreadable');
  assert.equal(reconcilePayment(p, [DEPOSIT(), DEPOSIT({ amountYen: 100 })], SAMPLE_PAYERS, TODAY).state, 'unreadable');
});

void test('外から来た値は、形を確かめてから使う（売上 = 手数料 + 払い出し。暦に無い日・先の日・負の額・小数は拒む）', () => {
  assert.deepEqual(validPayout(PAYOUT(), TODAY), PAYOUT());
  for (const bad of [PAYOUT({ grossYen: 5001 }), PAYOUT({ netYen: 0, feeYen: 5000 }), PAYOUT({ feeYen: -1, netYen: 5001 }), PAYOUT({ grossYen: 5000.5 }), PAYOUT({ paidOn: '2026-02-30' }), PAYOUT({ paidOn: '2026-12-14' }),
    PAYOUT({ reference: '' }), PAYOUT({ reference: 'has space' }), PAYOUT({ grossYen: '5000' }), null, 'x', 1]) assert.equal(validPayout(bad, TODAY), null, JSON.stringify(bad));
  assert.deepEqual(validDeposit({ ...DEPOSIT(), accountNumber: 'ignored' }, TODAY), DEPOSIT());
  for (const bad of [DEPOSIT({ amountYen: 0 }), DEPOSIT({ amountYen: 1.5 }), DEPOSIT({ postedOn: '2026-13-01' }), DEPOSIT({ postedOn: '2026-12-14' }), DEPOSIT({ reference: 'a b' }), null]) assert.equal(validDeposit(bad, TODAY), null, JSON.stringify(bad));
  // 通貨は円だけ。円でない物・通貨の欄が無い物は、額が整数でも拒む。
  for (const currency of ['USD', 'jpy', '', null, undefined, 392]) {
    assert.equal(validPayout(PAYOUT({ currency }), TODAY), null, String(currency));
    assert.equal(validDeposit(DEPOSIT({ currency }), TODAY), null, String(currency));
  }
});

void test('銀行を読む役か、番号の印の鍵が無い時は、手がつながらない（門で unbound）。鍵の形が違う時も同じ', () => {
  const store = createNoahHandsAfterStore({ db: null });
  const bank = { deposits: async () => [] };
  assert.equal(createOrderPaymentExecutor({ store, desk: () => null, bank: null, digest: afterDigester(KEY) }), undefined);
  assert.equal(createOrderPaymentExecutor({ store, desk: () => null, bank, digest: null }), undefined);
  for (const key of [undefined, '', 'cd'.repeat(31), 'zz'.repeat(32), 'CD'.repeat(32)]) assert.equal(afterDigester(key), null, String(key));
  assert.equal(typeof createOrderPaymentExecutor({ store, desk: () => null, bank, digest: afterDigester(KEY) }), 'function');
});

void test('1 周: 応募を送った募集の入金を読み戻すと、照合が済んだ着金が 1 行。Agent には、番号ではなく結果だけが届く', async (t) => {
  const desk = sampleDesk({ payouts: { coconala_100: PAYOUT() } });
  const f = await afterFixture(t, { desk });
  f.bank.list = [DEPOSIT({ reference: 'other-1', amountYen: 12000 }), DEPOSIT()];
  await f.round(reply(READBACK()));
  const [row] = f.payments();
  assert.deepEqual([row.owner_id, row.agent_id, row.source, row.order_key, row.gross_yen, row.fee_yen, row.bank_yen, row.paid_on, row.posted_on], [OWNER, AGENT, SOURCE, 'coconala_100', 5000, 1100, 3900, '2026-12-10', '2026-12-12']);
  assert.equal(f.payments().length, 1);
  const call = f.callsOf('earn.payment.readback')[0];
  assert.deepEqual([call.decision, call.state, call.target_key], ['run', 'sent', null]);
  const [event] = (await results(f)).filter((e) => e.hand === 'earn.payment.readback');
  assert.deepEqual(summaryOf(event), { order: 'coconala_100', reconciled: true, bankYen: 3900, feeYen: 1100, grossYen: 5000, postedOn: '2026-12-12' });
  // 着金の番号・売り場の記録の番号は、表・手の記録・出来事・ログ・モデルの入力のどこにも、そのままでは無い。
  const everything = JSON.stringify([f.payments(), f.rows('noah_hand_calls'), f.logs, f.rt.starts.map((s) => s.prompt), event]);
  for (const secret of ['payout-test-1', 'deposit-test-1', 'other-1']) assert.ok(!everything.includes(secret), secret);
  assert.match(row.deposit_digest, /^[0-9a-f]{64}$/u);
  assert.notEqual(row.deposit_digest, row.payout_digest);
  // 本人の画面と、成果・採点へ渡す所が読む形。
  const [paid] = await f.store.payments(OWNER);
  assert.deepEqual(afterPaymentOutcome(paid), {
    venue: 'coconala', source: SOURCE, postingRef: 'coconala_100', outcome: 'hired', reconciled: true,
    income: { minor: 3900, currency: 'JPY' }, grossMinor: 5000, feeMinor: 1100, receivedOn: '2026-12-12', at: new Date(row.reconciled_at).toISOString(),
  });
  assert.deepEqual(await f.store.payments(OTHER), []);
  assert.deepEqual(afterPaymentOutcome(await f.store.payment(OWNER, SOURCE, 'coconala_100')), afterPaymentOutcome(paid));
  // 表から読んだ行でない物（作った物・写した物・額を変えた物）には、「照合済み」を付けない。読んだ行は、書き換えられない。
  const made = { source: SOURCE, order: 'coconala_100', grossYen: 5000, feeYen: 1100, bankYen: 3900, postedOn: '2026-12-12', reconciledAt: 1 };
  for (const other of [made, { ...paid }, { ...paid, bankYen: 390000 }, structuredClone(paid)]) assert.throws(() => afterPaymentOutcome(other), /表から読んだ行だけ/u);
  assert.throws(() => { paid.bankYen = 1; }, TypeError);
});

void test('採点の台帳へ、そのまま渡せる（setOutcome の income と同じ形）', async (t) => {
  const f = await afterFixture(t, { desk: sampleDesk({ payouts: { coconala_100: PAYOUT() } }) });
  f.bank.list = [DEPOSIT()];
  await f.round(reply(READBACK()));
  const outcome = afterPaymentOutcome((await f.store.payments(OWNER))[0]);
  const row = { runId: 'r1', date: '2026-12-01', venue: outcome.venue, postingRef: outcome.postingRef, category: 'csv', rubricVersion: 1, candidateId: 'c1', approach: 'a', author: 'm', meanWeighted: 1, criteria: {}, baselineMeanWeighted: null, uplift: null, agreement: null, judges: ['j1', 'j2'], split: false, chosenBy: 'score', sentAt: null, outcome: 'pending', outcomeAt: null, incomeMinor: null, currency: null };
  const sent = markSent({ version: 1, rows: [row] }, 'r1', '2026-12-01T00:00:00Z');
  const next = setOutcome(sent, 'r1', outcome.outcome, outcome.at, outcome.income);
  assert.deepEqual([next.rows[0].outcome, next.rows[0].incomeMinor, next.rows[0].currency], ['hired', 3900, 'JPY']);
});

void test('同じ受注を 2 回読み戻しても、行は 1 つ。2 回目は前の結果を返すだけで、売り場も銀行も読まない', async (t) => {
  const desk = sampleDesk({ payouts: { coconala_100: PAYOUT() } });
  const f = await afterFixture(t, { desk });
  f.bank.list = [DEPOSIT()];
  await f.round(reply(READBACK()));
  assert.deepEqual([desk.payoutReads, f.bank.reads], [1, 1]);
  // 後から、売り場の記録と着金が変わっても、前の結果は変わらない。
  desk.payouts.coconala_100 = PAYOUT({ grossYen: 9000, netYen: 7900 });
  f.bank.list = [DEPOSIT({ amountYen: 7900, reference: 'deposit-test-9' })];
  await f.round(reply(READBACK(), READBACK()));
  assert.deepEqual([desk.payoutReads, f.bank.reads], [1, 1]);
  assert.equal(f.payments().length, 1);
  const events = (await results(f)).filter((e) => e.hand === 'earn.payment.readback');
  assert.ok(events.length >= 1);
  for (const event of events) assert.deepEqual(summaryOf(event), { order: 'coconala_100', reconciled: true, bankYen: 3900, feeYen: 1100, grossYen: 5000, postedOn: '2026-12-12' });
});

void test('同時に 2 つ来ても、行は 1 つ。どちらも同じ結果を返す', async (t) => {
  const desk = sampleDesk({ payouts: { coconala_100: PAYOUT() } });
  const f = await afterFixture(t, { desk });
  f.bank.list = [DEPOSIT()];
  const ctx = (n) => ({ ownerId: OWNER, agentId: AGENT, callId: `00000000-0000-4000-8000-00000000aa0${n}`, destination: SOURCE, level: 'none', now: f.time(), today: TODAY });
  const out = await Promise.all([1, 2, 3].map((n) => f.box.payment(ctx(n), payArgs())));
  assert.equal(f.payments().length, 1);
  assert.deepEqual(new Set(out.map((o) => o.summary)).size, 1);
  assert.ok(out.every((o) => o.state === 'sent' && JSON.parse(o.summary).reconciled === true));
});

void test('1 つの着金は、1 つの受注にだけ付く。同じ額の受注が 2 つあって着金が 1 つなら、2 つ目は付かない', async (t) => {
  const desk = sampleDesk({ payouts: { coconala_100: PAYOUT(), coconala_101: PAYOUT({ reference: 'payout-test-2' }) } });
  const f = await afterFixture(t, { desk, orders: ['coconala_100', 'coconala_101'] });
  f.bank.list = [DEPOSIT()];
  await f.round(reply(READBACK('coconala_100'), READBACK('coconala_101')));
  assert.deepEqual(f.payments().map((r) => r.order_key), ['coconala_100']);
  const events = (await results(f)).filter((e) => e.hand === 'earn.payment.readback').map(summaryOf);
  assert.deepEqual(events.find((e) => e.order === 'coconala_101'), { order: 'coconala_101', reconciled: false, why: 'no_deposit' });
  // 2 つ目の着金が入ったら、2 つ目の受注に付く（1 つ目に付いた着金は、もう使わない）。
  f.bank.list = [DEPOSIT(), DEPOSIT({ reference: 'deposit-test-2', postedOn: '2026-12-13' })];
  await f.round(reply(READBACK('coconala_101')));
  assert.deepEqual(f.payments().map((r) => [r.order_key, r.posted_on]), [['coconala_100', '2026-12-12'], ['coconala_101', '2026-12-13']]);
  assert.equal(new Set(f.payments().map((r) => r.deposit_digest)).size, 2);
  // 表の守り: 同じ着金・同じ受注・同じ売り場の記録の 2 行目は、入らない（REPLACE でも）。行は消せない・書き換えられない。
  const [a] = f.payments();
  for (const verb of ['INSERT INTO', 'INSERT OR REPLACE INTO', 'REPLACE INTO']) {
    for (const over of [{ order_key: 'coconala_999', payout_digest: 'e'.repeat(64) }, { deposit_digest: 'f'.repeat(64), payout_digest: 'e'.repeat(64) }, { order_key: 'coconala_999', deposit_digest: 'f'.repeat(64) }]) {
      const r = { ...a, id: '00000000-0000-4000-8000-0000000000ff', ...over };
      const done = f.sql.prepare(`${verb} noah_hand_payments (id, owner_id, agent_id, source, order_key, payout_digest, deposit_digest, gross_yen, fee_yen, bank_yen, paid_on, posted_on, call_id, reconciled_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(r.id, r.owner_id, r.agent_id, r.source, r.order_key, r.payout_digest, r.deposit_digest, r.gross_yen, r.fee_yen, r.bank_yen, r.paid_on, r.posted_on, r.call_id, r.reconciled_at);
      assert.equal(done.changes, 0, `${verb} ${JSON.stringify(over)}`);
    }
  }
  assert.equal(f.payments().length, 2);
  assert.throws(() => f.sql.prepare('DELETE FROM noah_hand_payments').run(), /append-only/u);
  assert.throws(() => f.sql.prepare('UPDATE noah_hand_payments SET bank_yen = 1, gross_yen = 1101').run(), /append-only/u);
  assert.throws(() => f.sql.prepare(`INSERT INTO noah_hand_payments (id, owner_id, agent_id, source, order_key, payout_digest, deposit_digest, gross_yen, fee_yen, bank_yen, paid_on, posted_on, call_id, reconciled_at)
    VALUES ('00000000-0000-4000-8000-0000000000fe', ?, ?, ?, 'coconala_555', ?, ?, 5000, 1000, 3900, '2026-12-10', '2026-12-12', ?, 1)`).run(OWNER, AGENT, SOURCE, '1'.repeat(64), '2'.repeat(64), a.call_id), /CHECK/u);
  // 表の決まり: 足し算の合う行でも、口座に入った日が払い出した日より前・入った額が 0 円か 10 億円より上は、入らない。形の合う行は入る（ほかの列のせいで落ちていない）。
  const put = (gross, fee, bank, paidOn, postedOn) => f.sql.prepare(`INSERT INTO noah_hand_payments (id, owner_id, agent_id, source, order_key, payout_digest, deposit_digest, gross_yen, fee_yen, bank_yen, paid_on, posted_on, call_id, reconciled_at)
    VALUES (?, ?, ?, ?, 'coconala_556', ?, ?, ?, ?, ?, ?, ?, ?, 1)`).run('00000000-0000-4000-8000-0000000000fd', OWNER, AGENT, SOURCE, '3'.repeat(64), '4'.repeat(64), gross, fee, bank, paidOn, postedOn, a.call_id).changes;
  assert.throws(() => put(5000, 1100, 3900, '2026-12-13', '2026-12-12'), /CHECK/u);
  assert.throws(() => put(1100, 1100, 0, '2026-12-10', '2026-12-12'), /CHECK/u);
  assert.throws(() => put(1100, 1200, -100, '2026-12-10', '2026-12-12'), /CHECK/u);
  assert.throws(() => put(1_000_000_001, 0, 1_000_000_001, '2026-12-10', '2026-12-12'), /CHECK/u);
  assert.equal(put(5000, 1100, 3900, '2026-12-12', '2026-12-12'), 1);
});

void test('同じ売り場の入金の記録を、2 つの受注に付けない。同じ額の着金が 2 つある時は、決めない', async (t) => {
  const desk = sampleDesk({ payouts: { coconala_100: PAYOUT(), coconala_101: PAYOUT() } });
  const f = await afterFixture(t, { desk, orders: ['coconala_100', 'coconala_101'] });
  f.bank.list = [DEPOSIT(), DEPOSIT({ reference: 'deposit-test-2' })];
  await f.round(reply(READBACK('coconala_100')));
  assert.equal(f.payments().length, 0);
  assert.deepEqual(summaryOf((await results(f)).find((e) => e.hand === 'earn.payment.readback')), { order: 'coconala_100', reconciled: false, why: 'ambiguous' });
  f.bank.list = [DEPOSIT()];
  await f.round(reply(READBACK('coconala_100')));
  f.bank.list = [DEPOSIT(), DEPOSIT({ reference: 'deposit-test-2' })];
  await f.round(reply(READBACK('coconala_101')));
  assert.deepEqual(f.payments().map((r) => r.order_key), ['coconala_100']);
  const last = (await results(f)).filter((e) => e.hand === 'earn.payment.readback').map(summaryOf).at(-1);
  assert.deepEqual(last, { order: 'coconala_101', reconciled: false, why: 'payout_used' });
});

/** 別の本人の「応募を送った記録」を、表に直接 1 行足す（受注の番号は、この記録がある番号だけなので）。 */
function sentProposal(f, owner, order, source = SOURCE) {
  f.sql.prepare(`INSERT INTO noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at)
    VALUES (?, ?, ?, ?, 0, 'earn.proposal.send', ?, ?, ?, NULL, 'run', NULL, 'sent', ?, ?)`).run(f.uuid(), owner, AGENT, f.uuid(), source, order, '0'.repeat(64), f.time(), f.time());
}
let calls = 0;
const ctxOf = (f, owner = OWNER, now = f.time()) => ({ ownerId: owner, agentId: AGENT, callId: `00000000-0000-4000-8000-0000000c${String(calls += 1).padStart(4, '0')}`, destination: SOURCE, level: 'none', now, today: TODAY });
/** 土台と同じ役を、一部だけ替えて作る。 */
const readback = (f, over = {}) => createOrderPaymentExecutor({ store: f.store, desk: () => over.desk ?? f.desk, bank: over.bank ?? f.bank, digest: over.digest ?? f.digest, payers: over.payers ?? (() => SAMPLE_PAYERS), uuid: f.uuid });
const answer = (r) => ({ state: r.state, ...(r.summary.startsWith('{') ? JSON.parse(r.summary) : { text: r.summary }) });

void test('払い出しの番号が人ごとの通し番号の売り場: 別の本人の同じ番号に、じゃまされない。同じ本人の同じ番号は、2 回使えない', async (t) => {
  // 売り場の口は、本人ごとに別の記録を返す（番号だけが同じ。額は別）。着金の番号も、2 人とも同じ文字。
  const byOwner = {
    [OWNER]: { coconala_100: PAYOUT({ reference: 'withdrawal-3' }), coconala_101: PAYOUT({ reference: 'withdrawal-3' }) },
    [OTHER]: { coconala_100: PAYOUT({ reference: 'withdrawal-3', grossYen: 8000, feeYen: 1760, netYen: 6240 }) },
  };
  const desk = { payout: async (owner, order) => byOwner[owner]?.[order] ?? null };
  const f = await afterFixture(t, { desk, orders: ['coconala_100', 'coconala_101'] });
  sentProposal(f, OTHER, 'coconala_100');
  const banks = { [OWNER]: [DEPOSIT()], [OTHER]: [DEPOSIT({ amountYen: 6240 })] };
  const scopes = [], real = afterDigester(KEY);
  const exec = readback(f, { desk, bank: { deposits: async (owner) => banks[owner] }, digest: (...a) => { scopes.push(a.slice(0, 2)); return real(...a); } });
  assert.equal(answer(await exec(ctxOf(f, OWNER), payArgs())).bankYen, 3900);
  assert.equal(answer(await exec(ctxOf(f, OTHER), payArgs())).bankYen, 6240);
  const rows = f.payments();
  assert.equal(rows.length, 2);
  // 印は、着金も入金の記録も、本人ごとに別の値（範囲に、本人が入っている）。
  assert.notEqual(rows[0].payout_digest, rows[1].payout_digest);
  assert.notEqual(rows[0].deposit_digest, rows[1].deposit_digest);
  for (const owner of [OWNER, OTHER]) {
    assert.ok(scopes.some(([kind, scope]) => kind === 'deposit' && scope === owner));
    assert.ok(scopes.some(([kind, scope]) => kind === 'payout' && scope === `${SOURCE}\0${owner}`));
  }
  // 前の結果は、本人の分だけを読む（別の本人の、同じ番号の受注の結果は返さない）。
  assert.equal((await f.store.payment(OWNER, SOURCE, 'coconala_100')).bankYen, 3900);
  assert.equal((await f.store.payment(OTHER, SOURCE, 'coconala_100')).bankYen, 6240);
  assert.equal(await f.store.payment('owner-nobody', SOURCE, 'coconala_100'), null);
  // 「もう使った入金の記録か」も、本人の行だけを見る（印が同じ文字でも、別の本人の行は数えない）。
  const mine = rows.find((r) => r.owner_id === OWNER).payout_digest;
  assert.deepEqual([(await f.store.used(OWNER, SOURCE, { deposits: [], payout: mine })).payout, (await f.store.used(OTHER, SOURCE, { deposits: [], payout: mine })).payout], [true, false]);
  // 同じ本人の、同じ払い出しの番号は、別の受注に付かない。
  banks[OWNER] = [DEPOSIT(), DEPOSIT({ reference: 'deposit-test-2', postedOn: '2026-12-13' })];
  assert.equal(answer(await exec(ctxOf(f, OWNER), payArgs('coconala_101'))).why, 'payout_used');
  // 表の守りだけでも同じ: 別の本人の同じ印は入る。同じ本人の同じ印は入らない（REPLACE でも）。
  const put = (verb, owner, n) => f.sql.prepare(`${verb} noah_hand_payments (id, owner_id, agent_id, source, order_key, payout_digest, deposit_digest, gross_yen, fee_yen, bank_yen, paid_on, posted_on, call_id, reconciled_at) VALUES (?, ?, ?, ?, ?, ?, ?, 5000, 1100, 3900, '2026-12-10', '2026-12-12', ?, 1)`)
    .run(f.uuid(), owner, AGENT, SOURCE, `coconala_9${n}`, rows[0].payout_digest, String(n).repeat(64), f.uuid()).changes;
  assert.deepEqual([put('INSERT INTO', OWNER, 1), put('REPLACE INTO', OWNER, 2), put('INSERT INTO', 'owner-third', 3)], [0, 0, 1]);
});

void test('銀行が返した物に、形の合わない物が 1 つでもあれば、その回は付けない。黙って減らして、残りの 1 つに決めない', async (t) => {
  const f = await afterFixture(t, { desk: sampleDesk({ payouts: { coconala_100: PAYOUT() } }) });
  for (const [name, other] of [
    ['番号の形が違う、同じ額の着金', DEPOSIT({ reference: '2026/12/12-0042' })], ['先の日付の、同じ額の着金', DEPOSIT({ reference: 'deposit-test-2', postedOn: '2026-12-14' })],
    ['同じ番号で、日が違う', DEPOSIT({ postedOn: '2026-12-11' })], ['同じ番号で、額が違う', DEPOSIT({ amountYen: 1200 })],
    ['円でない着金', DEPOSIT({ reference: 'wire-1', currency: 'USD', amountYen: 39 })], ['通貨の欄が無い着金', DEPOSIT({ reference: 'wire-2', currency: undefined })],
    ['額が文字', DEPOSIT({ reference: 'deposit-test-3', amountYen: '100' })], ['空の行', null],
  ]) {
    for (const list of [[DEPOSIT(), other], [other, DEPOSIT()]]) {
      f.bank.list = list;
      assert.deepEqual(answer(await f.box.payment(ctxOf(f), payArgs())), { state: 'sent', order: 'coconala_100', reconciled: false, why: 'bank_unreadable' }, name);
    }
  }
  assert.equal(f.payments().length, 0);
  // 形が合っていれば付く。中身まで同じ 2 行は、1 つに数える。
  f.bank.list = [DEPOSIT(), DEPOSIT()];
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs())).reconciled, true);
});

void test('今日は、日本の日付で決める: UTC ではまだ前の日でも、日本で日付が変われば、その日の払い出しと着金を照らす', async (t) => {
  const f = await afterFixture(t, { desk: sampleDesk({ payouts: { coconala_100: PAYOUT({ paidOn: '2026-12-13' }) } }) });
  f.bank.list = [DEPOSIT({ postedOn: '2026-12-13' })];
  const at = async (iso) => answer(await f.box.payment(ctxOf(f, OWNER, Date.parse(iso)), payArgs()));
  // 日本の 12/12 23:59。12/13 の払い出しは、まだ来ていない日。
  assert.equal((await at('2026-12-12T14:59:59Z')).why, 'payout_later');
  // 日本の 12/13 00:00（UTC は、まだ 12/12）。
  assert.equal((await at('2026-12-12T15:00:00Z')).postedOn, '2026-12-13');
});

void test('円でない払い出しの記録は、額が整数でも、円の着金として置かない', async (t) => {
  const f = await afterFixture(t, { desk: sampleDesk({ payouts: { coconala_100: { reference: 'usd-1', currency: 'USD', grossYen: 50, feeYen: 11, netYen: 39, paidOn: '2026-12-10' } } }) });
  f.bank.list = [DEPOSIT({ amountYen: 39 })];
  assert.deepEqual(answer(await f.box.payment(ctxOf(f), payArgs())), { state: 'sent', order: 'coconala_100', reconciled: false, why: 'payout_currency' });
  assert.deepEqual([f.bank.reads, f.payments().length], [0, 0]);
});

void test('円でない払い出しの記録が 3 回続いても、その売り場への応募は止まらない。形の合わない記録は、円でなくても failed のまま', async (t) => {
  const usd = (over = {}) => ({ reference: 'usd-1', currency: 'USD', grossYen: 50.3, feeYen: 11.1, netYen: 39.2, paidOn: '2026-12-10', ...over });
  for (const record of [usd(), usd({ grossYen: 50, feeYen: 11, netYen: 39 }), usd({ grossYen: 11, feeYen: 11, netYen: 0 })]) {
    const f = await afterFixture(t, { desk: sampleDesk({ payouts: { coconala_100: record } }) });
    for (let i = 0; i < 3; i += 1) { f.advance(MIN); await f.round(reply(READBACK())); }
    assert.deepEqual(f.callsOf('earn.payment.readback').map((c) => c.state), ['sent', 'sent', 'sent']);
    assert.deepEqual(summaryOf((await results(f)).find((e) => e.hand === 'earn.payment.readback')), { order: 'coconala_100', reconciled: false, why: 'payout_currency' });
    f.advance(MIN);
    await f.read(['coconala_901']);
    await f.round(reply(handLine('earn.proposal.send', proposal('coconala_901'))));
    assert.deepEqual(f.callsOf('earn.proposal.send').map((c) => [c.target_key, c.state]).at(-1), ['coconala_901', 'sent']);
    assert.deepEqual([f.rows('noah_hand_brakes').length, f.bank.reads, f.payments().length], [0, 0, 0]);
  }
  const g = await afterFixture(t, { desk: sampleDesk() });
  for (const bad of [usd({ grossYen: 60 }), usd({ paidOn: '2026-12-32' }), usd({ reference: '' }), usd({ feeYen: -1 }), usd({ netYen: '39.2' }), usd({ grossYen: Number.NaN }), usd({ currency: 'usd' }), usd({ currency: undefined }), PAYOUT(), null, 'x']) assert.equal(foreignPayout(bad), false, JSON.stringify(bad));
  g.desk.payouts.coconala_100 = usd({ grossYen: 60 });
  assert.equal((await g.box.payment(ctxOf(g), payArgs())).state, 'failed');
});

void test('振込の名義: 売り場の名義と合う着金だけに付く。同じ額の、売り場でない入金には付かず、後から来た本物に付く', async (t) => {
  const f = await afterFixture(t, { desk: sampleDesk({ payouts: { coconala_100: PAYOUT(), coconala_101: PAYOUT({ reference: 'payout-test-2' }) } }), orders: ['coconala_100', 'coconala_101'] });
  const other = DEPOSIT({ reference: 'other-1', postedOn: '2026-12-11', payer: 'シケン タロウ' });
  f.bank.list = [other];
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs())).why, 'no_deposit');
  // 売り場の名義と一部だけ同じ名前は、合わない。
  f.bank.list = [other, DEPOSIT({ reference: 'other-2', payer: 'カ)ミホンノウリバトモノカイ' }), DEPOSIT({ reference: 'other-3', payer: 'ミホンノウリバ' })];
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs())).why, 'no_deposit');
  f.bank.list = [other, DEPOSIT({ reference: 'venue-real', postedOn: '2026-12-13' })];
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs())).postedOn, '2026-12-13');
  // 売り場の振込は 1 回だけ。2 つ目の受注は、売り場でない入金にも、もう付いた着金にも付かない。
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs('coconala_101'))).why, 'no_deposit');
  assert.equal(f.payments().length, 1);
  // 名義は、表・手の記録・出来事のどこにも置かない。
  assert.ok(!JSON.stringify([f.payments(), f.rows('noah_hand_calls'), f.rows('noah_standing_events')]).includes(SAMPLE_PAYERS[0]));
});

void test('振込の名義: 同じ日に、売り場でない同じ額の入金がある時も、数の守りは売り場の名義の着金だけを数える', async (t) => {
  const f = await afterFixture(t, { desk: TWO(), orders: ORDERS });
  const other = DEPOSIT({ reference: 'other-1', payer: 'シケン タロウ' });
  f.bank.list = [other, DEPOSIT()];
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs('coconala_100'))).reconciled, true);
  // 売り場の着金の番号が付け替わった。その日の同じ額の着金は 2 つあるが、売り場の物は 1 つ。
  f.bank.list = [other, DEPOSIT({ reference: 'renumbered-1' })];
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs('coconala_101'))).why, 'deposit_used');
  assert.equal(f.payments().length, 1);
});

void test('振込の名義: 半角と全角・空白・英字の大小の違いは、同じ名前。形の違う名前は、形の合わない着金', async (t) => {
  const names = { coconala_100: 'ｶ)ﾐﾎﾝﾉｳﾘﾊﾞ', coconala_101: '　カ）ミホン ノウリバ ', coconala_102: 'Sample Venue Inc' };
  const f = await afterFixture(t, { desk: TWO(), orders: ORDERS });
  for (const [order, payer] of Object.entries(names)) {
    f.bank.list = [DEPOSIT({ reference: `d-${order}`, postedOn: `2026-12-1${1 + Number(order.at(-1))}`, payer })];
    // 照らす期間の数の守りがあるので、前の受注に付いた着金も一緒に返す（銀行が返す形）。
    for (const [before, name] of Object.entries(names)) if (before < order) f.bank.list.push(DEPOSIT({ reference: `d-${before}`, postedOn: `2026-12-1${1 + Number(before.at(-1))}`, payer: name }));
    assert.equal(answer(await f.box.payment(ctxOf(f), payArgs(order))).reconciled, true, payer);
  }
  assert.equal(f.payments().length, 3);
  for (const payer of [123, {}, ['x'], 'ア'.repeat(201)]) assert.equal(validDeposit(DEPOSIT({ payer }), TODAY), null, JSON.stringify(payer));
  for (const payer of [undefined, null, '', '  　']) assert.equal(validDeposit(DEPOSIT({ payer }), TODAY).payer, null, String(payer));
});

void test('振込の名義を確かめられない時は、照合済みにしない: 名義を返さない銀行・名義を置いていない売り場（本物の表は、今は空）', async (t) => {
  const f = await afterFixture(t, { desk: TWO(), orders: ORDERS });
  const closed = { state: 'sent', order: 'coconala_100', reconciled: false, why: 'payer_unreadable' };
  f.bank.list = [DEPOSIT({ payer: undefined })];
  assert.deepEqual(answer(await f.box.payment(ctxOf(f), payArgs())), closed);
  // 名義の合う着金がもう 1 つあっても、同じ額の、名義の読めない着金がある間は、決めない。
  f.bank.list = [DEPOSIT(), DEPOSIT({ reference: 'deposit-test-2', payer: null })];
  assert.deepEqual(answer(await f.box.payment(ctxOf(f), payArgs())), closed);
  // 名義を置いていない売り場: 着金がそろっていても付けない。口座も読まない。
  f.bank.list = [DEPOSIT()];
  const reads = f.bank.reads;
  assert.deepEqual(Object.keys(NOAH_VENUE_PAYERS), []);
  const real = createOrderPaymentExecutor({ store: f.store, desk: () => f.desk, bank: f.bank, digest: f.digest, uuid: f.uuid });
  for (const exec of [real, readback(f, { payers: () => [] })]) assert.deepEqual(answer(await exec(ctxOf(f), payArgs())), closed);
  assert.equal(f.bank.reads, reads);
  // 中身が空の名義は、名義を置いていない事と同じ。
  assert.deepEqual(answer(await readback(f, { payers: () => [' ', ''] })(ctxOf(f), payArgs())), closed);
  assert.equal(f.payments().length, 0);
  // 額の違う着金の名義が読めない事は、じゃまにならない。
  f.bank.list = [DEPOSIT(), DEPOSIT({ reference: 'deposit-test-3', amountYen: 500, payer: null })];
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs())).reconciled, true);
});

void test('口座に頼む期間は、払い出した日から 14 日の内で、今日まで。払い出した日が 90 日より古い時は、口座を読まない', async (t) => {
  assert.equal(NOAH_AFTER_LIMITS.payoutAgeDays, 90);
  const asked = [];
  const desk = sampleDesk({ payouts: { coconala_100: PAYOUT() } });
  const f = await afterFixture(t, { desk });
  const exec = readback(f, { bank: { deposits: async (_owner, range) => { asked.push(range); return []; } } });
  const ask = async (paidOn) => { desk.payouts.coconala_100 = PAYOUT({ paidOn }); asked.length = 0; const { why } = answer(await exec(ctxOf(f), payArgs())); return [why, ...asked]; };
  assert.deepEqual(await ask('2026-12-10'), ['no_deposit', { from: '2026-12-10', to: TODAY }]);
  assert.deepEqual(await ask('2026-11-20'), ['no_deposit', { from: '2026-11-20', to: '2026-12-04' }]);
  // 今日は 2026-12-13。90 日前は 2026-09-14。
  assert.deepEqual(await ask('2026-09-14'), ['no_deposit', { from: '2026-09-14', to: '2026-09-28' }]);
  for (const old of ['2026-09-13', '2020-01-06', '0001-01-01']) assert.deepEqual(await ask(old), ['payout_old'], old);
  assert.deepEqual(depositRange({ paidOn: '2026-12-20' }, '2027-02-01'), { from: '2026-12-20', to: '2027-01-03' });
});

void test('着金の数の上限: 500 件までは読む。501 件は、付けずに理由を返す。印を作るのも、表に聞くのも、額・日・名義の合う候補だけ', async (t) => {
  assert.equal(NOAH_AFTER_LIMITS.depositRows, 500);
  const f = await afterFixture(t, { desk: sampleDesk({ payouts: { coconala_100: PAYOUT() } }) });
  let macs = 0, prepares = 0;
  const digest = (...a) => { macs += 1; return f.digest(...a); };
  const store = createNoahHandsAfterStore({ db: new Proxy(f.db, { get: (target, key) => (key === 'prepare' ? (...a) => { prepares += 1; return target.prepare(...a); } : Reflect.get(target, key)) }) });
  const exec = createOrderPaymentExecutor({ store, desk: () => f.desk, bank: f.bank, digest, payers: () => SAMPLE_PAYERS, uuid: f.uuid });
  const filler = (n) => Array.from({ length: n }, (_, i) => DEPOSIT({ reference: `fill-${i}`, amountYen: 1 + i }));
  f.bank.list = [...filler(500), DEPOSIT()];
  assert.deepEqual(answer(await exec(ctxOf(f), payArgs())), { state: 'sent', order: 'coconala_100', reconciled: false, why: 'too_many' });
  assert.deepEqual([macs, f.payments().length], [0, 0]);
  prepares = 0;
  f.bank.list = [...filler(499), DEPOSIT()];
  assert.equal(answer(await exec(ctxOf(f), payArgs())).reconciled, true);
  assert.equal(macs, 2);
  assert.ok(prepares <= 6, String(prepares));
});

void test('もう付いた着金の確かめは、途中で切れない: 同じ額の着金が 300 件あって、299 件がもう付いていれば、残りの 1 つに付く', async (t) => {
  const f = await afterFixture(t);
  const digests = await Promise.all(Array.from({ length: 300 }, (_, i) => f.digest('deposit', OWNER, `same-${i}`)));
  const put = f.sql.prepare(`INSERT INTO noah_hand_payments (id, owner_id, agent_id, source, order_key, payout_digest, deposit_digest, gross_yen, fee_yen, bank_yen, paid_on, posted_on, call_id, reconciled_at) VALUES (?, ?, ?, ?, ?, ?, ?, 5000, 1100, 3900, '2026-12-10', '2026-12-12', ?, 1)`);
  // 並びの真ん中（251 番目）だけを空けておく。
  digests.forEach((d, i) => { if (i !== 250) put.run(f.uuid(), OWNER, AGENT, SOURCE, `coconala_${5000 + i}`, String(i).padStart(64, 'e'), d, f.uuid()); });
  const used = await f.store.used(OWNER, SOURCE, { deposits: digests, payout: 'f'.repeat(64) });
  assert.deepEqual([used.deposits.size, used.deposits.has(digests[250]), used.payout], [299, false, false]);
  // 別の本人の行は、数えない。
  assert.equal((await f.store.used(OTHER, SOURCE, { deposits: digests, payout: 'f'.repeat(64) })).deposits.size, 0);
  f.desk.payouts.coconala_100 = PAYOUT();
  f.bank.list = digests.map((_, i) => DEPOSIT({ reference: `same-${i}` }));
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs())).reconciled, true);
  assert.equal(f.payments().find((p) => p.order_key === 'coconala_100').deposit_digest, digests[250]);
});

void test('売り場のせいでない物は、手の失敗にしない: 3 回続いても、その売り場への応募は止まらない', async (t) => {
  let n = 600;
  for (const [why, setup, noDesk = false] of [
    ['no_desk', () => undefined, true],
    ['desk_unreadable', (f) => { f.desk.payouts.coconala_100 = new Error('down'); }],
    ['no_payout', () => undefined],
    ['payout_later', (f) => { f.desk.payouts.coconala_100 = PAYOUT({ paidOn: '2026-12-20' }); }],
    ['payout_zero', (f) => { f.desk.payouts.coconala_100 = PAYOUT({ grossYen: 1100, netYen: 0 }); }],
    ['bank_unreadable', (f) => { f.desk.payouts.coconala_100 = PAYOUT(); f.bank.list = new Error('bank down'); }],
    ['bank_unreadable', (f) => { f.desk.payouts.coconala_100 = PAYOUT(); f.bank.list = { not: 'a list' }; }],
  ]) {
    const f = await afterFixture(t, noDesk ? { deskFor: () => null } : { desk: sampleDesk() });
    setup(f);
    for (let i = 0; i < 3; i += 1) { f.advance(MIN); await f.round(reply(READBACK())); }
    assert.deepEqual(f.callsOf('earn.payment.readback').map((c) => c.state), ['sent', 'sent', 'sent'], why);
    // Agent に届くのは、理由の印だけ（額は入らない）。
    const told = (await results(f)).filter((e) => e.hand === 'earn.payment.readback');
    assert.ok(told.length >= 1, why);
    for (const e of told) assert.deepEqual(summaryOf(e), { order: 'coconala_100', reconciled: false, why });
    assert.equal(f.rows('noah_hand_brakes').length, 0, why);
    const order = `coconala_${n += 1}`;
    f.advance(MIN);
    await f.read([order]);
    await f.round(reply(handLine('earn.proposal.send', proposal(order))));
    assert.deepEqual(f.callsOf('earn.proposal.send').map((c) => [c.target_key, c.state]).at(-1), [order, 'sent'], why);
    assert.equal(f.payments().length, 0);
  }
});

void test('売り場が形の合わない記録を返した時だけは、今までどおり failed: 3 回続くと、その本人のその売り場だけ止まる', async (t) => {
  const f = await afterFixture(t, { desk: sampleDesk({ payouts: { coconala_100: PAYOUT({ grossYen: 9999 }) } }) });
  for (let i = 0; i < 3; i += 1) { f.advance(MIN); await f.round(reply(READBACK())); }
  assert.deepEqual(f.callsOf('earn.payment.readback').map((c) => c.state), ['failed', 'failed', 'failed']);
  assert.deepEqual(f.rows('noah_hand_brakes').map((b) => [b.scope, b.reason]), [[`pair:${OWNER}:${SOURCE}`, 'harm-streak']]);
  assert.equal(f.bank.reads, 0);
  // 記録の読み方: 0 円と先の日は、形の合った記録。額の足し算・暦・通貨・番号が合わない物は bad。
  assert.equal(readPayout(PAYOUT(), TODAY).state, 'ok');
  for (const zero of [PAYOUT({ grossYen: 1100, netYen: 0 }), PAYOUT({ grossYen: 0, feeYen: 0, netYen: 0 })]) assert.equal(readPayout(zero, TODAY).state, 'zero');
  assert.equal(readPayout(PAYOUT({ paidOn: '2026-12-14' }), TODAY).state, 'later');
  for (const bad of [PAYOUT({ grossYen: 0, netYen: 0 }), PAYOUT({ grossYen: 5000, feeYen: 5001, netYen: -1 }), PAYOUT({ paidOn: '2026-12-32' }), PAYOUT({ currency: 'USD', grossYen: 1100, netYen: 0 }), PAYOUT({ reference: '' }), {}, [], 'x']) assert.equal(readPayout(bad, TODAY).state, 'bad', JSON.stringify(bad));
});

const TWO = () => sampleDesk({ payouts: { coconala_100: PAYOUT(), coconala_101: PAYOUT({ reference: 'payout-test-2' }), coconala_102: PAYOUT({ reference: 'payout-test-3' }) } });
const ORDERS = ['coconala_100', 'coconala_101', 'coconala_102'];

void test('数の守り: 手の鍵を替えても、同じ着金は 2 つ目の受注に付かない。別の着金が増えて決められない時も、付けない', async (t) => {
  const desk = TWO();
  const f = await afterFixture(t, { desk, orders: ORDERS });
  f.bank.list = [DEPOSIT()];
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs('coconala_100'))).reconciled, true);
  const rotated = readback(f, { desk, digest: afterDigester('ab'.repeat(32)) });
  assert.deepEqual(answer(await rotated(ctxOf(f), payArgs('coconala_101'))), { state: 'sent', order: 'coconala_101', reconciled: false, why: 'deposit_used' });
  assert.equal(f.payments().length, 1);
  // 着金が 2 つになった: 鍵が替わった後は、1 つ目がもう付いた物かを番号で見分けられない。決めない。
  f.bank.list = [DEPOSIT(), DEPOSIT({ reference: 'deposit-test-2', postedOn: '2026-12-13' })];
  assert.equal(answer(await rotated(ctxOf(f), payArgs('coconala_101'))).why, 'ambiguous');
  assert.equal(f.payments().length, 1);
  // 鍵が元のままなら、2 つ目の着金は、2 つ目の受注に付く（数の守りは、正しい着金を止めない）。
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs('coconala_101'))).postedOn, '2026-12-13');
  assert.equal(f.payments().length, 2);
});

void test('数の守り: 銀行が、同じ着金の番号を付け替えても、2 つ目の受注に付かない。番号と日付が一緒に動いた時も同じ', async (t) => {
  const f = await afterFixture(t, { desk: TWO(), orders: ORDERS });
  f.bank.list = [DEPOSIT({ reference: 'pending-777' })];
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs('coconala_100'))).reconciled, true);
  for (const moved of [DEPOSIT({ reference: 'posted-777' }), DEPOSIT({ reference: 'posted-777', postedOn: '2026-12-13' }), DEPOSIT({ reference: 'posted-777', postedOn: '2026-12-11' })]) {
    f.bank.list = [moved];
    assert.equal(answer(await f.box.payment(ctxOf(f), payArgs('coconala_101'))).why, 'deposit_used', moved.postedOn);
  }
  assert.deepEqual(f.payments().map((p) => p.order_key), ['coconala_100']);
});

void test('数の守り: 同じ日に、同じ額の着金が 2 つ。1 つがもう付いていれば、残りの 1 つは付く（3 つ目の受注には付かない）', async (t) => {
  const f = await afterFixture(t, { desk: TWO(), orders: ORDERS });
  f.bank.list = [DEPOSIT()];
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs('coconala_100'))).reconciled, true);
  f.bank.list = [DEPOSIT(), DEPOSIT({ reference: 'deposit-test-2' })];
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs('coconala_101'))).reconciled, true);
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs('coconala_102'))).why, 'no_deposit');
  assert.equal(f.payments().length, 2);
});

void test('数の守り: 名義の違う 2 つの売り場から、同じ額が別の日に入れば、両方に付く。名義が同じ売り場どうしは、1 つの着金を 2 回使わない', async (t) => {
  const names = { [SOURCE]: ['カ)ミホンノウリバ'], 'crowdworks-jobs': ['カ)ベツノウリバ'] };
  const payers = (source) => names[source] ?? [];
  const desks = { payout: async (_owner, order) => PAYOUT({ reference: `p-${order}` }) };
  const f = await afterFixture(t, { desk: desks });
  sentProposal(f, OWNER, 'crowdworks_7', 'crowdworks-jobs');
  const other = { source: 'crowdworks-jobs', order: 'crowdworks_7' };
  f.bank.list = [DEPOSIT({ payer: names[SOURCE][0] }), DEPOSIT({ reference: 'deposit-test-2', postedOn: '2026-12-13', payer: names['crowdworks-jobs'][0] })];
  assert.equal(answer(await readback(f, { payers })(ctxOf(f), payArgs())).postedOn, '2026-12-12');
  // 2 つの売り場の名義が重なっている時（同じ会社の 2 つの売り場など）: 番号と日付が動いた 1 つの着金は、もう一方の売り場の受注に付かない。
  names['crowdworks-jobs'].push('ｶ)ﾐﾎﾝﾉｳﾘﾊﾞ');
  const list = f.bank.list;
  f.bank.list = [DEPOSIT({ reference: 'renumbered-1', postedOn: '2026-12-13' })];
  assert.equal(answer(await readback(f, { payers })(ctxOf(f), other)).why, 'deposit_used');
  names['crowdworks-jobs'].pop();
  f.bank.list = list;
  assert.equal(answer(await readback(f, { payers })(ctxOf(f), other)).postedOn, '2026-12-13');
  assert.deepEqual(f.payments().map((p) => [p.source, p.posted_on]), [[SOURCE, '2026-12-12'], ['crowdworks-jobs', '2026-12-13']]);
});

void test('数の守りは、足す文の中にある: 同じ日の数・期間の数のどちらかが足りなければ、印が全部新しくても足さない。同時に来ても、着金の数を超えない', async (t) => {
  const f = await afterFixture(t);
  let n = 0;
  const add = (seen, over = {}) => {
    n += 1;
    return f.store.addPayment({ id: f.uuid(), ownerId: OWNER, agentId: AGENT, source: SOURCE, order: `coconala_${900 + n}`, grossYen: 5000, feeYen: 1100, bankYen: 3900, paidOn: '2026-12-10', postedOn: '2026-12-12',
      payoutDigest: `a${n}x`.padEnd(64, '0'), depositDigest: `b${n}x`.padEnd(64, '0'), callId: f.uuid(), now: f.time(), seen: { onDay: 1, from: '2026-12-10', until: '2026-12-13', inRange: 1, sources: [SOURCE], ...seen }, ...over });
  };
  // 3 つが同時に来て、着金は 1 つ: 入るのは 1 つ。
  assert.deepEqual((await Promise.all([add(), add(), add()])).filter(Boolean).length, 1);
  assert.equal(await add({ onDay: 1, inRange: 9 }), false, '同じ日の数');
  assert.equal(await add({ onDay: 9, inRange: 1 }), false, '期間の数');
  // 売り場が違っても、同じ額・同じ日の行は数える（1 つの着金を、2 つの売り場に付けない）。
  assert.equal(await add({}, { source: 'crowdworks-jobs', order: 'crowdworks_1' }), false, '別の売り場');
  // 期間の数は、振込の名義が同じ売り場の行だけを数える。
  const later = { source: 'crowdworks-jobs', order: 'crowdworks_2', postedOn: '2026-12-13' };
  assert.equal(await add({ sources: ['crowdworks-jobs', SOURCE] }, later), false, '名義が同じ、別の売り場');
  assert.equal(await add({ sources: ['crowdworks-jobs'] }, later), true, '名義が違う、別の売り場');
  // 別の本人・別の額・期間の外の行は、数えない。
  assert.equal(await add({}, { ownerId: OTHER }), true, '別の本人');
  assert.equal(await add({}, { bankYen: 3901, grossYen: 5001 }), true, '別の額');
  assert.equal(await add({ from: '2026-12-20', until: '2026-12-25' }, { postedOn: '2026-12-20' }), true, '期間の外');
  assert.equal(await add({ onDay: 2, inRange: 2 }), true, '着金が 2 つ');
  assert.equal(await add({ onDay: 2, inRange: 2 }), false, '着金が 2 つで、行も 2 つ');
});

void test('照合が済んでいない物は、どこにも「入った」と出ない: 払い出しの前・着金の前・読めない時は、行が 0', async (t) => {
  const desk = sampleDesk();
  const f = await afterFixture(t, { desk, orders: ['coconala_100', 'coconala_101', 'coconala_102', 'coconala_103'] });
  // 払い出しの前（売り場の記録が無い）。
  await f.round(reply(READBACK('coconala_100')));
  // 払い出しの後・着金の前。
  desk.payouts.coconala_101 = PAYOUT();
  await f.round(reply(READBACK('coconala_101')));
  // 売り場の記録の形が合わない（売上と、手数料 + 払い出しが合わない）。
  desk.payouts.coconala_102 = PAYOUT({ grossYen: 9999 });
  await f.round(reply(READBACK('coconala_102')));
  // 売り場が止まっている。
  desk.payouts.coconala_103 = new Error('down');
  await f.round(reply(READBACK('coconala_103')));
  assert.equal(f.payments().length, 0);
  assert.deepEqual(await f.store.payments(OWNER), []);
  // failed は、売り場が形の合わない記録を返した時だけ。売り場の口が読めない時は、理由の印で返す（売り場への応募を止めない）。
  assert.deepEqual(f.callsOf('earn.payment.readback').map((c) => c.state), ['sent', 'sent', 'failed', 'sent']);
  const events = (await results(f)).filter((e) => e.hand === 'earn.payment.readback');
  const whys = [];
  for (const order of ['coconala_100', 'coconala_101', 'coconala_103']) whys.push(answer(await f.box.payment(ctxOf(f), payArgs(order))).why);
  assert.deepEqual(whys, ['no_payout', 'no_deposit', 'desk_unreadable']);
  assert.ok(events.every((e) => !/"reconciled":true/u.test(e.summary)));
  // 銀行が読めない時・銀行が形の違う物を返した時も、行は 0。
  desk.payouts.coconala_100 = PAYOUT({ reference: 'payout-test-4' });
  f.bank.list = new Error('bank down');
  f.advance(DAY + 1);
  await f.read(['coconala_100']);
  await f.round(reply(READBACK('coconala_100')));
  f.bank.list = { not: 'a list' };
  await f.round(reply(READBACK('coconala_100')));
  f.bank.list = [{ reference: 'x', amountYen: '3900', postedOn: '2026-12-12' }, null, 'junk'];
  await f.round(reply(READBACK('coconala_100')));
  assert.equal(f.payments().length, 0);
});

void test('応募を送った記録が無い番号では、何も読まない（モデルが書いた番号を、そのまま信じない）。別の本人の応募も使えない', async (t) => {
  const desk = sampleDesk({ payouts: { coconala_777: PAYOUT() } });
  const f = await afterFixture(t, { desk });
  f.bank.list = [DEPOSIT()];
  await f.round(reply(READBACK('coconala_777')));
  assert.deepEqual([desk.payoutReads, f.bank.reads, f.payments().length], [0, 0, 0]);
  assert.equal(f.callsOf('earn.payment.readback')[0].state, 'sent');
  assert.deepEqual(summaryOf((await results(f)).find((e) => e.hand === 'earn.payment.readback')), { order: 'coconala_777', reconciled: false, why: 'no_proposal' });
  // 別の本人が応募した募集。
  const other = { ownerId: OTHER, agentId: AGENT, callId: '00000000-0000-4000-8000-00000000bb01', destination: SOURCE, level: 'none', now: f.time(), today: TODAY };
  desk.payouts.coconala_100 = PAYOUT();
  assert.deepEqual(answer(await f.box.payment(other, payArgs('coconala_100'))), { state: 'sent', order: 'coconala_100', reconciled: false, why: 'no_proposal' });
  assert.deepEqual([desk.payoutReads, f.bank.reads], [0, 0]);
  assert.equal(f.payments().length, 0);
});

void test('門を通る: 設計に無い・委任状に無い・止めた後・ブレーキの間は、読まない。口の無い売り場は、読めないと答える', async (t) => {
  const desk = sampleDesk({ payouts: { coconala_100: PAYOUT() } });
  const f = await afterFixture(t, { desk, hands: ['earn.proposal.send', 'earn.payment.readback'] });
  f.bank.list = [DEPOSIT()];
  await f.handsStore.setBrake({ id: f.uuid(), scope: `pair:${OWNER}:${SOURCE}`, reason: 'x', setBy: 'operator', now: f.time() });
  await f.round(reply(READBACK()));
  await f.handsStore.clearBrake(`pair:${OWNER}:${SOURCE}`, f.time());
  await f.handsStore.revoke(OWNER, AGENT, f.time());
  await f.agree({ hands: ['earn.proposal.send'], destinations: ['coconala-requests'] });
  await f.round(reply(READBACK()));
  assert.deepEqual(f.callsOf('earn.payment.readback').map((c) => [c.decision, c.reason]), [['skip', 'brake'], ['skip', 'out_of_scope']]);
  assert.deepEqual([desk.payoutReads, f.payments().length], [0, 0]);
  // 口の無い売り場。
  const g = await afterFixture(t, { deskFor: () => null });
  await g.round(reply(READBACK()));
  assert.equal(g.callsOf('earn.payment.readback')[0].state, 'sent');
  assert.deepEqual(summaryOf((await results(g)).find((e) => e.hand === 'earn.payment.readback')), { order: 'coconala_100', reconciled: false, why: 'no_desk' });
  assert.equal(g.payments().length, 0);
});

void test('表（0141）がまだ無い時: 例外を出さない。読む手は「準備ができていない」と答え、今ある手は前と同じに動く', async (t) => {
  const desk = sampleDesk({ payouts: { coconala_100: PAYOUT() } });
  const f = await afterFixture(t, { desk, ddl: false, hands: ['earn.sources.read', 'earn.proposal.send', 'earn.payment.readback'] });
  f.bank.list = [DEPOSIT()];
  assert.equal(await f.store.available(), false);
  assert.deepEqual(await f.store.payments(OWNER), []);
  await f.round(reply(READBACK(), handLine('earn.sources.read', { source: SOURCE })));
  const [pay] = f.callsOf('earn.payment.readback');
  assert.deepEqual([pay.decision, pay.state], ['run', 'sent']);
  assert.deepEqual(summaryOf((await results(f)).find((e) => e.hand === 'earn.payment.readback')), { order: 'coconala_100', reconciled: false, why: 'setup' });
  assert.equal(f.callsOf('earn.sources.read')[0].state, 'sent');
  assert.equal(f.callsOf('earn.proposal.send')[0].state, 'sent');
  // 表を当てた後は、そのまま動く（2 回流しても、定義は変わらない）。
  const before = () => JSON.stringify(f.sql.prepare("SELECT type, name, sql FROM sqlite_master WHERE name LIKE 'noah_hand_after%' OR name LIKE 'noah_hand_payments%' ORDER BY name").all());
  f.sql.exec(DDL);
  const once = before();
  f.sql.exec(DDL);
  assert.equal(before(), once);
  assert.equal(await f.store.available(), true);
});

void test('番号の印: 鍵が違うと別の値。着金は本人ごと、売り場の記録は売り場ごとに分かれる', async () => {
  const a = afterDigester(KEY), b = afterDigester('ab'.repeat(32));
  const one = await a('deposit', OWNER, 'deposit-test-1');
  assert.match(one, /^[0-9a-f]{64}$/u);
  assert.equal(await a('deposit', OWNER, 'deposit-test-1'), one);
  for (const other of [await b('deposit', OWNER, 'deposit-test-1'), await a('deposit', OTHER, 'deposit-test-1'), await a('payout', OWNER, 'deposit-test-1'), await a('deposit', OWNER, 'deposit-test-2')]) assert.notEqual(other, one);
  assert.ok(NOW > 0);
});

void test('本人の画面の入口: 出る着金は、照合が済んだ物だけ。閉じている時は { open: false }・POST 404。別の本人の物は出ない', async (t) => {
  const { createNoahHandsAfterApi } = await import('../lib/noah-hands-after-api.ts');
  const { ownerScopeFor } = await import('../lib/owner-intent.ts');
  const desk = sampleDesk({ payouts: { coconala_100: PAYOUT(), coconala_101: PAYOUT({ reference: 'payout-test-2', grossYen: 8000, netYen: 6900 }) } });
  const f = await afterFixture(t, { desk, orders: ['coconala_100', 'coconala_101'] });
  f.bank.list = [DEPOSIT()];
  // coconala_100 は照合が済む。coconala_101 は、払い出しはあるが、着金がまだ無い。
  await f.round(reply(READBACK('coconala_100'), READBACK('coconala_101')));
  const api = (owner, open = true) => createNoahHandsAfterApi({ open, authenticate: async () => owner, store: f.store, cipher: f.cipher, now: f.time });
  const get = async (owner, open) => { const r = await api(owner, open)(new Request(`https://noah.test/api/noah/hands/after?agentId=${AGENT}`)); return { status: r.status, body: await r.json() }; };
  const mine = await get(OWNER);
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.body, {
    open: true, ownerScope: await ownerScopeFor(OWNER), items: [],
    payments: [{ id: f.payments()[0].id, venue: 'ココナラの公開の募集', order: 'coconala_100', bankYen: 3900, postedOn: '2026-12-12', reconciledAt: f.payments()[0].reconciled_at }],
  });
  // 着金の前の額（6,900 円・8,000 円）は、どこにも出ない。
  assert.deepEqual(mine.body.payments.map((p) => [p.order, p.bankYen]), [['coconala_100', 3900]]);
  assert.ok(!JSON.stringify(mine.body.payments).includes('coconala_101'));
  assert.deepEqual((await get(OTHER)).body.payments, []);
  // 閉じている時。
  assert.deepEqual(await get(OWNER, false), { status: 200, body: { open: false } });
  const post = await api(OWNER, false)(new Request('https://noah.test/api/noah/hands/after', { method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json' }, body: '{}' }));
  assert.deepEqual([post.status, await post.json()], [404, { error: 'not_found' }]);
  // 同じ本人でも、別の Agent の画面には出ない。
  const another = await api(OWNER)(new Request(`https://noah.test/api/noah/hands/after?agentId=${AGENT2}`));
  assert.deepEqual([another.status, (await another.json()).payments], [200, []]);
  assert.equal((await f.store.payments(OWNER, { agentId: AGENT })).length, 1);
  // Agent の番号の形が違う時・本人が確かめられない時。
  assert.equal((await api(OWNER)(new Request('https://noah.test/api/noah/hands/after?agentId=x'))).status, 400);
  assert.equal((await createNoahHandsAfterApi({ open: true, authenticate: async () => { throw new Error('UNAUTHORIZED'); }, store: f.store, cipher: f.cipher })(new Request(`https://noah.test/api/noah/hands/after?agentId=${AGENT}`))).status, 401);
  // 表がまだ無い時も、入口は例外を出さず、空の一覧を返す。
  const g = await afterFixture(t, { ddl: false });
  const empty = await createNoahHandsAfterApi({ open: true, authenticate: async () => OWNER, store: g.store, cipher: g.cipher, now: g.time })(new Request(`https://noah.test/api/noah/hands/after?agentId=${AGENT}`));
  assert.deepEqual([empty.status, (await empty.json()).payments], [200, []]);
});

void test('表（0141）がまだ無い時は、売り場の口も本人の口座も、1 回も読まずに「準備ができていない」と答える', async (t) => {
  const desk = sampleDesk({ payouts: { coconala_100: PAYOUT() } });
  const f = await afterFixture(t, { desk, ddl: false });
  f.bank.list = [DEPOSIT()];
  assert.deepEqual(answer(await f.box.payment(ctxOf(f), payArgs())), { state: 'sent', order: 'coconala_100', reconciled: false, why: 'setup' });
  assert.deepEqual([desk.payoutReads, f.bank.reads], [0, 0]);
  // 表を当てた後は、そのまま照らす。
  f.sql.exec(DDL);
  assert.equal(answer(await f.box.payment(ctxOf(f), payArgs())).reconciled, true);
  assert.deepEqual([desk.payoutReads, f.bank.reads], [1, 1]);
});

void test('表が片方だけある時も「準備ができていない」。売り場の口も本人の口座も、1 回も読まない', async (t) => {
  for (const [name, table] of [['返信と納品の表だけ', 'noah_hand_payments'], ['着金の表だけ', 'noah_hand_after_items']]) {
    const desk = sampleDesk({ payouts: { coconala_100: PAYOUT() } });
    const f = await afterFixture(t, { desk });
    f.bank.list = [DEPOSIT()];
    assert.equal(await f.store.available(), true, name);
    f.sql.exec(`DROP TABLE ${table}`);
    assert.equal(await f.store.available(), false, name);
    assert.deepEqual(answer(await f.box.payment(ctxOf(f), payArgs())), { state: 'sent', order: 'coconala_100', reconciled: false, why: 'setup' }, name);
    assert.deepEqual([desk.payoutReads, f.bank.reads], [0, 0], name);
  }
});

void test('振込の名義の表に、空か空白だけの名前しか無い売り場: 名義を置いていないのと同じ。本人の口座を 1 回も読まない', async (t) => {
  const f = await afterFixture(t, { desk: sampleDesk({ payouts: { coconala_100: PAYOUT() } }) });
  f.bank.list = [DEPOSIT()];
  const exec = (names) => createOrderPaymentExecutor({ store: f.store, desk: () => f.desk, bank: f.bank, digest: f.digest, payers: () => names, uuid: f.uuid });
  for (const names of [[], [''], [' ', ''], ['　', '\t']]) assert.equal(answer(await exec(names)(ctxOf(f), payArgs())).why, 'payer_unreadable');
  assert.deepEqual([f.bank.reads, f.payments().length], [0, 0]);
  // 使える名前が 1 つでもあれば、それで照らす。
  assert.equal(answer(await exec([' ', SAMPLE_PAYERS[0]])(ctxOf(f), payArgs())).reconciled, true);
  assert.equal(f.bank.reads, 1);
});

void test('数の守りに渡す「同じ日の着金の数」は、その日の分だけ。期間の全部の数を渡すと、番号の付け替わった着金が 2 つ目の受注に付く', async (t) => {
  const f = await afterFixture(t, { desk: sampleDesk({ payouts: { coconala_101: PAYOUT({ reference: 'payout-test-2' }) } }), orders: ['coconala_101'] });
  const put = f.sql.prepare(`INSERT INTO noah_hand_payments (id, owner_id, agent_id, source, order_key, payout_digest, deposit_digest, gross_yen, fee_yen, bank_yen, paid_on, posted_on, call_id, reconciled_at) VALUES (?, ?, ?, ?, ?, ?, ?, 5000, 1100, 3900, '2026-12-10', ?, ?, 1)`);
  // 12/12 の着金は、前の番号で、もう付いている。12/13 の着金は、名義の重ならない売り場の行に付いている（期間の数には入らない）。
  put.run(f.uuid(), OWNER, AGENT, SOURCE, 'coconala_100', 'a'.repeat(64), await f.digest('deposit', OWNER, 'before-1'), '2026-12-12', f.uuid());
  put.run(f.uuid(), OWNER, AGENT, 'crowdworks-jobs', 'crowdworks_7', 'b'.repeat(64), await f.digest('deposit', OWNER, 'other-day'), '2026-12-13', f.uuid());
  f.bank.list = [DEPOSIT({ reference: 'renumbered-1' }), DEPOSIT({ reference: 'other-day', postedOn: '2026-12-13' })];
  const exec = createOrderPaymentExecutor({ store: f.store, desk: () => f.desk, bank: f.bank, digest: f.digest, payers: (source) => (source === SOURCE ? SAMPLE_PAYERS : []), uuid: f.uuid });
  assert.equal(answer(await exec(ctxOf(f), payArgs('coconala_101'))).why, 'deposit_used');
  assert.equal(f.payments().length, 2);
});

void test('同じ番号で、名義だけが違う 2 行: どちらが本当かを決めない（付けない）', async (t) => {
  const f = await afterFixture(t, { desk: sampleDesk({ payouts: { coconala_100: PAYOUT() } }) });
  const other = DEPOSIT({ payer: 'シケン タロウ' });
  for (const list of [[DEPOSIT(), other], [other, DEPOSIT()]]) {
    f.bank.list = list;
    assert.equal(answer(await f.box.payment(ctxOf(f), payArgs())).why, 'bank_unreadable');
  }
  assert.equal(f.payments().length, 0);
});
