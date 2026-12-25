// 月の満ち欠けの 1 回りの計算（パズルの期間）。NASA の月の相の表（世界時）の満月と 3 分以内で合う事。
// 2026-12-25 に、寄港日の試験（tests/noah-port-day.test.mjs）から移した。寄港日は、満月で決めるのをやめた。
import assert from 'node:assert/strict';
import test from 'node:test';
import { noahFullMoonAfter } from '../lib/noah-moon-period.ts';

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
