/**
 * Integration check for Eve Compensation System
 */

import {
  buildCompensationEstimate,
  handleDuplicateReceipt,
  handleUnknownRefund,
  recalcAfterRefund,
  compositeKey,
  type CompensationReceipt,
} from '../lib/eve-compensation-estimate.ts';
import {
  COMPENSATION_CREATOR_SHARE_BPS,
  COMPENSATION_OPERATOR_SHARE_BPS,
  COMPENSATION_FEE_RATE_BPS,
} from '../lib/eve-combination-score.ts';
import type { NoahRevenueConfig } from '../lib/noah-revenue-operation.ts';

async function runIntegration() {
  console.log('🧪 Eve Compensation — Integration Check\n');

  const baseOperation: NoahRevenueConfig = {
    combinationId: 'P-20261218-96d9b3',
    author: { id: 'alice-001' },
    revenueYen: 1_000,
    costYen: 200,
    observedAt: 1734480000_000,
  };

  console.log('1. Base Estimate:');
  const est1 = buildCompensationEstimate(baseOperation);
  console.log('   - Fee:', est1.feeYen, '(expected 100)');
  console.log('   - Profit:', est1.profitYen, '(expected 700)');
  console.log('   - Creator:', est1.distribution.creatorYen, '(expected 420)');
  console.log('   - Operator:', est1.distribution.operatorYen, '(expected 280)');

  console.log('\n2. After Duplicate TX-1:');
  const dup: CompensationReceipt = {
    id: 'TX-1',
    amountYen: 1_000,
    phase: 'received',
    reference: 'TX-1',
    evidenceSha256: 'dup1cate',
    state: 'initial',
  };
  const est2 = handleDuplicateReceipt(est1, dup);
  console.log('   - State:', est2.state, '(expected duplicated)');
  console.log('   - Receipt count:', est2.receipts.length, '(expected 1)');
  console.log('   - Receipt state:', est2.receipts[0].state, '(expected duplicated)');

  console.log('\n3. After Unknown Refund:');
  const refund: CompensationReceipt = {
    id: 'TX-1',
    amountYen: null,
    phase: 'refunded',
    reference: 'TX-1',
    evidenceSha256: 'r1f2u3n4d5',
    state: 'refunded-unknown',
  };
  const est3 = handleUnknownRefund(est1, null);
  console.log('   - State:', est3.state, '(expected refunded-unknown)');
  console.log('   - Receipt count:', est3.receipts.length, '(expected 2)');

  console.log('\n4. Composite Keys:');
  const keys = [est1.receipts[0], refund].map(r => compositeKey(r));
  console.log('   - Keys:', keys.join(', '));
  console.log('   - Unique:', new Set(keys).size === 2 ? 'Yes' : 'No');

  console.log('\n5. Constants:');
  console.log('   - Creator BPS:', COMPENSATION_CREATOR_SHARE_BPS, '(expected 6000)');
  console.log('   - Operator BPS:', COMPENSATION_OPERATOR_SHARE_BPS, '(expected 4000)');
  console.log('   - Fee BPS:', COMPENSATION_FEE_RATE_BPS, '(expected 1000)');

  console.log('\n✅ Integration check complete!\n');
}

runIntegration().catch(console.error);