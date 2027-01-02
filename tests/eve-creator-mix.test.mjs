import assert from 'node:assert/strict';
import test from 'node:test';

import { businessMix, costs, perAccepted, renewalBps, streams } from '../lib/eve-creator-mix.ts';

const pool = (overrides = {}) => ({
  ec: 60,
  affiliate: 30,
  esim: 10,
  refunds: 4,
  production: 40,
  lines: 12,
  compute: 0,
  common: 3,
  reserve: 1,
  people: 3,
  target: 30,
  ...overrides,
});

void test('businessMix allocates direct costs, retains unassigned costs, and reconciles the pool', () => {
  const result = businessMix(pool(), {
    refunds: { affiliate: 4 },
    production: { ec: 30 },
    lines: { esim: 12 },
    compute: {},
  });

  assert.deepEqual(streams, ['ec', 'affiliate', 'esim']);
  assert.deepEqual(costs, ['refunds', 'production', 'lines', 'compute']);
  assert.deepEqual(result.rows, [
    { key: 'ec', amount: 60, shareBps: 6000, assigned: 30, remaining: 30, marginBps: 5000 },
    { key: 'affiliate', amount: 30, shareBps: 3000, assigned: 4, remaining: 26, marginBps: 8667 },
    { key: 'esim', amount: 10, shareBps: 1000, assigned: 12, remaining: -2, marginBps: -2000 },
  ]);
  assert.deepEqual(result.byCost, { refunds: 0, production: 10, lines: 0, compute: 0 });
  assert.equal(result.unassigned, 10);
  assert.equal(result.rows.reduce((sum, row) => sum + row.remaining, 0) - result.unassigned - pool().common - pool().reserve, 40);
});

void test('businessMix uses largest remainder shares with stable input-order ties', () => {
  const result = businessMix(pool({ ec: 1, affiliate: 1, esim: 1, refunds: 0, production: 0, lines: 0 }), {});
  assert.deepEqual(result.rows.map(row => row.shareBps), [3334, 3333, 3333]);
  assert.equal(result.rows.reduce((sum, row) => sum + row.shareBps, 0), 10_000);
});

void test('zero total income makes shares null while zero-income margins remain null', () => {
  const result = businessMix(pool({ ec: 0, affiliate: 0, esim: 0 }), {});
  assert.deepEqual(result.rows.map(row => ({ shareBps: row.shareBps, marginBps: row.marginBps, remaining: row.remaining })), [
    { shareBps: null, marginBps: null, remaining: 0 },
    { shareBps: null, marginBps: null, remaining: 0 },
    { shareBps: null, marginBps: null, remaining: 0 },
  ]);
});

void test('businessMix rejects malformed, fractional, negative, over-range, and overallocated input', () => {
  const badPools = [
    { ec: -1 },
    { ec: 1.5 },
    { ec: 1_000_000_000 },
    { ec: '1' },
    { unknown: 1 },
  ];
  for (const patch of badPools) assert.throws(() => businessMix(pool(patch), {}), RangeError);
  assert.throws(() => businessMix(pool(), { refunds: { ec: -1 } }), RangeError);
  assert.throws(() => businessMix(pool(), { refunds: { ec: 1.5 } }), RangeError);
  assert.throws(() => businessMix(pool(), { refunds: { ec: 1_000_000_000 } }), RangeError);
  assert.throws(() => businessMix(pool(), { refunds: { ec: 5 }, production: { ec: 40 } }), RangeError);
  assert.throws(() => businessMix(pool(), { refunds: { other: 1 } }), RangeError);
  assert.throws(() => businessMix(pool(), { other: { ec: 1 } }), RangeError);
  assert.throws(() => businessMix(pool(), { refunds: null }), RangeError);
});

void test('renewalBps validates the cohort and returns a rounded basis-point rate', () => {
  assert.equal(renewalBps(0, 0), null);
  assert.equal(renewalBps(10, 0), 0);
  assert.equal(renewalBps(10, 10), 10_000);
  assert.equal(renewalBps(3, 1), 3333);
  assert.throws(() => renewalBps(0, 1), RangeError);
  assert.throws(() => renewalBps(2, 3), RangeError);
  for (const [due, paid] of [[-1, 0], [1.5, 1], [1_000_000_000, 0], [1, -1], [1, 1.5], [1, 1_000_000_000]])
    assert.throws(() => renewalBps(due, paid), RangeError);
});

void test('perAccepted keeps total cost/time when nothing was accepted and does not round averages', () => {
  assert.equal(perAccepted(0, 10, 20), null);
  assert.deepEqual(perAccepted(3, 10, 5), { yen: 10 / 3, minutes: 5 / 3 });
  assert.deepEqual(perAccepted(1, 999_999_999, 999_999_999), { yen: 999_999_999, minutes: 999_999_999 });
  for (const values of [[-1, 0, 0], [0, -1, 0], [0, 0, -1], [1.5, 0, 0], [1, 1.5, 0], [1, 0, 1.5], [1_000_000_000, 0, 0]])
    assert.throws(() => perAccepted(...values), RangeError);
});
