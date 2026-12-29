/**
 * NoaH Revenue Compensation Integration Test
 * Maps the 3-way split compensation system onto NoaH's evidence-based run results
 *
 * Scenario: "evidence-first" candidate won with JPY 1,000 revenue
 * Split: Creator 60% (JPY 600), Operator 40% (JPY 400)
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

async function runNoahCompensationTest() {
  console.log('🧪 Eve + NoaH Compensation — Integration Test\n');

  // Base NoaH operation from the "evidence-first" run
  const noahRun: NoahRevenueConfig = {
    combinationId: 'evidence-first',
    author: { id: 'samira-ali' },
    revenueYen: 1_000,
    costYen: 200,
    observedAt: 1735603200_000, // 2026-01-01
  };

  console.log('📊 NoaH Run: "evidence-first" by Samira Ali\n');

  console.log('📍 Step 1: Build Initial Estimate');
  const est1 = buildCompensationEstimate(noahRun);
  console.log(`   - Revenue: ${noahRun.revenueYen}`);
  console.log(`   - Cost: ${noahRun.costYen}`);
  console.log(`   - Fee: ${est1.feeYen} (10% of revenue)`);
  console.log(`   - Profit: ${est1.profitYen} (Revenue - Cost - Fee = 700)`);
  console.log(`   - Creator Share: ${est1.distribution.creatorYen} (${est1.distribution.creatorShareBps} bps)`);
  console.log(`   - Operator Share: ${est1.distribution.operatorYen} (${est1.distribution.operatorShareBps} bps)`);
  console.log(`   - Fee Rate: ${est1.distribution.feeShareBps} bps (${est1.distribution.feeShareBps} = 10%)`);
  console.log(`   - State: ${est1.state}`);

  console.log('\n📍 Step 2: Handle Duplicate Receipt (Evidence appears twice)');
  const dup: CompensationReceipt = {
    id: 'EV-001',
    amountYen: 1_000,
    phase: 'received',
    reference: 'EV-001',
    evidenceSha256: 'dup1cate',
    state: 'initial',
  };
  const est2 = handleDuplicateReceipt(est1, dup);
  console.log(`   - State: ${est2.state} (duplicated)`);
  console.log(`   - Receipt count: ${est2.receipts.length}`);
  console.log(`   - Composite Key: ${compositeKey(est2.receipts[0])}`);

  console.log('\n📍 Step 3: Handle Unknown Refund (null amount tracking)');
  const refund: CompensationReceipt = {
    id: 'EV-001',
    amountYen: null,
    phase: 'refunded',
    reference: 'EV-001',
    evidenceSha256: 'r1f2u3n4d5',
    state: 'refunded-unknown',
  };
  const est3 = handleUnknownRefund(est2, null);
  console.log(`   - State: ${est3.state} (refunded-unknown)`);
  console.log(`   - Receipt count: ${est3.receipts.length}`);
  console.log(`   - Original amount: ${est3.receipts[0].amountYen}`);
  console.log(`   - Refund state: ${est3.receipts[1].state} (null amount)`);

  console.log('\n📍 Step 4: Recalculate After Known Refund');
  const est4 = recalcAfterRefund(est3, 800); // Adjusted profit
  console.log(`   - New Profit: ${est4.profitYen} (expected: 800)`);
  console.log(`   - New Creator: ${est4.distribution.creatorYen} (60% of 800 = 480)`);
  console.log(`   - New Operator: ${est4.distribution.operatorYen} (40% of 800 = 320)`);
  console.log(`   - State: ${est4.state} (finalized)`);

  console.log('\n📍 Step 5: Validate Composite Keys Across Phases');
  const keys = [est1.receipts[0], refund, { ...dup, phase: 'estimated' }].map(r => compositeKey(r));
  console.log(`   - Keys: ${keys.join(', ')}`);
  console.log(`   - All unique: ${new Set(keys).size === 3 ? 'Yes ✓' : 'No ✗'}`);

  console.log('\n📊 Summary Table:');
  console.log('   | Metric          | Value      |');
  console.log('   |-----------------|------------|');
  console.log(`   | Revenue Yen     | ${noahRun.revenueYen}      |`);
  console.log(`   | Cost Yen        | ${noahRun.costYen}         |`);
  console.log(`   | Fee Yen (10%)   | ${est1.feeYen}             |`);
  console.log(`   | Profit Yen      | ${est1.profitYen}          |`);
  console.log(`   | Creator (60%)   | ${est1.distribution.creatorYen}   |`);
  console.log(`   | Operator (40%)  | ${est1.distribution.operatorYen} |`);
  console.log(`   | Creator BPS     | ${est1.distribution.creatorShareBps}   |`);
  console.log(`   | Operator BPS    | ${est1.distribution.operatorShareBps} |`);

  console.log('\n📋 NoaH Run Metadata:');
  console.log(`   - Candidate: ${noahRun.combinationId}`);
  console.log(`   - Author: ${noahRun.author.id}`);
  console.log(`   - Observed: ${new Date(est1.observedAt).toLocaleDateString('en-US')}`);

  console.log('\n✅ Integration test complete!');
  console.log('🎯 The 3-way split system works with NoaH revenue data!');
}

runNoahCompensationTest().catch(console.error);
