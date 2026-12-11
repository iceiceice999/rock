/**
 * Agent の成長（レベル・能力値・理論値・飾り）と、珍しさ・試算の評価額。本人の指示 2026-12-05 19:05。設計は docs/noah/agent-genome.md。
 * 通信も保存もしない関数だけ。決まった式だけ（学習・乱数・LLM なし）。同じ入力なら同じ答え。
 *
 * 本人の言葉:
 * 「装飾品はある程度使われて成果が出たもの（ココナラとかの稼ぐ系だったらお金、株ボットだったらペーパートレーディングの成果、ダイエット系だったらみんなの平均評価と数の掛け算…）で図ることはできない？」
 * 「最終的なキャラのスペック…がそのままnoah内のM&A（不動産投資みたいな感じ…）の評価額として表示される（試算企業価値みたいなもので、実際に売買される価格はオークションとか当人同士の合意）」
 * 「キャラもポケモンの能力調整と理論値のアルゴリズムみたいな感じで巧妙に考える必要があル。世界的なゲームとか、学問とか、市場とかの動き方を参考に」
 *
 * 決まり（Claude の案。数は全部、候補。決めるのは本人）:
 * - 数えるのは、確かめられた記録だけ（Jev の合格・外部の入金の記録・利用の記録）。本人の申告や、くじで決まる数は、能力値にも評価額にも入れない。
 * - 姿は 2 つの軸で変わる。進化（合体で形が変わる。lib/noah-creature.ts）と、成長（実績で飾りが増える。このファイル）。
 * - レベルは、合格した回数の 3 乗根（Pokémon の経験値の「レベルの 3 乗」と同じ形）。
 * - 能力値は 6 つ。少ない回数の良い成績は、割り引いて数える（ウィルソンの下限）。
 * - 理論値は、部品の実績から出る上限（たしかさは掛け算、時間・費用・手間は足し算）。理論値を上げるには、部品を替える（＝進化）。
 * - 飾りは、節目（メダル）・今の順位（はちまき）・続けて使う人（えりまき）・最初の実績（持ち物）・先祖の実績（後光）・珍しさ（わく）。
 *   冠は使わない。Noah には、利用者が 1 人 1 票で付ける「王冠」がもうある（lib/noah-feedback.ts）。その王冠は、評価の成果（満足した人の数）に数える。
 * - 珍しさは、形質ごとの「出にくさ」を足した数（OpenRarity の情報量と同じ形）。お金の評価額とは別に出す。
 * - 評価額は、不動産の収益還元法と同じ形（純収益 ÷ 利回り）。実績の無い個体は、親の実績からの見込みを小さく数える（競走馬の血統の見方）。
 *   出すのは「試算」で、幅と根拠を必ず付ける。実際の値段は、売る人と買う人が決める。
 * - 第 2 版（noah-worth/2。本人の指示 2026-12-10 21:13「ちゃんと資産になるような」「算定」、2026-12-11「改良してめちゃくちゃ詳細に考えて」。設計は docs/noah/agent-market.md）:
 *   直近 3 か月の急な伸びは、その前の月の 2 倍までしか数えない。持ち主の手間は、記録がある時だけ、お金に直して引く。
 *   今の半分以上を稼ぎ続けた月数が長いほど、年数の上限が伸びる（24 か月で 2.6 年、62 か月で 4.5 年）。売買の計算（手取り・利回り・元を取る月数）を足した。
 *   第 1 版と同じ入力（24 か月までの記録・手間の記録なし・急な伸びなし）には、第 1 版と同じ答えを返す。
 *
 * 参考にした物: Pokémon の経験値と理論値、IMDb の重み付き評価、ウィルソンの下限（Evan Miller）、Amazon の売れ筋順位（最近の売上ほど重い）、
 * OpenRarity、不動産鑑定評価基準の収益還元法、Empire Flippers の年の倍率、BLUP（家畜の血統からの見込み）、Deflated Sharpe Ratio（試した数で割り引く考え方）。
 */
import { noahCreatureSpecies } from './noah-creature-dex.ts';
import type { NoahPhenotype } from './noah-creature.ts';
import type { NoahGear } from './noah-creature-svg.ts';

export const NOAH_WORTH_VERSION = 'noah-worth/2';

/** 式の中の数。全部、候補（決めるのは本人）。変える時は、docs/noah/agent-genome.md の表も直す。 */
export const NOAH_WORTH_RULES = {
  /** 少ない回数を割り引く強さ（ウィルソンの下限の z。1.28 は、片側 90 %）。 */
  z: 1.28,
  /** 点数（0〜100）が 50 点になる所。1 回あたりの時間（分）・費用（円）・本人の手間（分）。 */
  half: { minutes: 10, costYen: 100, ownerMinutes: 5 },
  /** 成果の点数が 100 点になる所。月の純収入（円）・満足した人の数・検証売買の成績。 */
  full: { netYen: 1_000_000, satisfied: 1_000, paper: 3 },
  /** 評価（星 1〜5）: 件数が少ない間は、この件数ぶんの「ふつうの評価」を混ぜる（IMDb の重み付き評価と同じ形）。 */
  rating: { priorCount: 10, priorMean: 3 },
  /** 検証売買: 短い期間を割り引く日数、成績を出す最低の日数、1 年の営業日。 */
  paper: { priorDays: 60, minDays: 20, yearDays: 252 },
  /** メダルの節目（銅・銀・金）。純収入の合計（円）・満足した人の数・成績が正の日数。 */
  medal: { net: [10_000, 100_000, 1_000_000], rating: [10, 100, 1_000], paper: [60, 180, 365] },
  /** はちまき: 同じ分野の中で、上から何割に入ったら（白・赤・金）。比べる相手・合格の回数が少ない間は出さない。 */
  rank: { top: [0.5, 0.1, 0.01], minPeers: 20, minAccepted: 5 },
  /** えりまき: また使った人の割合（少ない人数を割り引いた後）。 */
  scarf: [0.2, 0.4, 0.6],
  /** 後光: 先祖のメダルの段を、血の割合で平均した数。 */
  aura: [0.5, 1.5, 2.5],
  /** わく: 珍しさが、上から何割に入ったら。 */
  frame: [0.2, 0.05, 0.01],
  /**
   * 評価額。inherit = 親の実績を子の見込みに数える割合。fullMonths = 自分の実績だけで見るようになる月数。
   * years = 基本の年数（純収益の何年ぶんか）。minYears〜maxYears = 年数の幅。swing・oneBuyer・decline = ゆれ・買い手の偏り・下がり方で、年数を減らす強さ。
   * steady = 長く安定した記録への上乗せ（月数・ゆれの上限・買い手の偏りの上限・足す年数）。spread = 幅（年数の上下・親からの見込みの上下）。
   * spike = 急な伸びの抑え（記録が minMonths か月からあてる。直近 3 か月の平均を、その前の window か月までの平均の cap 倍までに抑える）。
   * long = 長く続いた記録（steady の月数より後の 1 か月ごとに足す年数 perMonth、年数の一番上 maxYears、「続いた」と数える下限 floor ＝ 今の月の純収入の何割か）。
   * laborYenPerHour = 持ち主の手間を、お金に直す時の 1 時間の値段。
   */
  value: {
    inherit: 0.25, fullMonths: 12, years: 2.3, minYears: 1.1, maxYears: 2.6, swing: 0.5, oneBuyer: 0.5, decline: 0.5,
    steady: { months: 24, swing: 0.25, oneBuyer: 0.3, years: 0.3 }, spread: { years: 0.15, pedigree: 0.5 },
    spike: { minMonths: 6, window: 9, cap: 2 }, long: { perMonth: 0.05, maxYears: 4.5, floor: 0.5 }, laborYenPerHour: 1500,
  },
} as const;

/** 数を number に広げた型（readonly のまま）。 */
type NoahWiden<T> = T extends number ? number : T extends string ? string : T extends boolean ? boolean
  : T extends readonly unknown[] ? { readonly [K in keyof T]: NoahWiden<T[K]> } : T extends object ? { readonly [K in keyof T]: NoahWiden<T[K]> } : T;
/**
 * 式の決まりの型。NOAH_WORTH_RULES と同じ形で、数を number にした物（task 203 の 3.6）。
 * 第 1 版の決まり（lib/noah-agent-valuation.ts の NOAH_WORTH_RULES_V1）のような上書きを、型の誤りなしに渡すため。値は変えていない。
 */
export type NoahWorthRules = NoahWiden<typeof NOAH_WORTH_RULES>;

// ---------------------------------------------------------------------------
// 記録（確かめられた数だけ）
// ---------------------------------------------------------------------------

/** 成果の種類。net = お金（確かめられた入金 − 費用）。rating = 使った人の評価。paper = 検証売買（実際のお金を動かさない売買）の成績。 */
export type NoahOutcomeKind = 'net' | 'rating' | 'paper';
export const NOAH_OUTCOME_LABELS: Readonly<Record<NoahOutcomeKind, { label: string; unit: string; note: string }>> = {
  net: { label: '月の純収入', unit: '円', note: '確かめられた入金 − 費用。直近 3 か月の平均。' },
  rating: { label: '満足した人の数', unit: '人', note: '星の評価がある時は、件数 ×（割り引いた平均の星 − 1）÷ 4。無い時は、使った人 × 王冠を付けた人の割合（少ない人数は割り引く）。' },
  paper: { label: '検証売買の成績', unit: '', note: '日ごとの成績の平均 ÷ ゆれ × √252。短い期間は割り引く。' },
};
/** 個体 1 つの、確かめられた記録。全部、外部の記録か Jev の判定から数えた数（本人の申告は入れない）。 */
export type NoahRecord = {
  kind: NoahOutcomeKind;
  /** 動いた回数と、そのうち Jev が合格にした回数。 */
  runs: number; accepted: number;
  /** 合格した回の合計: かかった時間（分）、費用（円）、本人の手間（分）。記録が無い物は null（0 と書かない。0 は「0 分・0 円だった」の意味になる）。 */
  minutes: number | null; costYen: number | null; ownerMinutes: number | null;
  /** 使った人の数と、30 日のうちにまた使った人の数。 */
  users: number; returning: number;
  /** 使った人のうち、王冠（1 人 1 票の評価。lib/noah-feedback.ts）を付けている人の数。使っていない人の王冠は、数えない。 */
  endorsed: number;
  /** 月ごとの「確かめられた入金 − 費用」（円。古い順）。 */
  monthlyNetYen: readonly number[];
  /** 評価（星 1〜5）の合計と件数。 */
  ratingSum: number; ratingCount: number;
  /** 検証売買の、日ごとの成績（割合。0.01 = 1 %。古い順）。 */
  paperDailyReturns: readonly number[];
  /** 一番大きい買い手 1 人が占める、入金の割合（0〜1）。買い手の内訳の記録が無い時は null（評価額は、買い手が 1 人の場合として数える）。 */
  topBuyerShare: number | null;
};
/** 何も記録が無い個体。 */
export const NOAH_RECORD_EMPTY: NoahRecord = Object.freeze({ kind: 'net', runs: 0, accepted: 0, minutes: null, costYen: null, ownerMinutes: null, users: 0, returning: 0, endorsed: 0, monthlyNetYen: Object.freeze([]), ratingSum: 0, ratingCount: 0, paperDailyReturns: Object.freeze([]), topBuyerShare: null });

/** 記録の誤り（無ければ空）。誤りのある記録は、数えない。 */
export function noahRecordProblems(record: NoahRecord): string[] {
  const problems: string[] = [];
  const count = (value: number) => Number.isSafeInteger(value) && value >= 0;
  if (!(record.kind in NOAH_OUTCOME_LABELS)) problems.push('成果の種類が違います。');
  if (!count(record.runs) || !count(record.accepted) || record.accepted > record.runs) problems.push('合格した回数は、動いた回数より多くできません。');
  if (![record.minutes, record.costYen, record.ownerMinutes].every((value) => value === null || (Number.isFinite(value) && value >= 0))) problems.push('時間・費用・手間は、0 以上の数です（記録が無い時は null）。');
  if (!count(record.users) || !count(record.returning) || record.returning > record.users) problems.push('また使った人の数は、使った人の数より多くできません。');
  if (!count(record.endorsed) || record.endorsed > record.users) problems.push('王冠を付けた人の数は、使った人の数より多くできません。');
  if (record.monthlyNetYen.length > 240 || !record.monthlyNetYen.every((value) => Number.isFinite(value))) problems.push('月ごとの純収入は、240 か月までの数です。');
  if (!count(record.ratingCount) || !Number.isFinite(record.ratingSum) || record.ratingSum < record.ratingCount || record.ratingSum > record.ratingCount * 5) problems.push('評価の合計は、件数 × 1 〜 件数 × 5 の間です。');
  if (record.paperDailyReturns.length > 5000 || !record.paperDailyReturns.every((value) => Number.isFinite(value) && value > -1)) problems.push('検証売買の成績は、5000 日までの、-100 % より大きい数です。');
  if (record.topBuyerShare !== null && !(record.topBuyerShare >= 0 && record.topBuyerShare <= 1)) problems.push('買い手の偏りは、0〜1 です（記録が無い時は null）。');
  return problems;
}

// ---------------------------------------------------------------------------
// 式の部品
// ---------------------------------------------------------------------------

const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));
const mean = (values: readonly number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0);
/** ゆれ（標本の標準偏差）。2 つより少ない時は 0。 */
const spreadOf = (values: readonly number[]) => {
  if (values.length < 2) return 0;
  const center = mean(values);
  return Math.sqrt(values.reduce((sum, value) => sum + (value - center) ** 2, 0) / (values.length - 1));
};
/** 上から 2 けたに丸める（試算なので、細かい数を出さない）。 */
const round2 = (x: number) => (x === 0 || !Number.isFinite(x) ? 0 : Number(x.toPrecision(2)));
const tier = (value: number, steps: readonly number[]): 0 | 1 | 2 | 3 => (steps.filter((step) => value >= step).length as 0 | 1 | 2 | 3);
const topTier = (top: number, steps: readonly number[]): 0 | 1 | 2 | 3 => (steps.filter((step) => top <= step).length as 0 | 1 | 2 | 3);
const yen = (x: number) => `¥${Math.round(x).toLocaleString('en-US')}`;

/** レベル。合格した回数が、レベルの 3 乗に届くと上がる（1 回で 1、8 回で 2、1,000 回で 10、100 万回で 100）。 */
export function noahLevel(accepted: number): { level: number; next: number | null } {
  let level = 1;
  while (level < 100 && (level + 1) ** 3 <= accepted) level += 1;
  return { level, next: level < 100 ? (level + 1) ** 3 : null };
}

/**
 * ウィルソンの下限。「total 回のうち success 回」という割合を、回数が少ないほど低く見る。
 * 5 回中 5 回（100 %）より、50 回中 48 回（96 %）の方が上になる。
 */
export function noahWilson(success: number, total: number, z: number = NOAH_WORTH_RULES.z): number {
  if (!(total > 0)) return 0;
  const p = clamp(success / total, 0, 1), z2 = z * z;
  return clamp((p + z2 / (2 * total) - z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / (1 + z2 / total), 0, 1);
}

/** 評価（星）の、割り引いた平均。件数が少ない間は、「ふつうの評価」へ寄せる。 */
export function noahBayesRating(sum: number, count: number, rules: { priorCount: number; priorMean: number } = NOAH_WORTH_RULES.rating): number {
  return (sum + rules.priorCount * rules.priorMean) / (count + rules.priorCount);
}

/**
 * 検証売買の成績。平均 ÷ ゆれ × √(1 年の営業日)。短い期間は 0 へ寄せる。日数が足りない時は 0。
 * ゆれが、ほぼ 0（1 日に 0.0001 % より小さい）の記録も 0 にする（割り算の答えが、意味の無い大きさになるため。本物の売買の記録なら、こうはならない）。
 */
export function noahPaperScore(daily: readonly number[], rules: { priorDays: number; minDays: number; yearDays: number } = NOAH_WORTH_RULES.paper): { score: number; days: number; drawdown: number } {
  const days = daily.length, swing = spreadOf(daily);
  let peak = 1, value = 1, drawdown = 0;
  for (const change of daily) { value *= 1 + change; peak = Math.max(peak, value); drawdown = Math.max(drawdown, 1 - value / peak); }
  const raw = days >= rules.minDays && swing > 1e-6 ? (mean(daily) / swing) * Math.sqrt(rules.yearDays) : 0;
  return { score: raw * (days / (days + rules.priorDays)), days, drawdown };
}

/** 同じ分野の中で、上から何割か（1 位なら 1 ÷（相手の数 + 1））。 */
export function noahRankTop(value: number, peers: readonly number[]): number {
  return (1 + peers.filter((peer) => peer > value).length) / (peers.length + 1);
}

// ---------------------------------------------------------------------------
// 成果・能力値・理論値
// ---------------------------------------------------------------------------

export type NoahOutcome = {
  kind: NoahOutcomeKind; label: string; unit: string;
  /** 今の力（順位と点数に使う）。お金は直近 3 か月の平均。最近の成果ほど重く見る。 */
  now: number;
  /** 節目（メダル）に数える合計。 */
  total: number;
  /** 根拠の数（月数・評価の件数・日数）。 */
  n: number;
  score: number;
};
/** 成果。分野ごとに、意味のある数で見る。 */
export function noahOutcome(record: NoahRecord, rules: NoahWorthRules = NOAH_WORTH_RULES): NoahOutcome {
  const view = NOAH_OUTCOME_LABELS[record.kind];
  const logScore = (value: number, full: number, unit: number) => clamp((100 * Math.log10(1 + Math.max(0, value) / unit)) / Math.log10(1 + full / unit), 0, 100);
  if (record.kind === 'rating') {
    // 星の評価がある時は、星で数える。無い時は、使った人のうち王冠を付けた人の割合（少ない人数は割り引く）× 使った人。
    const stars = record.ratingCount > 0;
    const satisfied = stars
      ? (record.ratingCount * (noahBayesRating(record.ratingSum, record.ratingCount, rules.rating) - 1)) / 4
      : record.users * noahWilson(record.endorsed, record.users, rules.z);
    return { kind: 'rating', ...view, now: satisfied, total: satisfied, n: stars ? record.ratingCount : record.users, score: logScore(satisfied, rules.full.satisfied, 1) };
  }
  if (record.kind === 'paper') {
    const paper = noahPaperScore(record.paperDailyReturns, rules.paper);
    return { kind: 'paper', ...view, now: paper.score, total: paper.score > 0 ? paper.days : 0, n: paper.days, score: clamp((100 * paper.score) / rules.full.paper, 0, 100) };
  }
  const recent = mean(record.monthlyNetYen.slice(-3));
  return { kind: 'net', ...view, now: recent, total: record.monthlyNetYen.reduce((sum, value) => sum + value, 0), n: record.monthlyNetYen.length, score: logScore(recent, rules.full.netYen, 1000) };
}

/** 部品 1 つ（工程 1 つ）の実績。その合体のために書いた単位は、何も書かない（一番良い場合として数える）。 */
export type NoahStepRecord = { sure?: number; minutes?: number; costYen?: number; ownerMinutes?: number };
export type NoahTheory = { sure: number; minutes: number; costYen: number; ownerMinutes: number };
/**
 * 理論値。部品の実績から出る上限。
 * たしかさ: 全部の工程が通って初めて合格なので、部品のたしかさの掛け算より上には行けない。
 * 時間・費用・手間: 順に動かすので、部品の合計より下には行けない。
 * 実績のある部品が 1 つも無い時は、出さない（null）。実績の無い部品は、一番良い場合として数える（上限であることは変わらない）。
 */
export function noahTheory(steps: readonly NoahStepRecord[]): NoahTheory | null {
  if (!steps.some((step) => step.sure !== undefined || step.minutes !== undefined || step.costYen !== undefined || step.ownerMinutes !== undefined)) return null;
  return {
    sure: steps.reduce((product, step) => product * clamp(step.sure ?? 1, 0, 1), 1),
    minutes: steps.reduce((sum, step) => sum + Math.max(0, step.minutes ?? 0), 0),
    costYen: steps.reduce((sum, step) => sum + Math.max(0, step.costYen ?? 0), 0),
    ownerMinutes: steps.reduce((sum, step) => sum + Math.max(0, step.ownerMinutes ?? 0), 0),
  };
}

export const NOAH_STATS = ['outcome', 'sure', 'fast', 'cheap', 'hands', 'lasting'] as const;
export type NoahStatId = (typeof NOAH_STATS)[number];
export const NOAH_STAT_LABELS: Readonly<Record<NoahStatId, string>> = { outcome: '成果', sure: 'たしかさ', fast: 'はやさ', cheap: 'やすさ', hands: 'てまいらず', lasting: 'つづく力' };
export type NoahStat = {
  id: NoahStatId; label: string;
  /** 実績の値と単位（記録が無ければ null）。 */
  value: number | null; unit: string;
  /** 点数（0〜100）。記録が無ければ 0。 */
  score: number;
  /** 根拠の数。 */
  n: number;
  /** 理論値と、その点数（部品の実績から出る上限。出せない時は null）。 */
  theory: number | null; theoryScore: number | null;
};

/** 能力値（6 つ）。steps は、工程ごとの部品の実績（理論値を出す時だけ要る）。 */
export function noahStats(record: NoahRecord, steps: readonly NoahStepRecord[] = [], rules: NoahWorthRules = NOAH_WORTH_RULES): NoahStat[] {
  const outcome = noahOutcome(record, rules), theory = noahTheory(steps);
  // 記録が無い物（null）は、値も点数も出さない（0 分・0 円として、満点にしない）。
  const per = (total: number | null) => (total !== null && record.accepted > 0 ? total / record.accepted : null);
  const inverse = (value: number | null, half: number) => (value === null ? 0 : 100 / (1 + value / half));
  const minutes = per(record.minutes), cost = per(record.costYen), hands = per(record.ownerMinutes);
  return [
    { id: 'outcome', label: NOAH_STAT_LABELS.outcome, value: outcome.n > 0 ? outcome.now : null, unit: outcome.unit, score: outcome.score, n: outcome.n, theory: null, theoryScore: null },
    { id: 'sure', label: NOAH_STAT_LABELS.sure, value: record.runs > 0 ? record.accepted / record.runs : null, unit: '割合', score: 100 * noahWilson(record.accepted, record.runs, rules.z), n: record.runs, theory: theory ? theory.sure : null, theoryScore: theory ? 100 * theory.sure : null },
    { id: 'fast', label: NOAH_STAT_LABELS.fast, value: minutes, unit: '分/回', score: inverse(minutes, rules.half.minutes), n: record.accepted, theory: theory ? theory.minutes : null, theoryScore: theory ? inverse(theory.minutes, rules.half.minutes) : null },
    { id: 'cheap', label: NOAH_STAT_LABELS.cheap, value: cost, unit: '円/回', score: inverse(cost, rules.half.costYen), n: record.accepted, theory: theory ? theory.costYen : null, theoryScore: theory ? inverse(theory.costYen, rules.half.costYen) : null },
    { id: 'hands', label: NOAH_STAT_LABELS.hands, value: hands, unit: '分/回', score: inverse(hands, rules.half.ownerMinutes), n: record.accepted, theory: theory ? theory.ownerMinutes : null, theoryScore: theory ? inverse(theory.ownerMinutes, rules.half.ownerMinutes) : null },
    { id: 'lasting', label: NOAH_STAT_LABELS.lasting, value: record.users > 0 ? record.returning / record.users : null, unit: '割合', score: 100 * noahWilson(record.returning, record.users, rules.z), n: record.users, theory: null, theoryScore: null },
  ];
}

// ---------------------------------------------------------------------------
// 飾り（実績で身に着く物）
// ---------------------------------------------------------------------------

export type NoahGearContext = {
  /** 同じ分野・同じ成果の種類の、ほかの個体の「今の力」（はちまきの順位に使う）。 */
  peers?: readonly number[];
  /** 親の、血の割合とメダルの段（後光に使う）。 */
  pedigree?: readonly { share: number; medal: number }[];
  /** 珍しさが、上から何割か（わくに使う。分からない時は省く）。 */
  rarityTop?: number | null;
};
export type NoahGearReason = { key: keyof NoahGear; label: string; level: number; text: string };

/** 飾りを決める。なぜその飾りかを、文で返す（画面にそのまま出せる）。 */
export function noahEarnedGear(record: NoahRecord, context: NoahGearContext = {}, rules: NoahWorthRules = NOAH_WORTH_RULES): { gear: NoahGear; why: NoahGearReason[] } {
  const outcome = noahOutcome(record, rules);
  const medal = tier(outcome.total, rules.medal[record.kind]);
  const peers = context.peers ?? [];
  const ranked = peers.length >= rules.rank.minPeers && record.accepted >= rules.rank.minAccepted && outcome.now > 0;
  const top = ranked ? noahRankTop(outcome.now, peers) : 1;
  const rank = ranked ? topTier(top, rules.rank.top) : 0;
  const again = noahWilson(record.returning, record.users, rules.z);
  const scarf = tier(again, rules.scarf);
  const heir = (context.pedigree ?? []).reduce((sum, parent) => sum + parent.share * parent.medal, 0);
  const aura = tier(heir, rules.aura);
  const frame = context.rarityTop === null || context.rarityTop === undefined ? 0 : topTier(context.rarityTop, rules.frame);
  const item = record.accepted >= 1;
  const percent = (x: number) => `${Math.round(x * 1000) / 10} %`;
  const why: NoahGearReason[] = [
    { key: 'item', label: '持ち物', level: item ? 1 : 0, text: item ? '合格した実績が 1 回以上ある。' : 'まだ、合格した実績が無い。' },
    { key: 'medal', label: 'メダル', level: medal, text: `${outcome.label}の合計が ${record.kind === 'net' ? yen(outcome.total) : Math.round(outcome.total)}。節目は ${rules.medal[record.kind].map((step) => (record.kind === 'net' ? yen(step) : step)).join('・')}。` },
    { key: 'rank', label: 'はちまき', level: rank, text: ranked ? `同じ分野の ${peers.length + 1} 体の中で、上から ${percent(top)}。` : `順位は、比べる相手が ${rules.rank.minPeers} 体以上・合格が ${rules.rank.minAccepted} 回以上になってから出す。` },
    { key: 'scarf', label: 'えりまき', level: scarf, text: `使った ${record.users} 人のうち、${record.returning} 人がまた使った（少ない人数を割り引いて ${percent(again)}）。` },
    { key: 'aura', label: '後光', level: aura, text: `親のメダルの段を、血の割合で平均すると ${Math.round(heir * 100) / 100}。` },
    { key: 'frame', label: 'わく', level: frame, text: frame || (context.rarityTop !== null && context.rarityTop !== undefined) ? `珍しさは、上から ${percent(context.rarityTop ?? 1)}。` : '珍しさの順位は、まだ出していない。' },
  ];
  return { gear: { item, medal, rank, scarf, aura, frame }, why };
}

// ---------------------------------------------------------------------------
// 珍しさ（形質ごとの出にくさを足す）
// ---------------------------------------------------------------------------

export type NoahTrait = { key: string; label: string; value: string };
const generationBand = (generation: number) => (generation >= 10 ? '10 代目より先' : generation >= 5 ? '5〜9 代目' : generation >= 3 ? '3〜4 代目' : `${generation} 代目`);

/** 個体の形質（珍しさを数える項目）。姿から決まる物と、飾りから決まる物。 */
export function noahTraits(phenotype: NoahPhenotype, gear: NoahGear = {}): NoahTrait[] {
  const seated = phenotype.species.filter((item) => item.seats > 0);
  const lines = new Map(phenotype.lines.map((item) => [item.line, item]));
  const traits: NoahTrait[] = [
    { key: 'kind', label: '動物の組み合わせ', value: phenotype.kind },
    { key: 'face', label: '顔', value: phenotype.slots.head.species },
    { key: 'animals', label: '姿に出ている動物の数', value: String(seated.length) },
    { key: 'families', label: '科の数', value: String(new Set(seated.map((item) => noahCreatureSpecies(item.id).family)).size) },
    { key: 'tone', label: '体の色あい', value: lines.get(phenotype.slots.color1.line)?.innate.tone ?? 'plain' },
    { key: 'mark', label: '印', value: lines.get(phenotype.slots.pattern.line)?.innate.mark ?? 'none' },
    { key: 'generation', label: '代', value: generationBand(phenotype.generation) },
  ];
  for (const [key, label] of [['medal', 'メダル'], ['rank', 'はちまき'], ['scarf', 'えりまき'], ['aura', '後光']] as const) traits.push({ key, label, value: String(gear[key] ?? 0) });
  return traits;
}

/** 今いる個体の、形質ごとの数（国勢調査のような表）。 */
export type NoahCensus = { total: number; counts: ReadonlyMap<string, number> };
export function noahCensus(population: readonly (readonly NoahTrait[])[]): NoahCensus {
  const counts = new Map<string, number>();
  for (const traits of population) for (const trait of traits) counts.set(`${trait.key}=${trait.value}`, (counts.get(`${trait.key}=${trait.value}`) ?? 0) + 1);
  return { total: population.length, counts };
}

export type NoahRarity = {
  /** 出にくさの合計（ビット）。大きいほど珍しい。 */
  bits: number;
  parts: { key: string; label: string; value: string; count: number; share: number; bits: number }[];
  /** この「動物の組み合わせ」を持つ個体が、まだ 1 体もいない（世界で初めて）。 */
  first: boolean;
};
/**
 * 珍しさ。形質ごとに「その値を持つ個体の割合」を出し、出にくさ（−log2 割合）を足す。
 * census は、この個体を入れる前の表。まだ 1 体もいない値は、（0 + 1）÷（全体 + 2）として数える（0 で割らない）。
 */
export function noahRarity(traits: readonly NoahTrait[], census: NoahCensus): NoahRarity {
  const parts = traits.map((trait) => {
    const count = census.counts.get(`${trait.key}=${trait.value}`) ?? 0;
    const share = (count + 1) / (census.total + 2);
    return { ...trait, count, share, bits: -Math.log2(share) };
  });
  return { bits: parts.reduce((sum, part) => sum + part.bits, 0), parts, first: (census.counts.get(`kind=${traits.find((trait) => trait.key === 'kind')?.value ?? ''}`) ?? 0) === 0 };
}

// ---------------------------------------------------------------------------
// 試算の評価額（純収益 ÷ 利回り）
// ---------------------------------------------------------------------------

export type NoahValuation = {
  /** 試算できたか。できない時は、理由。 */
  ok: boolean; reason: string | null;
  /** 根拠。record = 自分の実績。pedigree = 親の実績からの見込みだけ。mixed = 両方。none = 無し。 */
  basis: 'record' | 'pedigree' | 'mixed' | 'none';
  /** 記録の月数、自分の月の純収入（直近 12 か月までの平均）、親からの見込み（月）、合わせた見込み（月）。 */
  months: number; ownMonthlyYen: number; pedigreeMonthlyYen: number; expectedMonthlyYen: number;
  /** 自分の実績を信じる重さ（0〜1）。 */
  trust: number;
  /** 年数（純収益の何年ぶんか）と、利回り（1 ÷ 年数）。 */
  years: number; yieldRate: number;
  /** 試算の評価額（下・中・上）。上から 2 けたに丸めた円。 */
  lowYen: number; midYen: number; highYen: number;
  /** 今の月の純収入の半分以上を、直近から続けて稼いだ月数（長く続いた記録の上乗せに使う）。 */
  tenureMonths: number;
  /** 急な伸びとして数えなかった額（直近 3 か月の、1 か月あたり）。抑えていない時は 0。 */
  spikeCutMonthlyYen: number;
  /** 持ち主の手間を、お金に直して引いた額（1 か月あたり）。手間の記録が無い時は 0（引いていない）。 */
  laborMonthlyYen: number;
  /** 根拠の文（画面にそのまま出せる）。 */
  notes: string[];
};

/** 評価額に足す、任意の記録。どれも、無い時は第 1 版と同じ答えになる。 */
export type NoahValuationExtras = {
  /** 持ち主の手間（1 か月あたりの分。直近 12 か月までの平均）。記録が無い時は null か、省く。 */
  ownerMinutesPerMonth?: number | null;
  /** 評価額の元から外した、関係者からの入金（直近 12 か月の合計、円）。根拠の文に出すだけ（monthlyNetYen は、もう外した後の数を渡す）。 */
  excludedRelatedYen?: number;
};

/**
 * 試算の評価額。不動産の収益還元法（直接還元法）と同じ形: 評価額 = 1 年の純収益 ÷ 利回り = 1 年の純収益 × 年数。
 * - 純収益: 確かめられた月の純収入（直近 12 か月までの平均）。記録が短い間は、親の実績からの見込み（× inherit）と混ぜる。
 *   自分の実績を信じる重さは √（月数 ÷ 12）。12 か月で 1（保険の料率の決め方と同じ形）。
 * - 年数: 基本は 2.3 年。月ごとのゆれ・買い手の偏り・下がり方が大きいほど短い。長く安定した記録は少し長い。記録が短い間は、下限へ寄せる。
 * - 急な伸び（第 2 版）: 記録が 6 か月からある時、直近 3 か月の平均が、その前の 9 か月までの平均の 2 倍を超えたら、2 倍までしか数えない。
 *   売りに出す前に、入金を作って値を上げる事への守り。伸びが本物なら、3 か月たてば「その前の月」に入って、数えられる。
 * - 持ち主の手間（第 2 版）: 記録がある時だけ、1 時間 1,500 円で引く（不動産の純収益が、管理の費用を引いた後の数である事と同じ）。
 * - 長く続いた記録（第 2 版）: 今の月の純収入の半分以上を、直近から続けて稼いだ月数を数える。24 か月を超えた 1 か月ごとに 0.05 年を足す。一番上は 4.5 年。
 * pedigree は、親ごとの血の割合と、その親の見込み（月）。
 * monthlyNetYen に何を渡すかは、呼ぶ側が決める。売買（名義の売り買い）では「名義に入った額 − 持ち主の費用」を渡す（docs/noah/agent-market.md の 3 章）。
 */
export function noahValuation(record: Pick<NoahRecord, 'monthlyNetYen' | 'topBuyerShare'> & NoahValuationExtras, pedigree: readonly { share: number; expectedMonthlyYen: number }[] = [], rules: NoahWorthRules = NOAH_WORTH_RULES): NoahValuation {
  const rule = rules.value;
  const months = record.monthlyNetYen.length;
  // 急な伸びを抑える（直近 3 か月の平均を、その前の月の平均の cap 倍までに）。
  let series: readonly number[] = record.monthlyNetYen, spikeCutMonthlyYen = 0;
  if (months >= rule.spike.minMonths) {
    const last = series.slice(-3), base = mean(series.slice(-3 - rule.spike.window, -3)), top = mean(last);
    if (base > 0 && top > rule.spike.cap * base) {
      const scale = (rule.spike.cap * base) / top;
      series = [...series.slice(0, -3), ...last.map((value) => value * scale)];
      spikeCutMonthlyYen = top - rule.spike.cap * base;
    }
  }
  const recent = series.slice(-12);
  // 持ち主の手間（記録がある時だけ引く。無い時は 0 円として引かず、根拠の文にも書かない。呼ぶ側が、紙に「記録なし」と出す）。
  const minutes = record.ownerMinutesPerMonth;
  const laborMonthlyYen = typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0 ? (minutes / 60) * rule.laborYenPerHour : 0;
  const own = mean(recent) - laborMonthlyYen, swingYen = spreadOf(recent);
  const fromParents = Math.max(0, pedigree.reduce((sum, parent) => sum + parent.share * parent.expectedMonthlyYen, 0));
  const trust = Math.min(1, Math.sqrt(months / rule.fullMonths));
  const expected = trust * own + (1 - trust) * rule.inherit * fromParents;
  const basis: NoahValuation['basis'] = months > 0 && fromParents > 0 && trust < 1 ? 'mixed' : months > 0 ? 'record' : fromParents > 0 ? 'pedigree' : 'none';
  const empty = { basis, months, ownMonthlyYen: own, pedigreeMonthlyYen: fromParents, expectedMonthlyYen: Math.max(0, expected), trust, years: 0, yieldRate: 0, lowYen: 0, midYen: 0, highYen: 0, tenureMonths: 0, spikeCutMonthlyYen, laborMonthlyYen };
  if (basis === 'none') return { ok: false, reason: '確かめられた入金の記録が無く、親の実績も無いので、試算できません。', ...empty, notes: [] };
  if (!(expected > 0)) return { ok: false, reason: '入金が費用を上回っていないので、試算の評価額は出しません。', ...empty, notes: [] };

  // 年数（利回りの逆数）。
  const swing = own > 0 && recent.length >= 3 ? Math.min(1, swingYen / own) : 0;
  // 買い手の内訳の記録が無い時は、買い手が 1 人の場合として数える（分からない危なさを、無い事にしない）。
  const buyerKnown = record.topBuyerShare !== null;
  const oneBuyer = buyerKnown ? clamp(record.topBuyerShare ?? 1, 0, 1) : 1;
  const before = months >= 6 ? mean(series.slice(-6, -3)) : 0, after = months >= 6 ? mean(series.slice(-3)) : 0;
  const decline = before > 0 && after < before ? Math.min(1, (before - after) / before) : 0;
  // 続いた月数: 直近から数えて、今の月の純収入（手間を引く前の平均）の floor 倍以上を稼いだ月が、何か月続いているか。
  const level = mean(recent);
  let tenureMonths = 0;
  if (level > 0) for (let index = series.length - 1; index >= 0 && series[index]! >= rule.long.floor * level; index -= 1) tenureMonths += 1;
  const steadyOn = tenureMonths >= rule.steady.months && swing <= rule.steady.swing && oneBuyer <= rule.steady.oneBuyer && decline === 0;
  const extraMonths = steadyOn ? tenureMonths - rule.steady.months : 0;
  const steady = steadyOn ? rule.steady.years + rule.long.perMonth * extraMonths : 0;
  const ceiling = steadyOn ? Math.min(rule.long.maxYears, rule.maxYears + rule.long.perMonth * extraMonths) : rule.maxYears;
  const proven = clamp(rule.years * (1 - rule.swing * swing) * (1 - rule.oneBuyer * oneBuyer) * (1 - rule.decline * decline) + steady, rule.minYears, ceiling);
  const years = rule.minYears + (proven - rule.minYears) * trust;

  // 幅: 月ごとのゆれから来る分と、親からの見込みの不確かさ。年数にも上下の幅を付ける。
  const around = (recent.length >= 2 ? (swingYen / Math.sqrt(recent.length)) * trust : 0) + (1 - trust) * rule.inherit * fromParents * rule.spread.pedigree;
  const mid = expected * 12 * years;
  const low = Math.max(0, expected - around) * 12 * years * (1 - rule.spread.years), high = (expected + around) * 12 * years * (1 + rule.spread.years);
  const notes = [
    months > 0 ? `自分の実績: 直近 ${recent.length} か月の、確かめられた入金 − 費用の平均は、月 ${yen(own)}（記録は ${months} か月）。` : '自分の実績: まだ無い。',
    ...(spikeCutMonthlyYen > 0 ? [`急な伸び: 直近 3 か月の平均が、その前の月の平均の ${rule.spike.cap} 倍を超えたので、超えた分（月 ${yen(spikeCutMonthlyYen)}）は、まだ数えていない。3 か月続けば、数える。`] : []),
    ...(laborMonthlyYen > 0 ? [`持ち主の手間: 月 ${Math.round(minutes ?? 0)} 分を、1 時間 ${yen(rule.laborYenPerHour)} で、月 ${yen(laborMonthlyYen)} として引いた。`] : []),
    ...((record.excludedRelatedYen ?? 0) > 0 ? [`関係者からの入金: 直近 12 か月の ${yen(record.excludedRelatedYen ?? 0)} は、数えていない（持ち主・作った人・その関係者の支払い）。`] : []),
    ...(fromParents > 0 && trust < 1 ? [`親の実績からの見込み: 月 ${yen(fromParents)}（血の割合で平均）。その ${Math.round(rule.inherit * 100)} % だけを数える。`] : []),
    `自分の実績を信じる重さ: ${Math.round(trust * 100)} %（記録が ${rule.fullMonths} か月たまると 100 %）。合わせた見込みは、月 ${yen(expected)}。`,
    `年数: ${Math.round(years * 100) / 100} 年（基本 ${rule.years} 年。月ごとのゆれ ${Math.round(swing * 100)} %・一番大きい買い手 ${buyerKnown ? `${Math.round(oneBuyer * 100)} %` : '記録なし（1 人として数える）'}・直近の下がり ${Math.round(decline * 100)} %${steady ? `・今の半分以上を ${tenureMonths} か月続けた記録の上乗せ +${Math.round(steady * 100) / 100} 年` : ''}）。利回りにすると、年 ${Math.round(100 / years)} %。`,
    `試算の評価額 = 月の見込み × 12 × 年数 = ${yen(round2(mid))}（幅 ${yen(round2(low))} 〜 ${yen(round2(high))}）。実際の値段は、売る人と買う人が決める。`,
  ];
  return { ok: true, reason: null, basis, months, ownMonthlyYen: own, pedigreeMonthlyYen: fromParents, expectedMonthlyYen: expected, trust, years, yieldRate: 1 / years, lowYen: round2(low), midYen: round2(mid), highYen: round2(high), tenureMonths, spikeCutMonthlyYen, laborMonthlyYen, notes };
}

// ---------------------------------------------------------------------------
// 売買の計算（手取り・利回り・元を取る月数）。お金は動かさない。数を出すだけ。
// ---------------------------------------------------------------------------

export type NoahDeal = {
  /** 買い手が払う合計（値段 ＋ 買い手が払う手数料）と、売り手の手取り（値段 − 売り手が払う手数料）。 */
  buyerPaysYen: number; sellerGetsYen: number;
  /** 売り手の手取りは、今の月の純収入の何か月ぶんか（売らずに持てば、その月数で同じ額が入る）。月の純収入が 0 以下の時は null。 */
  sellerMonths: number | null;
  /** 買い手の、元を取る月数（買い手が払う合計 ÷ 月の純収入。今の入金が続いた時）。月の純収入が 0 以下の時は null。 */
  paybackMonths: number | null;
  /** 買い手の利回り（年）。表 = 費用を引く前の入金 ÷ 払う合計。実 = 純収入 ÷ 払う合計。月の入金が無い時は null。 */
  grossYield: number | null; netYield: number | null;
  /** 値段は、月の純収入の何年ぶんか。 */
  years: number | null;
};

/**
 * 売買の計算。値段と手数料と、月の入金から、売り手の手取りと、買い手の利回りを出す。
 * feeYen と payer は、帳簿の決まり（アキラ決済の設定）から、呼ぶ側が渡す。この関数は、率を持たない。
 * monthlyGrossYen は、費用を引く前の月の入金（名義に入った額）。monthlyNetYen は、費用と手間を引いた後（評価額の「月の見込み」）。
 */
export function noahDeal(input: { priceYen: number; feeYen: number; payer: 'seller' | 'buyer'; monthlyNetYen: number; monthlyGrossYen?: number }): NoahDeal {
  const price = Math.max(0, input.priceYen), fee = Math.max(0, input.feeYen);
  const buyerPaysYen = price + (input.payer === 'buyer' ? fee : 0), sellerGetsYen = Math.max(0, price - (input.payer === 'seller' ? fee : 0));
  const net = input.monthlyNetYen, gross = input.monthlyGrossYen ?? input.monthlyNetYen;
  const positive = net > 0 && buyerPaysYen > 0;
  return {
    buyerPaysYen, sellerGetsYen,
    sellerMonths: net > 0 ? sellerGetsYen / net : null,
    paybackMonths: positive ? buyerPaysYen / net : null,
    grossYield: gross > 0 && buyerPaysYen > 0 ? (gross * 12) / buyerPaysYen : null,
    netYield: positive ? (net * 12) / buyerPaysYen : null,
    years: net > 0 ? price / (net * 12) : null,
  };
}

// ---------------------------------------------------------------------------
// まとめ（札 1 枚に出す物）
// ---------------------------------------------------------------------------

export type NoahWorthContext = NoahGearContext & {
  /** 工程ごとの部品の実績（理論値に使う）。 */
  steps?: readonly NoahStepRecord[];
  /** 親の、血の割合・メダルの段・見込み（月の純収入）。後光と評価額に使う。 */
  parents?: readonly { share: number; medal: number; expectedMonthlyYen: number }[];
};
export type NoahWorth = {
  version: typeof NOAH_WORTH_VERSION;
  level: number; nextLevelAt: number | null;
  outcome: NoahOutcome;
  stats: NoahStat[];
  /** 6 つの点数の合計（0〜600）。 */
  total: number;
  gear: NoahGear; why: NoahGearReason[];
  valuation: NoahValuation;
  /** 記録の誤り。誤りがある時は、何も数えない（空の記録として扱う）。 */
  problems: string[];
};

/** 個体 1 つの、成長と評価をまとめて出す。 */
export function noahWorth(record: NoahRecord, context: NoahWorthContext = {}, rules: NoahWorthRules = NOAH_WORTH_RULES): NoahWorth {
  const problems = noahRecordProblems(record);
  const counted = problems.length ? { ...NOAH_RECORD_EMPTY, kind: record.kind in NOAH_OUTCOME_LABELS ? record.kind : 'net' } : record;
  const { level, next } = noahLevel(counted.accepted);
  const stats = noahStats(counted, context.steps ?? [], rules);
  const pedigree = context.pedigree ?? context.parents?.map((parent) => ({ share: parent.share, medal: parent.medal }));
  const { gear, why } = noahEarnedGear(counted, { peers: context.peers, pedigree, rarityTop: context.rarityTop }, rules);
  return {
    version: NOAH_WORTH_VERSION, level, nextLevelAt: next,
    outcome: noahOutcome(counted, rules), stats, total: Math.round(stats.reduce((sum, stat) => sum + stat.score, 0)),
    gear, why, valuation: noahValuation(counted, context.parents ?? [], rules), problems,
  };
}
