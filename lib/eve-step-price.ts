/**
 * Eve の工程 1 件の値段（task 245。設計: docs/noah/model-shelf-design-20261211.md の 1 章と 8 章）。
 *
 * - 通信も保存もしない計算だけ。時刻も乱数も読まない。同じ入力なら同じ答え。
 * - お金は全部、円の 1,000 分の 1 の整数（milliYen）で持つ。小数の円は持たない。割合は bps（1 万分の 1）の整数。
 * - 請求は変えない。今は影の計算（stepShadowQuote）だけで使う。切り替えは EVE_STEP_PRICE（lib/eve-shelf-flags.ts、既定は空）。
 * - 合格（例題・検収）は Jev が決める。ここは、その結果を入力として受け取るだけ（AGENTS.md §7）。
 * - 数字は全部候補（AGENTS.md §3）。変えるのは本人。ここ 1 か所にまとめる。
 */
import { NoahAgentError } from './noah-agent-upload.ts';

export const EVE_STEP_PRICE_RULES = Object.freeze({
  /** 工程 1 件の値段を出すのに要る、直近の検収に通った件数。 */
  minAccepted: 20,
  /** 記録を数える期間（日）。 */
  windowDays: 30,
  /** 自社の専門家の割引（d = 0.7）。 */
  ownDiscountBps: 7000,
  /** 前の月から変えてよい幅（±20%）。 */
  monthlyChangeBps: 2000,
  /** 値段の単位（0.1 円）。 */
  priceUnitMilliYen: 100,
  /** 棚の品質の幅（2 ポイント）。一番高い品質から、この幅の中だけを残す。 */
  qualityBandBps: 200,
  /**
   * 掲載の段を見る時だけ、実費の上限を「基準の実費 ×（1 ＋ この幅）」まで広げる（10%）。
   * 2026-12-11 04:31 に本人が「任せる」と言い、Claude が 10% に決めた。数は候補。
   * 引数にも設定にも、この幅を変える道は作らない。利用者の値段は変わらず、差額は会社が持つ（sponsoredStepMargin）。
   */
  sponsorCostToleranceBps: 1000,
  /** 掲載の段（万円）。0 は掲載なし。 */
  sponsorTiers: Object.freeze([0, 30, 50, 100] as const),
  /** 入力の大きさの段。32,000 トークンを超えたら、工程 1 件の値段を使わない。 */
  buckets: Object.freeze([
    Object.freeze({ id: 'S', maxInputTokens: 2000 }),
    Object.freeze({ id: 'M', maxInputTokens: 8000 }),
    Object.freeze({ id: 'L', maxInputTokens: 32000 }),
  ] as const),
});

export type StepBucket = 'S' | 'M' | 'L';
export type StepSample = { costMilliYen: number; accepted: boolean };
export type StepBaseline = { baselineMilliYen: number; accepted: number; attempts: number };
/**
 * 工程 1 件の値段を出せなかった理由。stepShadowQuote が返すのは前の 3 つ。
 * 後の 3 つは、影の記録（lib/eve-step-shadow.ts）が stepShadowQuote を呼ぶ前に決める:
 * no-step（工程の名前が取れない）、no-usage（使った量が取れない）、no-acceptance（検収に通ったかが、まだ取れない）。
 */
export type StepShadowReason = 'too-large' | 'too-few-samples' | 'model-named-by-user' | 'no-step' | 'no-usage' | 'no-acceptance';
export type StepShadowQuote = {
  schema: 'eve-step-price-shadow/1';
  bucket: StepBucket | null;
  /** 今の請求の額（そのまま返す。変えない）。 */
  charged: number;
  /** 工程 1 件の値段だったらいくらか。出せない時は null。 */
  stepPrice: number | null;
  /** 出せなかった理由。出せた時は null。 */
  reason: StepShadowReason | null;
};

/** 整数の上限（1 兆）。 */
export const EVE_STEP_PRICE_MAX = 1_000_000_000_000;
/** 配列の上限（10 万件）。 */
export const EVE_STEP_PRICE_MAX_ROWS = 100_000;

/** 0 以上・上限以下の整数か確かめる。違えば NoahAgentError。 */
export function eveStepInt(value: unknown, label: string, max = EVE_STEP_PRICE_MAX): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > max) {
    throw new NoahAgentError(`${label}は 0 以上 ${max} 以下の整数にしてください。`);
  }
  return value;
}
function bool(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') throw new NoahAgentError(`${label}は true か false にしてください。`);
  return value;
}
/** 配列で、上限以下の件数か確かめる。 */
export function eveStepRows<T>(value: unknown, label: string): T[] {
  if (!Array.isArray(value) || value.length > EVE_STEP_PRICE_MAX_ROWS) {
    throw new NoahAgentError(`${label}は ${EVE_STEP_PRICE_MAX_ROWS} 件までの配列にしてください。`);
  }
  return value as T[];
}

const big = BigInt;
// tsconfig の target が ES2017 なので、BigInt の字（10n など）は使わず、関数で作る。
const ZERO = big(0), ONE = big(1), TEN_K = big(10000);
/** a ÷ b の切り上げ（0 以上の BigInt）。 */
const ceilDiv = (a: bigint, b: bigint) => (a + b - ONE) / b;
/** 結果を Number に戻す。上限を超えたら NoahAgentError。 */
function result(value: bigint, label: string): number {
  if (value > big(EVE_STEP_PRICE_MAX)) throw new NoahAgentError(`${label}が上限（${EVE_STEP_PRICE_MAX}）を超えました。`);
  return Number(value);
}
const UNIT = big(EVE_STEP_PRICE_RULES.priceUnitMilliYen);
function unitMultiple(value: unknown, label: string): number {
  const n = eveStepInt(value, label);
  if (n % EVE_STEP_PRICE_RULES.priceUnitMilliYen !== 0) {
    throw new NoahAgentError(`${label}は ${EVE_STEP_PRICE_RULES.priceUnitMilliYen}（0.1 円）の倍数にしてください。`);
  }
  return n;
}

/** 入力の大きさの段。32,000 トークンを超えたら null（工程 1 件の値段を使わない）。 */
export function stepBucket(inputTokens: number): StepBucket | null {
  const tokens = eveStepInt(inputTokens, '入力のトークン数');
  return EVE_STEP_PRICE_RULES.buckets.find((bucket) => tokens <= bucket.maxInputTokens)?.id ?? null;
}

/**
 * 基準の実費 B = 全部の試行の実費の合計 ÷ 検収に通った件数（切り上げ）。落ちた試行の実費も合計に入る。
 * 通った件数が minAccepted に足りなければ null。samples は、1 つの工程・1 つの段・1 つのモデルの、直近 windowDays 日の試行（呼ぶ側が絞る）。
 */
export function stepBaseline(samples: StepSample[]): StepBaseline | null {
  const rows = eveStepRows<StepSample>(samples, '試行の記録');
  let total = ZERO, accepted = 0;
  for (const row of rows) {
    if (!row || typeof row !== 'object') throw new NoahAgentError('試行の記録の形を確かめてください。');
    total += big(eveStepInt(row.costMilliYen, '試行の実費'));
    if (bool(row.accepted, '検収に通ったか')) accepted += 1;
  }
  if (accepted < EVE_STEP_PRICE_RULES.minAccepted) return null;
  return { baselineMilliYen: result(ceilDiv(total, big(accepted)), '基準の実費'), accepted, attempts: rows.length };
}

/** 値段 P = B × (1 + m) を、priceUnitMilliYen の倍数へ切り上げる。 */
export function stepPrice(baselineMilliYen: number, markupBps: number): number {
  const b = big(eveStepInt(baselineMilliYen, '基準の実費')), m = big(eveStepInt(markupBps, '上乗せの率'));
  return result(ceilDiv(b * (TEN_K + m), TEN_K * UNIT) * UNIT, '値段');
}

/**
 * 次の月の値段。前の月があれば、前の月の ±monthlyChangeBps の中に収める。
 * 上げる時は上限を単位へ切り捨て、下げる時は下限を単位へ切り上げる（幅の中で、単位の倍数にする）。
 * 前の月と今回の計算は、どちらも単位の倍数で渡す（stepPrice の答えと、前の月に決めた値段）。
 */
export function stepPriceNextMonth(previous: number | null, computed: number): number {
  const next = unitMultiple(computed, '今回の値段');
  if (previous === null) return next;
  const p = big(unitMultiple(previous, '前の月の値段')), change = big(EVE_STEP_PRICE_RULES.monthlyChangeBps);
  const high = (p * (TEN_K + change)) / (TEN_K * UNIT) * UNIT;
  const low = ceilDiv(p * (TEN_K - change), TEN_K * UNIT) * UNIT;
  const value = big(next);
  return result(value > high ? high : value < low ? low : value, '値段');
}

/** 自社の専門家の値段 P_own = P × d を、単位の倍数へ切り上げる。元の値段を超えない。 */
export function ownStepPrice(price: number): number {
  const p = big(eveStepInt(price, '値段'));
  const own = ceilDiv(p * big(EVE_STEP_PRICE_RULES.ownDiscountBps), TEN_K * UNIT) * UNIT;
  return result(own < p ? own : p, '自社の値段');
}

/**
 * 1 件あたり会社に残る額（負もある）。
 * 基準のモデル: P − B。自社の専門家: P_own − c_own − B × r（r は回し直しの割合。B × r は切り捨て）。
 */
export function stepMargin(input: { price: number; baselineMilliYen: number; ownCostMilliYen: number; escalationBps: number; own: boolean }): number {
  if (!input || typeof input !== 'object') throw new NoahAgentError('残る額の入力を確かめてください。');
  const price = eveStepInt(input.price, '値段'), baseline = eveStepInt(input.baselineMilliYen, '基準の実費');
  const ownCost = eveStepInt(input.ownCostMilliYen, '自社の実費'), escalation = eveStepInt(input.escalationBps, '回し直しの割合', 10000);
  if (!bool(input.own, '自社か')) return price - baseline;
  const escalated = Number((big(baseline) * big(escalation)) / TEN_K);
  return ownStepPrice(price) - ownCost - escalated;
}

/**
 * 掲載の段を見る時の、実費の上限。基準の実費 ×（1 ＋ sponsorCostToleranceBps）を切り捨てる。
 * 掲載の段を見ない時の上限は、基準の実費そのまま（この関数は使わない）。
 */
export function sponsorCostCeiling(baselineMilliYen: number): number {
  const b = big(eveStepInt(baselineMilliYen, '基準の実費'));
  return result((b * (TEN_K + big(EVE_STEP_PRICE_RULES.sponsorCostToleranceBps))) / TEN_K, '掲載の段の実費の上限');
}

/**
 * 掲載の段で選ばれた他社のモデルが、工程 1 件の値段で動いた時の、1 件あたり会社に残る額（負もある）。
 * 値段 P は基準のモデルから決まり、利用者の値段は変わらない。選ばれた物の実費 C が基準 B より高い分（C − B）は、会社が持つ。
 * margin = P − C。absorbed = max(0, C − B)。C が sponsorCostCeiling(B) を超える時は、柵の外なので NoahAgentError。
 */
export function sponsoredStepMargin(input: { price: number; baselineMilliYen: number; chosenCostMilliYen: number }): { margin: number; absorbed: number } {
  if (!input || typeof input !== 'object') throw new NoahAgentError('掲載の段の残る額の入力を確かめてください。');
  const price = eveStepInt(input.price, '値段'), baseline = eveStepInt(input.baselineMilliYen, '基準の実費');
  const chosen = eveStepInt(input.chosenCostMilliYen, '選ばれた物の実費');
  if (chosen > sponsorCostCeiling(baseline)) throw new NoahAgentError('選ばれた物の実費が、掲載の段の実費の上限を超えています。');
  return { margin: price - chosen, absorbed: chosen > baseline ? chosen - baseline : 0 };
}

/**
 * 自社の専門家が、基準のモデルと同じだけ残る回し直しの割合（bps）。設計書 1.2 の r = d(1+m) − m − c_own ÷ B。
 * 切り捨て（これより少なければ自社の方が残る側に倒す）。0〜10000 に収める。
 */
export function ownBreakEvenEscalationBps(input: { markupBps: number; ownCostMilliYen: number; baselineMilliYen: number }): number {
  if (!input || typeof input !== 'object') throw new NoahAgentError('損益の分かれ目の入力を確かめてください。');
  const m = big(eveStepInt(input.markupBps, '上乗せの率')), c = big(eveStepInt(input.ownCostMilliYen, '自社の実費'));
  const b = big(eveStepInt(input.baselineMilliYen, '基準の実費'));
  if (b === ZERO) throw new NoahAgentError('基準の実費が 0 の時は、損益の分かれ目を出せません。');
  const d = big(EVE_STEP_PRICE_RULES.ownDiscountBps);
  // bps で r × 10000 = d × (10000 + m) ÷ 10000 − m − c × 10000 ÷ B。分母を 10000 × B にそろえて切り捨てる。
  const numerator = d * (TEN_K + m) * b - m * TEN_K * b - c * TEN_K * TEN_K;
  if (numerator <= ZERO) return 0;
  const bps = numerator / (TEN_K * b);
  return bps > TEN_K ? 10000 : Number(bps);
}

/**
 * 影の計算。請求の額（charged）は変えずに返し、工程 1 件の値段だったらいくらかを並べる。
 * 出せない時は stepPrice を null にし、理由を reason に入れる（利用者がモデルを名前で指定した・入力が大きすぎる・記録が足りない）。
 * samples は、その工程・その段の基準のモデルの、直近 windowDays 日の試行。previousPriceMilliYen は前の月に決めた値段（無ければ null）。
 */
export function stepShadowQuote(input: {
  chargedMilliYen: number;
  inputTokens: number;
  modelNamedByUser: boolean;
  samples: StepSample[];
  markupBps: number;
  previousPriceMilliYen: number | null;
}): StepShadowQuote {
  if (!input || typeof input !== 'object') throw new NoahAgentError('影の計算の入力を確かめてください。');
  const charged = eveStepInt(input.chargedMilliYen, '今の請求の額');
  const bucket = stepBucket(input.inputTokens);
  const named = bool(input.modelNamedByUser, 'モデルを名前で指定したか');
  const markup = eveStepInt(input.markupBps, '上乗せの率');
  if (input.previousPriceMilliYen !== null) unitMultiple(input.previousPriceMilliYen, '前の月の値段');
  const base = { schema: 'eve-step-price-shadow/1' as const, bucket, charged };
  if (named) return { ...base, stepPrice: null, reason: 'model-named-by-user' };
  if (bucket === null) return { ...base, stepPrice: null, reason: 'too-large' };
  const baseline = stepBaseline(input.samples);
  if (baseline === null) return { ...base, stepPrice: null, reason: 'too-few-samples' };
  const price = stepPriceNextMonth(input.previousPriceMilliYen, stepPrice(baseline.baselineMilliYen, markup));
  return { ...base, stepPrice: price, reason: null };
}
