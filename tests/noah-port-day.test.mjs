// 寄港日の計算（task 278 の 1.1）。NASA の月の相の表（世界時）の満月と 3 分以内で合う事。
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  noahFullMoonAfter,
  noahIsPortDay,
  noahPortDay,
  noahPortDayForMonth,
} from '../lib/noah-port-day.ts';

const NASA_FULL_MOONS = [
  '2026-12-24T01:28Z', '2027-01-22T12:17Z', '2027-02-20T23:23Z', '2027-03-22T10:44Z',
  '2027-04-20T22:27Z', '2027-05-20T10:59Z', '2027-06-19T00:44Z', '2027-07-18T15:45Z',
  '2027-08-17T07:29Z', '2027-09-15T23:04Z', '2027-10-15T13:47Z', '2027-11-14T03:26Z',
  '2027-12-13T16:09Z', '2028-12-02T01:40Z', '2028-12-31T16:48Z', '2029-12-20T22:46Z',
  '2030-12-09T22:40Z',
];
const HOUR = 3_600_000;

void test('17 個の満月が、NASA の表と 3 分以内で合う', () => {
  for (const text of NASA_FULL_MOONS) {
    const expected = Date.parse(text);
    const got = noahFullMoonAfter(expected - 5 * 24 * HOUR);
    assert.ok(Math.abs(got - expected) <= 3 * 60_000, `${text}: ずれ ${(got - expected) / 1000} 秒`);
  }
});

void test('寄港日の境目', () => {
  const day = noahPortDay(Date.parse('2026-12-20T00:00Z'));
  assert.equal(new Date(day.opensAt).toISOString(), '2026-12-24T00:00:00.000Z');
  assert.equal(new Date(day.closesAt).toISOString(), '2026-12-26T00:00:00.000Z');
  assert.equal(noahIsPortDay(day.opensAt - 1), false);
  assert.equal(noahIsPortDay(day.opensAt), true);
  assert.equal(noahIsPortDay(day.closesAt - 1), true);
  assert.equal(noahIsPortDay(day.closesAt), false);
  assert.deepEqual(noahPortDay(day.opensAt + HOUR), day);
});

void test('月を締めた後の最初の寄港日', () => {
  assert.equal(new Date(noahPortDayForMonth('2026-11').opensAt).toISOString().slice(0, 10), '2026-12-24');
  assert.equal(new Date(noahPortDayForMonth('2026-12').opensAt).toISOString().slice(0, 10), '2027-01-22');
  assert.throws(() => noahPortDayForMonth('2026-13'));
});
