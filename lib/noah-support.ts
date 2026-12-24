/**
 * 応援（作業票 284。設計: docs/noah/pass-cabin-ark-20261213.md の 5.3・5.4・6.2）の決まりと、お礼のニューロンの式。保存・通信をしない。
 * - 額は 1 円から。上は、その人の後払いの月の上限まで。1 回の上限は NOAH_SUPPORT_MAX_MINOR。
 * - 行き先は Agent を作った人。会社の取り分は 0（lib/noah-fee-policy.ts の SUPPORT_TAKE_BPS）。決済の実費は受け取る側（アキラ決済の pspBearerZeroTake）。
 * - 応援する人は、決済の実費を上乗せして払う形も選べる（R-noah-fees-04。既定は切り）。その時、作った人の受け取りは応援の額以上になる。
 * - 後払いの明細に載せ、寄港日にまとめて請求する（その場でカードに請求しない）。
 * - お礼はニューロン。お金は戻らない。応援に、値上がり・分け前・お金が戻る約束は付けない。
 */
import { NOAH_CLOUD_NEURONS, NOAH_CLOUD_YEN_PER_USD } from './noah-cloud-contract.ts';

/** 1 回の応援の上限（候補）。 */
export const NOAH_SUPPORT_MAX_MINOR = 100_000;
/** 1 人が 24 時間に受け取れるお礼のニューロンの上限（候補）。 */
export const NOAH_SUPPORT_THANKS_DAILY_CAP = 10_000;
/** お礼の割合（応援した額の実費ぶんのニューロンの 1%）。1 万分率。 */
export const NOAH_SUPPORT_THANKS_BPS = 100;
/** 決済の実費の見込みの率（1 万分率。約 3.6%）。アキラ決済の見本の実費 testFeeBps と同じ数（試験で照らす）。 */
export const NOAH_SUPPORT_PSP_BPS = 360;
/** 画面の「すぐ選べる額」。 */
export const NOAH_SUPPORT_PRESETS = Object.freeze([100, 500, 1_000]);
/** お礼の計算枠の操作の ref の頭。1 つの応援に 1 つ（同じ ref の grant は 2 回書かれない）。 */
export const NOAH_SUPPORT_THANKS_REF = 'support:';

/** 1 ニューロンの実費（ドル）の 100 万倍（0.011 ドル ÷ 1,000 = 0.000011 ドル → 11）。 */
const MICRO_USD_PER_NEURON = Math.round(NOAH_CLOUD_NEURONS.usdPerThousand * 1_000);

/**
 * 応援のお礼のニューロン（作業票 284 の 2.2）。floor(額 ÷ 1 ドルの円 ÷ 0.000011 × 0.01)。
 * 浮動小数の誤差を避けるため、整数で計算する: 額 × 100 万 × 100 ÷ (円 × 11 × 1 万)。
 * TODO（作業票 283 の後で置き換える）: lib/noah-neuron.ts の「円 → ニューロン」の関数ができたら、それを使う。式は、この 1 か所だけに書く。
 */
export function noahSupportThanksNeurons(amountMinor: number, yenPerUsd: number = NOAH_CLOUD_YEN_PER_USD): number {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) throw new RangeError('Support amount must be a whole yen');
  if (!Number.isSafeInteger(yenPerUsd) || yenPerUsd < 1) throw new RangeError('Yen per dollar must be a whole number');
  const numerator = BigInt(amountMinor) * BigInt(1_000_000) * BigInt(NOAH_SUPPORT_THANKS_BPS);
  const denominator = BigInt(yenPerUsd) * BigInt(MICRO_USD_PER_NEURON) * BigInt(10_000);
  return Number(numerator / denominator);
}

/** 応援の額が、1 回の決まりに合うか（1 円から上限まで、整数）。 */
export function noahSupportAmountOk(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= NOAH_SUPPORT_MAX_MINOR;
}

/**
 * 請求する額。coverFee が真の時は ceil(応援の額 ÷ (1 − 実費の率))。偽の時は応援の額のまま。整数（最小の通貨単位）だけで計算する。
 */
export function noahSupportChargeMinor(amountMinor: number, coverFee: boolean, pspBps: number = NOAH_SUPPORT_PSP_BPS): number {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 1) throw new RangeError('Support amount must be a whole yen');
  if (!Number.isSafeInteger(pspBps) || pspBps < 0 || pspBps >= 10_000) throw new RangeError('Processor rate must be 0 to 9999 bps');
  if (!coverFee) return amountMinor;
  const rest = BigInt(10_000 - pspBps);
  const charge = Number((BigInt(amountMinor) * BigInt(10_000) + rest - BigInt(1)) / rest);
  if (!Number.isSafeInteger(charge)) throw new RangeError('Support charge is too large');
  return charge;
}

/** 応援の設定（NOAH_SUPPORT）。`on` の時だけ開く。アキラ決済が閉じている時も閉じる（入口の側で、両方を見る）。 */
export function parseNoahSupportFlag(env: Record<string, string | undefined>): boolean {
  return env.NOAH_SUPPORT === 'on';
}
