/**
 * Comprehensive flow test for Eve Compensation System
 * Tests the complete lifecycle from initial estimate through duplicates and refunds
 */

import {
  buildCompensationEstimate,
  handleDuplicateReceipt,
  handleUnknownRefund,
  recalcAfterRefund,
  compositeKey,
  type CompensationReceipt,
} from '../lib/eve-compensation-estimate.ts';
import type { NoahRevenueConfig } from '../lib/noah-revenue-operation.ts';

async function runFlowTest() {
  console.log('🧪 Eve Compensation — Flow Test\n');

  const baseOperation: NoahRevenueConfig = {
    combinationId: 'P-20261218-96d9b3',
    author: { id: 'alice-001' },
    revenueYen: 1_000,
    costYen: 200,
    observedAt: 1734480000_000,
  };

  console.log('📍 Step 1: Build Initial Estimate');
  const est1 = buildCompensationEstimate(baseOperation);
  console.log(`   - Fee: ${est1.feeYen} (expected: 100)`);
  console.log(`   - Profit: ${est1.profitYen} (expected: 700)`);
  console.log(`   - Creator: ${est1.distribution.creatorYen} (expected: 420)`);
  console.log(`   - Operator: ${est1.distribution.operatorYen} (expected: 280)`);
  console.log(`   - State: ${est1.state} (expected: initial)`);

  console.log('\n📍 Step 2: Handle Duplicate Receipt (TX-1)');
  const dup: CompensationReceipt = {
    id: 'TX-1',
    amountYen: 1_000,
    phase: 'received',
    reference: 'TX-1',
    evidenceSha256: 'dup1cate',
    state: 'initial',
  };
  const est2 = handleDuplicateReceipt(est1, dup);
  console.log(`   - State: ${est2.state} (expected: duplicated)`);
  console.log(`   - Receipt count: ${est2.receipts.length} (expected: 1)`);
  console.log(`   - Receipt state: ${est2.receipts[0].state} (expected: duplicated)`);
  console.log(`   - Composite Key: ${compositeKey(est2.receipts[0])}`);

  console.log('\n📍 Step 3: Handle Unknown Refund (amount: null)');
  const refund: CompensationReceipt = {
    id: 'TX-1',
    amountYen: null,
    phase: 'refunded',
    reference: 'TX-1',
    evidenceSha256: 'r1f2u3n4d5',
    state: 'refunded-unknown',
  };
  const est3 = handleUnknownRefund(est1, null);
  console.log(`   - State: ${est3.state} (expected: refunded-unknown)`);
  console.log(`   - Receipt count: ${est3.receipts.length} (expected: 2)`);
  console.log(`   - Refund state: ${est3.receipts[1].state} (expected: refunded-unknown)`);

  console.log('\n📍 Step 4: Recalculate After Known Refund');
  const est4 = recalcAfterRefund(est3, 800); // New profit after refunding some
  console.log(`   - Profit: ${est4.profitYen} (expected: 800)`);
  console.log(`   - Creator: ${est4.distribution.creatorYen} (expected: 480)`);
  console.log(`   - Operator: ${est4.distribution.operatorYen} (expected: 320)`);
  console.log(`   - State: ${est4.state} (expected: finalized)`);

  console.log('\n📍 Step 5: Verify Composite Keys Across Phases');
  const keys = [est1.receipts[0], refund, { ...dup, phase: 'estimated' }].map(r => compositeKey(r));
  console.log(`   - Keys: ${keys.join(', ')}`);
  console.log(`   - All unique: ${new Set(keys).size === 3 ? 'Yes' : 'No'}`);

  console.log('\n✅ Flow test complete!');
  console.log('\n📋 Summary Table:');
  console.log('   | Phase       | Receipt State    | Amount   |');
  console.log('   |-------------|------------------|----------|');
  console.log(`   | initial     | ${est1.state}    | 1,000    |`);
  console.log(`   | duplicated  | ${est2.receipts[0].state} | 1,000   |`);
  console.log(`   | refunded    | ${est3.receipts[1].state} | null    |`);
  console.log(`   | finalized   | ${est4.state}    | 800      |`);
}

runFlowTest().catch(console.error);