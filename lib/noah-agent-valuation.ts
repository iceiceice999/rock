/**
 * 試算の評価額の段 1（codex/tasks/203 の 3.1〜3.3・3.6）。審査者だけが見る数を作る、通信も保存もしない関数。
 * 式そのものは lib/noah-agent-worth.ts の noahValuation（第 2 版）。ここでは、式に渡す月ごとの数と、親からの見込みと、検算を作る。
 * 設計は docs/noah/agent-market.md の 3 章と、docs/noah/agent-genome.md の 7 章。
 *
 * 決まり:
 * - 入金の数え方は、Eve のファンドと同じ eveAgentRevenue だけを使う（数え方を 2 つ作らない）。
 * - 月は日本時間。締まっていない月・最初の仕事より前の月・照合待ちの仕事がある月は、並べない（0 円にしない）。
 * - 親からの見込みは、血の割合（noahBlood）で平均する。同じ個体の前の版は、親に数えない。
 * - 検算は、その月より前の月だけで見込みを出し、その月の実績と比べる。採点は eveFundScore（新しい採点の式を作らない）。
 * お金を動かす処理・売りに出す処理・持ち主を替える処理は、ここには無い。
 */
import { eveAgentRevenue, eveJstMonthRange, type EveRevenueWork } from './eve-fund-revenue.ts';
import { eveFundCalibration, eveFundScore, type EveFundQuantiles, type EveFundScore } from './eve-fund.ts';
import { NOAH_WORTH_RULES, noahValuation, type NoahRecord, type NoahValuation, type NoahValuationExtras, type NoahWorthRules } from './noah-agent-worth.ts';
import { noahBlood, noahFractionNumber, noahGenomeLine, type NoahGenome, type NoahGenomeLookup } from './noah-genome.ts';
import { teikibinMonthOf } from './noah-teikibin.ts';

/**
 * 第 1 版の決まり（task 203 の 3.6）。急な伸びを抑えない。続いた月数を、記録の月数と同じにする（floor を −∞）。年数の上乗せを月で伸ばさない。
 * 第 1 版と同じ答えになる事は、tests/noah-agent-worth.test.mjs の最後の検査と、tests/noah-agent-valuation.test.mjs が確かめる。
 */
export const NOAH_WORTH_RULES_V1: NoahWorthRules = {
  ...NOAH_WORTH_RULES,
  value: { ...NOAH_WORTH_RULES.value, spike: { minMonths: Infinity, window: 9, cap: 2 }, long: { perMonth: 0, maxYears: NOAH_WORTH_RULES.value.maxYears, floor: -Infinity } },
};

/** 検算の幅（P10・P90 を、見込みから、月ごとのゆれの何倍離すか）。候補（task 203 の 3.3）。 */
export const NOAH_BACKTEST_Z = 1.28;

/** 式に渡す記録（月ごとの数と、任意の記録）。 */
export type NoahValuationInput = Pick<NoahRecord, 'monthlyNetYen' | 'topBuyerShare'> & NoahValuationExtras;

export type NoahMonthlyNet = {
  /** 並べた月（古い順）。netYen と同じ並び。 */
  months: string[];
  /** その月の、確かめた入金 − 費用 − 作者の分（全部の版の合計）。 */
  netYen: number[];
  /** 照合待ちの仕事がある月（並べていない。0 円でもない）。 */
  pendingMonths: string[];
};

const nextMonth = (month: string) => {
  const [year, number] = month.split('-').map(Number);
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`;
};

/**
 * 個体（全部の版）の、締まった月ごとの純収入（task 203 の 3.1）。
 * - 月は日本時間。until を含む月（まだ締まっていない月）と、その後の月は並べない。
 * - その個体の最初の仕事を受け付けた月から並べる（まだ使われていない月を、0 円として数えない）。
 * - 照合待ちの仕事がある月は pendingMonths に入れ、netYen には並べない（後で確定したら並ぶ）。
 * - 確定した仕事も照合待ちも無い月（使われ始めた後の、入金が無かった月・止めていた月）は、0 円として並べる。
 * - 数え方は eveAgentRevenue だけ（版ごとの答えを足す）。
 */
export function noahMonthlyNet(works: readonly EveRevenueWork[], agentId: string, until: number): NoahMonthlyNet {
  const mine = works.filter((work) => work.agentId === agentId);
  const result: NoahMonthlyNet = { months: [], netYen: [], pendingMonths: [] };
  const starts = mine.map((work) => work.createdAt).filter(Number.isFinite);
  if (!starts.length) return result;
  for (let month = teikibinMonthOf(Math.min(...starts)); ; month = nextMonth(month)) {
    const { start, end } = eveJstMonthRange(month);
    if (end > until) break;
    const revenue = eveAgentRevenue(mine, { from: start, to: end });
    if (revenue.some((row) => row.pendingWorks > 0)) {
      result.pendingMonths.push(month);
      continue;
    }
    const net = revenue.reduce((total, row) => total + row.netYen, 0);
    if (!Number.isSafeInteger(net)) throw new RangeError('noah_valuation_amount_out_of_range');
    result.months.push(month);
    result.netYen.push(net);
  }
  return result;
}

/** 親からの見込みの 1 行（画面の根拠に出す）。 */
export type NoahPedigreeEntry = { ref: string; line: string; share: number; expectedMonthlyYen: number };

/**
 * 親からの見込みを入れた、試算の評価額（task 203 の 3.2）。
 * - 親の月の見込みは、親の個体の noahValuation(...).expectedMonthlyYen。親から先に計算する（memo に残すので、同じ親は 1 回だけ）。
 * - 親と割合は、血の割合（noahBlood）。自分の単位と、同じ個体の前の版から受け継いだ単位は、親に数えない。
 * - recordOf は、個体の名前（版を除く。組み合わせなら id、部品なら「p:ref」）から、式に渡す記録を返す。記録が無い個体は null。
 *   部品の Agent は、自分の入金の記録が無い（入金は組み合わせに付く）ので、見込みは 0 円になる。部品の取り分から出す事は、まだしない。
 * - 循環は、noahBlood が止める（記録の検査 noahGenomeVerify と同じ）。
 */
export function noahPedigreeValuation(
  genome: NoahGenome,
  lookup: NoahGenomeLookup,
  recordOf: (line: string) => NoahValuationInput | null,
  rules: NoahWorthRules = NOAH_WORTH_RULES,
  memo: Map<string, NoahValuation> = new Map(),
): { valuation: NoahValuation; pedigree: NoahPedigreeEntry[] } {
  const line = noahGenomeLine(genome.ref);
  const pedigree: NoahPedigreeEntry[] = [];
  for (const [ref, share] of noahBlood(genome, lookup)) {
    const parentLine = noahGenomeLine(ref);
    if (parentLine === line) continue;
    const parent = lookup(ref);
    if (!parent) continue;
    let held = memo.get(ref);
    if (!held) {
      held = noahPedigreeValuation(parent, lookup, recordOf, rules, memo).valuation;
      memo.set(ref, held);
    }
    pedigree.push({ ref, line: parentLine, share: noahFractionNumber(share), expectedMonthlyYen: held.expectedMonthlyYen });
  }
  const record = recordOf(line) ?? { monthlyNetYen: [], topBuyerShare: null };
  return { valuation: noahValuation(record, pedigree, rules), pedigree };
}

export type NoahBacktestSummary = {
  /** 答え合わせした月の数と、当たった数・割合（10%〜90% の幅に入った）。 */
  months: number; hits: number; hitRate: number | null;
  /** 誤差（実績 − 見込み）の絶対値の平均と、ピンボール損失の平均。1 円未満は四捨五入。月が無ければ null。 */
  meanAbsErrorYen: number | null; meanPinballYen: number | null;
};
export type NoahBacktestRow = { index: number; quantiles: EveFundQuantiles; naive: EveFundQuantiles; score: EveFundScore; naiveScore: EveFundScore };
export type NoahBacktest = {
  /** 式の見込み（noahValuation の月の見込み）。 */
  formula: NoahBacktestSummary;
  /** 一番単純な見込み（前の月と同じ額。幅は式と同じ）。 */
  naive: NoahBacktestSummary;
  /** 式の方が、ピンボール損失が小さいか。同じなら false。月が無ければ null。 */
  formulaBetter: boolean | null;
  rows: NoahBacktestRow[];
};

const sampleSpread = (values: readonly number[]) => {
  if (values.length < 2) return 0;
  const center = values.reduce((total, value) => total + value, 0) / values.length;
  return Math.sqrt(values.reduce((total, value) => total + (value - center) ** 2, 0) / (values.length - 1));
};
const summary = (scores: readonly EveFundScore[]): NoahBacktestSummary => {
  const c = eveFundCalibration(scores);
  return { months: c.resolved, hits: c.hits, hitRate: c.resolved ? c.hits / c.resolved : null, meanAbsErrorYen: c.meanAbsErrorYen, meanPinballYen: c.meanPinballYen };
};

/**
 * 式の当たり外れ（検算。task 203 の 3.3・3.6 の 3）。4 か月目から後の月ごとに、その月より前の月だけで noahValuation を計算し、
 * 月の見込み（P50）と、その月の実績を比べる。後から分かった事を、前の見込みに混ぜない。
 * - 幅: P10 ＝ 見込み − 1.28 × ゆれ、P90 ＝ 見込み ＋ 1.28 × ゆれ（ゆれは、その時点の直近 12 か月までの標本の標準偏差）。円に丸める。
 * - 比べる相手: 前の月と同じ額（幅は式と同じ）。
 * - rules に NOAH_WORTH_RULES_V1 を渡すと、第 1 版の検算になる。買い手の内訳は渡さない（月の見込みには効かない）。
 */
export function noahValuationBacktest(netYen: readonly number[], rules: NoahWorthRules = NOAH_WORTH_RULES): NoahBacktest {
  const rows: NoahBacktestRow[] = [];
  for (let index = 3; index < netYen.length; index += 1) {
    const history = netYen.slice(0, index);
    if (history.length < 3) continue;
    const p50 = noahValuation({ monthlyNetYen: history, topBuyerShare: null }, [], rules).expectedMonthlyYen;
    const band = NOAH_BACKTEST_Z * sampleSpread(history.slice(-12));
    const around = (center: number): EveFundQuantiles => ({ p10Yen: Math.round(center - band), p50Yen: Math.round(center), p90Yen: Math.round(center + band) });
    const quantiles = around(p50), naive = around(history[history.length - 1]!);
    const actual = netYen[index]!;
    rows.push({ index, quantiles, naive, score: eveFundScore(quantiles, actual), naiveScore: eveFundScore(naive, actual) });
  }
  const formula = summary(rows.map((row) => row.score)), naive = summary(rows.map((row) => row.naiveScore));
  return {
    formula, naive, rows,
    formulaBetter: formula.meanPinballYen === null || naive.meanPinballYen === null ? null : formula.meanPinballYen < naive.meanPinballYen,
  };
}
