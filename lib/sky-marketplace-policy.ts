/**
 * Sky Market's current commercial policy.
 *
 * This is a display/quote policy until the billing provider and payout
 * contract are enabled. Keeping it in one module prevents the marketplace,
 * connection passport and publisher copy from drifting apart.
 *
 * この 10% は、Agent でない Tool（Sky の Package）だけの率（R-noah-fees-01、W-noah-fees-2）。
 * 利用者が作った Agent が使われた時・買い切りで売れた時の会社の取り分は 0%（lib/noah-fee-policy.ts の USAGE_TAKE_BPS）。
 * Agent か Tool かは、出品者が自分で書けない印で決める（lib/sky-package-kind.ts）。
 * Noah の精算（lib/noah-akira*.ts・lib/noah-support*.ts）は、ここを読まない（tests/noah-fee-policy.test.mjs が見張る）。
 */
export const SKY_TOOL_COMMISSION_BPS = 1_000;
export const SKY_TOOL_COMMISSION_RATE = SKY_TOOL_COMMISSION_BPS / 10_000;
export const SKY_TOOL_COMMISSION_LABEL = '10%';

/** Tool の売上の、会社の取り分。整数（最小の通貨単位）だけで計算する。1 未満は切り捨てる。 */
export function skyToolCommissionMinor(grossMinor: number) {
  if (!Number.isSafeInteger(grossMinor) || grossMinor < 0)
    throw new Error('INVALID_GROSS_MINOR');
  return Number((BigInt(grossMinor) * BigInt(SKY_TOOL_COMMISSION_BPS)) / BigInt(10_000));
}

export function skyToolProviderNetMinor(grossMinor: number) {
  return grossMinor - skyToolCommissionMinor(grossMinor);
}

/**
 * @deprecated 前の名前。tests/noah-akira.test.mjs（別の担当の試験）が読むので、この 1 つだけ残す。
 * 新しいコードは SKY_TOOL_COMMISSION_BPS を使う。lib・app・components からは読まない（tests/sky-marketplace.test.mjs が見張る）。
 */
export const SKY_MARKETPLACE_COMMISSION_BPS = SKY_TOOL_COMMISSION_BPS;
