/**
 * ニューロンの数え方（作業票 283。設計: docs/noah/pass-cabin-ark-20261213.md の 4 章）。純関数だけ（通信・時刻・乱数を読まない）。
 *
 * - 1 ニューロン ＝ 計算枠の台帳（lib/noah-compute-points.ts）の 1 点。実費は Cloudflare Workers AI と同じ（1,000 ニューロン 0.011 ドル）。
 * - どのモデルでも「実費（ドル）÷ 1 ニューロンの実費」を切り上げる。Cloudflare のモデルの数え方（noahCloudNeurons）は変えない。
 * - 超えた分は「実費 ＋ 5.5%」で後払い（OpenRouter の上乗せと同じ率。2026-11-21 の「実費 ＋ 30%」を、ニューロンについては置き換える）。
 * - 数（100,000・5.5%・157 円）は全部候補。定数 1 つで変えられる。変えるのは本人。
 * - 全部、設定 NOAH_NEURON_PAID（値が on の時だけ開く。既定は閉）の後ろで使う。
 */
import { NOAH_CLOUD_NEURONS } from './noah-cloud-contract.ts';

/** 1,000 ニューロンの実費（100 万分の 1 ドルの整数）。NOAH_CLOUD_NEURONS.usdPerThousand から出す（数を 2 か所に書かない）。 */
const MICRO_USD_PER_THOUSAND = Math.round(NOAH_CLOUD_NEURONS.usdPerThousand * 1e6);
/** 1 ニューロンの実費（ドル）。0.000011。 */
export const NOAH_NEURON_USD = MICRO_USD_PER_THOUSAND / 1e9;
/** 超えた分の上乗せ（bps）。550 ＝ 5.5%。 */
export const NOAH_NEURON_OVERAGE_BPS = 550;
/** eSIM の人の、月に含まれるニューロン。 */
export const NOAH_NEURON_MONTHLY_INCLUDED = 100_000;
/**
 * 超えた分の請求に使う、1 ドルの円（候補）。NOAH_CLOUD_YEN_PER_USD は「表示だけ」の数なので、請求にはこちらを使う。
 * 今は同じ 157 円。為替を毎日読む形にする時は、ここを差し替える。
 */
export const NOAH_NEURON_BILLING_YEN_PER_USD = 157;

/** 設定 NOAH_NEURON_PAID が開いているか（値がちょうど on の時だけ）。 */
export const noahNeuronPaidOpen = (config: Record<string, unknown>) => config.NOAH_NEURON_PAID === 'on';

const finitePositive = (value: number) => (Number.isFinite(value) && value > 0 ? value : 0);

/** 実費（ドル）のニューロン（切り上げ）。0 以下・数でない物は 0。 */
export function noahNeuronsFromUsd(usd: number): number {
  const value = finitePositive(usd);
  if (!value) return 0;
  // 10 億分の 1 ドルの整数で数える（0.011 ÷ 0.000011 が 1000.0000000001 になって 1 多く数えるのを防ぐ）。
  const nanoUsd = Math.round(value * 1e9);
  return Math.ceil(nanoUsd / MICRO_USD_PER_THOUSAND);
}

/** ほかの会社のモデルの実費（円の 1,000 分の 1。lib/eve-step-price.ts の持ち方）のニューロン。 */
export function noahNeuronsFromMilliYen(milliYen: number, yenPerUsd: number): number {
  const rate = finitePositive(yenPerUsd);
  if (!rate) return 0;
  return noahNeuronsFromUsd(finitePositive(milliYen) / 1000 / rate);
}

/**
 * 超えた分の円（切り上げ）。neurons × 0.000011 × yenPerUsd × (1 ＋ 5.5%)。
 * 整数で数える（大きい数でも、0.1 円の誤差で 1 円ずれない）。
 */
export function noahNeuronOverageMinor(neurons: number, yenPerUsd: number = NOAH_NEURON_BILLING_YEN_PER_USD): number {
  if (!Number.isSafeInteger(neurons) || neurons <= 0) return 0;
  const rate = finitePositive(yenPerUsd);
  if (!rate) return 0;
  const yenHundredths = BigInt(Math.round(rate * 100));
  // neurons × (MICRO_USD_PER_THOUSAND / 1e9) × (yenHundredths / 100) × ((10000 + bps) / 10000)
  const numerator = BigInt(neurons) * BigInt(MICRO_USD_PER_THOUSAND) * yenHundredths * BigInt(10_000 + NOAH_NEURON_OVERAGE_BPS);
  const denominator = BigInt(1e9) * BigInt(100) * BigInt(10_000);
  return Number((numerator + denominator - BigInt(1)) / denominator);
}

/** 月の基本枠の参照（UTC の月。base:YYYY-MM）。台帳の操作の番号（群・持ち主・種類・参照）で、月に 1 回だけになる。 */
export const noahNeuronBaseRef = (now: number) => `base:${new Date(now).toISOString().slice(0, 7)}`;

/** 月の基本枠の期限: 次の期間（次の UTC の月）の終わり。 */
export function noahNeuronBaseExpiry(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 2, 1);
}

/**
 * 1 件の仕事の分け方。取り置いた台帳の分（reserved）から先に使い、超えた分は後払い（overageMax まで）、台帳の余りは戻す。
 * 使った量がおかしい（負・整数でない）時は 0 と数える。後払いは overageMax を超えない（実行器が 1 件の上限で止める）。
 */
export function noahNeuronSplit(used: number, reserved: number, overageMax: number) {
  const n = Number.isSafeInteger(used) && used > 0 ? used : 0;
  const fromLedger = Math.min(n, reserved);
  const overage = Math.min(n - fromLedger, Math.max(0, overageMax));
  return { fromLedger, overage, refund: reserved - fromLedger };
}

/** アカウントのメニューのニューロンのカードに出す数（/api/noah/usage/allowances の neurons。設定が閉じている時は出さない）。 */
export type NoahNeuronView = {
  plan: 'esim' | 'free';
  /** eSIM の人だけ: 今月の分の残りと、月に含まれる分。 */
  month: { left: number; included: number } | null;
  /** たまっている分（今月の分のほか）と、一番早い期限。 */
  stored: { total: number; earliestExpiresAt: number | null };
  /** eSIM の人だけ: 今月の後払いと上限（円）。後払いの口が閉じている時は null。 */
  postpay: { usedMinor: number; capMinor: number } | null;
};
