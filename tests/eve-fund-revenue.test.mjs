import assert from 'node:assert/strict';
import test from 'node:test';
import {
  eveAgentRevenue,
  eveJstMonthRange,
  eveNextJstMidnight,
  evePersonMonths,
  eveRevenueBetween,
  eveRevenuePosition,
  eveRevenueWork,
  eveRevenueWorks,
} from '../lib/eve-fund-revenue.ts';
import {
  EVE_FUND_PAPER_RESERVE_YEN,
  eveFundBaseline,
  eveFundCalibration,
  eveFundExpectation,
  eveFundForecastWindow,
  eveFundJudge,
  eveFundMonths,
  eveFundQuantiles,
  eveFundScore,
  eveFundValuation,
} from '../lib/eve-fund.ts';

// 指示書 4.11 の模擬の記録。どれも作り話の数で、実際の入金ではない。
const DAY = 86_400_000;
const at = (iso) => Date.parse(iso);
const hex = (seed) => seed.repeat(64).slice(0, 64);
let counter = 0;
const receipt = (stage, amountYen, observedAt, ref = String(++counter).padStart(4, '0')) => ({
  stage, source: { approved: 'asp-approval', paid: 'bank-deposit', cost: 'final-work-cost' }[stage], amountYen,
  reference: hex(ref.replace(/[^a-f0-9]/g, 'a') + 'f'), evidenceSha256: hex(ref.replace(/[^a-f0-9]/g, 'b') + 'e'), observedAt,
});
/** 収益の仕事 1 件（work_jobs の 1 行）。relation: 作者との関係（self は作者の分なし、other は 20%）。 */
function row({ owner = 'owner-a', id = crypto.randomUUID(), agentId = 'affiliate:ai-tools:blog', version = 1, createdAt, receipts = [], issuer = 'signed-provider', relation = 'self' }) {
  return {
    owner,
    job: {
      id, title: '収益記録', templateId: 'noah-revenue-operation', revision: 1, status: 'review', steps: [], events: [],
      plan: { schemaVersion: 1, objective: '収益記録', approvalGates: [] },
      createdAt: new Date(createdAt).toISOString(), updatedAt: new Date(createdAt).toISOString(),
      noahRevenue: { schema: 'noah-work-revenue/1', combinationId: agentId, version, author: { kind: 'person', id: 'author-x' }, authorRelation: relation,
        ...(issuer ? { issuer } : {}), receipts },
    },
  };
}
const works = (...rows) => eveRevenueWorks(rows);

void test('a Work counts once its deposit and final cost are both attested, in the JST month the second one arrived', () => {
  const [work] = works(row({ createdAt: at('2026-11-20T10:00:00Z'), relation: 'other', receipts: [
    receipt('paid', 50_000, at('2026-11-20T10:00:00Z')),
    receipt('cost', 12_500, at('2026-11-30T15:00:00Z')), // 2026-12-01 00:00 JST
  ] }));
  assert.equal(work.reconciled, true);
  const nov = eveJstMonthRange('2026-11'), dec = eveJstMonthRange('2026-12');
  assert.equal(eveRevenuePosition(work, nov.end), null, 'the cost arrived on the first instant of December (JST)');
  assert.deepEqual(eveRevenueBetween(work, nov.start, nov.end), { state: 'pending' });
  assert.deepEqual(eveRevenueBetween(work, dec.start, dec.end), { state: 'counted', paidYen: 50_000, costYen: 12_500, authorShareYen: 7_500, netYen: 30_000 });
  // Later installments contribute only their difference to their own month.
  work.operation.receipts.push(receipt('paid', 25_000, at('2027-01-02T12:00:00Z')));
  const jan = eveJstMonthRange('2027-01');
  assert.deepEqual(eveRevenueBetween(work, jan.start, jan.end), { state: 'counted', paidYen: 25_000, costYen: 0, authorShareYen: 5_000, netYen: 20_000 });
  assert.deepEqual(eveRevenueBetween(work, dec.start, dec.end).netYen, 30_000, 'an earlier month does not change');
});

void test('only reconciled receipts count: a missing issuer, a malformed receipt or a missing cost is pending, never zero', () => {
  const t = at('2026-10-05T00:00:00Z');
  const list = works(
    row({ owner: 'a', createdAt: t, receipts: [receipt('paid', 10_000, t), receipt('cost', 1_000, t)] }),
    row({ owner: 'b', createdAt: t, issuer: null, receipts: [receipt('paid', 99_999, t), receipt('cost', 0, t)] }),
    row({ owner: 'c', createdAt: t, receipts: [{ ...receipt('paid', 88_888, t), source: 'self-report' }, receipt('cost', 0, t)] }),
    row({ owner: 'd', createdAt: t, receipts: [receipt('paid', 7_000, t)] }),
    row({ owner: 'e', createdAt: t, receipts: [receipt('approved', 9_000, t)] }),
    row({ owner: 'f', createdAt: t }),
  );
  assert.deepEqual(list.map((w) => w.reconciled), [true, false, false, true, true, true]);
  const [agent] = eveAgentRevenue(list, { from: 0, to: t + DAY });
  assert.deepEqual(agent, {
    agentId: 'affiliate:ai-tools:blog', version: 1, countedWorks: 1, pendingWorks: 5, inFlightWorks: 1, unverifiedWorks: 2, owners: 1,
    paidYen: 10_000, costYen: 1_000, authorShareYen: 0, netYen: 9_000,
  });
  // A Work without a Noah revenue record is not a revenue Work at all.
  assert.equal(eveRevenueWork({ owner: 'x', job: { ...row({ createdAt: t }).job, noahRevenue: undefined } }), null);
});

void test('Agents are kept apart by ID and version, and owners are counted without returning who they are', () => {
  const t = at('2026-10-05T00:00:00Z');
  const list = works(
    row({ owner: 'a', createdAt: t, receipts: [receipt('paid', 3_000, t), receipt('cost', 1_000, t)] }),
    row({ owner: 'a', createdAt: t, receipts: [receipt('paid', 2_000, t), receipt('cost', 0, t)] }),
    row({ owner: 'b', createdAt: t, receipts: [receipt('paid', 4_000, t), receipt('cost', 0, t)] }),
    row({ owner: 'b', createdAt: t, agentId: 'affiliate:ai-tools:blog:rentracks', version: 2, receipts: [receipt('paid', 1_500, t), receipt('cost', 500, t)] }),
  );
  const revenue = eveAgentRevenue(list, { from: 0, to: t + DAY });
  assert.deepEqual(revenue.map((r) => [r.agentId, r.version, r.countedWorks, r.owners, r.netYen]), [
    ['affiliate:ai-tools:blog', 1, 3, 2, 8_000],
    ['affiliate:ai-tools:blog:rentracks', 2, 1, 1, 1_000],
  ]);
  assert.ok(!JSON.stringify(revenue).includes('"a"') && !JSON.stringify(evePersonMonths(list, { until: at('2026-11-01T00:00:00Z') })).includes('owner'));
});

void test('the expectation follows spec-110: confirmed person-months only, zero and losses included, pending shown apart', () => {
  // 確定した 3 人月が −500 円・0 円・3,500 円、もう 1 人月が入金待ち（docs/noah/spec-110-shelf.md の受入の例）。
  const t = at('2026-10-10T00:00:00Z');
  const list = works(
    row({ owner: 'a', createdAt: t, receipts: [receipt('paid', 1_000, t), receipt('cost', 1_500, t)] }),
    row({ owner: 'b', createdAt: t, receipts: [receipt('paid', 2_000, t), receipt('cost', 2_000, t)] }),
    row({ owner: 'c', createdAt: t, receipts: [receipt('paid', 4_000, t), receipt('cost', 500, t)] }),
    row({ owner: 'd', createdAt: t, receipts: [receipt('paid', 6_000, t)] }),
  );
  const months = evePersonMonths(list, { until: at('2026-11-01T00:00:00Z') });
  assert.equal(months.length, 4);
  assert.ok(months.every((m) => m.month === '2026-10' && m.agentId === 'affiliate:ai-tools:blog' && m.version === 1));
  assert.deepEqual(months.map((m) => m.state).sort(), ['confirmed', 'confirmed', 'confirmed', 'pending']);
  const expectation = eveFundExpectation(months);
  assert.deepEqual(
    [expectation.state, expectation.confirmedPersonMonths, expectation.pendingPersonMonths, expectation.meanYen, expectation.medianYen,
      expectation.zeroMonths, expectation.deficitMonths, expectation.minYen, expectation.maxYen, expectation.people],
    ['provisional', 3, 1, 1_000, 0, 1, 1, -500, 3_500, 3],
  );
  assert.deepEqual(months.map((m) => m.netYen).filter((n) => n !== null).sort((x, y) => x - y), [-500, 0, 3_500]);
  assert.deepEqual([expectation.first, expectation.continuing], [{ confirmedPersonMonths: 3, meanYen: 1_000 }, { confirmedPersonMonths: 0, meanYen: null }]);
  // A month still running is not a closed person-month.
  assert.equal(evePersonMonths(list, { until: at('2026-10-31T00:00:00Z') }).length, 0);
  // With nothing confirmed there is no number at all, not a zero.
  const none = eveFundExpectation([]);
  assert.deepEqual([none.state, none.meanYen, none.medianYen], ['unobserved', null, null]);
});

void test('one person with several Works in a month is one person-month; connecting more Works does not multiply the average', () => {
  const t = at('2026-10-10T00:00:00Z');
  const list = works(
    row({ owner: 'a', createdAt: t, receipts: [receipt('paid', 1_000, t), receipt('cost', 0, t)] }),
    row({ owner: 'a', createdAt: t, receipts: [receipt('paid', 2_000, t), receipt('cost', 0, t)] }),
    row({ owner: 'a', createdAt: t, receipts: [receipt('paid', 3_000, t), receipt('cost', 0, t)] }),
  );
  const months = evePersonMonths(list, { until: at('2026-11-01T00:00:00Z') });
  assert.deepEqual(months.map((m) => [m.month, m.state, m.netYen, m.person]), [['2026-10', 'confirmed', 6_000, 0]]);
  assert.equal(eveFundExpectation(months).meanYen, 6_000);
});

void test('month rows put the expectation made before each month next to what that month confirmed', () => {
  const list = works(
    row({ owner: 'a', createdAt: at('2026-09-05T00:00:00Z'), receipts: [receipt('paid', 1_000, at('2026-09-05T00:00:00Z')), receipt('cost', 0, at('2026-09-05T00:00:00Z'))] }),
    row({ owner: 'b', createdAt: at('2026-09-06T00:00:00Z'), receipts: [receipt('paid', 3_000, at('2026-09-06T00:00:00Z')), receipt('cost', 0, at('2026-09-06T00:00:00Z'))] }),
    row({ owner: 'a', createdAt: at('2026-10-05T00:00:00Z'), receipts: [receipt('paid', 5_000, at('2026-10-05T00:00:00Z')), receipt('cost', 1_000, at('2026-10-05T00:00:00Z'))] }),
    row({ owner: 'c', createdAt: at('2026-10-07T00:00:00Z'), receipts: [receipt('paid', 2_000, at('2026-10-07T00:00:00Z'))] }),
  );
  const personMonths = evePersonMonths(list, { until: at('2026-11-01T00:00:00Z') });
  // 初月と継続月を分ける（spec-110）: a と b の 9 月が初月、a の 10 月が継続月。c は初月が未確定。
  const split = eveFundExpectation(personMonths);
  assert.deepEqual([split.first, split.continuing], [{ confirmedPersonMonths: 2, meanYen: 2_000 }, { confirmedPersonMonths: 1, meanYen: 4_000 }]);
  const rows = eveFundMonths(personMonths);
  assert.deepEqual(rows, [
    { month: '2026-10', expectedYen: 2_000, expectedFrom: 2, actualYen: 4_000, confirmedPersonMonths: 1, pendingPersonMonths: 1, netYen: 4_000, differenceYen: 2_000 },
    { month: '2026-09', expectedYen: null, expectedFrom: 0, actualYen: 2_000, confirmedPersonMonths: 2, pendingPersonMonths: 0, netYen: 4_000, differenceYen: null },
  ]);
});

void test('the PAPER valuation uses verified revenue, the reserve and the confirmed record only', () => {
  const t = at('2026-10-10T00:00:00Z');
  const confirmed = eveAgentRevenue(works(row({ createdAt: t, receipts: [receipt('paid', 9_000, t), receipt('cost', 1_000, t)] })), { from: 0, to: t + DAY })[0];
  assert.deepEqual(eveFundValuation({ revenue: confirmed, reserveYen: EVE_FUND_PAPER_RESERVE_YEN }),
    { state: 'confirmed', bookYen: 8_000, confirmedNetYen: 8_000, reserveYen: 0, confirmedWorks: 1, inFlightWorks: 0 });
  assert.equal(eveFundValuation({ revenue: confirmed, reserveYen: 2_000 }).bookYen, 10_000, 'a recorded reserve adds to the book');
  const nothing = eveFundValuation({ revenue: null, reserveYen: 0 });
  assert.deepEqual([nothing.state, nothing.bookYen], ['unobserved', null], 'no verified revenue is not a zero price');
  const inFlight = eveAgentRevenue(works(
    row({ owner: 'a', createdAt: t, receipts: [receipt('paid', 9_000, t), receipt('cost', 1_000, t)] }),
    row({ owner: 'b', createdAt: t, receipts: [receipt('paid', 4_000, t)] }),
  ), { from: 0, to: t + DAY })[0];
  assert.deepEqual([eveFundValuation({ revenue: inFlight, reserveYen: 0 }).state, eveFundValuation({ revenue: inFlight, reserveYen: 0 }).bookYen], ['provisional', 8_000]);
  assert.throws(() => eveFundValuation({ revenue: confirmed, reserveYen: -1 }), /reserve/);
});

void test('a forecast window starts at the next JST midnight, lasts 30 days and is judged 7 days after its end', () => {
  const created = at('2026-12-04T14:59:59Z'); // 23:59:59 JST
  assert.equal(eveNextJstMidnight(created), at('2026-12-04T15:00:00Z'));
  assert.equal(eveNextJstMidnight(at('2026-12-04T15:00:00Z')), at('2026-12-05T15:00:00Z'), 'midnight itself waits for the next one');
  assert.deepEqual(eveFundForecastWindow(created), {
    startAt: at('2026-12-04T15:00:00Z'), endAt: at('2027-01-03T15:00:00Z'), judgeAt: at('2027-01-10T15:00:00Z'),
  });
  assert.deepEqual(eveFundQuantiles({ p10Yen: -100, p50Yen: 0, p90Yen: 5_000 }), { p10Yen: -100, p50Yen: 0, p90Yen: 5_000 });
  for (const bad of [{ p10Yen: 2, p50Yen: 1, p90Yen: 3 }, { p10Yen: 0, p50Yen: 0.5, p90Yen: 1 }, { p10Yen: 0, p50Yen: 0, p90Yen: 2_000_000_000 }, null, []]) {
    assert.equal(eveFundQuantiles(bad), null);
  }
});

void test('scores keep hit or miss, the error against the median and the pinball loss', () => {
  const q = { p10Yen: 1_000, p50Yen: 5_000, p90Yen: 9_000 };
  // 実績 6,000 円: 10% は 0.1×5,000、50% は 0.5×1,000、90% は 0.1×3,000 → (500 + 500 + 300) ÷ 3 = 433.3…
  assert.deepEqual(eveFundScore(q, 6_000), { actualYen: 6_000, hit: true, errorYen: 1_000, pinballYen: 433 });
  // 実績 0 円: 10% は 0.9×1,000、50% は 0.5×5,000、90% は 0.1×9,000 → (900 + 2,500 + 900) ÷ 3 = 1,433.3…
  assert.deepEqual(eveFundScore(q, 0), { actualYen: 0, hit: false, errorYen: -5_000, pinballYen: 1_433 });
  assert.deepEqual(eveFundCalibration([eveFundScore(q, 6_000), eveFundScore(q, 0)]), { resolved: 2, hits: 1, meanAbsErrorYen: 3_000, meanPinballYen: 933 });
  assert.deepEqual(eveFundCalibration([]), { resolved: 0, hits: 0, meanAbsErrorYen: null, meanPinballYen: null });
});

void test('judging waits for the settle days, holds on missing evidence or a missing receiver, then answers from the window only', () => {
  const window = eveFundForecastWindow(at('2026-10-31T12:00:00Z'));
  const question = { agentId: 'affiliate:ai-tools:blog', version: 1, ...window, p10Yen: 0, p50Yen: 5_000, p90Yen: 10_000 };
  const inside = window.startAt + 3 * DAY, after = window.endAt + DAY;
  const list = works(
    row({ owner: 'a', createdAt: inside, receipts: [receipt('paid', 7_000, inside), receipt('cost', 1_000, inside)] }),
    row({ owner: 'b', createdAt: inside, receipts: [receipt('paid', 3_000, inside)] }),
    row({ owner: 'c', createdAt: inside, receipts: [receipt('paid', 8_000, after), receipt('cost', 0, after)] }),
    row({ owner: 'd', createdAt: inside, agentId: 'another:agent', receipts: [receipt('paid', 50_000, inside), receipt('cost', 0, inside)] }),
  );
  assert.deepEqual(eveFundJudge(question, list, { now: inside, receiving: true }), { status: 'open' });
  assert.deepEqual(eveFundJudge(question, list, { now: window.endAt, receiving: true }), { status: 'waiting' });
  assert.deepEqual(eveFundJudge(question, list, { now: window.judgeAt, receiving: false }), { status: 'held', reason: 'receiving', inFlightWorks: 0 });
  assert.deepEqual(eveFundJudge(question, list, { now: window.judgeAt, receiving: true }), { status: 'held', reason: 'evidence', inFlightWorks: 1 });
  // The deposit that was waiting for its cost gets its cost (reported late, inside the window): now the answer is ready.
  list[1].operation.receipts.push(receipt('cost', 500, inside + DAY));
  const judged = eveFundJudge(question, list, { now: window.judgeAt, receiving: true });
  // 6,000 円（a）+ 2,500 円（b）。c は期日の後にそろったので、次の期間に数える。(850 + 1,750 + 150) ÷ 3 = 916.6…
  assert.deepEqual(judged, { status: 'ready', countedWorks: 2, pendingWorks: 1, unverifiedWorks: 0,
    score: { actualYen: 8_500, hit: true, errorYen: 3_500, pinballYen: 917 } });
});

void test('the baseline uses only the last 90 days of this Agent and refuses to invent a forecast without confirmed Works', () => {
  const now = at('2026-12-01T00:00:00Z');
  const back = (days) => now - days * DAY;
  const list = works(
    row({ owner: 'a', createdAt: back(80), receipts: [receipt('paid', 6_000, back(80)), receipt('cost', 0, back(80))] }),
    row({ owner: 'b', createdAt: back(40), receipts: [receipt('paid', 2_000, back(40)), receipt('cost', 0, back(40))] }),
    row({ owner: 'c', createdAt: back(10), receipts: [receipt('paid', 4_000, back(10)), receipt('cost', 1_000, back(10))] }),
    row({ owner: 'd', createdAt: back(200), receipts: [receipt('paid', 90_000, back(200)), receipt('cost', 0, back(200))] }),
  );
  assert.deepEqual(eveFundBaseline(list, now), { p10Yen: 2_000, p50Yen: 3_000, p90Yen: 6_000 });
  assert.equal(eveFundBaseline(list.slice(3), now), null, 'old revenue alone gives no recent rate');
  assert.equal(eveFundBaseline([], now), null);
  // 40 日前に使われ始めた Agent: その前に終わった 30 日は、観測していない期間なので 0 円として数えない。
  assert.deepEqual(eveFundBaseline(list.slice(1, 3), now), { p10Yen: 2_000, p50Yen: 3_000, p90Yen: 3_000 });
});
