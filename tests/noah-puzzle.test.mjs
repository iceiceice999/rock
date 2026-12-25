import assert from 'node:assert/strict';
import test from 'node:test';
import {
  noahPuzzleDay, noahPuzzleDraw, noahPuzzleFor, noahPuzzlePeriod, NOAH_PUZZLE_FULL,
} from '../lib/noah-puzzle.ts';
import { readFileSync } from 'node:fs';
import { noahMoonPeriod } from '../lib/noah-moon-period.ts';

const order = ['a', 'b', 'c', 'd'];

void test('up to day 14 any of the 9 pieces can come, including a held one', () => {
  const seen = new Set();
  for (let i = 0; i < 9; i++) seen.add(noahPuzzleDraw({ pieces: 0b111111110, dayIndex: 14, rand: i / 9 }).piece);
  assert.equal(seen.size, 9);
  const dupe = noahPuzzleDraw({ pieces: 0b000000001, dayIndex: 14, rand: 0 });
  assert.deepEqual(dupe, { piece: 0, duplicate: true, pieces: 1, completed: false });
});

void test('from day 15 only missing pieces come', () => {
  for (const pieces of [0b000000001, 0b101010101, 0b111111110, 0b011111111]) {
    for (let i = 0; i < 50; i++) {
      const draw = noahPuzzleDraw({ pieces, dayIndex: 15 + (i % 10), rand: i / 50 });
      assert.equal(draw.duplicate, false);
      assert.equal(pieces & (1 << draw.piece), 0);
      assert.equal(draw.pieces, pieces | (1 << draw.piece));
    }
  }
});

void test('the 9th piece completes the puzzle', () => {
  const draw = noahPuzzleDraw({ pieces: NOAH_PUZZLE_FULL - (1 << 4), dayIndex: 20, rand: 0.3 });
  assert.deepEqual(draw, { piece: 4, duplicate: false, pieces: NOAH_PUZZLE_FULL, completed: true });
  assert.equal(noahPuzzleDraw({ pieces: NOAH_PUZZLE_FULL - (1 << 4), dayIndex: 3, rand: 4 / 9 }).completed, true);
});

void test('drawing every day completes the puzzle by day 22 even in the worst case', () => {
  for (const worst of [0, 0.5, 0.999999]) {
    let pieces = 0, completedOn = 0;
    for (let day = 1; day <= 22; day++) {
      const draw = noahPuzzleDraw({ pieces, dayIndex: day, rand: worst });
      pieces = draw.pieces;
      if (draw.completed) { completedOn = day; break; }
    }
    assert.ok(completedOn > 0 && completedOn <= 22, `rand ${worst}: ${completedOn}`);
  }
  // 一番悪い場合: 1 日目に 1 枚、14 日目まで全部かぶり、15〜22 日目に残りの 8 枚。
  let pieces = 0, day = 1;
  pieces = noahPuzzleDraw({ pieces, dayIndex: day++, rand: 0 }).pieces;
  for (; day <= 14; day++) assert.equal(noahPuzzleDraw({ pieces, dayIndex: day, rand: 0 }).duplicate, true);
  for (; day <= 22; day++) pieces = noahPuzzleDraw({ pieces, dayIndex: day, rand: 0 }).pieces;
  assert.equal(pieces, NOAH_PUZZLE_FULL);
});

void test('invalid input is refused', () => {
  assert.throws(() => noahPuzzleDraw({ pieces: 512, dayIndex: 1, rand: 0 }), RangeError);
  assert.throws(() => noahPuzzleDraw({ pieces: 0, dayIndex: 0, rand: 0 }), RangeError);
  assert.throws(() => noahPuzzleDraw({ pieces: 0, dayIndex: 1, rand: 1 }), RangeError);
});

void test('the period runs from one port day to the next, the character rotates, and the day counts from 1', () => {
  const first = noahPuzzlePeriod(Date.UTC(2026, 11, 20));
  assert.equal(first.dayIndex, Math.floor((Date.UTC(2026, 11, 20) - first.startsAt) / 86_400_000) + 1);
  assert.ok(first.index > 300 && first.index < 400, 'index counts lunations from 2000-01');
  assert.equal(noahPuzzlePeriod(first.startsAt).dayIndex, 1);
  assert.equal(noahPuzzlePeriod(first.startsAt).index, first.index);
  assert.equal(noahPuzzlePeriod(first.endsAt - 1).index, first.index);
  assert.ok([29, 30].includes(noahPuzzlePeriod(first.endsAt - 1).dayIndex));
  const next = noahPuzzlePeriod(first.endsAt);
  assert.equal(next.index, first.index + 1);
  assert.equal(next.startsAt, first.endsAt);
  assert.equal(next.dayIndex, 1);
  assert.notEqual(noahPuzzleFor(first.index, order), noahPuzzleFor(next.index, order));
  assert.equal(noahPuzzleFor(first.index + 4, order), noahPuzzleFor(first.index, order));
  assert.equal(noahPuzzleDay(Date.UTC(2026, 11, 13, 23, 59)), '2026-12-13');
});

void test('every period from 2026-12 to 2028-12 is 29 or 30 whole days, joined end to start, 22 days or more', () => {
  const DAY = 86_400_000;
  let at = Date.UTC(2026, 11, 1);
  const stop = Date.UTC(2028, 11, 31);
  let previous = null;
  let count = 0;
  while (at < stop) {
    const period = noahMoonPeriod(at);
    const days = (period.endsAt - period.startsAt) / DAY;
    assert.ok(days === 29 || days === 30, `period ${period.index} is ${days} days`);
    assert.ok(days >= 22);
    assert.equal(period.startsAt % DAY, 0);
    assert.equal(noahMoonPeriod(period.startsAt - 1).index, period.index - 1);
    assert.equal(noahMoonPeriod(period.startsAt - 1).endsAt, period.startsAt);
    assert.equal(noahMoonPeriod(period.startsAt).index, period.index);
    assert.equal(noahPuzzlePeriod(period.startsAt).dayIndex, 1);
    assert.equal(noahPuzzlePeriod(period.endsAt - 1).dayIndex, days);
    if (previous) {
      assert.equal(period.startsAt, previous.endsAt);
      assert.equal(period.index, previous.index + 1);
    }
    previous = period;
    count += 1;
    at = period.endsAt;
  }
  assert.ok(count >= 25 && count <= 27, `periods: ${count}`);
});

void test('the puzzle period does not follow the port day, because its end is shown on the screen', () => {
  // 期間の終わり（endsAt）は画面に出る。寄港日とそろえると、お金の動く日が前もって分かってしまう（R-noah-port-day-02）。
  assert.doesNotMatch(readFileSync(new URL('../lib/noah-puzzle.ts', import.meta.url), 'utf8'), /noah-port-day/u);
  assert.doesNotMatch(readFileSync(new URL('../lib/noah-moon-period.ts', import.meta.url), 'utf8'), /^import/mu);
});
