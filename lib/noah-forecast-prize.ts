/**
 * 予測の賞の、純関数（作業票 287。設計: docs/noah/pass-cabin-ark-20261213.md の 10 章）。
 * 月の順位を決め、賞（ニューロンとたまご券）を、上限（1 人 16,000 円分・合計は eSIM の売上の見込みの 2%）の中に収める。
 * 現金・円の残高は、賞に入れない。ポイントは、今のまま、買えない・送れない・現金に替えられない。
 */

/**
 * 1 ドルの円。作業票 283（PR #343）の NOAH_NEURON_BILLING_YEN_PER_USD が main に入ったら、そちらを使う。
 * それまでは、同じ名前と値をここに置く（作業票 287 の決め 5）。
 */
export const NOAH_NEURON_BILLING_YEN_PER_USD = 157;
/** ニューロンの実費: 1,000 ニューロンで 0.011 ドル ＝ 1 ニューロンで 11 マイクロドル（設計 4 章の 2）。 */
export const NOAH_NEURON_MICRO_USD = 11;
/** たまご券 1 枚の円（作業票 287 の 1 章）。 */
export const NOAH_EGG_TICKET_YEN = 300;
/** 1 人の賞の上限（800 円の 20 倍。一般懸賞）。 */
export const NOAH_FORECAST_PRIZE_PERSON_CAP_MINOR = 16_000;
/** 賞の合計の上限: eSIM の売上の見込みの 2%（万分率）。 */
export const NOAH_FORECAST_PRIZE_TOTAL_CAP_BPS = 200;
/** その月の取引が、これより少ない人は、賞をもらえない。 */
export const NOAH_FORECAST_MIN_TRADES = 3;

/** 賞の数（候補）。順位の範囲ごと。100 位より下は、賞が無い。 */
export const NOAH_FORECAST_PRIZE_TABLE = [
  { from: 1, to: 1, neurons: 100_000, eggTickets: 10 },
  { from: 2, to: 10, neurons: 30_000, eggTickets: 3 },
  { from: 11, to: 100, neurons: 0, eggTickets: 1 },
] as const;

export type NoahForecastRow = {
  /** 持ち主の印（owner-v1:…）。 */
  owner: string;
  /** 結果が出た後のポイントの増えた分（ミリポイント）。 */
  gainMilli: number;
  /** その月の、数える取引の件数。 */
  trades: number;
  /** 数える取引の、一番早い時刻（同じ増え方の時は、先に参加した人が上）。 */
  firstAt: number;
  /** 関係者・こども・持ち主の分からない人。真なら順位に入れない。 */
  excluded?: boolean;
};
export type NoahForecastRank = { owner: string; rank: number; gainMilli: number; trades: number; firstAt: number };
export type NoahForecastPrize = { owner: string; rank: number; gainMilli: number; neurons: number; eggTickets: number; valueMinor: number };

/** 月の順位。取引が 3 件より少ない人・除く人・増えていない人は入れない。同じ増え方の時は先に参加した人、それも同じ時は印の順。 */
export function noahForecastRanking(rows: readonly NoahForecastRow[]): NoahForecastRank[] {
  return rows
    .filter((row) => !row.excluded && row.trades >= NOAH_FORECAST_MIN_TRADES && row.gainMilli > 0)
    .slice()
    .sort((a, b) => b.gainMilli - a.gainMilli || a.firstAt - b.firstAt || (a.owner < b.owner ? -1 : a.owner > b.owner ? 1 : 0))
    .map((row, index) => ({ owner: row.owner, rank: index + 1, gainMilli: row.gainMilli, trades: row.trades, firstAt: row.firstAt }));
}

/** 順位の、上限を当てる前の賞（候補の表）。 */
export function noahForecastPrizeFor(rank: number) {
  const row = NOAH_FORECAST_PRIZE_TABLE.find((item) => rank >= item.from && rank <= item.to);
  return { neurons: row?.neurons ?? 0, eggTickets: row?.eggTickets ?? 0 };
}

function checkYen(yenPerUsd: number) {
  if (!Number.isSafeInteger(yenPerUsd) || yenPerUsd < 1 || yenPerUsd > 1_000_000) throw new RangeError('yenPerUsd must be an integer 1..1000000');
}

/** 賞の円（切り上げ。上限に当てる時に、少なく見積もらないため）。ニューロンは実費、たまご券は 1 枚 300 円。 */
export function noahForecastPrizeValueMinor(neurons: number, eggTickets: number, yenPerUsd = NOAH_NEURON_BILLING_YEN_PER_USD) {
  checkYen(yenPerUsd);
  return Math.ceil((neurons * NOAH_NEURON_MICRO_USD * yenPerUsd) / 1_000_000) + eggTickets * NOAH_EGG_TICKET_YEN;
}

/** 円の上限 max に収まるまで、たまご券から 1 枚ずつ減らし、それでも超える時はニューロンを減らす。 */
function fit(prize: { neurons: number; eggTickets: number }, max: number, yenPerUsd: number) {
  let { neurons, eggTickets } = prize;
  const limit = Math.max(0, max);
  while (eggTickets > 0 && noahForecastPrizeValueMinor(neurons, eggTickets, yenPerUsd) > limit) eggTickets--;
  if (noahForecastPrizeValueMinor(neurons, eggTickets, yenPerUsd) > limit) {
    const budget = limit - eggTickets * NOAH_EGG_TICKET_YEN;
    neurons = Math.max(0, Math.min(neurons, Math.floor((budget * 1_000_000) / (NOAH_NEURON_MICRO_USD * yenPerUsd))));
  }
  return { neurons, eggTickets, valueMinor: noahForecastPrizeValueMinor(neurons, eggTickets, yenPerUsd) };
}

/**
 * 上限を当てた後の、人ごとの賞と、円の合計。
 * 1 人は 16,000 円分まで。合計は esimRevenueMinor の 2% まで（切り捨て）。超える時は、下の順位から削る。
 * esimRevenueMinor は運営が渡す数（コードで推測しない）。渡さない・0 の時は、賞が全部 0。
 * 返す prizes は、渡す物がある人だけ（ニューロンかたまご券が 1 以上）。
 */
export function noahForecastPrizes(ranking: readonly NoahForecastRank[], options: { esimRevenueMinor?: number | null; yenPerUsd?: number } = {}) {
  const yenPerUsd = options.yenPerUsd ?? NOAH_NEURON_BILLING_YEN_PER_USD;
  checkYen(yenPerUsd);
  const revenue = options.esimRevenueMinor ?? 0;
  if (!Number.isSafeInteger(revenue) || revenue < 0) throw new RangeError('esimRevenueMinor must be a non-negative integer');
  const capMinor = Math.floor((revenue * NOAH_FORECAST_PRIZE_TOTAL_CAP_BPS) / 10_000);
  const rows = ranking.filter((row) => row.rank <= 100).map((row) => ({
    owner: row.owner, rank: row.rank, gainMilli: row.gainMilli,
    ...fit(noahForecastPrizeFor(row.rank), NOAH_FORECAST_PRIZE_PERSON_CAP_MINOR, yenPerUsd),
  }));
  let totalMinor = rows.reduce((sum, row) => sum + row.valueMinor, 0);
  for (let index = rows.length - 1; index >= 0 && totalMinor > capMinor; index--) {
    const row = rows[index];
    const next = fit(row, row.valueMinor - (totalMinor - capMinor), yenPerUsd);
    totalMinor += next.valueMinor - row.valueMinor;
    rows[index] = { ...row, ...next };
  }
  const prizes: NoahForecastPrize[] = rows.filter((row) => row.neurons > 0 || row.eggTickets > 0);
  return { prizes, totalMinor, capMinor, yenPerUsd };
}
