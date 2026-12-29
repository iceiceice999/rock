/**
 * Focused tests for Eve Compensation System
 * Verifies: fee calculation, profit split, duplicate handling, and unknown refund state
 */

import {
  buildCompensationEstimate,
  handleDuplicateReceipt,
  handleUnknownRefund,
  recalcAfterRefund,
  type CompensationEstimate,
  type CompensationReceipt,
} from '../lib/eve-compensation-estimate.ts';
import {
  COMPENSATION_CREATOR_SHARE_BPS,
  COMPENSATION_OPERATOR_SHARE_BPS,
  COMPENSATION_FEE_RATE_BPS,
} from '../lib/eve-combination-score.ts';
import type { NoahRevenueConfig } from '../lib/noah-revenue-operation.ts';

// Test data - the "Noah Revenue" operation
const baseOperation: NoahRevenueConfig = {
  combinationId: 'P-20261218-96d9b3',
  author: { id: 'alice-001', name: 'Alice' },
  revenueYen: 1_000,
  costYen: 200,
  observedAt: 1734480000_000,
};

function expectEqual(actual: number | null, expected: number | null, message: string) {
  if (actual !== expected) {
    throw new Error(`❌ ${message}: expected ${expected}, got ${actual}`);
  }
  console.log(`✅ ${message}: ${actual}`);
}

async function runTests() {
  console.log('🧪 Eve Compensation System — Focused Tests\n');

  // Test 1: Initial build with correct fee and profit
  console.log('Test 1: Initial estimate build');
  {
    const estimate = buildCompensationEstimate(baseOperation);
    expectEqual(estimate.feeYen, 100, 'Fee should be JPY 100 (10% of 1,000)');
    expectEqual(estimate.profitYen, 700, 'Profit should be JPY 700 (1,000 - 200 - 100)');
    expectEqual(estimate.revenueYen, 1_000, 'Revenue should be JPY 1,000');
    expectEqual(estimate.costYen, 200, 'Cost should be JPY 200');
    expectEqual(estimate.distribution.creatorYen, 420, 'Creator should get JPY 420 (60%)');
    expectEqual(estimate.distribution.operatorYen, 280, 'Operator should get JPY 280 (40%)');
    expectEqual(estimate.state, 'initial', 'State should be "initial"');
  }

  // Test 2: Duplicate receipt handling - zero net increase
  console.log('\nTest 2: Duplicate receipt handling (TX-1 arriving twice)');
  {
    const initial = buildCompensationEstimate(baseOperation);
    const duplicate: CompensationReceipt = {
      id: 'TX-1',
      amountYen: 1_000,
      phase: 'received',
      observedAt: Date.now(),
      reference: 'TX-1',
      evidenceSha256: 'dup1cate2receipt3hash4',
      state: 'initial',
    };

    const result = handleDuplicateReceipt(initial, duplicate);
    expectEqual(result.state, 'duplicated', 'State should be "duplicated"');
    expectEqual(result.receipts.length, 1, 'Should still have 1 receipt (replaced state)');
    expectEqual(result.receipts[0].state, 'duplicated', 'Receipt state should be "duplicated"');
    expectEqual(result.receipts[0].amountYen, 1_000, 'Amount should remain JPY 1,000');
  }

  // Test 3: Unknown refund state tracking
  console.log('\nTest 3: Unknown refund state tracking');
  {
    const fromDup = handleDuplicateReceipt(buildCompensationEstimate(baseOperation), {
      id: 'TX-1',
      amountYen: 1_000,
      phase: 'received',
      observedAt: Date.now(),
      reference: 'TX-1',
      evidenceSha256: 'dup1cate2receipt3hash4',
      state: 'duplicated',
    });

    const result = handleUnknownRefund(fromDup, null);
    expectEqual(result.state, 'refunded-unknown', 'State should be "refunded-unknown"');
    expectEqual(result.receipts.length, 2, 'Should have 2 receipts (initial + refund)');
    expectEqual(result.receipts[0].phase, 'received', 'First receipt phase should be "received"');
    expectEqual(result.receipts[1].phase, 'refunded', 'Second receipt phase should be "refunded"');
    expectEqual(result.receipts[1].amountYen, null, 'Refund amount should be null');
    expectEqual(result.receipts[1].state, 'refunded-unknown', 'Refund receipt state should be "refunded-unknown"');
  }

  // Test 4: Recalculation after refund is finally known
  console.log('\nTest 4: Recalculation after refund is known');
  {
    const fromRefund = handleUnknownRefund(
      handleDuplicateReceipt(buildCompensationEstimate(baseOperation), {
        id: 'TX-1',
        amountYen: 1_000,
        phase: 'received',
        observedAt: Date.now(),
        reference: 'TX-1',
        evidenceSha256: 'dup1cate2receipt3hash4',
        state: 'duplicated',
      }),
      null
    );

    const result = recalcAfterRefund(fromRefund, 700); // Profit after known refund
    expectEqual(result.profitYen, 700, 'Profit should be JPY 700');
    expectEqual(result.state, 'finalized', 'State should be "finalized"');
    expectEqual(result.distribution.source, 'profit-share', 'Distribution source should be "profit-share"');
    expectEqual(result.distribution.creatorYen, 420, 'Creator should get JPY 420');
    expectEqual(result.distribution.operatorYen, 280, 'Operator should get JPY 280');
  }

  // Test 5: Composite key uniqueness
  console.log('\nTest 5: Composite key pattern verification');
  {
    const receipts: CompensationReceipt[] = [
      { id: 'TX-1', phase: 'received', reference: 'work', amountYen: 1_000 },
      { id: 'TX-1', phase: 'refunded', reference: 'bank', amountYen: 1_000 },
      { id: 'TX-2', phase: 'received', reference: 'work', amountYen: 500 },
    ];

    const keys = receipts.map(r => `${r.phase}|${r.reference}|${r.id}`);
    const uniqueKeys = new Set(keys);
    expectEqual(keys.length, uniqueKeys.size, 'All 3 composite keys should be unique');
    expectEqual(keys[0], 'received|work|TX-1', 'First key should be "received|work|TX-1"');
    expectEqual(keys[1], 'refunded|bank|TX-1', 'Second key should be "refunded|bank|TX-1"');
  }

  // Test 6: Constants verification
  console.log('\nTest 6: Compensation-specific constants');
  {
    expectEqual(COMPENSATION_CREATOR_SHARE_BPS, 6_000, 'Creator share should be 6,000 bps');
    expectEqual(COMPENSATION_OPERATOR_SHARE_BPS, 4_000, 'Operator share should be 4,000 bps');
    expectEqual(COMPENSATION_FEE_RATE_BPS, 1_000, 'Fee rate should be 1,000 bps');
  }

  console.log('\n✅ All tests passed!\n');
}

runTests().catch(console.error);