import assert from 'node:assert/strict';
import test from 'node:test';
import {
  dayResult,
  decideDaySlot,
  localDay,
  readWindows,
  reviseDayGoal,
  showWindow,
  startDayGoal,
  updateAvailability,
} from '../lib/eve-day-goal.ts';

const DATE = '2027-01-05';
const NEXT_DATE = '2027-01-06';

function at(hour, minute, second = 0, millisecond = 0) {
  return new Date(2027, 0, 5, hour, minute, second, millisecond);
}

function rangesText(ranges) {
  return ranges.map(showWindow).join(' ');
}

function goalWith({ kind = 'focus', date = DATE, minutes, mine, peer, busy }) {
  let goal = startDayGoal({ kind, date, minutes });
  if (mine) goal = updateAvailability(goal, 'mine', rangesText(mine));
  if (peer) goal = updateAvailability(goal, 'peer', rangesText(peer));
  if (busy) goal = updateAvailability(goal, 'busy', rangesText(busy));
  return goal;
}

function sameWindow(a, b) {
  return a?.[0] === b?.[0] && a?.[1] === b?.[1];
}

function overlaps(a, b) {
  return a[0] < b[1] && b[0] < a[1];
}

function contains(outer, inner) {
  return outer[0] <= inner[0] && outer[1] >= inner[1];
}

/** Independent minute-by-minute oracle; it does not reuse dayResult's search loop. */
function enumerateOracle(goal, now) {
  const today = localDay(now);
  const earliest = today < goal.date
    ? 0
    : today > goal.date
      ? 1440
      : now.getHours() * 60 + now.getMinutes()
        + (now.getSeconds() || now.getMilliseconds() ? 1 : 0);

  if (earliest + goal.minutes > 1440) return { state: 'expired' };
  if (!goal.mine.length) return { state: 'missing', source: 'mine' };
  if (goal.kind === 'meeting' && !goal.peer.length) return { state: 'missing', source: 'peer' };

  for (let start = earliest; start + goal.minutes <= 1440; start += 1) {
    const slot = [start, start + goal.minutes];
    if (goal.busy.some((busy) => overlaps(busy, slot))) continue;
    const mine = goal.mine.find((available) => contains(available, slot));
    const peer = goal.kind === 'meeting'
      ? goal.peer.find((available) => contains(available, slot))
      : null;
    if (!mine || (goal.kind === 'meeting' && !peer)) continue;
    return {
      state: sameWindow(goal.picked, slot) ? 'picked' : 'candidate',
      slot,
      mine,
      peer: peer ?? null,
    };
  }
  return { state: 'conflict' };
}

void test('free and busy windows normalize, merge, and reject a partially invalid input', () => {
  assert.deepEqual(
    readWindows('09:00-10:00 10:00-10:30 10:20-11:00'),
    [[540, 660]],
  );
  assert.deepEqual(
    readWindows(' ９：００ー１０：００　10:30〜11:00 '),
    [[540, 600], [630, 660]],
  );
  assert.throws(
    () => readWindows('09:00-10:00 11:00-bad'),
    /同じ日の空き時間/u,
  );
});

void test('minute enumeration agrees with an independent overlap oracle across real day cases', () => {
  const cases = [
    {
      name: 'meeting intersection advances past two adjacent busy blocks',
      now: at(8, 0),
      goal: goalWith({
        kind: 'meeting',
        minutes: 30,
        mine: [[540, 720]],
        peer: [[600, 780]],
        busy: [[630, 645], [645, 660]],
      }),
    },
    {
      name: 'focus skips the first availability after a busy interval',
      now: at(8, 0),
      goal: goalWith({
        minutes: 30,
        mine: [[540, 600], [660, 720]],
        busy: [[555, 585]],
      }),
    },
    {
      name: 'seconds are conservatively rounded to the next minute',
      now: at(9, 0, 1),
      goal: goalWith({ minutes: 30, mine: [[540, 600]] }),
    },
    {
      name: 'a future date starts at midnight rather than now',
      now: at(23, 59),
      goal: goalWith({
        date: NEXT_DATE,
        minutes: 60,
        mine: [[60, 240]],
      }),
    },
    {
      name: 'no intersection is conflict rather than a false candidate',
      now: at(8, 0),
      goal: goalWith({
        kind: 'meeting',
        minutes: 30,
        mine: [[540, 600]],
        peer: [[660, 720]],
      }),
    },
    {
      name: 'not enough minutes before midnight is expired',
      now: at(23, 31),
      goal: goalWith({ minutes: 30, mine: [[1380, 1440]] }),
    },
  ];

  for (const { name, goal, now } of cases) {
    assert.deepEqual(dayResult(goal, now), enumerateOracle(goal, now), name);
  }
});

void test('missing facts and conflicts never become a picked or successful result', () => {
  const empty = startDayGoal({ kind: 'meeting', date: DATE, minutes: 30 });
  assert.deepEqual(dayResult(empty, at(8, 0)), { state: 'missing', source: 'mine' });

  const mineOnly = updateAvailability(empty, 'mine', '09:00-12:00');
  assert.deepEqual(dayResult(mineOnly, at(8, 0)), { state: 'missing', source: 'peer' });

  const fullyBlocked = goalWith({
    kind: 'meeting',
    minutes: 30,
    mine: [[540, 720]],
    peer: [[540, 720]],
    busy: [[540, 720]],
  });
  const result = dayResult(fullyBlocked, at(8, 0));
  assert.deepEqual(result, { state: 'conflict' });
  assert.equal('slot' in result, false);

  const expired = goalWith({ minutes: 30, mine: [[1380, 1440]] });
  assert.deepEqual(dayResult(expired, at(23, 31)), { state: 'expired' });
});

void test('owner acceptance is explicit, and a changed visible candidate invalidates the old choice', () => {
  const goal = goalWith({ minutes: 60, mine: [[540, 720]] });
  const shown = dayResult(goal, at(8, 0));
  assert.equal(shown.state, 'candidate');
  assert.equal(goal.picked, null);
  assert.ok('slot' in shown);

  assert.throws(
    () => decideDaySlot(goal, [600, 660], 'pick', at(8, 0)),
    /空き時間が変わりました/u,
  );

  const accepted = decideDaySlot(goal, shown.slot, 'pick', at(8, 0));
  assert.deepEqual(accepted.picked, shown.slot);
  assert.equal(dayResult(accepted, at(8, 0)).state, 'picked');

  const changed = updateAvailability(accepted, 'busy', '09:00-10:00');
  assert.equal(changed.picked, null);
  const replacement = dayResult(changed, at(8, 0));
  assert.equal(replacement.state, 'candidate');
  assert.notDeepEqual(replacement.slot, shown.slot);
  assert.throws(
    () => decideDaySlot(changed, shown.slot, 'pick', at(8, 0)),
    /空き時間が変わりました/u,
  );

  const excluded = decideDaySlot(goal, shown.slot, 'exclude', at(8, 0));
  assert.equal(excluded.picked, null);
  assert.deepEqual(dayResult(excluded, at(8, 0)).slot, [600, 660]);
});

void test('revision increments only for a changed request and does not leak facts to another date or kind', () => {
  let goal = goalWith({
    minutes: 60,
    mine: [[540, 720]],
    busy: [[600, 660]],
  });
  const sameRequest = reviseDayGoal(goal, { kind: 'focus', date: DATE, minutes: 60 });
  assert.strictEqual(sameRequest, goal);

  goal = reviseDayGoal(goal, { kind: 'focus', date: DATE, minutes: 90 });
  assert.equal(goal.version, 2);
  assert.deepEqual(goal.mine, [[540, 720]]);
  assert.deepEqual(goal.busy, [[600, 660]]);
  assert.equal(goal.picked, null);
  assert.equal(goal.history.length, 1);
  assert.equal(goal.history[0].minutes, 60);

  goal = reviseDayGoal(goal, { kind: 'meeting', date: DATE, minutes: 90 });
  assert.equal(goal.version, 3);
  assert.deepEqual(goal.mine, [[540, 720]]);
  assert.deepEqual(goal.peer, []);
  assert.deepEqual(goal.busy, []);

  goal = reviseDayGoal(goal, { kind: 'meeting', date: NEXT_DATE, minutes: 90 });
  assert.equal(goal.version, 4);
  assert.deepEqual(goal.mine, []);
  assert.deepEqual(goal.peer, []);
  assert.deepEqual(goal.busy, []);
  assert.equal(goal.history.length, 3);
  assert.equal(goal.history.at(-1).date, DATE);
});

void test('local calendar boundaries are explicit and do not treat the previous date as available', () => {
  const now = at(8, 0);
  assert.equal(localDay(now), DATE);
  assert.equal(localDay(now, 1), NEXT_DATE);
  const previous = goalWith({ date: '2027-01-04', minutes: 1, mine: [[0, 1440]] });
  assert.deepEqual(dayResult(previous, now), { state: 'expired' });
});
