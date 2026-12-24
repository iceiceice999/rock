import { USAGE_TAKE_BPS } from './noah-fee-policy.ts';

/**
 * Sky Market's current commercial policy.
 *
 * This is a display/quote policy until the billing provider and payout
 * contract are enabled. Keeping it in one module prevents the marketplace,
 * connection passport and publisher copy from drifting apart.
 *
 * この 10% は、Sky の Tool（Agent でない Package）だけの率。Noah に載る利用者の Agent は、
 * listedPackageCommissionMinor を通して 0%（lib/noah-fee-policy.ts の USAGE_TAKE_BPS。R-noah-fees-01）。
 */
export const SKY_MARKETPLACE_COMMISSION_BPS = 1_000;
export const SKY_MARKETPLACE_COMMISSION_RATE =
  SKY_MARKETPLACE_COMMISSION_BPS / 10_000;
export const SKY_MARKETPLACE_COMMISSION_LABEL = '10%';

export function marketplaceCommissionMinor(grossMinor: number) {
  if (!Number.isSafeInteger(grossMinor) || grossMinor < 0)
    throw new Error('INVALID_GROSS_MINOR');
  return Number((BigInt(grossMinor) * BigInt(SKY_MARKETPLACE_COMMISSION_BPS)) / BigInt(10_000));
}

/** 1 つの Package の売上の、会社の取り分。noahAgent は lib/noah-agent-package-view.ts の isNoahAgentPackage の答え。 */
export function listedPackageCommissionMinor(grossMinor: number, noahAgent: boolean) {
  if (!noahAgent) return marketplaceCommissionMinor(grossMinor);
  if (!Number.isSafeInteger(grossMinor) || grossMinor < 0)
    throw new Error('INVALID_GROSS_MINOR');
  return Number((BigInt(grossMinor) * BigInt(USAGE_TAKE_BPS)) / BigInt(10_000));
}

export function marketplaceProviderNetMinor(grossMinor: number) {
  return grossMinor - marketplaceCommissionMinor(grossMinor);
}
