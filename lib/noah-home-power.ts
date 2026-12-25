/**
 * 家の電気の使い方の計算（作業票 W-noah-power-3・5。docs/services/noah-home-power.md）。
 * 通信も保存もしない。時計も乱数も使わない。同じ入力なら、いつも同じ答えを返す。電気は売らない。家電は動かさない。
 */
export const HOME_POWER_ID = 'home-power';
export const HOME_POWER_STORAGE = 'noah.home-power.v1';
/** 数は候補（変えるのは本人）。 */
export const HOME_POWER_MAX_APPLIANCES = 50;
export const HOME_POWER_SLOT_MINUTES = 15;
export const HOME_POWER_MAX_WATTS = 100_000;
const DAY = 1440;
const SLOTS = DAY / HOME_POWER_SLOT_MINUTES;

export const homePowerOpen = (flag: unknown) => flag === 'on';

export const HOME_POWER_KINDS = ['general', 'medical', 'fridge', 'climate'] as const;
export type HomePowerKind = (typeof HOME_POWER_KINDS)[number];

export type HomeAppliance = {
  id: string;
  name: string;
  kind: HomePowerKind;
  /** 本人が機器の表示を見て入れた W。分からない時は null（計算を断る）。 */
  watts: number | null;
  /** 1 回の分数。 */
  minutes: number;
  /** 今、使い始める時刻（0 時からの分）。 */
  start: number;
  /** 使ってよい時間帯（0 時からの分）。from より to が小さい時は、夜をまたぐ。同じ数の時は、丸 1 日。 */
  window: { from: number; to: number };
  /** 使う時間を動かしてよいか。 */
  movable: boolean;
};

/**
 * 機器ごとの消費電力の記録。家と、居住区の計画の「地上の一室」（docs/structure/10-colony-roadmap.md）で、同じ形を使う。
 * 測った物は measured、計算や表示からの見込みは estimated。混ぜて 1 つの数にしない。
 */
export type DevicePowerRecord = {
  deviceId: string;
  watts: number;
  /** ISO 8601（UTC）。 */
  startedAt: string;
  endedAt: string;
  basis: 'measured' | 'estimated';
};

export type HomePowerInput = {
  appliances: readonly HomeAppliance[];
  /** 契約の上限 W。分からない時は null。 */
  limitWatts?: number | null;
  /** 0 時台から 23 時台までの 1 kWh の円。本人が検針票から入れた時だけ。 */
  yenPerKwh?: readonly number[] | null;
};

export type HomePowerProblem = {
  code: 'empty' | 'too_many' | 'bad_id' | 'bad_name' | 'bad_kind' | 'watts_unknown' | 'bad_watts' | 'bad_minutes' | 'bad_start'
    | 'bad_window' | 'bad_limit' | 'bad_price' | 'window_too_short' | 'fixed_outside_window' | 'window_raises_peak';
  applianceId?: string;
};
export type HomePowerMove = {
  id: string; name: string; from: number; to: number;
  /** peak: 一番高い所を下げるため。window: 今の時刻が、使ってよい時間帯の外にあるため。keep: 一番高い所は下がらず、時間帯に合わせて動かす家電と重ねないため。 */
  reason: 'peak' | 'window' | 'keep';
};
export type HomePowerPlan = {
  basis: 'estimated';
  /** 15 分ごと。W は、その 15 分の中で一番高い所。 */
  slots: { start: number; currentWatts: number; planWatts: number }[];
  starts: { id: string; current: number; plan: number; protected: boolean }[];
  currentPeakWatts: number;
  planPeakWatts: number;
  /** 1 日に使う合計。時間を動かすだけなので、2 つはいつも同じ。 */
  currentWh: number;
  planWh: number;
  moves: HomePowerMove[];
  /** 下がらなかった時の理由。fixed: 動かさない家電だけで今の高さになる。single: 家電 1 台だけで今の高さになる。not_found: この計算では見つからなかった。 */
  unchanged: 'fixed' | 'single' | 'not_found' | null;
  limit: { watts: number; currentOver: boolean; planOver: boolean } | null;
  yen: { current: number; plan: number } | null;
};
export type HomePowerResult = { status: 'planned' | 'no_reduction'; plan: HomePowerPlan }
  | { status: 'invalid' | 'no_plan'; problems: HomePowerProblem[] };

const wrap = (minute: number) => ((minute % DAY) + DAY) % DAY;
const whole = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const windowLength = ({ from, to }: HomeAppliance['window']) => wrap(to - from) || DAY;
const fits = (item: HomeAppliance, start: number) => {
  const length = windowLength(item.window);
  return length === DAY || wrap(start - item.window.from) + item.minutes <= length;
};

/** 名前からも、止めてはいけない機器を見分ける（種類の選びまちがいで動かす案を出さないため。広めに当てる）。 */
const PROTECTED_NAME = new RegExp([
  '冷蔵|冷凍|保冷|エアコン|クーラー|除湿|加湿|電気カーペット|ホットカーペット|暖房|冷房|空調|ヒーター|ストーブ|こたつ|床暖|冷風|温風|扇風機|電気毛布|医療|酸素|呼吸|吸入|吸引|透析|見守り|ペースメーカー|インスリン|電動ベッド|車いす|車椅子',
  'fridge|refrigerat|freezer|air ?-?con|heater|heating|cooling|\\bhvac\\b|\\bac\\b|\\bfan\\b|medical|oxygen|ventilator|\\bcpap\\b|dialysis|nebuli[sz]er',
  '\\ba/c\\b|cooler|radiator|heat ?pump|deep ?freeze|insulin|wheelchair|pacemaker',
  '冰箱|冰柜|空调|暖气|取暖|医疗|制氧|呼吸机|风扇|냉장|냉동|에어컨|난방|냉방|히터|의료|산소|호흡|선풍기|온풍기|전기장판',
  'nevera|frigor|refrigerador|ventilador|radiador|congelador|aire acondicionado|calefac|calefactor|estufa|médic|oxígeno|respirador|ثلاجة|مجمد|مكيف|تدفئة|مدفأة|طبي|أكسجين|تنفس|مروحة|سخان',
].join('|'), 'iu');
/** 医療の機器・冷蔵庫・暖房と冷房。止める案を出さない（安全のための線。R-noah-power-05）。使う時間をずらす案も、第 1 段では出さない（仮の決め。docs/services/noah-home-power.md）。 */
export const homePowerProtected = (item: Pick<HomeAppliance, 'kind' | 'name'>) => item.kind !== 'general' || PROTECTED_NAME.test(item.name.normalize('NFKC'));

function validate(input: HomePowerInput | null | undefined): HomePowerProblem[] {
  if (!input) return [{ code: 'empty' }];
  const { appliances, limitWatts, yenPerKwh } = input;
  if (!Array.isArray(appliances) || !appliances.length) return [{ code: 'empty' }];
  if (appliances.length > HOME_POWER_MAX_APPLIANCES) return [{ code: 'too_many' }];
  const problems: HomePowerProblem[] = [], ids = new Set<string>();
  for (const item of appliances as readonly HomeAppliance[]) {
    if (!item || typeof item.id !== 'string' || !/^[\w-]{1,64}$/u.test(item.id) || ids.has(item.id)) { problems.push({ code: 'bad_id' }); continue; }
    ids.add(item.id);
    const bad = (code: HomePowerProblem['code']) => problems.push({ code, applianceId: item.id });
    if (typeof item.name !== 'string' || !item.name.trim() || item.name.length > 80) bad('bad_name');
    if (!HOME_POWER_KINDS.includes(item.kind)) bad('bad_kind');
    if (item.watts === null || item.watts === undefined) bad('watts_unknown');
    else if (!whole(item.watts, 1, HOME_POWER_MAX_WATTS)) bad('bad_watts');
    if (!whole(item.minutes, 1, DAY)) bad('bad_minutes');
    if (!whole(item.start, 0, DAY - 1)) bad('bad_start');
    if (!item.window || !whole(item.window.from, 0, DAY) || !whole(item.window.to, 0, DAY)) bad('bad_window');
  }
  if (limitWatts !== null && limitWatts !== undefined && !whole(limitWatts, 1, HOME_POWER_MAX_WATTS)) problems.push({ code: 'bad_limit' });
  if (yenPerKwh !== null && yenPerKwh !== undefined
    && (!Array.isArray(yenPerKwh) || yenPerKwh.length !== 24 || !Array.from(yenPerKwh as number[]).every(yen => Number.isFinite(yen) && yen >= 0 && yen <= 10_000))) problems.push({ code: 'bad_price' });
  return problems;
}

type Load = { item: HomeAppliance; watts: number; free: boolean };
function add(profile: Float64Array, load: Load, start: number, sign: 1 | -1) {
  const { minutes } = load.item, watts = sign * load.watts;
  for (let n = 0, minute = start; n < minutes; n += 1) {
    profile[minute] += watts;
    minute = minute + 1 === DAY ? 0 : minute + 1;
  }
}
function peakOf(profile: Float64Array) {
  let peak = 0;
  for (const watts of profile) if (watts > peak) peak = watts;
  return peak;
}
function profileOf(loads: readonly Load[], starts: readonly number[]) {
  const profile = new Float64Array(DAY);
  loads.forEach((load, n) => add(profile, load, starts[n], 1));
  return profile;
}
const distance = (a: number, b: number) => Math.min(wrap(a - b), wrap(b - a));

/** 選べる始まりの時刻。15 分ごと・今の時刻・時間帯の両端。 */
function choices({ item, free }: Load) {
  if (!free) return [item.start];
  const all = new Set([item.start, item.window.from % DAY, wrap(item.window.to - item.minutes)]);
  for (let n = 0; n < SLOTS; n += 1) all.add(n * HOME_POWER_SLOT_MINUTES);
  return [...all].filter(start => fits(item, start)).sort((a, b) => distance(a, item.start) - distance(b, item.start) || a - b);
}

/** その家電を除いた使い方に足した時、一番高い所が低く、重なりが少なく、今の時刻に近い始まりを選ぶ。 */
function best(rest: Float64Array, load: Load, starts: readonly number[]) {
  let pick = starts[0], score = Infinity, crowd = Infinity;
  const { minutes } = load.item;
  for (const start of starts) {
    let peak = 0, overlap = 0;
    // もう負けた始まりは、最後まで見ない。
    for (let n = 0, minute = start; n < minutes && peak <= score; n += 1) {
      const watts = rest[minute];
      if (watts > peak) peak = watts;
      overlap += watts;
      minute = minute + 1 === DAY ? 0 : minute + 1;
    }
    if (peak < score || (peak === score && overlap < crowd)) { pick = start; score = peak; crowd = overlap; }
  }
  return pick;
}

/** 動かさない家電だけの上に置いた時、その家電と重なる高さの一番低い値。 */
const lowest = (rest: Float64Array, load: Load, starts: readonly number[]) => {
  const start = best(rest, load, starts);
  let peak = 0;
  for (let n = 0; n < load.item.minutes; n += 1) peak = Math.max(peak, rest[(start + n) % DAY]);
  return peak;
};

/** 1 台ずつ置き直すのを、変わらなくなるまでくり返す（回数に上限）。 */
function settle(loads: readonly Load[], starts: number[], options: readonly number[][], order: readonly number[]) {
  const profile = profileOf(loads, starts);
  for (let pass = 0; pass < 12; pass += 1) {
    let changed = false;
    for (const n of order) {
      add(profile, loads[n], starts[n], -1);
      const next = best(profile, loads[n], options[n]);
      if (next !== starts[n]) { starts[n] = next; changed = true; }
      add(profile, loads[n], next, 1);
    }
    if (!changed) break;
  }
  return starts;
}

/** 動かしても一番高い所が下がらない家電は、今の時刻に戻す（本人の手間を増やさない）。1 台戻すと別の 1 台も戻せる事があるので、変わらなくなるまで見る。 */
function restore(loads: readonly Load[], starts: number[], order: readonly number[]) {
  const profile = profileOf(loads, starts), peak = peakOf(profile);
  for (let changed = true; changed;) {
    changed = false;
    for (const n of order.toReversed()) {
      const { item } = loads[n];
      if (starts[n] === item.start || !fits(item, item.start)) continue;
      add(profile, loads[n], starts[n], -1);
      add(profile, loads[n], item.start, 1);
      if (peakOf(profile) <= peak) { starts[n] = item.start; changed = true; continue; }
      add(profile, loads[n], item.start, -1);
      add(profile, loads[n], starts[n], 1);
    }
  }
  return starts;
}

/** 1 回の計算で、組み合わせの探索に使ってよい手数（見た分の数）。時計を使わずに打ち切るので、答えはいつも同じ。 */
const SEARCH_STEPS = 30_000_000;

/**
 * 全部を cap 以下に収める並びを、行き止まりなら戻りながら探す。置ける時刻が一番少ない家電から置く。
 * 手数の中で調べ切れば、選べる時刻の中に無い事も分かる。手数が尽きた時も null。
 */
function under(cap: number, loads: readonly Load[], now: readonly number[], options: readonly number[][], order: readonly number[], budget: { steps: number }) {
  const starts = [...now], profile = profileOf(loads.filter(load => !load.free), now.filter((_, n) => !loads[n].free));
  if (peakOf(profile) > cap) return null;
  /** その分から続けて使える分数（夜をまたぐので 2 日分を後ろから数える）。 */
  const run = new Uint16Array(DAY * 2);
  const open = (n: number) => {
    const room = cap - loads[n].watts;
    let length = 0;
    for (const day of [DAY, 0]) for (let minute = DAY - 1; minute >= 0; minute -= 1) {
      length = profile[minute] > room ? 0 : length + 1;
      run[day + minute] = length;
    }
    budget.steps -= DAY * 2;
    return options[n].filter(start => run[start] >= loads[n].item.minutes);
  };
  const place = (left: readonly number[]): boolean => {
    if (!left.length) return true;
    let next = left[0], places: number[] | null = null;
    for (const n of left) {
      const found = open(n);
      if (!found.length || budget.steps <= 0) return false;
      if (!places || found.length < places.length) { next = n; places = found; }
    }
    const rest = left.filter(n => n !== next);
    for (const start of places!) {
      add(profile, loads[next], start, 1);
      starts[next] = start;
      if (place(rest)) return true;
      add(profile, loads[next], start, -1);
      if (budget.steps <= 0) return false;
    }
    return false;
  };
  return place(order) ? starts : null;
}

const wattHours = (profile: Float64Array) => profile.reduce((sum, watts) => sum + watts, 0) / 60;
const yenOf = (profile: Float64Array, prices: readonly number[]) => Math.round(profile.reduce((sum, watts, minute) => sum + watts * prices[Math.floor(minute / 60)], 0) / 60_000);

export function planHomePower(input: HomePowerInput): HomePowerResult {
  const invalid = validate(input);
  if (invalid.length) return { status: 'invalid', problems: invalid };
  const loads: Load[] = input.appliances.map(item => ({ item, watts: item.watts!, free: item.movable === true && !homePowerProtected(item) }));
  const impossible = loads.flatMap(({ item, free }): HomePowerProblem[] => {
    if (free) return item.minutes > windowLength(item.window) ? [{ code: 'window_too_short', applianceId: item.id }] : [];
    return fits(item, item.start) ? [] : [{ code: 'fixed_outside_window', applianceId: item.id }];
  });
  if (impossible.length) return { status: 'no_plan', problems: impossible };

  const now = loads.map(({ item }) => item.start), before = profileOf(loads, now), currentPeakWatts = peakOf(before);
  const options = loads.map(choices);
  const order = loads.map((_, n) => n).filter(n => loads[n].free)
    .sort((a, b) => loads[b].watts - loads[a].watts || loads[b].item.minutes - loads[a].item.minutes || (loads[a].item.id < loads[b].item.id ? -1 : 1));

  // 今の並びから少しずつ直す始め方と、順を変えて 1 台ずつ置き直す始め方で探し、低い方を選ぶ。同じ高さなら、動かす台数が少ない方。
  const legal = now.map((start, n) => (options[n].includes(start) ? start : options[n][0]));
  const still = profileOf(loads.filter(load => !load.free), now.filter((_, n) => !loads[n].free));
  const pack = (turn: readonly number[]) => {
    const starts = [...legal], profile = still.slice();
    for (const n of turn) { starts[n] = best(profile, loads[n], options[n]); add(profile, loads[n], starts[n], 1); }
    return settle(loads, starts, options, turn);
  };
  const by = (size: (load: Load) => number) => order.toSorted((a, b) => size(loads[b]) - size(loads[a]));
  const count = (starts: readonly number[]) => starts.filter((start, n) => start !== now[n]).length;
  const finish = (starts: number[]) => { const kept = restore(loads, starts, order); return { starts: kept, peak: peakOf(profileOf(loads, kept)) }; };
  let [chosen] = [legal, settle(loads, [...legal], options, order), pack(order), pack(by(({ item }) => item.minutes)),
    pack(by(({ item }) => item.minutes - windowLength(item.window))), pack(by(({ item, watts }) => item.minutes * watts))]
    .map(finish).sort((a, b) => a.peak - b.peak || count(a.starts) - count(b.starts));
  // これより低くはできない高さ。届いていない間は、手数の中で、もっと低い組み合わせを探す。
  const floor = order.reduce((high, n) => Math.max(high, loads[n].watts + lowest(still, loads[n], options[n])), Math.max(peakOf(still), Math.ceil(before.reduce((sum, watts) => sum + watts, 0) / DAY)));
  const budget = { steps: SEARCH_STEPS };
  while (chosen.peak > floor) {
    // まず今の高さを守り、次に、見つけた高さより低い所を探す。
    const found = under(Math.min(currentPeakWatts, chosen.peak - 1), loads, now, options, order, budget);
    if (!found) break;
    chosen = finish(found);
  }

  const outside = loads.filter(({ item }) => !fits(item, item.start));
  if (chosen.peak > currentPeakWatts) return { status: 'no_plan', problems: outside.map(({ item }) => ({ code: 'window_raises_peak', applianceId: item.id })) };

  const after = profileOf(loads, chosen.starts), lowered = chosen.peak < currentPeakWatts;
  const fixedPeak = peakOf(still);
  const highest = (values: Float64Array, slot: number) => peakOf(values.slice(slot * HOME_POWER_SLOT_MINUTES, (slot + 1) * HOME_POWER_SLOT_MINUTES));
  const limit = input.limitWatts ?? null, prices = input.yenPerKwh ?? null;
  return { status: lowered ? 'planned' : 'no_reduction', plan: {
    basis: 'estimated',
    slots: Array.from({ length: SLOTS }, (_, n) => ({ start: n * HOME_POWER_SLOT_MINUTES, currentWatts: highest(before, n), planWatts: highest(after, n) })),
    starts: loads.map(({ item }, n) => ({ id: item.id, current: now[n], plan: chosen.starts[n], protected: homePowerProtected(item) })),
    currentPeakWatts, planPeakWatts: chosen.peak,
    currentWh: wattHours(before), planWh: wattHours(after),
    moves: loads.flatMap(({ item }, n) => chosen.starts[n] === now[n] ? []
      : [{ id: item.id, name: item.name, from: now[n], to: chosen.starts[n], reason: !fits(item, now[n]) ? 'window' as const : lowered ? 'peak' as const : 'keep' as const }]),
    unchanged: lowered ? null : fixedPeak >= currentPeakWatts ? 'fixed' : loads.some(load => load.watts >= currentPeakWatts) ? 'single' : 'not_found',
    limit: limit === null ? null : { watts: limit, currentOver: currentPeakWatts > limit, planOver: chosen.peak > limit },
    yen: prices ? { current: yenOf(before, prices), plan: yenOf(after, prices) } : null,
  } };
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/u;
export function isDevicePowerRecord(value: unknown): value is DevicePowerRecord {
  const record = value as DevicePowerRecord | null;
  return !!record && typeof record === 'object' && typeof record.deviceId === 'string' && /^[\w-]{1,64}$/u.test(record.deviceId)
    && whole(record.watts, 0, HOME_POWER_MAX_WATTS) && (record.basis === 'measured' || record.basis === 'estimated')
    && ISO.test(record.startedAt) && ISO.test(record.endedAt) && Date.parse(record.endedAt) > Date.parse(record.startedAt);
}

/**
 * 本人が測った記録だけから、一番高い所を出す。1 台でも測っていない家電があれば null（一部の合計を、家の実績として見せない）。
 * 見込みの記録と、dayStart（測った日の 0 時）から 24 時間の外に始まった記録は数えない（別の日の記録を重ねると、低い値に見えるため）。
 */
export function measuredHomePeak(appliances: readonly Pick<HomeAppliance, 'id'>[], records: readonly DevicePowerRecord[], dayStart: number): number | null {
  const own = records.filter(record => isDevicePowerRecord(record) && record.basis === 'measured' && appliances.some(item => item.id === record.deviceId)
    && Date.parse(record.startedAt) >= dayStart && Date.parse(record.startedAt) < dayStart + DAY * 60_000);
  if (!appliances.length || appliances.some(item => !own.some(record => record.deviceId === item.id))) return null;
  // 同じ時刻の終わりは、始まりより先に数える（続けて使う 2 台を、重なりにしない）。
  const events = own.flatMap(record => [[Date.parse(record.startedAt), record.watts], [Date.parse(record.endedAt), -record.watts]] as const)
    .toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
  let load = 0, peak = 0;
  for (const [, watts] of events) { load += watts; peak = Math.max(peak, load); }
  return peak;
}

export const homePowerClock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
export function homePowerMinute(clock: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/u.exec(clock);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
