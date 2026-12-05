/**
 * Eve のファンドの、お金を動かさない段（PAPER）。指示書 4.11。設計: docs/services/eve-noah-agent-fund.md の 2026-12-04 の節。
 *
 * - 見込み: Agent ごとの「1 人 1 か月あたりの平均の稼ぎ」。確定した人月だけの平均（0 円と赤字も入れる）。
 *   照合待ちの人月は 0 円にせず、別に数える（docs/noah/spec-110-shelf.md の「平均収益の計算」）。
 * - 予測: 「この Agent は次の 30 日でいくら稼ぐか」を、賭け金・景品・換金・持分の無い形で記録し、期日の後に実績で答え合わせをする。
 *   答え合わせは、10%・50%・90% の値と実績の差（当たり＝10%〜90% の幅に入った、誤差＝実績 − 50% の値、ピンボール損失）。
 * - 値段・評価: 確かめた実収益・準備金・実績（確定した仕事の数）だけで決める。Agent が動いているか（接続の状態・止めた事）は入力に無い。
 *   Agent を止めて値を動かす攻撃を防ぐため（本人、チャット 214）。予測の当たり外れも、評価に入れない（設計の「予測は配分を自動で変えない」）。
 * お金を集める・配る仕組みは、ここには無い（本人の許可と専門家の確認の後に、別の task）。
 */
import {
  EVE_DAY_MS,
  eveAgentRevenue,
  eveNextJstMidnight,
  eveRevenuePosition,
  type EveAgentRevenue,
  type EvePersonMonth,
  type EveRevenueWork,
} from './eve-fund-revenue.ts';

/** 今の段。法務と運営の承認の前は、PAPER（お金を受け付けない・配らない）に固定する。 */
export const EVE_FUND_MODE = 'PAPER' as const;
/** 予測の期間（日）。 */
export const EVE_FUND_FORECAST_DAYS = 30;
/** 期日の後に、遅れて届く証憑を待つ日数（既定案）。予測ごとに判定の日として保存するので、後で変えても過去の予測は変わらない。 */
export const EVE_FUND_SETTLE_DAYS = 7;
/** 予測の答えの決め方の版。数え方を変える時は版を上げ、古い予測は古い版のまま読む。 */
export const EVE_FUND_RULE = 'eve-fund-revenue/1' as const;
/** PAPER では実際のお金を受け付けないので、準備金は 0 円（不明ではなく、受け付けていないので 0）。 */
export const EVE_FUND_PAPER_RESERVE_YEN = 0;
/** 予測の値の範囲（純収益は赤字もあるので負も受ける）。 */
export const EVE_FUND_FORECAST_LIMIT_YEN = 1_000_000_000;

export type EveFundState = 'unobserved' | 'provisional' | 'confirmed';

/** 見込み（1 人 1 か月あたり）。 */
export type EveFundExpectation = {
  /** unobserved: 確定した人月が無い（算定不能）。provisional: 確定分だけの暫定。confirmed: 未確定が無い。 */
  state: EveFundState;
  confirmedPersonMonths: number;
  pendingPersonMonths: number;
  /** 確定した人月の人数。 */
  people: number;
  /** 確定した人月の純収益の合計。 */
  sumYen: number;
  /** 平均・中央値（1 円未満は四捨五入）。確定した人月が無ければ null。 */
  meanYen: number | null;
  medianYen: number | null;
  /** 幅（いちばん少ない月・多い月）。 */
  minYen: number | null;
  maxYen: number | null;
  /** 0 円の人月・赤字の人月の数（割合は confirmedPersonMonths で割る）。 */
  zeroMonths: number;
  deficitMonths: number;
  /** 初月（その人がこの Agent の版を使った最初の月）と継続月を分けた、確定した人月の平均（spec-110）。 */
  first: { confirmedPersonMonths: number; meanYen: number | null };
  continuing: { confirmedPersonMonths: number; meanYen: number | null };
  firstMonth: string | null;
  lastMonth: string | null;
};

/** 月ごとの見込みと実績。expectedYen は、その月より前の確定した人月だけから出した見込み（後から分かった事を混ぜない）。 */
export type EveFundMonth = {
  month: string;
  expectedYen: number | null;
  /** expectedYen を出した人月の数。 */
  expectedFrom: number;
  actualYen: number | null;
  confirmedPersonMonths: number;
  pendingPersonMonths: number;
  /** その月の確定した人月の純収益の合計。 */
  netYen: number;
  differenceYen: number | null;
};

/** 値段・評価（PAPER）。 */
export type EveFundValuation = {
  /** unobserved: 確定した仕事が無い（帳簿の値は算定不能）。provisional: お金が途中にある仕事がある。 */
  state: EveFundState;
  /** 帳簿の値 = 確定した純収益の累計 + 準備金。PAPER では配っていないので、累計がそのまま残っている。 */
  bookYen: number | null;
  confirmedNetYen: number;
  reserveYen: number;
  confirmedWorks: number;
  inFlightWorks: number;
};

/** 10%・50%・90% の値（円）。 */
export type EveFundQuantiles = { p10Yen: number; p50Yen: number; p90Yen: number };

export type EveFundWindow = { startAt: number; endAt: number; judgeAt: number };

export type EveFundScore = {
  actualYen: number;
  /** 実績が 10%〜90% の幅に入った。 */
  hit: boolean;
  /** 実績 − 50% の値。 */
  errorYen: number;
  /** 10%・50%・90% のピンボール損失の平均（1 円未満は四捨五入）。小さいほど良い。 */
  pinballYen: number;
};

/** 答え合わせの状態。open: 期日の前。waiting: 遅れて届く証憑を待つ間。held: 保留（受け口が無い・お金が途中にある）。ready: 答えが出る。 */
export type EveFundJudgement =
  | { status: 'open' }
  | { status: 'waiting' }
  | { status: 'held'; reason: 'receiving' | 'evidence'; inFlightWorks: number }
  | { status: 'ready'; countedWorks: number; pendingWorks: number; unverifiedWorks: number; score: EveFundScore };

export type EveFundForecastQuestion = EveFundWindow & EveFundQuantiles & { agentId: string; version: number };

/** 1 円未満を四捨五入する（0.5 は 0 から遠い方へ）。-0 は 0 にする。 */
const roundYen = (value: number) => {
  const rounded = Math.sign(value) * Math.round(Math.abs(value));
  return rounded === 0 ? 0 : rounded;
};

/** 見込み（spec-110 の「確定実績」）。人月は 1 つの Agent の版の物だけを渡す。 */
export function eveFundExpectation(personMonths: readonly EvePersonMonth[]): EveFundExpectation {
  const confirmed = personMonths.filter((m) => m.state === 'confirmed');
  const values = confirmed.map((m) => m.netYen as number).sort((a, b) => a - b);
  const pending = personMonths.length - confirmed.length;
  const sum = values.reduce((total, value) => total + value, 0);
  if (!Number.isSafeInteger(sum)) throw new RangeError('eve_fund_amount_out_of_range');
  const n = values.length;
  const months = personMonths.map((m) => m.month).sort();
  const median = n === 0 ? null : n % 2 ? values[(n - 1) / 2] : roundYen((values[n / 2 - 1] + values[n / 2]) / 2);
  // 初月は、確定・未確定を問わず、その人の最初の人月。初月が未確定なら、その人の確定した月はどれも継続月。
  const firstOf = new Map<number, string>();
  for (const m of personMonths) if (!firstOf.has(m.person) || m.month < firstOf.get(m.person)!) firstOf.set(m.person, m.month);
  const split = (first: boolean) => {
    const part = confirmed.filter((m) => (firstOf.get(m.person) === m.month) === first).map((m) => m.netYen as number);
    return { confirmedPersonMonths: part.length, meanYen: part.length ? roundYen(part.reduce((total, value) => total + value, 0) / part.length) : null };
  };
  return {
    state: n === 0 ? 'unobserved' : pending ? 'provisional' : 'confirmed',
    confirmedPersonMonths: n,
    pendingPersonMonths: pending,
    people: new Set(confirmed.map((m) => m.person)).size,
    sumYen: sum,
    meanYen: n ? roundYen(sum / n) : null,
    medianYen: median,
    minYen: n ? values[0] : null,
    maxYen: n ? values[n - 1] : null,
    zeroMonths: values.filter((value) => value === 0).length,
    deficitMonths: values.filter((value) => value < 0).length,
    first: split(true),
    continuing: split(false),
    firstMonth: months[0] ?? null,
    lastMonth: months.at(-1) ?? null,
  };
}

/** 月ごとの見込みと実績（新しい月から limit か月）。人月は 1 つの Agent の版の物だけを渡す。 */
export function eveFundMonths(personMonths: readonly EvePersonMonth[], limit = 12): EveFundMonth[] {
  const months = [...new Set(personMonths.map((m) => m.month))].sort();
  let earlierSum = 0, earlierCount = 0;
  const rows: EveFundMonth[] = [];
  for (const month of months) {
    const inMonth = personMonths.filter((m) => m.month === month);
    const confirmed = inMonth.filter((m) => m.state === 'confirmed');
    const net = confirmed.reduce((total, m) => total + (m.netYen as number), 0);
    const expectedYen = earlierCount ? roundYen(earlierSum / earlierCount) : null;
    const actualYen = confirmed.length ? roundYen(net / confirmed.length) : null;
    rows.push({
      month, expectedYen, expectedFrom: earlierCount, actualYen,
      confirmedPersonMonths: confirmed.length, pendingPersonMonths: inMonth.length - confirmed.length, netYen: net,
      differenceYen: expectedYen !== null && actualYen !== null ? actualYen - expectedYen : null,
    });
    earlierSum += net;
    earlierCount += confirmed.length;
  }
  return rows.slice(-limit).reverse();
}

/**
 * 値段・評価（PAPER）。入力は、全期間の確定した実収益（eveAgentRevenue を { from: 0, to: 今 + 1 } で出した物）と準備金だけ。
 * 接続の状態・止めた事・予測の当たり外れは受け取らない。止めている間も、確かめた収益は減らず増えないので、値は動かない。
 */
export function eveFundValuation({ revenue, reserveYen }: { revenue: EveAgentRevenue | null; reserveYen: number }): EveFundValuation {
  if (!Number.isSafeInteger(reserveYen) || reserveYen < 0) throw new RangeError('eve_fund_reserve_invalid');
  const counted = revenue?.countedWorks ?? 0;
  const inFlight = revenue?.inFlightWorks ?? 0;
  const net = revenue?.netYen ?? 0;
  const book = net + reserveYen;
  if (!Number.isSafeInteger(book)) throw new RangeError('eve_fund_amount_out_of_range');
  return {
    state: counted === 0 ? 'unobserved' : inFlight ? 'provisional' : 'confirmed',
    bookYen: counted === 0 ? null : book,
    confirmedNetYen: net,
    reserveYen,
    confirmedWorks: counted,
    inFlightWorks: inFlight,
  };
}

/** 予測の期間: 記録した時の次の日本時間の 0 時から 30 日。判定の日は、その 7 日後。 */
export function eveFundForecastWindow(createdAt: number): EveFundWindow {
  const startAt = eveNextJstMidnight(createdAt);
  const endAt = startAt + EVE_FUND_FORECAST_DAYS * EVE_DAY_MS;
  return { startAt, endAt, judgeAt: endAt + EVE_FUND_SETTLE_DAYS * EVE_DAY_MS };
}

/** 人が入れた 10%・50%・90% の値を確かめる。だめなら null。 */
export function eveFundQuantiles(value: unknown): EveFundQuantiles | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { p10Yen, p50Yen, p90Yen } = value as Record<string, unknown>;
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && Math.abs(n) <= EVE_FUND_FORECAST_LIMIT_YEN;
  if (!ok(p10Yen) || !ok(p50Yen) || !ok(p90Yen) || p10Yen > p50Yen || p50Yen > p90Yen) return null;
  return { p10Yen, p50Yen, p90Yen };
}

/**
 * 過去の数だけを使う予測の既定値（見込み）。今の前の 90 日を 30 日ずつ 3 つに分け、
 * 50% = 直近 30 日の確定した純収益、10% = 期間の中で一番少ない値、90% = 一番多い値。
 * 最初の仕事を受け付ける前に終わった期間は、まだ使われていない（観測していない）ので、0 円として数えない。
 * 90 日の中に確定した仕事が 1 件も無い時は、算定不能（null）。実績の無い Agent に 0 円の予測を作らない。
 */
export function eveFundBaseline(works: readonly EveRevenueWork[], asOf: number): EveFundQuantiles | null {
  const firstUse = Math.min(...works.map((work) => work.createdAt).filter(Number.isFinite));
  const windows = [3, 2, 1]
    .map((back) => ({ from: asOf + 1 - back * EVE_FUND_FORECAST_DAYS * EVE_DAY_MS, to: asOf + 1 - (back - 1) * EVE_FUND_FORECAST_DAYS * EVE_DAY_MS }))
    .filter((window) => window.to > firstUse);
  const totals = windows.map((window) => {
    const revenue = eveAgentRevenue(works, window);
    if (revenue.length > 1) throw new Error('eve_fund_baseline_needs_one_agent');
    return revenue[0] ?? null;
  });
  if (!totals.some((total) => (total?.countedWorks ?? 0) > 0)) return null;
  const nets = totals.map((total) => total?.netYen ?? 0);
  return { p10Yen: Math.min(...nets), p50Yen: nets[nets.length - 1], p90Yen: Math.max(...nets) };
}

/** 答え合わせの数。 */
export function eveFundScore(quantiles: EveFundQuantiles, actualYen: number): EveFundScore {
  const loss = (q: number, forecast: number) => Math.max(q * (actualYen - forecast), (q - 1) * (actualYen - forecast));
  const pinball = (loss(0.1, quantiles.p10Yen) + loss(0.5, quantiles.p50Yen) + loss(0.9, quantiles.p90Yen)) / 3;
  return {
    actualYen,
    hit: quantiles.p10Yen <= actualYen && actualYen <= quantiles.p90Yen,
    errorYen: actualYen - quantiles.p50Yen,
    pinballYen: roundYen(pinball),
  };
}

/**
 * 予測 1 件の答え合わせ。works は、この予測の Agent の版の仕事だけ。
 * - 判定の日より前は open か waiting（答えを出さない）。
 * - 入金の記録の受け口が無い時は held（記録が来ない事を、0 円の実績にしない）。
 * - 期間の中に入金か費用の証憑が届いた仕事が、今もそろっていなければ held（証憑の遅れ。そろうまで待つ）。
 * - それ以外は、期間の中に確定した純収益を実績にする。期間の後に確定した仕事は、その後の期間に数える。
 */
export function eveFundJudge(
  question: EveFundForecastQuestion,
  works: readonly EveRevenueWork[],
  { now, receiving }: { now: number; receiving: boolean },
): EveFundJudgement {
  if (now < question.endAt) return { status: 'open' };
  if (now < question.judgeAt) return { status: 'waiting' };
  if (!receiving) return { status: 'held', reason: 'receiving', inFlightWorks: 0 };
  const own = works.filter((work) => work.agentId === question.agentId && work.version === question.version);
  const inFlight = own.filter((work) => work.reconciled
    && work.operation.receipts.some((r) => r.stage !== 'approved' && r.observedAt >= question.startAt && r.observedAt < question.endAt)
    && !eveRevenuePosition(work, now + 1)).length;
  if (inFlight) return { status: 'held', reason: 'evidence', inFlightWorks: inFlight };
  const revenue = eveAgentRevenue(own, { from: question.startAt, to: question.endAt })[0];
  return {
    status: 'ready',
    countedWorks: revenue?.countedWorks ?? 0,
    pendingWorks: revenue?.pendingWorks ?? 0,
    unverifiedWorks: revenue?.unverifiedWorks ?? 0,
    score: eveFundScore(question, revenue?.netYen ?? 0),
  };
}

/** 答え合わせが済んだ予測のまとめ（当たった割合・誤差の絶対値の平均）。 */
export function eveFundCalibration(scores: readonly Pick<EveFundScore, 'hit' | 'errorYen' | 'pinballYen'>[]) {
  const n = scores.length;
  return {
    resolved: n,
    hits: scores.filter((score) => score.hit).length,
    meanAbsErrorYen: n ? roundYen(scores.reduce((total, score) => total + Math.abs(score.errorYen), 0) / n) : null,
    meanPinballYen: n ? roundYen(scores.reduce((total, score) => total + score.pinballYen, 0) / n) : null,
  };
}
