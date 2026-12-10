/**
 * Eve のモデルの棚の影の計算（task 247。設計: docs/noah/model-shelf-wiring-20261211.md の 5 章）。
 *
 * - 請求は変えない。仕事の記録に「工程 1 件の値段だったらいくらか」を足すだけ。利用者の画面には出さない。
 * - 実費は、実行器が数えた neuron から出す（1 neuron = 100 万分の 11 ドル。円は棚の台帳の yenPerUsd）。
 * - 実行器が「返った」だけの件を、検収に通ったと数えない。検収の結果は true・false・null（記録なし）の 3 つで、今は全部 null（設計書 5.4）。
 * - ここは純関数だけ。時刻も乱数も読まない。
 */
import { NOAH_CLOUD_NEURONS, type NoahCloudUsage } from './noah-cloud-contract.ts';
import { eveStepInt, stepShadowQuote, type StepBucket, type StepShadowQuote } from './eve-step-price.ts';
import { shelfDateJst, shelfPriceRow, type ShelfLedger } from './eve-shelf-ledger.ts';

export const EVE_SHELF_SHADOW_SCHEMA = 'eve-shelf-shadow/1' as const;
/** 1 neuron の 100 万分の 1 ドル（1,000 neuron で 0.011 ドル → 11）。 */
export const EVE_SHELF_MICRO_USD_PER_NEURON: number = Math.round(NOAH_CLOUD_NEURONS.usdPerThousand * 1000);

export type EveShelfShadow = {
  schema: typeof EVE_SHELF_SHADOW_SCHEMA; month: string; stepRef: string; modelRef: string;
  costMilliYen: number; quote: StepShadowQuote;
};
export type ShelfJobSample = {
  stepRef: string; modelRef: string; bucket: StepBucket | null; state: 'returned' | 'failed' | 'cancelled' | 'unknown';
  costMilliYen: number; charged: number; stepPrice: number | null; activeMs: number | null; finishedOn: string;
  /** 検収の結果。今は検収の記録が無いので、必ず null（設計書 5.4）。 */
  accepted: boolean | null;
};
export type ShelfShadowRow = {
  stepRef: string; bucket: StepBucket | null; modelRef: string;
  /** 試行の数（返った物も、失敗した物も）。 */
  attempts: number;
  /** 実行器が成果を返した件数。 */
  returned: number;
  /** 検収に通った件数。 */
  accepted: number;
  /** 検収の記録が無い件数。 */
  acceptanceUnknown: number;
  /** 実費の合計（失敗した件の実費も入る）。 */
  costMilliYen: number;
  /** 返った 1 件あたりの実費（切り上げ）。基準の実費（B）ではない。返った件が無ければ null。 */
  costPerReturnedMilliYen: number | null;
  /** 今の形（実費に上乗せ）での額の合計。 */
  chargedMilliYen: number;
  /** 工程 1 件の値段での額の合計（値段が出た件だけ）。 */
  stepPriceMilliYen: number;
  /** 値段が出なかった件数。 */
  stepPriceMissing: number;
};

const big = BigInt;
// tsconfig の target が ES2017 なので、BigInt の字（10n など）は使わず、関数で作る。
const ONE = big(1), THOUSAND = big(1000), TEN_K = big(10000);
const ceilDiv = (a: bigint, b: bigint) => (a + b - ONE) / b;

/** neuron の数から実費（円の 1,000 分の 1）を出す。切り上げ。 */
export function shelfCostMilliYen(neurons: number, yenPerUsd: number): number {
  const n = big(eveStepInt(neurons, 'neuron の数')), yen = big(eveStepInt(yenPerUsd, 'ドルの円'));
  return Number(ceilDiv(n * big(EVE_SHELF_MICRO_USD_PER_NEURON) * yen, THOUSAND));
}

/**
 * 依頼 1 件の影の計算。台帳か使った量が無い時、工程が台帳に無い時は null。
 * modelNamedByUser は false に固定する。今は、利用者が「つなげる LLM」を名前で選ぶ道が無い（選べるのはビルド用の LLM だけ）。
 * その道ができた時に、ここを直す。
 */
export function eveShelfShadow(input: { ledger: ShelfLedger | null; stepRef: string; modelRef: string; usage: NoahCloudUsage | null }): EveShelfShadow | null {
  const { ledger, usage } = input;
  if (!ledger || !usage) return null;
  if (!ledger.steps.some((step) => step.stepRef === input.stepRef)) return null;
  const costMilliYen = shelfCostMilliYen(usage.neurons, ledger.yenPerUsd);
  const charged = Number(ceilDiv(big(costMilliYen) * (TEN_K + big(ledger.markupBps)), TEN_K));
  const base = stepShadowQuote({ chargedMilliYen: charged, inputTokens: usage.inputTokens, modelNamedByUser: false, samples: [], markupBps: ledger.markupBps, previousPriceMilliYen: null });
  const row = base.reason === 'too-few-samples' ? shelfPriceRow(ledger, input.stepRef, base.bucket) : null;
  const quote: StepShadowQuote = row ? { ...base, stepPrice: row.priceMilliYen, reason: null } : base;
  return { schema: EVE_SHELF_SHADOW_SCHEMA, month: ledger.month, stepRef: input.stepRef, modelRef: input.modelRef, costMilliYen, quote };
}

const FINISHED = ['returned', 'failed', 'cancelled', 'unknown'] as const;
const BUCKETS: readonly (StepBucket | null)[] = ['S', 'M', 'L', null];
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** 仕事の記録から、影の計算の 1 件を読む。影の計算の無い物・まだ動いている物・形の合わない物は null（投げない）。 */
export function shelfJobSample(work: unknown): ShelfJobSample | null {
  if (!isObject(work) || !isObject(work.noahRemote)) return null;
  const remote = work.noahRemote;
  if (!isObject(remote.cloud) || !isObject(remote.cloud.stepPriceShadow)) return null;
  const shadow = remote.cloud.stepPriceShadow;
  if (!FINISHED.includes(remote.state as typeof FINISHED[number])) return null;
  if (shadow.schema !== EVE_SHELF_SHADOW_SCHEMA || typeof shadow.stepRef !== 'string' || typeof shadow.modelRef !== 'string' || !isCount(shadow.costMilliYen) || !isObject(shadow.quote)) return null;
  const quote = shadow.quote;
  if (quote.schema !== 'eve-step-price-shadow/1' || !BUCKETS.includes(quote.bucket as StepBucket | null) || !isCount(quote.charged)) return null;
  if (quote.stepPrice !== null && !isCount(quote.stepPrice)) return null;
  if (!isTime(remote.completedAt)) return null;
  const activeMs = isTime(remote.startedAt) && remote.completedAt >= remote.startedAt ? Math.round(remote.completedAt - remote.startedAt) : null;
  return {
    stepRef: shadow.stepRef, modelRef: shadow.modelRef, bucket: quote.bucket as StepBucket | null,
    state: remote.state as ShelfJobSample['state'],
    costMilliYen: shadow.costMilliYen, charged: quote.charged, stepPrice: quote.stepPrice as number | null,
    activeMs, finishedOn: shelfDateJst(remote.completedAt),
    // 検収の記録は、まだ仕事の記録に無い。欄ができた時に、ここで読む（設計書 5.4）。
    accepted: null,
  };
}

const yen = (milli: number) => `${Math.floor(milli / 1000)}.${String(milli % 1000).padStart(3, '0')}`;
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** 工程・段・モデルごとのまとめの表（設計書 5.3）。並びは、工程 → 段（S・M・L・段なし）→ モデルの名前。 */
export function summarizeShelfShadow(samples: ShelfJobSample[]): { rows: ShelfShadowRow[]; markdown: string } {
  const groups = new Map<string, ShelfShadowRow>();
  for (const s of samples) {
    const key = JSON.stringify([s.stepRef, s.bucket, s.modelRef]);
    let row = groups.get(key);
    if (!row) {
      row = { stepRef: s.stepRef, bucket: s.bucket, modelRef: s.modelRef, attempts: 0, returned: 0, accepted: 0, acceptanceUnknown: 0, costMilliYen: 0, costPerReturnedMilliYen: null, chargedMilliYen: 0, stepPriceMilliYen: 0, stepPriceMissing: 0 };
      groups.set(key, row);
    }
    row.attempts += 1;
    if (s.state === 'returned') row.returned += 1;
    if (s.accepted === true) row.accepted += 1;
    if (s.accepted === null) row.acceptanceUnknown += 1;
    row.costMilliYen += s.costMilliYen;
    row.chargedMilliYen += s.charged;
    if (s.stepPrice === null) row.stepPriceMissing += 1;
    else row.stepPriceMilliYen += s.stepPrice;
  }
  const rows = [...groups.values()].map((row) => ({ ...row, costPerReturnedMilliYen: row.returned > 0 ? Math.ceil(row.costMilliYen / row.returned) : null }));
  rows.sort((a, b) => compare(a.stepRef, b.stepRef) || BUCKETS.indexOf(a.bucket) - BUCKETS.indexOf(b.bucket) || compare(a.modelRef, b.modelRef));
  const lines = [
    '| 工程 | 段 | モデル | 試行の数 | 返った件数 | 検収に通った件数 | 検収の記録が無い件数 | 実費の合計（円） | 返った 1 件あたりの実費（円） | 今の形での額の合計（円） | 工程 1 件の値段での額の合計（円） | 値段が出なかった件数 |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...rows.map((r) => `| ${r.stepRef} | ${r.bucket ?? '段なし'} | ${r.modelRef.replace(/\|/g, '\\|')} | ${r.attempts} | ${r.returned} | ${r.accepted} | ${r.acceptanceUnknown} | ${yen(r.costMilliYen)} | ${r.costPerReturnedMilliYen === null ? '—' : yen(r.costPerReturnedMilliYen)} | ${yen(r.chargedMilliYen)} | ${yen(r.stepPriceMilliYen)} | ${r.stepPriceMissing} |`),
    '',
    '「返った 1 件あたりの実費」は、基準の実費（B）ではありません。検収に通った件数で割った数ではないためです。',
    '「今の形での額」は、有料の値段で数えた時の額です。無料の枠の中の実際の請求は 0 円です。',
  ];
  return { rows, markdown: lines.join('\n') + '\n' };
}
