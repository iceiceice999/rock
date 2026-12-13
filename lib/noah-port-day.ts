// 寄港日（お金が実際に動く日）の計算。設計: docs/noah/pass-cabin-ark-20261213.md の 5.1。
// 寄港日は、満月の時刻（UTC）の日の 0 時から 48 時間。
// 満月の時刻は、Jean Meeus『Astronomical Algorithms』(2nd ed.) 49 章の式で計算する（外部の物・乱数は使わない）。
// 検証: tests/noah-port-day.test.mjs が、NASA の月の相の表（世界時）の満月と 3 分以内で合う事を確かめる。

/** 寄港日の長さ。候補の数なので、ここ 1 か所で変えられる。 */
export const NOAH_PORT_DAY_HOURS = 48;

const MS_PER_DAY = 86_400_000;
const UNIX_EPOCH_JD = 2_440_587.5;
const SYNODIC_MONTH_DAYS = 29.530588861;

export type NoahPortDay = { fullMoonAt: number; opensAt: number; closesAt: number };

function rad(degrees: number) {
  return (degrees * Math.PI) / 180;
}
function sin(degrees: number) {
  return Math.sin(rad(degrees));
}

/** ΔT（TT − UT、秒）。2026 年で約 69 秒、2040 年で約 75 秒の 1 次式。 */
function deltaTSeconds(year: number) {
  return 69 + (year - 2026) * (6 / 14);
}

/** k が整数 + 0.5 の満月の、力学時（TT）のユリウス日。Meeus 49 章。 */
function fullMoonJde(k: number) {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;
  let jde =
    2451550.09766 + SYNODIC_MONTH_DAYS * k + 0.00015437 * T2 - 0.00000015 * T3 + 0.00000000073 * T4;
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const M = 2.5534 + 29.1053567 * k - 0.0000014 * T2 - 0.00000011 * T3;
  const Mp = 201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4;
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4;
  const O = 124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3;

  // 満月用の周期の補正（25 項）
  jde +=
    -0.40614 * sin(Mp) +
    0.17302 * E * sin(M) +
    0.01614 * sin(2 * Mp) +
    0.01043 * sin(2 * F) +
    0.00734 * E * sin(Mp - M) -
    0.00515 * E * sin(Mp + M) +
    0.00209 * E * E * sin(2 * M) -
    0.00111 * sin(Mp - 2 * F) -
    0.00057 * sin(Mp + 2 * F) +
    0.00056 * E * sin(2 * Mp + M) -
    0.00042 * sin(3 * Mp) +
    0.00042 * E * sin(M + 2 * F) +
    0.00038 * E * sin(M - 2 * F) -
    0.00024 * E * sin(2 * Mp - M) -
    0.00017 * sin(O) -
    0.00007 * sin(Mp + 2 * M) +
    0.00004 * sin(2 * Mp - 2 * F) +
    0.00004 * sin(3 * M) +
    0.00003 * sin(Mp + M - 2 * F) +
    0.00003 * sin(2 * Mp + 2 * F) -
    0.00003 * sin(Mp + M + 2 * F) +
    0.00003 * sin(Mp - M + 2 * F) -
    0.00002 * sin(Mp - M - 2 * F) -
    0.00002 * sin(3 * Mp + M) +
    0.00002 * sin(4 * Mp);

  // 惑星の補正（14 項）
  const A = [
    299.77 + 0.107408 * k - 0.009173 * T2,
    251.88 + 0.016321 * k,
    251.83 + 26.651886 * k,
    349.42 + 36.412478 * k,
    84.66 + 18.206239 * k,
    141.74 + 53.303771 * k,
    207.14 + 2.453732 * k,
    154.84 + 7.30686 * k,
    34.52 + 27.261239 * k,
    207.19 + 0.121824 * k,
    291.34 + 1.844379 * k,
    161.72 + 24.198154 * k,
    239.56 + 25.513099 * k,
    331.55 + 3.592518 * k,
  ];
  const C = [
    0.000325, 0.000165, 0.000164, 0.000126, 0.00011, 0.000062, 0.00006, 0.000056, 0.000047, 0.000042,
    0.00004, 0.000037, 0.000035, 0.000023,
  ];
  for (let i = 0; i < A.length; i += 1) jde += C[i] * sin(A[i]);
  return jde;
}

/** 満月（k = n + 0.5）の時刻。UTC のミリ秒。 */
function fullMoonMs(n: number) {
  const jde = fullMoonJde(n + 0.5);
  const approxMs = (jde - UNIX_EPOCH_JD) * MS_PER_DAY;
  const year = new Date(approxMs).getUTCFullYear();
  return Math.round(approxMs - deltaTSeconds(year) * 1000);
}

function checkMs(ms: number) {
  if (!Number.isFinite(ms)) throw new RangeError('時刻が数ではありません');
}

/** ms より後の、最初の満月の時刻（UTC のミリ秒）。 */
export function noahFullMoonAfter(ms: number): number {
  checkMs(ms);
  const jd = ms / MS_PER_DAY + UNIX_EPOCH_JD;
  let n = Math.floor((jd - 2451550.09766) / SYNODIC_MONTH_DAYS) - 2;
  while (fullMoonMs(n) <= ms) n += 1;
  return fullMoonMs(n);
}

function portDayOf(fullMoonAt: number): NoahPortDay {
  const opensAt = Math.floor(fullMoonAt / MS_PER_DAY) * MS_PER_DAY;
  return { fullMoonAt, opensAt, closesAt: opensAt + NOAH_PORT_DAY_HOURS * 3_600_000 };
}

/** 先に開く寄港日のうち、閉じる時刻が ms より後の、最初の物。 */
function firstPortDayClosingAfter(ms: number): NoahPortDay {
  let fullMoonAt = noahFullMoonAfter(ms - 4 * MS_PER_DAY);
  for (;;) {
    const day = portDayOf(fullMoonAt);
    if (day.closesAt > ms) return day;
    fullMoonAt = noahFullMoonAfter(fullMoonAt);
  }
}

/** ms を含む寄港日。含む寄港日が無ければ、ms より後の最初の寄港日。 */
export function noahPortDay(ms: number): NoahPortDay {
  checkMs(ms);
  return firstPortDayClosingAfter(ms);
}

export function noahIsPortDay(ms: number): boolean {
  checkMs(ms);
  const day = firstPortDayClosingAfter(ms);
  return day.opensAt <= ms && ms < day.closesAt;
}

/** その月（'YYYY-MM'）を締めた後の、最初の寄港日。次の月の 1 日 0:00（UTC）より後に開く物。 */
export function noahPortDayForMonth(month: string): NoahPortDay {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) throw new RangeError('月は YYYY-MM の形で渡してください');
  const next = Date.UTC(Number(match[1]), Number(match[2]), 1);
  let fullMoonAt = noahFullMoonAfter(next - 4 * MS_PER_DAY);
  for (;;) {
    const day = portDayOf(fullMoonAt);
    if (day.opensAt > next) return day;
    fullMoonAt = noahFullMoonAfter(fullMoonAt);
  }
}

export type NoahPortPeriod = { index: number; startsAt: number; endsAt: number };

/** 満月（n + 0.5）が起こる日の、UTC の 0 時。寄港日の 1 日目。 */
function portPeriodStart(n: number) {
  return Math.floor(fullMoonMs(n) / MS_PER_DAY) * MS_PER_DAY;
}

/**
 * ms を含む「寄港日から次の寄港日まで」の期間。
 * index は月の満ち欠けの通し番号 n（2000 年 1 月の新月を 0 とする。始まりの満月は k = n + 0.5）。
 * startsAt は始まりの寄港日の 1 日目の 0 時、endsAt は次の寄港日の 1 日目の 0 時（UTC のミリ秒）。
 * ms が startsAt ちょうどなら、その日から始まる期間に入る。
 */
export function noahPortPeriod(ms: number): NoahPortPeriod {
  checkMs(ms);
  const jd = ms / MS_PER_DAY + UNIX_EPOCH_JD;
  let n = Math.floor((jd - 2451550.09766) / SYNODIC_MONTH_DAYS) + 2;
  while (portPeriodStart(n) > ms) n -= 1;
  while (portPeriodStart(n + 1) <= ms) n += 1;
  return { index: n, startsAt: portPeriodStart(n), endsAt: portPeriodStart(n + 1) };
}
