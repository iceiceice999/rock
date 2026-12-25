/**
 * 応援（作業票 284。設計: docs/noah/pass-cabin-ark-20261213.md の 5.3・5.4・6.2）の決まりと、お礼のニューロンの式。保存・通信をしない。
 * - 額は 1 円から。上は、その人の後払いの月の上限まで。1 回の上限は NOAH_SUPPORT_MAX_MINOR。
 * - 行き先は Agent を作った人。会社の取り分は 0。決済の実費は受け取る側（アキラ決済の pspBearerZeroTake）。
 *   応援する人が上乗せで払う形を選べる（既定は入り。W-noah-fees-5。下の「応援の上乗せ」）。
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

// ---------------------------------------------------------------------------
// 応援の上乗せ（W-noah-fees-5。決まりは R-noah-fees-06・R-noah-payments-03）
// 応援する人が、決済の実費を上乗せで払う。作った人は、応援の額を受け取る。会社の取り分は 0 のまま。
// - 既定は「入り」。切る事もできる。切った時は、今までと同じ（決済の実費は、受け取る側が持つ）。
// - 上乗せは、寄港日のまとめた請求（明細）1 つに、1 回だけ計算する。1 件ごとに見せた合計の足し算より、多く請求しない。
// - 受け取り残高だけで払った明細は、決済の実費が 0 なので、上乗せを取らない。
// ---------------------------------------------------------------------------

/** 率の分母（1 万分率）。 */
const BPS = 10_000;

/** 上乗せの行の、参照番号の頭。`support-fee:<応援の行の番号>:<quote か、明細の番号>`。 */
export const NOAH_SUPPORT_FEE_REF = 'support-fee:';
/** 上乗せの行の、請求の名前。 */
export const NOAH_SUPPORT_FEE_LABEL = '応援（決済の実費）';

/**
 * 上乗せに使う、決済の実費の率（1 万分率）。新しい数字は置かない。今ある定数（アキラ決済の testFeeBps。設計 5.4 の「約 3.6%」）から読む。
 * 候補: 本物の決済の会社は、まだ決まっていない（R-noah-payments-02）。決まったら、その会社の率を読む形に替える。
 * 応援の行の実費を、受け取る側が持つ決まり（pspBearerZeroTake が creator）の時だけ、上乗せがある。会社が持つ決まりの時と、率が読めない時は 0（上乗せを取らない）。
 */
export function noahSupportFeeBps(rules: { testFeeBps: number; pspBearerZeroTake: 'company' | 'creator' }): number {
  if (rules.pspBearerZeroTake !== 'creator') return 0;
  const bps = rules.testFeeBps;
  return Number.isSafeInteger(bps) && bps > 0 && bps < BPS ? bps : 0;
}

/**
 * 上乗せの額。式は `ceil(額 ÷ (1 − 実費の率)) − 額`（R-noah-fees-06）。整数だけで計算する。
 * 合計（額 + 上乗せ）から実費の率を引いた残りが、額を下回らない、一番小さい上乗せ。額が 0・率が 0 の時は 0。
 * まとめた額の上乗せは、分けた額の上乗せの足し算を超えない（切り上げは、足し算より大きくならない）。
 */
export function noahSupportSurcharge(amountMinor: number, feeBps: number): number {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) throw new RangeError('Support amount must be a whole yen');
  if (!Number.isSafeInteger(feeBps) || feeBps < 0 || feeBps >= BPS) throw new RangeError('Fee rate must be below 100%');
  if (amountMinor === 0 || feeBps === 0) return 0;
  const rest = BigInt(BPS - feeBps);
  const total = (BigInt(amountMinor) * BigInt(BPS) + rest - BigInt(1)) / rest;
  return Number(total - BigInt(amountMinor));
}

/** 上乗せを切った時に見せる、決済の実費の計算（額 × 率。半分を足して切り捨てる。試験用の決済会社の実費と同じ丸め）。 */
export function noahSupportFeeEstimate(amountMinor: number, feeBps: number): number {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) throw new RangeError('Support amount must be a whole yen');
  if (!Number.isSafeInteger(feeBps) || feeBps < 0 || feeBps >= BPS) throw new RangeError('Fee rate must be below 100%');
  return Number((BigInt(amountMinor) * BigInt(feeBps) + BigInt(BPS / 2)) / BigInt(BPS));
}

/**
 * 確かめる画面に出す 3 つの額（押す前に見せる）。画面と入口が、同じ式を使う。
 * - 上乗せが入り: 応援 + 決済の実費 = 合計。作った人が受け取る額は、応援の額。
 * - 上乗せが切り（か、率が 0）: 合計は応援の額。作った人が受け取る額は、応援の額から決済の実費の計算を引いた額。
 * 金額は、今の率で計算した数。約束ではない（実際に引かれる実費は、決済の会社が決める）。
 */
export function noahSupportQuote(amountMinor: number, feeBps: number, surcharge: boolean) {
  const on = surcharge && noahSupportSurcharge(amountMinor, feeBps) > 0;
  const feeMinor = on ? noahSupportSurcharge(amountMinor, feeBps) : noahSupportFeeEstimate(amountMinor, feeBps);
  return {
    surcharge: on, amountMinor, feeMinor,
    totalMinor: on ? amountMinor + feeMinor : amountMinor,
    creatorMinor: on ? amountMinor : Math.max(0, amountMinor - feeMinor),
  };
}

/** 応援の設定（NOAH_SUPPORT）。`on` の時だけ開く。アキラ決済が閉じている時も閉じる（入口の側で、両方を見る）。 */
export function parseNoahSupportFlag(env: Record<string, string | undefined>): boolean {
  return env.NOAH_SUPPORT === 'on';
}
