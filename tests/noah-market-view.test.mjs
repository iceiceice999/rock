// 予測市場の詳細の式（lib/noah-market-view.ts。task 276。設計: docs/noah/spec-276-detail-as-prediction-market.md の 5.2・5.3・7.1）。
import assert from 'node:assert/strict';
import test from 'node:test';
import { MARKET_MAX_UNITS, marketAxisTicks, marketChange24h, marketChips, marketDefaultMonth, marketLinePath, marketMaxUnits, marketPointsText,
  marketSliceHistory, marketTicketAmounts, marketTicketState, marketUnitPrice } from '../lib/noah-market-view.ts';
import { pointMarketProbability, pointMarketQuote } from '../lib/noah-point-market.ts';

const HOUR = 3_600_000, DAY = 24 * HOUR, NOW = Date.UTC(2026, 11, 13);
const market = (extra = {}) => ({ month: '2027-01', closesAt: NOW + 10 * DAY, resolvesAt: NOW + 40 * DAY, outcome: null, open: true,
  yes: 0, no: 0, revision: 0, heldYes: 0, heldNo: 0, threshold: 20, orders: 0, history: [{ t: NOW - 5 * DAY, p: 0.5 }, { t: NOW, p: 0.5 }], ...extra });
const view = (extra = {}) => ({ ownerScope: 'scope-a', canTrade: true, availableMilli: 1_000_000, markets: [market()], ...extra });

void test('the price text keeps up to three decimals and drops trailing zeros', () => {
  assert.equal(marketPointsText(767), '0.767 pt');
  assert.equal(marketPointsText(1000), '1 pt');
  assert.equal(marketPointsText(500), '0.5 pt');
  assert.equal(marketPointsText(7670), '7.67 pt');
  assert.equal(marketPointsText(0), '0 pt');
  assert.equal(marketUnitPrice({ yes: 0, no: 0 }, 'yes'), pointMarketQuote(0, 0, 'yes', 1));
  assert.equal(marketUnitPrice({ yes: 10, no: 0 }, 'yes', 'sell'), -pointMarketQuote(10, 0, 'yes', -1));
});

void test('the 24-hour change goes up, goes down, and is hidden without orders or without a change', () => {
  const up = market({ yes: 30, no: 0, orders: 2, history: [{ t: NOW - 3 * DAY, p: 0.5 }, { t: NOW - 2 * HOUR, p: pointMarketProbability(30, 0) }, { t: NOW, p: pointMarketProbability(30, 0) }] });
  assert.deepEqual(marketChange24h(up, NOW), { direction: 'up', points: Math.round(pointMarketProbability(30, 0) * 100) - 50 });
  const down = market({ yes: 0, no: 30, orders: 1, history: [{ t: NOW - 3 * DAY, p: 0.5 }, { t: NOW - HOUR, p: pointMarketProbability(0, 30) }] });
  assert.equal(marketChange24h(down, NOW).direction, 'down');
  assert.equal(marketChange24h(market(), NOW), null);
  const old = market({ yes: 30, orders: 1, history: [{ t: NOW - 3 * DAY, p: 0.5 }, { t: NOW - 2 * DAY, p: pointMarketProbability(30, 0) }] });
  assert.equal(marketChange24h(old, NOW), null);
});

void test('a range cuts the history and starts the line at the cut with the price of that time', () => {
  const history = [{ t: NOW - 10 * DAY, p: 0.5 }, { t: NOW - 3 * DAY, p: 0.6 }, { t: NOW - 2 * HOUR, p: 0.7 }, { t: NOW, p: 0.7 }];
  assert.deepEqual(marketSliceHistory(history, 'all', NOW), history);
  assert.deepEqual(marketSliceHistory(history, '1d', NOW), [{ t: NOW - DAY, p: 0.6 }, { t: NOW - 2 * HOUR, p: 0.7 }, { t: NOW, p: 0.7 }]);
  assert.deepEqual(marketSliceHistory(history, '1w', NOW).map((point) => point.p), [0.5, 0.6, 0.7, 0.7]);
  assert.deepEqual(marketSliceHistory([{ t: NOW - 3 * DAY, p: 0.4 }, { t: NOW - 2 * DAY, p: 0.4 }], '1h', NOW), [{ t: NOW - HOUR, p: 0.4 }, { t: NOW, p: 0.4 }]);
});

void test('units give the payment and the payout for buying, and the expected return for selling', () => {
  const item = market({ yes: 10, no: 0 });
  assert.deepEqual(marketTicketAmounts(item, 'yes', 'buy', 10), { costMilli: pointMarketQuote(10, 0, 'yes', 10), payMilli: pointMarketQuote(10, 0, 'yes', 10), receiveMilli: 0, payoutMilli: 10_000 });
  assert.deepEqual(marketTicketAmounts(item, 'yes', 'sell', 3), { costMilli: pointMarketQuote(10, 0, 'yes', -3), payMilli: 0, receiveMilli: -pointMarketQuote(10, 0, 'yes', -3), payoutMilli: 0 });
  for (const units of [0, -1, 1.5, 101]) assert.equal(marketTicketAmounts(item, 'yes', 'buy', units), null, String(units));
});

void test('max units: buying stops at 100 or at the points available, selling stops at the units held', () => {
  const item = market({ heldYes: 7, heldNo: 140 });
  assert.equal(marketMaxUnits(item, 'yes', 'buy', 1_000_000), MARKET_MAX_UNITS);
  const tight = marketMaxUnits(item, 'yes', 'buy', 5_000);
  assert.ok(pointMarketQuote(0, 0, 'yes', tight) <= 5_000 && pointMarketQuote(0, 0, 'yes', tight + 1) > 5_000, String(tight));
  assert.equal(marketMaxUnits(item, 'yes', 'buy', 0), 0);
  assert.equal(marketMaxUnits(item, 'yes', 'sell', 0), 7);
  assert.equal(marketMaxUnits(item, 'no', 'sell', 0), 100);
});

void test('the trade button follows the table of states from the top', () => {
  const state = (input) => marketTicketState({ loading: false, view: view(), market: market(), side: 'yes', action: 'buy', units: 5, retry: false, ...input });
  assert.deepEqual(state({ loading: true, view: null }), { kind: 'loading', label: '読み込み中…', enabled: false });
  assert.equal(state({ view: view({ markets: [] }), market: null }).kind, 'empty');
  assert.equal(state({ view: view({ markets: [] }), market: null }).label, 'まだ市場がありません');
  assert.deepEqual(state({ retry: true }), { kind: 'retry', label: '同じ注文の結果を確認', enabled: true });
  assert.equal(state({ market: market({ open: false, outcome: 'yes' }) }).label, '結果: はい');
  assert.equal(state({ market: market({ open: false, outcome: 'void' }) }).label, '無効・精算済み');
  assert.equal(state({ market: market({ open: false }) }).label, '答え合わせを待っています');
  assert.deepEqual(state({ view: view({ ownerScope: null, canTrade: false }) }), { kind: 'signin', label: '取引', enabled: false });
  assert.deepEqual(state({ view: view({ canTrade: false }) }), { kind: 'related', label: '取引', enabled: false });
  for (const units of [0, 2.5, 101]) assert.deepEqual(state({ units }), { kind: 'units', label: '取引', enabled: false });
  assert.deepEqual(state({ view: view({ availableMilli: 100 }) }), { kind: 'points', label: 'ポイントが足りません', enabled: false });
  assert.deepEqual(state({ action: 'sell', units: 3 }), { kind: 'held', label: '持っている口数より多いです', enabled: false });
  assert.deepEqual(state({}), { kind: 'ready', label: '取引', enabled: true });
  // 上から順: 読み込み中は、ほかの何よりも先。サインインしていない時は、口数より先。
  assert.equal(state({ loading: true, view: null, retry: true }).kind, 'loading');
  assert.equal(state({ view: view({ ownerScope: null }), units: 0 }).kind, 'signin');
});

void test('months: unresolved months first and newest first, resolved months in the past list; the first choice is the nearest open month', () => {
  const items = [market({ month: '2026-11', outcome: 'no', open: false }), market({ month: '2027-01' }), market({ month: '2026-12', open: false })];
  const chips = marketChips(items);
  assert.deepEqual(chips.current.map((item) => item.month), ['2027-01', '2026-12']);
  assert.deepEqual(chips.past.map((item) => item.month), ['2026-11']);
  assert.equal(marketDefaultMonth(items), '2027-01');
  assert.equal(marketDefaultMonth([market({ month: '2026-11', outcome: 'no', open: false })]), '2026-11');
  assert.equal(marketDefaultMonth([]), null);
});

void test('the axis reaches one step above the highest value, and the line never overshoots between points', () => {
  assert.deepEqual(marketAxisTicks(0.5), [0, 0.2, 0.4, 0.6, 0.8]);
  assert.deepEqual(marketAxisTicks(0.85), [0, 0.2, 0.4, 0.6, 0.8, 1]);
  assert.deepEqual(marketAxisTicks(1), [0, 0.2, 0.4, 0.6, 0.8, 1]);
  const d = marketLinePath([{ x: 0, y: 10 }, { x: 10, y: 10 }, { x: 20, y: 50 }, { x: 30, y: 50 }]);
  const ys = [...d.matchAll(/-?\d+(?:\.\d+)?,(-?\d+(?:\.\d+)?)/gu)].map((m) => Number(m[1]));
  assert.ok(ys.every((y) => y >= 10 && y <= 50), d);
  assert.equal(marketLinePath([]), '');
});
