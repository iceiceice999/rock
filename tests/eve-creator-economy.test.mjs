import test from 'node:test';
import assert from 'node:assert/strict';
import { allocatePool, compareShares } from '../lib/eve-creator-economy.ts';

void test('compareShares returns the proposal rows in order', () => {
  assert.deepEqual(
    compareShares({ income: 100_000, offer: 20_000, rateBps: 500, cap: null, cost: 0 }),
    [
      { key: 'ordinary-support', name: 'ordinary/support', creator: 100_000, gap: 0, fee: 0, net: 0 },
      { key: 'agency', name: 'agency', creator: 95_000, gap: 0, fee: 5_000, net: 5_000 },
      { key: 'fixed', name: 'fixed subcontract', creator: 20_000, gap: 80_000, fee: 0, net: 80_000 },
      { key: 'combined', name: 'combined comparison', creator: 19_000, gap: 80_000, fee: 1_000, net: 81_000 },
      { key: 'license', name: '100% licensed fee', creator: 100_000, gap: 0, fee: 0, net: 0 },
    ],
  );
});

void test('agency and combined fees honor the optional cap', () => {
  const rows = compareShares({ income: 100_000, offer: 20_000, rateBps: 5_000, cap: 3_000, cost: 250 });
  assert.deepEqual(rows.map(({ creator, gap, fee, net }) => ({ creator, gap, fee, net })), [
    { creator: 100_000, gap: 0, fee: 0, net: -250 },
    { creator: 97_000, gap: 0, fee: 3_000, net: 2_750 },
    { creator: 20_000, gap: 80_000, fee: 0, net: 79_750 },
    { creator: 17_000, gap: 80_000, fee: 3_000, net: 82_750 },
    { creator: 100_000, gap: 0, fee: 0, net: -250 },
  ]);
});

void test('fixed offers expose a negative gap and combined creator payout floors at zero', () => {
  const rows = compareShares({ income: 5_000, offer: 20_000, rateBps: 10_000, cap: null, cost: 6_000 });
  assert.deepEqual(rows.slice(2), [
    { key: 'fixed', name: 'fixed subcontract', creator: 20_000, gap: -15_000, fee: 0, net: -21_000 },
    { key: 'combined', name: 'combined comparison', creator: 0, gap: -15_000, fee: 20_000, net: -1_000 },
    { key: 'license', name: '100% licensed fee', creator: 5_000, gap: 0, fee: 0, net: -6_000 },
  ]);
});

void test('allocatePool separates company income, costs, and equal payout', () => {
  assert.deepEqual(
    allocatePool({
      ec: 100_000,
      affiliate: 20_000,
      esim: 10_000,
      refunds: 5_000,
      production: 15_000,
      lines: 10_000,
      compute: 5_000,
      common: 5_000,
      reserve: 10_000,
      people: 3,
      target: 30_000,
    }),
    { total: 130_000, net: 80_000, available: 80_000, perPerson: 26_666, distributed: 79_998, remainder: 2, shortfall: 10_000 },
  );
});

void test('allocatePool retains negative net but never allocates a negative amount', () => {
  assert.deepEqual(
    allocatePool({
      ec: 0,
      affiliate: 0,
      esim: 0,
      refunds: 1_000,
      production: 2_000,
      lines: 0,
      compute: 0,
      common: 0,
      reserve: 0,
      people: 2,
      target: 1_000,
    }),
    { total: 0, net: -3_000, available: 0, perPerson: 0, distributed: 0, remainder: 0, shortfall: 2_000 },
  );
});

void test('allocatePool leaves a remainder when no people can receive it', () => {
  assert.deepEqual(
    allocatePool({
      ec: 10_000,
      affiliate: 0,
      esim: 0,
      refunds: 0,
      production: 0,
      lines: 0,
      compute: 0,
      common: 0,
      reserve: 0,
      people: 0,
      target: 1_000,
    }),
    { total: 10_000, net: 10_000, available: 10_000, perPerson: 0, distributed: 0, remainder: 10_000, shortfall: 0 },
  );
});

void test('financial inputs must be safe non-negative integers', () => {
  assert.throws(
    () => compareShares({ income: 1.5, offer: 0, rateBps: 0, cap: null, cost: 0 }),
    RangeError,
  );
  assert.throws(
    () => allocatePool({ ec: -1, affiliate: 0, esim: 0, refunds: 0, production: 0, lines: 0, compute: 0, common: 0, reserve: 0, people: 1, target: 0 }),
    RangeError,
  );
});

void test('licensor receives gross even when high costs are borne by the company', () => {
  const input = {income: 321, offer: 124, rateBps: 333, cap: null, cost: 700};
  const rows = compareShares(input);
  assert.equal(rows.at(-1).creator, input.income);
  assert.equal(rows[1].fee, 10);
  for (const row of rows) assert.equal(row.creator + row.net + input.cost, input.income);
  assert.throws(() => compareShares({...input,rateBps:10001}), RangeError);
});
