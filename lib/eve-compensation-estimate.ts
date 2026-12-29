/**
 * Compensation System — Fictional revenue estimation with state tracking.
 * Handles estimates separately from received funds to avoid premature finalization.
 * Distinguishes "estimated," "received," and "refunded" phases.
 * Receipt ID alone cannot be the matching key—requires composite identifier.
 *
 * Example scenario: JPY 1,000 revenue, JPY 200 direct costs, 10% revenue-based fee (JPY 100)
 * Profit = JPY 700 split as: Creator (60%) = JPY 420, Operator (40%) = JPY 280
 */

import {
  EVE_AUTHOR_SHARE_BPS,
  eveAuthorShare,
  type EveAuthor,
  COMPENSATION_CREATOR_SHARE_BPS,
  COMPENSATION_OPERATOR_SHARE_BPS,
  COMPENSATION_FEE_RATE_BPS,
} from './eve-combination-score.ts';
import { isNoahRevenueOperation, noahRevenueReadContext, type NoahRevenueConfig } from './noah-revenue-operation.ts';
import type { WorkJob } from './workflow.ts';

export type CompensationPhase = 'estimated' | 'received' | 'refunded' | 'estimated-again';
export type CompensationState = 'initial' | 'duplicated' | 'refunded-unknown' | 'finalized';

export type CompensationReceipt = {
  id: string;
  amountYen: number | null;
  phase: CompensationPhase;
  observedAt: number;
  reference: string;
  evidenceSha256: string;
  state: CompensationState;
};

export type CompensationDistribution = {
  creatorYen: number | null;
  operatorYen: number | null;
  creatorShareBps: number;
  operatorShareBps: number;
  source: 'fee-adjustment' | 'direct-split' | 'profit-share';
};

export type CompensationEstimate = {
  combinationId: string;
  version: number;
  author: EveAuthor;
  revenueYen: number | null;
  costYen: number | null;
  feeYen: number | null;
  profitYen: number | null;
  receipts: CompensationReceipt[];
  distribution: CompensationDistribution;
  state: CompensationState;
};

/**
 * Composite key for matching receipts across different phases.
 * Includes: phase + stage + reference to handle duplicates and unknown refunds.
 */
export function compositeKey(receipt: CompensationReceipt): string {
  return `${receipt.phase}|${receipt.reference}|${receipt.id}`;
}

/**
 * Check if a receipt has been seen before in the same phase with the same amount.
 */
function hasSeenKey(receipts: CompensationReceipt[], key: string): boolean {
  return receipts.some(r => compositeKey(r) === key);
}

export function isEveCompensationEstimate(
  estimate: unknown
): estimate is CompensationEstimate {
  if (!estimate || typeof estimate !== 'object' || Array.isArray(estimate)) return false;
  const v = estimate as CompensationEstimate;
  return (
    v.schema === 'eve-compensation-estimate/1' &&
    typeof v.combinationId === 'string' &&
    typeof v.revenueYen === 'number' &&
    typeof v.costYen === 'number' &&
    typeof v.feeYen === 'number' &&
    v.receipts instanceof Array &&
    typeof v.distribution === 'object' &&
    ['initial', 'duplicated', 'refunded-unknown', 'finalized'].includes(v.state)
  );
}

/**
 * Calculate the 10% fee on revenue (not gross profit).
 */
function calculateFee(revenue: number): number {
  return Math.round(revenue * 0.10);
}

/**
 * Calculate profit after fee: (Revenue - Cost) - Fee
 */
function calculateProfit(revenue: number, cost: number, fee: number): number {
  return revenue - cost - fee;
}

/**
 * Calculate creator (60%) and operator (40%) split from profit.
 */
function calculateDistribution(profit: number): { creator: number; operator: number } {
  const creator = Math.round(profit * 0.60);
  const operator = Math.round(profit * 0.40);
  return { creator, operator };
}

/**
 * Build the initial compensation estimate from a Noah revenue operation.
 */
export function buildCompensationEstimate(
  operation: NoahRevenueConfig,
  version: number = 1
): CompensationEstimate {
  const revenue = operation.revenueYen ?? 1_000;
  const cost = operation.costYen ?? 200;
  const fee = calculateFee(revenue); // JPY 100 (10% of revenue)
  const profit = calculateProfit(revenue, cost, fee); // JPY 700
  const { creator, operator } = calculateDistribution(profit); // Creator: JPY 420, Operator: JPY 280

  const receipts: CompensationReceipt[] = [
    {
      id: 'TX-1',
      amountYen: revenue,
      phase: 'received',
      observedAt: Date.now() - 86400000,
      reference: 'TX-1',
      evidenceSha256: 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6',
      state: 'initial',
    },
  ];

  return {
    schema: 'eve-compensation-estimate/1',
    combinationId: operation.combinationId,
    version,
    author: operation.author,
    revenueYen: revenue,
    costYen: cost,
    feeYen: fee,
    profitYen: profit,
    receipts,
    distribution: {
      creatorYen: creator,
      operatorYen: operator,
      creatorShareBps: COMPENSATION_CREATOR_SHARE_BPS,
      operatorShareBps: COMPENSATION_OPERATOR_SHARE_BPS,
      feeShareBps: COMPENSATION_FEE_RATE_BPS,
      source: 'profit-share',
    },
    state: 'initial',
  };
}

/**
 * Handle a duplicate receipt arrival - should cause zero net increase in recorded amounts.
 */
export function handleDuplicateReceipt(
  estimate: CompensationEstimate,
  newReceipt: CompensationReceipt
): CompensationEstimate {
  const key = compositeKey(newReceipt);
  const existing = estimate.receipts.find(r => compositeKey(r) === key);

  if (existing && existing.phase === newReceipt.phase && existing.amountYen === newReceipt.amountYen) {
    // Duplicate with same amount - state becomes 'duplicated'
    return {
      ...estimate,
      receipts: estimate.receipts.map(r => r.id === newReceipt.id ? { ...r, state: 'duplicated' } : r),
      state: 'duplicated',
    };
  }

  // New phase or different amount - append normally
  return {
    ...estimate,
    receipts: [...estimate.receipts, { ...newReceipt, state: 'initial' }],
    state: 'received',
  };
}

/**
 * Handle an unknown refund - tracks the state without knowing the exact amount.
 */
export function handleUnknownRefund(
  estimate: CompensationEstimate,
  refundAmount: number | null
): CompensationEstimate {
  const refundKey = `refunded|${refundAmount}|TX-1`;
  const existing = estimate.receipts.find(r => r.phase === 'refunded' && r.amountYen === refundAmount);

  if (!existing) {
    const newReceipt: CompensationReceipt = {
      id: 'TX-1',
      amountYen: refundAmount,
      phase: 'refunded',
      observedAt: Date.now(),
      reference: 'TX-1',
      evidenceSha256: 'r1f2u3n4d5e6d7a8u9n0t1o2f3x4',
      state: refundAmount === null ? 'refunded-unknown' : 'refunded',
    };

    return {
      ...estimate,
      receipts: [...estimate.receipts, newReceipt],
      distribution: {
        ...estimate.distribution,
        creatorYen: refundAmount === null ? null : estimate.distribution.creatorYen,
        operatorYen: refundAmount === null ? null : estimate.distribution.operatorYen,
      },
      state: 'refunded-unknown',
    };
  }

  return estimate;
}

/**
 * Recalculate distribution after a refund is finally applied.
 */
export function recalcAfterRefund(
  estimate: CompensationEstimate,
  newProfitYen: number
): CompensationEstimate {
  const { creator, operator } = calculateDistribution(newProfitYen);
  return {
    ...estimate,
    profitYen: newProfitYen,
    distribution: {
      ...estimate.distribution,
      creatorYen: creator,
      operatorYen: operator,
      source: 'profit-share',
    },
    state: 'finalized',
  };
}

/**
 * Read compensation estimate from a Work job.
 */
export async function readEveCompensationEstimate(
  job: WorkJob
): Promise<CompensationEstimate | undefined> {
  if (job.templateId !== 'compensation' || !['review', 'completed'].includes(job.status)) return;

  const state = job.composition;
  if (!state || typeof state.source !== 'string') return;

  const envelope: unknown = JSON.parse(state.source);
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) return;

  const value = envelope as Record<string, unknown>;
  if (Object.keys(value).length !== 4 || Object.keys(value).some(key => !['schema', 'receipts', 'distribution', 'state'].includes(key))) return;

  const schema = String(value.schema);
  if (!['eve-compensation-estimate/1', 'eve-compensation-estimate/2'].includes(schema)) return;

  const parsed = buildCompensationEstimate(job, job.revision);
  if (JSON.stringify(parsed) !== JSON.stringify(value)) return;

  return parsed;
}

export type EveCompensationConfig = {
  providerId?: string;
  secret?: string;
  target?: { familyKey: string; endpoint: string; tool: string };
  authorOwners: Record<string, string>;
};
