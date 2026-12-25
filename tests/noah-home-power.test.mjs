import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { HOME_POWER_MAX_APPLIANCES, homePowerOpen, homePowerProtected, isDevicePowerRecord, measuredHomePeak, planHomePower } from '../lib/noah-home-power.ts';

const DAY = 1440, wrap = n => ((n % DAY) + DAY) % DAY;
const item = (id, watts, minutes, start, more = {}) => ({ id, name: id, kind: 'general', watts, minutes, start, window: { from: 0, to: 0 }, movable: true, ...more });
/** 5 台の見本。夕方に重なっている。 */
const sample = () => [
  item('washer', 500, 60, 1080, { window: { from: 420, to: 1320 } }),
  item('dishwasher', 1200, 90, 1110, { window: { from: 1080, to: 360 } }),
  item('rice', 700, 50, 1080, { window: { from: 960, to: 1170 } }),
  item('oven', 1300, 45, 1095, { movable: false }),
  item('fridge', 150, 1440, 0, { kind: 'fridge' }),
];
/** 実装と別に、1 分ずつ数え直す。 */
function load(appliances, starts) {
  return Array.from({ length: DAY }, (_, minute) => appliances.reduce((sum, one, n) => sum + (wrap(minute - starts[n]) < one.minutes ? one.watts : 0), 0));
}
function check(appliances, result) {
  const { plan } = result, starts = plan.starts.map(one => one.plan);
  const before = load(appliances, appliances.map(one => one.start)), after = load(appliances, starts);
  assert.equal(plan.currentPeakWatts, Math.max(...before));
  assert.equal(plan.planPeakWatts, Math.max(...after));
  assert.ok(plan.planPeakWatts <= plan.currentPeakWatts, 'the plan never raises the peak');
  assert.equal(result.status, plan.planPeakWatts < plan.currentPeakWatts ? 'planned' : 'no_reduction');
  assert.equal(plan.unchanged === null, result.status === 'planned');
  assert.equal(plan.currentWh, before.reduce((a, b) => a + b, 0) / 60);
  assert.equal(plan.planWh - plan.currentWh, 0);
  assert.equal(plan.slots.length, 96);
  plan.slots.forEach((slot, n) => {
    assert.equal(slot.currentWatts, Math.max(...before.slice(n * 15, n * 15 + 15)));
    assert.equal(slot.planWatts, Math.max(...after.slice(n * 15, n * 15 + 15)));
  });
  appliances.forEach((one, n) => {
    if (!one.movable || homePowerProtected(one)) assert.equal(starts[n], one.start, 'a fixed appliance never moves');
    const length = wrap(one.window.to - one.window.from) || DAY;
    if (length < DAY) assert.ok(wrap(starts[n] - one.window.from) + one.minutes <= length, 'the whole run stays in the window');
  });
  assert.deepEqual(plan.moves.map(move => move.id), appliances.filter((one, n) => starts[n] !== one.start).map(one => one.id));
}

void test('five sample appliances: the peak drops, windows hold, the daily total is unchanged and the answer repeats', () => {
  const input = { appliances: sample() }, copy = structuredClone(input), result = planHomePower(input);
  assert.equal(result.status, 'planned');
  check(input.appliances, result);
  assert.equal(result.plan.planPeakWatts, 1450, 'oven and fridge alone set the lowest possible peak');
  assert.deepEqual(input, copy);
  assert.deepEqual(planHomePower(structuredClone(input)), result);
});

void test('300 generated homes never break a rule', () => {
  let seed = 7;
  const random = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  const seen = {};
  for (let home = 0; home < 300; home += 1) {
    const appliances = Array.from({ length: 1 + random(8) }, (_, n) => item(`x${n}`, 1 + random(2000), 1 + random(300), random(DAY), {
      window: random(2) ? { from: 0, to: 0 } : { from: random(DAY), to: random(DAY) }, movable: random(4) > 0, kind: random(6) ? 'general' : 'climate',
    }));
    const result = planHomePower({ appliances });
    seen[result.status] = (seen[result.status] ?? 0) + 1;
    if (result.status === 'no_plan') assert.ok(result.problems.length > 0 && result.problems.every(one => one.applianceId));
    else check(appliances, result);
  }
  assert.ok(seen.planned > 20 && seen.no_reduction > 20 && seen.no_plan > 20, JSON.stringify(seen));
});

void test('medical, refrigerator, heating and cooling never move, even when marked movable or filed under the wrong kind', () => {
  for (const one of [{ kind: 'medical' }, { kind: 'fridge' }, { kind: 'climate' }, { name: '冷蔵庫' }, { name: 'ｴｱｺﾝ' }, { name: '酸素濃縮器' }, { name: 'CPAP' }, { name: 'Space heater' }, { name: '냉장고' }, { name: '空调' }, { name: 'Calefacción' }, { name: 'ثلاجة' }]) {
    const appliances = [item('keep', 900, 60, 600, one), item('other', 800, 60, 600)], result = planHomePower({ appliances });
    assert.equal(result.status, 'planned');
    assert.deepEqual(result.plan.moves.map(move => move.id), ['other'], JSON.stringify(one));
  }
  assert.equal(homePowerProtected({ kind: 'general', name: '洗濯機' }), false);
});

void test('no reduction and no legal plan both come with a reason', () => {
  assert.equal(planHomePower({ appliances: [item('one', 1000, 60, 0)] }).plan.unchanged, 'single');
  assert.equal(planHomePower({ appliances: [item('one', 1000, 60, 0, { movable: false })] }).plan.unchanged, 'fixed');
  const crowded = planHomePower({ appliances: [item('a', 600, 1440, 0), item('b', 500, 1440, 0)] });
  assert.equal(crowded.plan.unchanged, 'not_found');
  assert.deepEqual(planHomePower({ appliances: [item('long', 100, 120, 60, { window: { from: 60, to: 90 } })] }), { status: 'no_plan', problems: [{ code: 'window_too_short', applianceId: 'long' }] });
  assert.deepEqual(planHomePower({ appliances: [item('fixed', 100, 60, 0, { movable: false, window: { from: 600, to: 720 } })] }).problems[0].code, 'fixed_outside_window');
  assert.deepEqual(planHomePower({ appliances: [item('move', 500, 60, 0, { window: { from: 600, to: 660 } }), item('stay', 900, 60, 600, { movable: false })] }),
    { status: 'no_plan', problems: [{ code: 'window_raises_peak', applianceId: 'move' }] });
  const moved = planHomePower({ appliances: [item('move', 500, 60, 0, { window: { from: 603, to: 663 } })] });
  assert.deepEqual(moved.plan.moves, [{ id: 'move', name: 'move', from: 0, to: 603, reason: 'window' }]);
});

void test('bad input is refused with a reason instead of a guessed value', () => {
  const code = (more, rest = {}) => planHomePower({ appliances: [{ ...item('a', 100, 60, 0), ...more }], ...rest }).problems?.[0].code;
  assert.deepEqual(planHomePower({ appliances: [] }), { status: 'invalid', problems: [{ code: 'empty' }] });
  assert.equal(code({ watts: null }), 'watts_unknown');
  for (const watts of [-1, 0, 1.5, NaN, Infinity, '100']) assert.equal(code({ watts }), 'bad_watts');
  for (const minutes of [0, -5, 1441, NaN, 1.5]) assert.equal(code({ minutes }), 'bad_minutes');
  for (const start of [-1, 1440, NaN]) assert.equal(code({ start }), 'bad_start');
  assert.equal(code({ window: { from: NaN, to: 0 } }), 'bad_window');
  assert.equal(code({ name: ' ' }), 'bad_name');
  assert.equal(code({ kind: 'toy' }), 'bad_kind');
  assert.equal(code({}, { limitWatts: -1 }), 'bad_limit');
  assert.equal(code({}, { yenPerKwh: [30] }), 'bad_price');
  assert.equal(planHomePower({ appliances: [item('a', 1, 1, 0), item('a', 1, 1, 0)] }).problems[0].code, 'bad_id');
  const many = Array.from({ length: HOME_POWER_MAX_APPLIANCES + 1 }, (_, n) => item(`n${n}`, 100 + n, 300, 600));
  assert.equal(planHomePower({ appliances: many }).problems[0].code, 'too_many');
  const full = many.slice(1), started = performance.now();
  check(full, planHomePower({ appliances: full }));
  assert.ok(performance.now() - started < 10_000, 'the largest list finishes');
});

void test('contract limit and hourly prices appear only when the owner entered them', () => {
  const bare = planHomePower({ appliances: sample() }).plan;
  assert.equal(bare.limit, null);
  assert.equal(bare.yen, null);
  const { plan } = planHomePower({ appliances: [item('a', 1000, 60, 600), item('b', 1000, 60, 600)], limitWatts: 1500, yenPerKwh: Array(24).fill(30) });
  assert.deepEqual(plan.limit, { watts: 1500, currentOver: true, planOver: false });
  assert.deepEqual(plan.yen, { current: 60, plan: 60 });
});

void test('one record shape; the measured peak needs every appliance measured on that day', () => {
  const day = Date.UTC(2026, 11, 25), record = (deviceId, watts, from, to, more = {}) => ({ deviceId, watts, startedAt: new Date(day + from * 60_000).toISOString(), endedAt: new Date(day + to * 60_000).toISOString(), basis: 'measured', ...more });
  const list = [{ id: 'a' }, { id: 'b' }];
  assert.equal(measuredHomePeak(list, [record('a', 500, 0, 60)], day), null);
  assert.equal(measuredHomePeak(list, [record('a', 500, 0, 60), record('b', 400, 30, 90, { basis: 'estimated' })], day), null);
  assert.equal(measuredHomePeak(list, [record('a', 500, 0, 60), record('b', 400, 1470, 1500)], day), null);
  assert.equal(measuredHomePeak(list, [record('a', 500, 0, 60), record('b', 400, 30, 90)], day), 900);
  assert.equal(measuredHomePeak(list, [record('a', 500, 0, 60), record('b', 400, 60, 90)], day), 500);
  assert.equal(isDevicePowerRecord(record('a', 500, 60, 60)), false);
  assert.equal(isDevicePowerRecord({ ...record('a', 500, 0, 60), basis: 'guess' }), false);
});

void test('closed by default; no network, clock, randomness, storage or appliance control in the planner', () => {
  for (const flag of [undefined, '', 'off', 'ON', 'true', '1']) assert.equal(homePowerOpen(flag), false);
  assert.equal(homePowerOpen('on'), true);
  const code = readFileSync(new URL('../lib/noah-home-power.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gmu, '');
  assert.doesNotMatch(code, /\bfetch\b|XMLHttpRequest|sendBeacon|WebSocket|localStorage|Date\.now|new Date|Math\.random|\bimport\b/u);
});
