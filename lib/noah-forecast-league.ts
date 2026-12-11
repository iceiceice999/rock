/**
 * Noah の予測リーグ（お金を賭けない）の段 1。通信も保存もしない関数だけ。作業票: codex/tasks/224-noah-forecast-league.md の 3 章。
 * 設計の正本: docs/noah/agent-market.md の 8 章（予測リーグ）と 10 章（数の表）。
 *
 * - 当てる物: ある Agent の、次の 1 か月の「名義に入る額」。10%・50%・90% の 3 つの数で出す。
 * - 動く物は、記録と称号だけ。賭け金・景品・換金・持分・注文は、ここに無い。お金・計算枠・物を渡す道も作らない（設計書の 8.6・8.7）。
 * - 採点は、今ある eveFundScore（lib/eve-fund.ts）を使う。新しい採点の式は作らない。
 * - 予測の結果は、評価額・売りに出せる条件・棚の並びに使わない（作業票の 7 章）。
 * - 設定 NOAH_FORECAST_LEAGUE（既定は閉）は、段 2 で入口を作る時に見る。段 1 のこの file は、どこにもつながない。
 */
import { eveJstMonthRange } from './eve-fund-revenue.ts';
import { eveFundQuantiles, type EveFundQuantiles } from './eve-fund.ts';

/** 数は全部、候補。決めるのは本人（設計書の 10 章）。 */
export const NOAH_LEAGUE_RULES = {
  /** かんたんな出し方の、真ん中の数（直近 3 か月の平均に掛ける）。 */
  pick: { up: 1.15, flat: 1, down: 0.85 },
  /** 低めと高めの離し方（ゆれの何倍か。ゆれが出せない時の上下の割合）。 */
  band: { z: 1.28, fallback: 0.3 },
  /** 対象の Agent の、締まった月の数。 */
  minMonths: 3,
  /** 順位の割り引き（件数 ÷（件数 ＋ 20））。 */
  shrink: 20,
  /** みんなの見込みを出す人数。 */
  crowdMin: 10,
} as const;

export type NoahLeagueChoice = keyof typeof NOAH_LEAGUE_RULES.pick;

/** 真ん中の数に使う、直近の月の数。 */
const RECENT_MONTHS = 3;
/** ゆれ（標本の標準偏差）に使う、直近の月の上限。 */
const SPREAD_MONTHS = 12;

const isChoice = (value: unknown): value is NoahLeagueChoice =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(NOAH_LEAGUE_RULES.pick, value);

/** 1 円未満を四捨五入する（0.5 は 0 から遠い方へ）。-0 は 0 にする。lib/eve-fund.ts と同じ丸め方。 */
const roundYen = (value: number) => {
  const rounded = Math.sign(value) * Math.round(Math.abs(value));
  return rounded === 0 ? 0 : rounded;
};

/** 標本の標準偏差（n − 1 で割る）。2 つより少ない時は 0。 */
function sampleSd(values: readonly number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((total, value) => total + value, 0) / values.length;
  const squares = values.reduce((total, value) => total + (value - mean) ** 2, 0);
  return Math.sqrt(squares / (values.length - 1));
}

/**
 * かんたんな出し方（「上がる」「同じくらい」「下がる」）を、10%・50%・90% の 3 つの数に直す。
 * months は、締まった月の「名義に入った額」（円の整数）を、古い月から新しい月の順に並べた物。照合待ちの月は入れない。
 * - 真ん中 ＝ 直近 3 か月の平均 × pick[choice]。
 * - 低め・高め ＝ 真ん中 ∓ band.z × ゆれ（直近 12 か月までの標本の標準偏差）。
 * - ゆれが 0 の時（または月が 3 つより少ない時）は、真ん中 ×（1 ∓ band.fallback）。真ん中がマイナスの時も幅が逆にならないよう、|真ん中| を使う。
 * - 低めは 0 より下にしない。低めを 0 に止めた後も 低め ≦ 真ん中 ≦ 高め を守るため、真ん中と高めも、その下の数より下にしない。
 * - 整数の円に丸める。月が minMonths より少ない・数が整数でない・選び方が 3 つのどれでもない・上限（eveFundQuantiles）を超える時は null。
 * 既定の予測は noahLeaguePick(months, 'flat')（「同じくらい」を選んだ人と同じ数）。
 */
export function noahLeaguePick(months: readonly number[], choice: NoahLeagueChoice): EveFundQuantiles | null {
  if (!Array.isArray(months) || !isChoice(choice)) return null;
  if (months.length < NOAH_LEAGUE_RULES.minMonths) return null;
  if (!months.every((month) => typeof month === 'number' && Number.isSafeInteger(month))) return null;
  const recent = months.slice(-RECENT_MONTHS);
  const center = (recent.reduce((total, month) => total + month, 0) / recent.length) * NOAH_LEAGUE_RULES.pick[choice];
  const spread = sampleSd(months.slice(-SPREAD_MONTHS));
  const half = months.length < RECENT_MONTHS || spread === 0
    ? Math.abs(center) * NOAH_LEAGUE_RULES.band.fallback
    : NOAH_LEAGUE_RULES.band.z * spread;
  const p10Yen = Math.max(0, roundYen(center - half));
  const p50Yen = Math.max(p10Yen, roundYen(center));
  const p90Yen = Math.max(p50Yen, roundYen(center + half));
  return eveFundQuantiles({ p10Yen, p50Yen, p90Yen });
}

/**
 * うまさ ＝ 1 −（自分のピンボール損失 ÷ 既定の予測のピンボール損失）。損失は eveFundScore の pinballYen。
 * 既定の損失が 0 の時: 自分も 0 なら 0、自分が 0 より大きければ −1。下の端は −1 に止める。
 * 損失が 0 以上の有限の数でない時は、投げる（呼ぶ側の誤り）。
 */
export function noahLeagueSkill(score: number, baselineScore: number): number {
  const ok = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  if (!ok(score) || !ok(baselineScore)) throw new Error('noah_league_skill_needs_losses');
  if (baselineScore === 0) return score === 0 ? 0 : -1;
  return Math.max(-1, 1 - score / baselineScore);
}

/**
 * 順位の数 ＝ うまさの平均 × 件数 ÷（件数 ＋ shrink）。少ない件数のまぐれを割り引く。件数が 0 の時は 0。
 * うまさが −1 から 1 の有限の数でない時は、投げる。
 */
export function noahLeagueRank(skills: readonly number[]): number {
  if (!skills.every((skill) => typeof skill === 'number' && Number.isFinite(skill) && skill >= -1 && skill <= 1)) {
    throw new Error('noah_league_rank_needs_skills');
  }
  const n = skills.length;
  if (n === 0) return 0;
  const mean = skills.reduce((total, skill) => total + skill, 0) / n;
  return (mean * n) / (n + NOAH_LEAGUE_RULES.shrink);
}

/** 予測を出す人。forecaster は人を見分ける印（hash）。operator は運営の人。 */
export type NoahLeaguePerson = { forecaster: string; operator: boolean };

/** その Agent の入金を、自分で動かせる人たち（設計書の 8.4）。どれも人を見分ける印で並べる。 */
export type NoahLeagueAgentParties = {
  /** 名義の持ち主。 */
  owner: string | null;
  /** 働く単位を作った人。 */
  unitMakers: readonly string[];
  /** 進行中の売り買いの 2 人（売り手と買い手）。 */
  dealParties: readonly string[];
};

/**
 * その人の予測を、その Agent の順位と、みんなの見込みに数えるか。
 * 数えない人: 名義の持ち主・働く単位を作った人・進行中の売り買いの 2 人・運営。記録はするが、数えない。
 * 人の印が空の時も、数えない（分からない人を数えない）。
 */
export function noahLeagueCounted(person: NoahLeaguePerson, agent: NoahLeagueAgentParties): boolean {
  const id = typeof person?.forecaster === 'string' ? person.forecaster : '';
  if (!id) return false;
  if (person.operator !== false) return false;
  if (agent.owner === id) return false;
  if (agent.unitMakers.includes(id)) return false;
  if (agent.dealParties.includes(id)) return false;
  return true;
}

/** みんなの見込みに渡す 1 件。skill は noahLeagueSkill の答え（その人の、これまでのうまさ）。counted は記録した時の noahLeagueCounted の答え。 */
export type NoahLeagueCrowdForecast = { forecaster: string; p50Yen: number; skill: number; counted: boolean };

/** 重み付きの真ん中の値。重みの合計のちょうど半分で切れる時は、その値と次の値（重みが 0 より大きい物）の平均。 */
function weightedMedian(items: readonly { value: number; weight: number }[]): number {
  const sorted = [...items].sort((a, b) => a.value - b.value);
  const total = sorted.reduce((sum, item) => sum + item.weight, 0);
  let running = 0;
  for (let i = 0; i < sorted.length; i += 1) {
    running += sorted[i].weight;
    if (sorted[i].weight > 0 && running * 2 > total) return sorted[i].value;
    if (sorted[i].weight > 0 && running * 2 === total) {
      const next = sorted.slice(i + 1).find((item) => item.weight > 0);
      return next ? (sorted[i].value + next.value) / 2 : sorted[i].value;
    }
  }
  return sorted[sorted.length - 1].value;
}

/**
 * みんなの見込み（1 つの Agent の 1 か月）。数える予測（counted が真）が crowdMin 人ぶん以上ある時だけ出す。
 * 真ん中の数を、うまさ（0 より下は 0）で重みを付けて並べた、真ん中の値。重みの合計が 0 の時は、重みなしの真ん中の値。
 * 足りない時は null。整数の円に丸める。同じ人が 2 件ある時は投げる（1 人 1 件。段 2 の表は UNIQUE）。
 * 出す所は、審査者の画面だけ（段 2）。評価額には入れない（設計書の 8.5）。
 */
export function noahLeagueCrowd(forecasts: readonly NoahLeagueCrowdForecast[]): number | null {
  const counted = forecasts.filter((forecast) => forecast.counted === true);
  const people = new Set(counted.map((forecast) => forecast.forecaster));
  if (people.size !== counted.length) throw new Error('noah_league_crowd_duplicate_forecaster');
  if (counted.length < NOAH_LEAGUE_RULES.crowdMin) return null;
  if (!counted.every((forecast) => Number.isSafeInteger(forecast.p50Yen) && Number.isFinite(forecast.skill))) {
    throw new Error('noah_league_crowd_needs_numbers');
  }
  const weighted = counted.map((forecast) => ({ value: forecast.p50Yen, weight: Math.max(0, forecast.skill) }));
  const items = weighted.some((item) => item.weight > 0) ? weighted : weighted.map((item) => ({ ...item, weight: 1 }));
  return roundYen(weightedMedian(items));
}

/**
 * その月（'YYYY-MM'）の予測の締め切り ＝ 前の月の最後の日の 23:59:59（日本時間）の時刻（ミリ秒）。
 * この時刻までに出した予測を受け付ける。形が違う月は null。
 */
export function noahLeagueDeadline(month: string): number | null {
  if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  return eveJstMonthRange(month).start - 1000;
}
