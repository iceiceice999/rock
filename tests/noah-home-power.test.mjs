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
  if (result.status === 'no_reduction') assert.ok(plan.moves.every(move => move.reason !== 'peak'), 'no move claims to lower a peak that stays');
  else assert.ok(plan.moves.every(move => move.reason !== 'keep'));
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

/** 15 分刻みの総当たり。実装と別に、96 個の枠で、全部を cap 以下に収める並びがあるかを見る。 */
function possible(appliances, cap) {
  const slots = Array(96).fill(0);
  const place = n => {
    if (n === appliances.length) return true;
    const one = appliances[n], length = wrap(one.window.to - one.window.from) || DAY, size = one.minutes / 15;
    for (let start = 0; start < 96; start += 1) {
      if (length < DAY && wrap(start * 15 - one.window.from) + one.minutes > length) continue;
      let clear = true;
      for (let k = 0; clear && k < size; k += 1) clear = slots[(start + k) % 96] + one.watts <= cap;
      if (!clear) continue;
      for (let k = 0; k < size; k += 1) slots[(start + k) % 96] += one.watts;
      const done = place(n + 1);
      for (let k = 0; k < size; k += 1) slots[(start + k) % 96] -= one.watts;
      if (done) return true;
    }
    return false;
  };
  return place(0);
}

void test('two lists that need two appliances to move together are solved', () => {
  const kept = [item('a', 1300, 300, 840, { window: { from: 480, to: 1140 } }), item('b', 400, 240, 1200, { window: { from: 480, to: 780 } }), item('c', 1100, 120, 240, { window: { from: 480, to: 900 } })];
  const first = planHomePower({ appliances: kept });
  check(kept, first);
  assert.equal(first.status, 'no_reduction');
  assert.equal(first.plan.planPeakWatts, 1300);
  const evening = [[600, 180, 1020], [1200, 120, 1260], [1300, 120, 1140], [600, 180, 1200]].map(([watts, minutes, start], n) => item(`e${n}`, watts, minutes, start, { window: { from: 1020, to: 1440 } }));
  const second = planHomePower({ appliances: evening });
  check(evening, second);
  assert.deepEqual([second.plan.currentPeakWatts, second.plan.planPeakWatts], [1900, 1300]);
});

void test('400 small homes agree with an exhaustive 15-minute search: no missed plan and no missed lower peak', () => {
  let seed = 20261225;
  const random = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  const seen = {};
  let missed = 0, higher = 0;
  for (let home = 0; home < 400; home += 1) {
    const appliances = Array.from({ length: 3 + random(2) }, (_, n) => {
      const minutes = 15 * (2 + random(20)), from = 15 * random(96), length = minutes + 15 * random(20);
      return item(`h${n}`, 100 * (1 + random(15)), minutes, 15 * random(96), { window: random(6) ? { from, to: (from + length) % DAY } : { from: 0, to: 0 } });
    });
    const result = planHomePower({ appliances });
    seen[result.status] = (seen[result.status] ?? 0) + 1;
    if (result.status === 'no_plan') {
      const now = Math.max(...load(appliances, appliances.map(one => one.start)));
      if (possible(appliances, now)) missed += 1;
    } else {
      check(appliances, result);
      if (possible(appliances, result.plan.planPeakWatts - 1)) higher += 1;
    }
  }
  assert.deepEqual({ missed, higher }, { missed: 0, higher: 0 });
  assert.ok(seen.planned > 20 && seen.no_reduction > 20 && seen.no_plan > 20, JSON.stringify(seen));
});

void test('when the peak stays, a move made to avoid an overlap says so', () => {
  const appliances = [item('x0', 600, 240, 600, { window: { from: 540, to: 960 } }), item('x1', 1300, 60, 1320, { window: { from: 660, to: 720 } })];
  const result = planHomePower({ appliances });
  check(appliances, result);
  assert.equal(result.status, 'no_reduction');
  assert.deepEqual(result.plan.moves.map(({ id, reason }) => [id, reason]), [['x0', 'keep'], ['x1', 'window']]);
});

void test('medical, refrigerator, heating and cooling never move, even when marked movable or filed under the wrong kind', () => {
  for (const one of [{ kind: 'medical' }, { kind: 'fridge' }, { kind: 'climate' }, { name: '冷蔵庫' }, { name: 'ｴｱｺﾝ' }, { name: '酸素濃縮器' }, { name: 'CPAP' }, { name: 'Space heater' }, { name: '냉장고' }, { name: '空调' }, { name: 'Calefacción' }, { name: 'ثلاجة' }]) {
    const appliances = [item('keep', 900, 60, 600, one), item('other', 800, 60, 600)], result = planHomePower({ appliances });
    assert.equal(result.status, 'planned');
    assert.deepEqual(result.plan.moves.map(move => move.id), ['other'], JSON.stringify(one));
  }
  for (const name of ['クーラー', '電気カーペット', 'ホットカーペット', '除湿機', '加湿器', '保冷庫', 'ペースメーカー', '電動ベッド', '車いすの充電', '車椅子', 'インスリン', 'A/C', 'Wine cooler', 'Oil radiator', 'Heat pump', 'Deep freeze', 'Insulin', 'Wheelchair', 'Pacemaker',
    'Refrigerador', 'Ventilador', 'Radiador', '선풍기', '온풍기', '전기장판', '风扇', 'مروحة', 'سخان']) {
    const { plan } = planHomePower({ appliances: [item('keep', 900, 60, 600, { name }), item('other', 800, 60, 600)] });
    assert.deepEqual(plan.moves.map(move => move.id), ['other'], name);
    assert.equal(plan.starts[0].protected, true, name);
  }
  for (const name of ['洗濯機', '食洗機', '炊飯器', 'Washer', 'Dishwasher']) assert.equal(homePowerProtected({ kind: 'general', name }), false, name);
});

void test('no plan stops or shifts a protected appliance: its whole run stays in the plan and still counts in the peak', () => {
  for (const kind of ['medical', 'fridge', 'climate']) {
    const alone = [item('keep', 900, 180, 600, { kind })], only = planHomePower({ appliances: alone });
    check(alone, only);
    assert.deepEqual([only.status, only.plan.unchanged, only.plan.moves], ['no_reduction', 'fixed', []], kind);
    // 契約の上限を超えていても、止めて下げる案にしない。
    const over = planHomePower({ appliances: alone, limitWatts: 500 }).plan;
    assert.deepEqual([over.planPeakWatts, over.planWh, over.limit.planOver, over.moves], [900, 2700, true, []], kind);
    const appliances = [...alone, item('other', 800, 60, 600)], { plan } = planHomePower({ appliances });
    assert.deepEqual(plan.starts[0], { id: 'keep', current: 600, plan: 600, protected: true }, kind);
    assert.ok(plan.slots.filter(slot => slot.start >= 600 && slot.start < 780).every(slot => slot.planWatts >= 900), kind);
    assert.equal(plan.planWh, plan.currentWh, kind);
  }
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
  assert.equal(code({}, { yenPerKwh: Array(24) }), 'bad_price');
  assert.equal(code({ kind: '' }), 'bad_kind');
  for (const input of [null, undefined, {}, { appliances: null }, { appliances: 'a' }, { appliances: { length: 1 } }]) assert.deepEqual(planHomePower(input), { status: 'invalid', problems: [{ code: 'empty' }] });
  assert.equal(planHomePower({ appliances: [item('a', 1, 1, 0), item('a', 1, 1, 0)] }).problems[0].code, 'bad_id');
  const many = Array.from({ length: HOME_POWER_MAX_APPLIANCES + 1 }, (_, n) => item(`n${n}`, 100 + n, 300, 600));
  assert.equal(planHomePower({ appliances: many }).problems[0].code, 'too_many');
  const full = many.slice(1), started = performance.now();
  check(full, planHomePower({ appliances: full }));
  assert.ok(performance.now() - started < 10_000, 'the largest list finishes');
  // 機械の混み具合で揺れるので、3 回のうち一番速い時間を見る。
  const long = full.map((one, n) => ({ ...one, watts: 1000 + n * 37, minutes: 700 + n }));
  const times = [1, 2, 3].map(() => { const from = performance.now(); planHomePower({ appliances: long }); return performance.now() - from; });
  assert.ok(Math.min(...times) < 5000, `50 appliances finish quickly (about 0.3 s locally; wide margin for a slow CI): ${times.join(', ')}`);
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
