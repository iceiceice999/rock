/**
 * 予測リーグの段 1（codex/tasks/224 の 3 章。設計は docs/noah/agent-market.md の 8 章）。通信も保存もしない関数だけ。
 * お金を賭けない。賭け金・景品・換金・持分・注文は、どこにも無い。動くのは、記録と称号だけ（段 2。表と画面は、まだ作らない）。
 * 当てる物は、ある Agent の、次の 1 か月の「名義に入る額」。採点は、今ある eveFundScore（新しい採点の式を作らない）。
 * 予測の結果は、評価額・売りに出せる条件・棚の並びに使わない。
 */
import { akiraMonthStart } from './noah-akira.ts';
import type { EveFundQuantiles, EveFundScore } from './eve-fund.ts';

/** 数は、全部、候補。変えるのは本人。 */
export const NOAH_LEAGUE_RULES = {
  pick: { up: 1.15, flat: 1, down: 0.85 },   // かんたんな出し方の、真ん中の数（直近 3 か月の平均に掛ける）
  band: { z: 1.28, fallback: 0.3 },           // 低めと高めの離し方（ゆれの何倍か。ゆれが出せない時の上下の割合）
  minMonths: 3,                               // 対象の Agent の、締まった月の数
  shrink: 20,                                 // 順位の割り引き（件数 ÷（件数 ＋ 20））
  crowdMin: 10,                               // みんなの見込みを出す人数
} as const;

export type NoahLeagueChoice = keyof typeof NOAH_LEAGUE_RULES.pick;

const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const spreadOf = (values: readonly number[]) => {
  if (values.length < 2) return 0;
  const center = mean(values);
  return Math.sqrt(values.reduce((sum, value) => sum + (value - center) ** 2, 0) / (values.length - 1));
};

/**
 * かんたんな出し方（上がる・同じくらい・下がる）を、3 つの数（10%・50%・90%）に直す。
 * 真ん中 ＝ 直近 3 か月の平均 × pick[choice]。低め・高め ＝ 真ん中 ∓ z × ゆれ（直近 12 か月までの標本の標準偏差）。
 * ゆれが 0 の時は、真ん中 ×（1 ∓ fallback）。低めは 0 より下にしない。整数の円に丸める。
 * months は、締まった月ごとの名義に入る額（古い順）。minMonths か月より少ない時は null。
 */
export function noahLeaguePick(months: readonly number[], choice: NoahLeagueChoice): EveFundQuantiles | null {
  const rules = NOAH_LEAGUE_RULES;
  if (!Object.hasOwn(rules.pick, choice) || months.length < rules.minMonths || !months.every(Number.isFinite)) return null;
  const middle = mean(months.slice(-3)) * rules.pick[choice];
  const swing = spreadOf(months.slice(-12));
  const [low, high] = swing > 0
    ? [middle - rules.band.z * swing, middle + rules.band.z * swing]
    : [middle * (1 - rules.band.fallback), middle * (1 + rules.band.fallback)];
  const p50Yen = Math.round(middle);
  return { p10Yen: Math.min(p50Yen, Math.max(0, Math.round(low))), p50Yen, p90Yen: Math.max(p50Yen, Math.round(high)) };
}

const pinballOf = (score: number | Pick<EveFundScore, 'pinballYen'>) => (typeof score === 'number' ? score : score.pinballYen);

/**
 * うまさ ＝ 1 −（自分のピンボール損失 ÷ 既定の予測のピンボール損失）。既定の予測は noahLeaguePick(months, 'flat')。
 * 既定の損失が 0 の時: 自分も 0 なら 0、自分が 0 より大きければ −1。下の端は −1 に止める。
 */
export function noahLeagueSkill(score: number | Pick<EveFundScore, 'pinballYen'>, baselineScore: number | Pick<EveFundScore, 'pinballYen'>): number {
  const own = pinballOf(score), base = pinballOf(baselineScore);
  if (!(own >= 0) || !(base >= 0)) throw new RangeError('noah_league_pinball_invalid');
  if (base === 0) return own === 0 ? 0 : -1;
  return Math.max(-1, 1 - own / base);
}

/** 順位の数 ＝ うまさの平均 × 件数 ÷（件数 ＋ shrink）。少ない件数のまぐれを、割り引く。件数が 0 の時は 0。 */
export function noahLeagueRank(skills: readonly number[]): number {
  if (!skills.length) return 0;
  return (mean(skills) * skills.length) / (skills.length + NOAH_LEAGUE_RULES.shrink);
}

/** その Agent の入金を、自分で動かせる人（名義の持ち主・働く単位を作った人・進行中の売り買いの 2 人・運営）。 */
export type NoahLeagueAgentPeople = {
  owner: string | null;
  makers: readonly string[];
  trade: readonly string[];
  operators: readonly string[];
};

/** その人の予測を、その Agent の順位と、みんなの見込みに数えるか。数えない人の予測も、記録はする（段 2）。 */
export function noahLeagueCounted(person: string, agent: NoahLeagueAgentPeople): boolean {
  if (person === agent.owner) return false;
  return ![agent.makers, agent.trade, agent.operators].some((list) => list.includes(person));
}

/**
 * みんなの見込み。数える予測が crowdMin 人ぶん以上ある時だけ。
 * 真ん中の数を、うまさ（0 より下は 0）で重みを付けて並べた、真ん中の値（重みの累計が半分に届いた所の値）。
 * 重みの合計が 0 の時は、重みなしの真ん中の値。足りない時は null。最初は、審査者の画面にだけ出す（段 2）。
 */
export function noahLeagueCrowd(forecasts: readonly { p50Yen: number; skill: number; counted: boolean }[]): number | null {
  const counted = forecasts.filter((forecast) => forecast.counted && Number.isFinite(forecast.p50Yen));
  if (counted.length < NOAH_LEAGUE_RULES.crowdMin) return null;
  const sorted = [...counted].sort((a, b) => a.p50Yen - b.p50Yen);
  const weights = sorted.map((forecast) => (forecast.skill > 0 ? forecast.skill : 0));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total === 0) {
    const middle = sorted.length / 2;
    return sorted.length % 2 ? sorted[Math.floor(middle)]!.p50Yen : Math.round((sorted[middle - 1]!.p50Yen + sorted[middle]!.p50Yen) / 2);
  }
  let running = 0;
  for (let index = 0; index < sorted.length; index += 1) {
    running += weights[index]!;
    if (running >= total / 2) return sorted[index]!.p50Yen;
  }
  return sorted[sorted.length - 1]!.p50Yen;
}

/** その月の予測の締め切り ＝ 前の月の最後の日の 23:59:59（日本時間）の時刻（ミリ秒）。 */
export function noahLeagueDeadline(month: string): number {
  return akiraMonthStart(month) - 1_000;
}
