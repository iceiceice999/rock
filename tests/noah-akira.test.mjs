import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { AKIRA_CLOSED, AKIRA_DECIDED, parseAkiraFlags, parseAkiraRules } from '../lib/noah-akira-config.ts';
import { SKY_MARKETPLACE_COMMISSION_BPS } from '../lib/sky-marketplace-policy.ts';
import {
  AKIRA_REALMS, AKIRA_LINE_KINDS, AKIRA_ENTRY_KINDS, AKIRA_MOVE_KINDS, AKIRA_STATEMENT_CAUSES, AKIRA_RAILS,
  akiraAccounts, akiraAmount, akiraMonth, akiraReference, akiraLabel, akiraMonthOf, akiraMonthStart,
  akiraAllocate, akiraPlanStatement, akiraSplit, akiraPayoutPlan, akiraBrokerFee, akiraBrokerFeeTiered, akiraCanCharge, akiraTestFee,
  akiraHoldMoves, akiraPaidMoves, akiraVoidMoves, akiraRefundMoves,
  akiraPayoutHoldMoves, akiraPayoutPaidMoves, akiraPayoutFailedMoves, akiraReceipt, akiraLineageShares,
} from '../lib/noah-akira.ts';
import { NoahAgentError } from '../lib/noah-agent-upload.ts';
import { teikibinMonthOf } from '../lib/noah-teikibin.ts';

function contract(file) {
  return readFileSync(new URL(`../docs/contracts/noah-akira-v1.${file}`, import.meta.url), 'utf8');
}

void test('decided rules match all 30 contract values and the marketplace policy', () => {
  const { rules } = JSON.parse(contract('rules.json'));
  assert.equal(Object.keys(rules).length, 30);
  assert.deepEqual(AKIRA_DECIDED, rules);
  // 2026-12-11 の本人の決定（利用者が作った Agent の使用・買い切りの会社の取り分は 0%）で、10%（SKY_MARKETPLACE_COMMISSION_BPS）から 0 に変わった。Sky の Stripe の道は 10% のまま。
  assert.equal(AKIRA_DECIDED.takeBps, 0);
  assert.equal(SKY_MARKETPLACE_COMMISSION_BPS, 1_000);
});

void test('missing rules and flags preserve closed feature defaults', () => {
  for (const absent of [undefined, null, '']) {
    assert.deepEqual(parseAkiraRules(absent), { ...AKIRA_DECIDED, invalid: false });
  }
  const rules = parseAkiraRules();
  assert.equal(rules.capDefaultMinor, 3_000);
  assert.equal(rules.capMaxMinor, 30_000);
  assert.equal(rules.graceDays, 14);
  assert.deepEqual(rules.retryDays, [3, 7]);
  assert.equal(rules.payoutMinMinor, 3_000);
  assert.equal(rules.brokerFeeBps, 1600);
  assert.equal(rules.bankFromMinor, 50_000);
  assert.equal(rules.payoutOpen, true);
  assert.equal(rules.creditOpen, true);
  assert.equal(rules.titleOpen, true);
  assert.equal(rules.instantRail, 'akira_test');
  assert.deepEqual(parseAkiraFlags({}), { open: false, realm: 'test', merchant: null });
  assert.equal(parseAkiraFlags({ SKY_PAYMENTS_MODE: 'live' }).realm, 'test');
  assert.equal(parseAkiraFlags({ NOAH_AKIRA_LIVE: 'approved' }).realm, 'test');
  assert.deepEqual(parseAkiraFlags({
    NOAH_AKIRA: 'on', SKY_PAYMENTS_MODE: 'live', NOAH_AKIRA_LIVE: 'approved', NOAH_AKIRA_MERCHANT: ' 試験店 ',
  }), { open: true, realm: 'live', merchant: '試験店' });
  assert.equal(parseAkiraFlags({ NOAH_AKIRA_MERCHANT: 'x'.repeat(81) }).merchant, null);
});

void test('rules merge valid overrides and fail closed on any invalid entry', () => {
  assert.deepEqual(parseAkiraRules('{"payoutOpen":true}'), { ...AKIRA_DECIDED, payoutOpen: true, invalid: false });
  assert.deepEqual(parseAkiraRules('{"bankFromMinor":null,"retryDays":[]}'), {
    ...AKIRA_DECIDED, bankFromMinor: null, retryDays: [], invalid: false,
  });

  const badOverrides = [
    { unknown: 1 }, { takeBps: -1 }, { takeBps: 10_001 }, { brokerFeeBps: 10_001 },
    { payoutStripeBps: true }, { testFeeBps: 0.5 }, { pspBearer: 'payee' }, { payoutBearer: 'creator' },
    { thresholdMinor: 100_000_000 }, { minChargeMinor: 49 }, { bankFromMinor: 49 },
    { capMaxMinor: 2_999 }, { graceDays: 0 }, { graceDays: 61 }, { retryDays: [8, 7] },
    { retryDays: [3, 3] }, { retryDays: [1, 2, 3, 4, 5, 6] }, { retryDays: [61] },
    { payoutTerms: '' }, { payerTerms: 'x'.repeat(81) }, { instantRail: 'stripe_connect' },
    { creditOpen: 'true' }, { titleOpen: 1 }, { offsetDefault: null },
  ];
  for (const value of ['{', ' ', 'null', '[]', 'true', '{} trailing', {}, '{"__proto__":{}}',
    ...badOverrides.map(override => JSON.stringify({ payoutOpen: true, ...override }))]) {
    const rules = parseAkiraRules(value);
    assert.deepEqual(rules, { ...AKIRA_CLOSED, invalid: true }, JSON.stringify(value));
    assert.equal(rules.capMaxMinor, 0);
    assert.equal(rules.payoutOpen, false);
  }
});

void test('ledger enums follow the ordered SQL checks', () => {
  const sql = contract('sql');
  function checkValues(table, column) {
    const definition = sql.split(`CREATE TABLE IF NOT EXISTS noah_akira_${table} (`)[1].split('\n);')[0];
    const values = definition.match(new RegExp(`CHECK \\(\\s*${column} IN \\(([^)]+)\\)`))[1];
    return [...values.matchAll(/'([^']+)'/g)].map(match => match[1]);
  }

  assert.deepEqual(AKIRA_REALMS, checkValues('lines', 'realm'));
  assert.deepEqual(AKIRA_LINE_KINDS, checkValues('lines', 'kind'));
  assert.deepEqual(AKIRA_ENTRY_KINDS, checkValues('entries', 'kind'));
  assert.deepEqual(AKIRA_MOVE_KINDS, checkValues('moves', 'kind'));
  assert.deepEqual(AKIRA_STATEMENT_CAUSES, checkValues('statements', 'cause'));
  assert.deepEqual(AKIRA_RAILS, [...new Set([...checkValues('collections', 'rail'), ...checkValues('payouts', 'rail')])]);
});

void test('account names match the ledger contract and preserve IDs', () => {
  assert.equal(akiraAccounts.person('Owner-1'), 'person:Owner-1');
  assert.equal(akiraAccounts.company, 'company');
  assert.deepEqual(AKIRA_RAILS.map(akiraAccounts.psp), [
    'psp:akira_test', 'psp:stripe', 'psp:stripe', 'psp:stripe', 'bank:manual',
  ]);
  assert.equal(akiraAccounts.holdStatement('s'), 'hold:statement:s');
  assert.equal(akiraAccounts.holdPayout('p'), 'hold:payout:p');
  assert.equal(akiraAccounts.holdDispute('s'), 'hold:dispute:s');
  assert.equal(akiraAccounts.holdTitle('t'), 'hold:title:t');
});

void test('validates amounts, calendar months, references and labels', () => {
  const badInput = error => error instanceof NoahAgentError && error.status === 400;
  for (const value of [-1, 0, 1.5, '1', NaN, Infinity, 100_000_000]) {
    assert.throws(() => akiraAmount(value), { message: '金額を確かめてください。', status: 400 });
  }
  assert.equal(akiraAmount(1), 1);
  assert.equal(akiraAmount(99_999_999), 99_999_999);
  for (const value of ['26-12', '2026-00', '2026-13', '2026-1', '2026-12\n']) {
    assert.throws(() => akiraMonth(value), badInput);
  }
  assert.equal(akiraMonth('2026-12'), '2026-12');
  assert.equal(akiraReference('  ref  '), 'ref');
  assert.equal(akiraReference('r'.repeat(200)).length, 200);
  assert.throws(() => akiraReference('ab'), badInput);
  assert.throws(() => akiraReference('r'.repeat(201)), badInput);
  assert.equal(akiraLabel('ラ'.repeat(120)).length, 120);
  assert.throws(() => akiraLabel('   '), badInput);
  assert.throws(() => akiraLabel('ラ'.repeat(121)), badInput);
});

void test('JST month boundary agrees with Teikibin, including the turn of the year', () => {
  const start = Date.parse('2026-12-31T15:00:00Z');
  assert.equal(akiraMonthStart('2027-01'), start);
  assert.equal(akiraMonthOf(start - 1_000), '2026-12');
  assert.equal(akiraMonthOf(start), '2027-01');
  for (const ms of [start - 1_000, start - 1, start, start + 1]) {
    assert.equal(akiraMonthOf(ms), teikibinMonthOf(ms));
  }
});

const { vectors } = JSON.parse(contract('vectors.json'));
assert.equal(vectors.length, 32);
const vectorFunctions = {
  akiraAllocate: input => akiraAllocate(input.total, input.weights),
  akiraPlanStatement,
  akiraSplit,
  akiraPayoutPlan,
  akiraBrokerFee: input => akiraBrokerFee(input.priceMinor, input.bps, input.minMinor),
  akiraBrokerFeeTiered: input => akiraBrokerFeeTiered(input.priceMinor, input.tiers, input.minMinor),
  akiraTestFee: input => akiraTestFee(input.collectMinor, input.bps),
};
for (const { id, title, fn, input, expect } of vectors) {
  void test(`vector ${id} ${title}`, () => {
    assert.deepEqual(vectorFunctions[fn](input), expect);
  });
}

void test('rejects invalid allocations and mismatched splits and preserves safe integers', () => {
  for (const [total, weights] of [[-1, [1]], [0.5, [1]], [1, [0]], [1, []], [0, [-1]], [1, [0.5]]]) {
    assert.throws(() => akiraAllocate(total, weights), RangeError);
  }
  assert.deepEqual(akiraAllocate(0, [0, 0]), [0, 0]);
  const max = Number.MAX_SAFE_INTEGER;
  assert.deepEqual(akiraAllocate(max, [max, max]), [(max - 1) / 2 + 1, (max - 1) / 2]);

  const input = vectors.find(vector => vector.id === 'P1').input;
  for (const invalid of [{ collectMinor: 999 }, { feeMinor: -1 }, { feeMinor: 1_001 }, { offsetMinor: -1 }]) {
    assert.throws(() => akiraSplit({ ...input, ...invalid }), RangeError);
  }
  assert.equal(akiraTestFee(300, AKIRA_DECIDED.testFeeBps), 11);
  assert.equal(akiraTestFee(50, 100), 1);
  assert.equal(akiraTestFee(max, 10_000), max);
});

void test('charge conditions respect order, monthly usage and available balance', () => {
  const charge = {
    open: true, restricted: false, kind: 'agent_usage', capMinor: 100,
    usageThisMonthMinor: 50, unpaidMinor: 30, amountMinor: 1,
    hasMethod: false, balanceMinor: 31, offsetAllowed: true,
  };
  const cases = [
    [{ open: false, restricted: true }, 'closed'],
    [{ restricted: true, capMinor: 0 }, 'payment_required'],
    [{ capMinor: 0, balanceMinor: 0 }, 'cap_required'],
    [{ usageThisMonthMinor: 100, balanceMinor: 0 }, 'cap_exceeded'],
    [{ balanceMinor: 30 }, 'method_required'],
  ];
  for (const [overrides, reason] of cases) {
    assert.deepEqual(akiraCanCharge({ ...charge, ...overrides }), { ok: false, reason });
  }
  assert.deepEqual(akiraCanCharge(charge), { ok: true });
  assert.deepEqual(akiraCanCharge({ ...charge, offsetAllowed: false }), { ok: false, reason: 'method_required' });
  assert.deepEqual(akiraCanCharge({ ...charge, kind: 'cloud_usage', capMinor: 0 }), { ok: false, reason: 'cap_required' });
  for (const capMinor of [0, 49]) {
    assert.deepEqual(akiraCanCharge({ ...charge, kind: 'plan', capMinor }), { ok: true });
  }
});

function move(seq, kind, from, to, amountMinor, lineId = null) {
  return { seq, kind, from, to, amountMinor, lineId };
}

void test('statement moves preserve order and omit zero amounts', () => {
  const input = { realm: 'test', payer: 'payer', statementId: 's', offsetMinor: 60 };
  const payer = 'person:payer';
  const hold = 'hold:statement:s';
  const psp = 'psp:akira_test';
  assert.deepEqual(akiraHoldMoves(input), { moves: [move(1, 'offset_hold', payer, hold, 60)], totalMinor: 60 });
  assert.deepEqual(akiraVoidMoves(input), { moves: [move(1, 'offset_release', hold, payer, 60)], totalMinor: 60 });
  assert.deepEqual(akiraHoldMoves({ ...input, offsetMinor: 0 }), { moves: [], totalMinor: 0 });

  const lines = [
    { id: 'one', kind: 'purchase', creatorOwnerId: 'author', titleTradeId: 'trade', amountMinor: 100, takeBps: 1_000, pspBearer: 'creator' },
    { id: 'two', kind: 'plan', creatorOwnerId: null, amountMinor: 20, takeBps: 10_000, pspBearer: 'company' },
  ];
  const split = akiraSplit({ lines, offsetMinor: 60, collectMinor: 60, feeMinor: 6 });
  const payment = { ...input, rail: 'akira_test', lines, split };
  assert.deepEqual(akiraPaidMoves(payment), {
    moves: [
      move(1, 'offset_apply', hold, payer, 60),
      move(2, 'card_in', psp, payer, 60),
      move(3, 'sale', payer, 'hold:title:trade', 85, 'one'),
      move(4, 'market_take', payer, 'company', 10, 'one'),
      move(5, 'psp_share', payer, 'company', 5, 'one'),
      move(6, 'plan', payer, 'company', 20, 'two'),
      move(7, 'psp_fee', 'company', psp, 6),
    ],
    totalMinor: 246,
  });
  assert.throws(() => akiraPaidMoves({ ...payment, realm: 'live' }), RangeError);
  assert.throws(() => akiraPaidMoves({ ...payment, lines: lines.toReversed() }), RangeError);
  for (const changed of [
    { totalMinor: 119 }, { collectMinor: 59 }, { feeMinor: 5 }, { companyNetMinor: 0 },
    { rows: [{ ...split.rows[0], cardPartMinor: 49 }, split.rows[1]] },
  ]) {
    assert.throws(() => akiraPaidMoves({ ...payment, split: { ...split, ...changed } }), RangeError);
  }
  assert.deepEqual(akiraRefundMoves({ ...payment, line: lines[1], row: split.rows[1] }), {
    moves: [
      move(1, 'refund_take', 'company', payer, 20, 'two'),
      move(2, 'refund_out', payer, psp, 10, 'two'),
    ],
    totalMinor: 30,
  });
});

void test('payout completion and failure clear the hold, and only manual payouts write the bank fee', () => {
  const payout = { realm: 'test', payee: 'author', payoutId: 'p', amountMinor: 5_000 };
  const paid = { ...payout, rail: 'bank_manual', netMinor: 4_900, costShareMinor: 100, actualFeeMinor: 70 };
  const hold = 'hold:payout:p';
  assert.deepEqual(akiraPayoutHoldMoves(payout), {
    moves: [move(1, 'payout_hold', 'person:author', hold, 5_000)], totalMinor: 5_000,
  });
  assert.deepEqual(akiraPayoutPaidMoves(paid), {
    moves: [
      move(1, 'payout_out', hold, 'bank:manual', 4_900),
      move(2, 'payout_share', hold, 'company', 100),
      move(3, 'payout_fee', 'company', 'bank:manual', 70),
    ],
    totalMinor: 5_070,
  });
  assert.deepEqual(akiraPayoutFailedMoves(payout), {
    moves: [move(1, 'payout_release', hold, 'person:author', 5_000)], totalMinor: 5_000,
  });
  assert.deepEqual(akiraPayoutPaidMoves({ ...paid, rail: 'stripe_connect' }).moves.map(m => m.kind), [
    'payout_out', 'payout_share',
  ]);
  for (const netMinor of [4_899, 4_901, 5_001]) {
    assert.throws(() => akiraPayoutPaidMoves({ ...paid, netMinor }), RangeError);
  }
  for (const finish of [akiraPayoutFailedMoves(payout), akiraPayoutPaidMoves(paid)]) {
    assert.equal(balances([...akiraPayoutHoldMoves(payout).moves, ...finish.moves]).get(hold), 0);
  }
});

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

function balances(moves) {
  const result = new Map();
  for (const { from, to, amountMinor } of moves) {
    result.set(from, (result.get(from) ?? 0) - amountMinor);
    result.set(to, (result.get(to) ?? 0) + amountMinor);
  }
  return result;
}

void test('2,000 seeded ledger cases preserve allocations, payment balances and refunds', () => {
  let state = 0x210;
  function draw(max) {
    state = (Math.imul(1_664_525, state) + 1_013_904_223) >>> 0;
    return state % max;
  }
  const payer = 'payer';
  const payerAccount = akiraAccounts.person(payer);
  const psp = akiraAccounts.psp('akira_test');
  for (let i = 0; i < 2_000; i++) {
    const weights = Array.from({ length: 1 + draw(9) }, () => 1 + draw(4_000));
    const total = draw(100_000);
    const shares = akiraAllocate(total, weights);
    assert.equal(sum(shares), total, `allocation ${i}`);
    for (const [j, value] of shares.entries()) {
      const base = Math.floor(total * weights[j] / sum(weights));
      assert.ok(value >= 0 && (value === base || value === base + 1), `share ${i}/${j}`);
    }

    const lines = weights.map((amountMinor, j) => ({
      id: `line-${j}`, amountMinor, kind: 'agent_usage',
      creatorOwnerId: `author-${j}`, takeBps: draw(10_001), pspBearer: draw(1_000) < 500 ? 'company' : 'creator',
    }));
    const totalMinor = sum(weights);
    const balanceMinor = draw(2 * totalMinor) - Math.floor(totalMinor / 3);
    const offsetAllowed = draw(1_000) < 500;
    const minChargeMinor = AKIRA_DECIDED.minChargeMinor;
    const { action, offsetMinor, collectMinor } = akiraPlanStatement({ totalMinor, balanceMinor, offsetAllowed, minChargeMinor });
    if (action === 'carry') continue;

    assert.equal(offsetMinor + collectMinor, totalMinor);
    assert.ok(collectMinor === 0 || collectMinor >= minChargeMinor);
    assert.ok(offsetMinor >= 0 && offsetMinor <= (offsetAllowed ? Math.max(0, balanceMinor) : 0));
    const feeMinor = draw(collectMinor + 1);
    const split = akiraSplit({ lines, offsetMinor, collectMinor, feeMinor });
    assert.equal(sum(split.rows.map(row => row.cardPartMinor)), collectMinor);
    assert.equal(sum(split.rows.map(row => row.feePartMinor)), feeMinor);
    for (const row of split.rows) {
      assert.equal(row.takeMinor + row.feeShareMinor + row.creatorNetMinor, row.amountMinor);
      assert.ok(Object.values(row).every(value => typeof value !== 'number' || value >= 0));
    }

    const payment = { realm: 'test', payer, rail: 'akira_test', statementId: 's', lines, split };
    const paid = akiraPaidMoves(payment);
    assert.equal(paid.totalMinor, sum(paid.moves.map(m => m.amountMinor)));
    assert.equal(sum(paid.moves.filter(m => m.from === payerAccount).map(m => m.amountMinor)), totalMinor);
    assert.deepEqual(paid.moves.map(m => m.seq), paid.moves.map((_, j) => j + 1));
    const paidBalances = balances(paid.moves);
    assert.equal(sum([...paidBalances.values()]), 0);
    assert.equal(paidBalances.get(payerAccount) ?? 0, 0);
    assert.equal(paidBalances.get(psp) ?? 0, collectMinor === feeMinor ? 0 : -(collectMinor - feeMinor));
    assert.equal(paidBalances.get(akiraAccounts.company) ?? 0, split.companyNetMinor);
    const statementHold = akiraHoldMoves({ ...payment, offsetMinor });
    assert.equal(balances([...statementHold.moves, ...paid.moves]).get('hold:statement:s') ?? 0, 0);

    for (const [j, line] of lines.entries()) {
      const row = split.rows[j];
      const refund = akiraRefundMoves({ ...payment, line, row });
      const recovered = balances([...paid.moves, ...refund.moves]);
      assert.equal(recovered.get(akiraAccounts.person(line.creatorOwnerId)) ?? 0, 0 - row.feeShareMinor);
      assert.equal(recovered.get(payerAccount), row.amountMinor - row.cardPartMinor);
    }
  }
});

void test('receipts show the requested numeric rows and keep participant IDs out', () => {
  const { input, expect: statement } = vectors.find(vector => vector.id === 'P5');
  const line = { ...input.lines[2], payerOwnerId: 'private-payer' };
  const row = statement.rows[2];
  assert.deepEqual(akiraReceipt({ view: 'payer', line, row, statement }), [
    { key: 'paid', amountMinor: 500 },
    { key: 'fromBalance', amountMinor: 201 },
    { key: 'fromCard', amountMinor: 299 },
    { key: 'toCreator', amountMinor: 489 },
    { key: 'toCompany', amountMinor: 0 },
    { key: 'toPsp', amountMinor: 11 },
  ]);
  assert.deepEqual(akiraReceipt({ view: 'creator', line, row, statement }), [
    { key: 'sold', amountMinor: 500 },
    { key: 'company', amountMinor: 0 },
    { key: 'pspShare', amountMinor: 11 },
    { key: 'receive', amountMinor: 489 },
  ]);
});

// ---------------------------------------------------------------------------
// task 278: 寄港日・実費を持つ人・16% の内訳・最低額なし
// ---------------------------------------------------------------------------
void test('new rules: defaults, closed values and validation', () => {
  assert.equal(AKIRA_DECIDED.portDayOnly, true);
  assert.equal(AKIRA_DECIDED.pspBearerZeroTake, 'creator');
  assert.equal(AKIRA_DECIDED.brokerLineageShareBps, 5_000);
  assert.equal(AKIRA_DECIDED.brokerFeeMinMinor, 0);
  assert.equal(AKIRA_CLOSED.portDayOnly, true);
  assert.equal(AKIRA_CLOSED.pspBearerZeroTake, 'company');
  assert.equal(AKIRA_CLOSED.brokerLineageShareBps, 0);
  assert.equal(parseAkiraRules('{"portDayOnly":false}').portDayOnly, false);
  for (const bad of [{ portDayOnly: 'yes' }, { pspBearerZeroTake: 'payee' }, { brokerLineageShareBps: 10_001 }, { brokerLineageShareBps: -1 }]) {
    assert.deepEqual(parseAkiraRules(JSON.stringify(bad)), { ...AKIRA_CLOSED, invalid: true }, JSON.stringify(bad));
  }
  assert.equal(akiraBrokerFeeTiered(1_000, AKIRA_DECIDED.brokerFeeTiers, AKIRA_DECIDED.brokerFeeMinMinor), 160);
});

void test('akiraLineageShares: the parts always add up to the fee', () => {
  const sum = (r) => r.toOwners.reduce((total, row) => total + row.minor, 0) + r.tankMinor + r.companyMinor;
  const none = akiraLineageShares({ feeMinor: 4_800, shareBps: 5_000, generations: [] });
  assert.deepEqual(none, { toOwners: [], tankMinor: 2_400, companyMinor: 2_400 });
  const one = akiraLineageShares({ feeMinor: 4_800, shareBps: 5_000, generations: [[{ ownerId: 'a', weight: 1 }]] });
  assert.deepEqual(one, { toOwners: [{ ownerId: 'a', minor: 1_200 }], tankMinor: 1_200, companyMinor: 2_400 });
  const five = akiraLineageShares({
    feeMinor: 3_200, shareBps: 5_000,
    generations: ['a', 'b', 'c', 'd', 'e'].map((ownerId) => [{ ownerId, weight: 1 }]),
  });
  assert.deepEqual(five.toOwners, [{ ownerId: 'a', minor: 800 }, { ownerId: 'b', minor: 400 }, { ownerId: 'c', minor: 200 }, { ownerId: 'd', minor: 100 }, { ownerId: 'e', minor: 50 }]);
  assert.equal(five.tankMinor, 50);
  assert.equal(five.companyMinor, 1_600);
  // 6 代目より前は、タンクへ。
  const six = akiraLineageShares({ feeMinor: 3_200, shareBps: 5_000, generations: Array.from({ length: 7 }, (_, i) => [{ ownerId: `g${i}`, weight: 1 }]) });
  assert.equal(six.toOwners.length, 5);
  // 同じ人が 2 つの代にいる時は、足し合わせる。同じ代の 2 人は、血の割合で分ける。
  const twice = akiraLineageShares({
    feeMinor: 3_200, shareBps: 5_000,
    generations: [[{ ownerId: 'a', weight: 3 }, { ownerId: 'b', weight: 1 }], [{ ownerId: 'a', weight: 1 }]],
  });
  assert.deepEqual(twice.toOwners, [{ ownerId: 'a', minor: 600 + 400 }, { ownerId: 'b', minor: 200 }]);
  assert.equal(twice.tankMinor, 1_600 - 1_200);
  // 作者のいない代は、その代の分がタンクへ。端数も。
  const gap = akiraLineageShares({ feeMinor: 1_001, shareBps: 5_000, generations: [[], [{ ownerId: 'x', weight: 1 }]] });
  assert.deepEqual(gap, { toOwners: [{ ownerId: 'x', minor: 125 }], tankMinor: 500 - 125, companyMinor: 501 });
  // 売り手本人が祖先でも、そのまま渡す。閉じた設定（0）では、全部が会社。
  assert.deepEqual(akiraLineageShares({ feeMinor: 160, shareBps: 0, generations: [[{ ownerId: 'a', weight: 1 }]] }), { toOwners: [], tankMinor: 0, companyMinor: 160 });
  for (const result of [none, one, five, six, twice, gap]) assert.ok(sum(result) > 0);
  assert.equal(sum(none), 4_800); assert.equal(sum(one), 4_800); assert.equal(sum(five), 3_200); assert.equal(sum(six), 3_200);
  assert.equal(sum(twice), 3_200); assert.equal(sum(gap), 1_001);
  for (let fee = 0; fee < 400; fee += 7) {
    const r = akiraLineageShares({ feeMinor: fee, shareBps: 5_000, generations: [[{ ownerId: 'a', weight: 0.7 }, { ownerId: 'b', weight: 0.3 }], [], [{ ownerId: 'c', weight: 1 }]] });
    assert.equal(sum(r), fee);
  }
  assert.throws(() => akiraLineageShares({ feeMinor: 100, shareBps: 5_000, generations: [[{ ownerId: 'a', weight: 0 }]] }), RangeError);
});
