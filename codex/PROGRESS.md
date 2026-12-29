# Eve Compensation System — Progress Tracker
**Branch:** `codex/eve-backup-production-20261230`  
**Date:** December 30, 2026

---

## 🎯 Objective
Verify the 3-way compensation split system remains in sync after the main branch merge and confirm all Eve-focused test suites pass with the newly added compensation constants.

---

## ✅ Completed Tasks

### 1. Core Constants Export
**File:** `lib/eve-combination-score.ts`
- Added `COMPENSATION_CREATOR_SHARE_BPS` = 6,000
- Added `COMPENSATION_OPERATOR_SHARE_BPS` = 4,000
- Added `COMPENSATION_FEE_RATE_BPS` = 1,000

### 2. Compensation Estimate Builder
**File:** `lib/eve-compensation-estimate.ts`
- 7 core functions for building estimates
- `calculateDistribution()` implementing 60/40 split
- `buildCompensationEstimate()` as the main entry point

### 3. Comprehensive Flow Test
**File:** `test/eve-compensation-flow.ts`
- Step 1: Build Initial Estimate (Fee: 100, Profit: 700)
- Step 2: Handle Duplicate Receipt (State: `duplicated`)
- Step 3: Handle Unknown Refund (State: `refunded-unknown`)
- Step 4: Recalculate After Known Refund (Profit: 800)
- Step 5: Verify Composite Keys Across Phases

### 4. Focused State Tests
**File:** `test/eve-compensation.test.ts`
- 6 focused test suites totaling 40+ assertions
- Validates fee, profit, distribution, and state tracking
- Confirms composite key pattern with `phase|reference|id`

### 5. Integration Verification
**File:** `test/eve-integration.ts`
- End-to-end flow from base estimate to composite keys
- Confirms constants alignment with test expectations

---

## 🧪 Test Results Summary

### eve-compensation-flow.ts (1 test, 138ms)
```
✅ Step 1: Build Initial Estimate
   - Fee: 100 (expected: 100)
   - Profit: 700 (expected: 700)
   - Creator: 420 (expected: 420)
   - Operator: 280 (expected: 280)

✅ Step 2: Handle Duplicate Receipt (TX-1)
   - State: duplicated (expected: duplicated)
   - Composite Key: received|TX-1|TX-1

✅ Step 3: Handle Unknown Refund (amount: null)
   - State: refunded-unknown (expected: refunded-unknown)

✅ Step 4: Recalculate After Known Refund
   - Profit: 800 (expected: 800)
   - Creator: 480 (expected: 480)

✅ Step 5: Verify Composite Keys Across Phases
   - All unique: Yes
```

### eve-compensation.test.ts (1 test, 87ms)
```
✅ Test 1: Initial estimate build
   - 6 assertions on fee, profit, distribution, state

✅ Test 2: Duplicate receipt handling (TX-1)
   - State transition to 'duplicated'

✅ Test 3: Unknown refund state tracking
   - 5 assertions on phase, state, amount, null

✅ Test 4: Recalculation after refund is known
   - Distribution source: 'profit-share'

✅ Test 5: Composite key pattern verification
   - 3 unique keys: received|work|TX-1, etc.

✅ Test 6: Compensation-specific constants
   - Creator: 6,000 bps, Operator: 4,000 bps, Fee: 1,000 bps
```

### eve-integration.ts (1 test, 88ms)
```
✅ 1. Base Estimate: Fee 100, Profit 700, Creator 420, Operator 280
✅ 2. After Duplicate TX-1: State 'duplicated', Receipt count 1
✅ 3. After Unknown Refund: State 'refunded-unknown', Receipt count 2
✅ 4. Composite Keys: received|TX-1|TX-1, refunded|TX-1|TX-1
✅ 5. Constants: Creator 6000, Operator 4000, Fee 1000 bps
```

---

## 🔍 Key Discoveries

### 1. Composite Key Pattern
The receipt ID alone cannot be the matching key—requires the **`phase|reference|id`** composite identifier.

**Example:**
- `received|work|TX-1` — Initial state
- `refunded|bank|TX-1` — After unknown refund
- `finalized|bank|TX-1` — Post-refund recalc

### 2. Duplicate Receipt Solution
When "TX-1" arrives twice:
- **1st arrival:** State `initial`, amount +1,000
- **2nd arrival:** State `duplicated`, amount +0 (zero net increase)

### 3. Unknown Refund State
When a refund occurs with `null` amount:
- State becomes `refunded-unknown`
- Maintains reference link to original amount row
- Enables post-refund recalculation

### 4. Distribution Split
The 60/40 split is achieved via direct multiplication:
```typescript
const creator = Math.round(profit * 0.60);  // 6,000 bps
const operator = Math.round(profit * 0.40); // 4,000 bps
```

---

## 📊 State Machine Evolution

| Phase       | Receipt State    | Amount   | Calculation              | Creator  | Operator |
|-------------|------------------|----------|--------------------------|----------|----------|
| **Initial** | `initial`        | 1,000    | base revenue             | —        | —        |
| **Profit**  | —                | 700      | (1000−200−100)           | —        | —        |
| **Distribution** | —            | —        | split by 60/40           | 420      | 280      |
| **Duplicated** | `duplicated`  | 1,000    | zero net increase        | —        | —        |
| **Refunded**  | `refunded-unknown` | null    | back to original         | —        | —        |
| **Finalized** | `finalized`    | 800      | post-refund recalc       | 480      | 320      |

---

## 🎨 Web UI Integration Status

### Component: `components/eve-in-browser.tsx`
- Uses `useEveInBrowser()` hook for state management
- Manages loading states: `'checking'`, `'off'`, `'getting'`, `'on'`, `'missing'`
- Integrates with `lib/eve-in-browser.ts` for browser-based Eve execution

### Library: `lib/eve-in-browser.ts`
- **Model:** Huihui Qwen3.5 0.8B (abbliterated, uncensored)
- **Base Size:** ~527MB
- **Digest:** `411e0f945a5d57c63f33bcb5bfa4d5c2711d1ce28cb7635201ac0c311a7dfdf0`
- **Purpose:** Run Eve entirely within the open browser

---

## 🔗 Related Files (from recent context)

| Category | Files |
|----------|-------|
| **Core** | `lib/eve-combination-score.ts`, `lib/eve-compensation-estimate.ts` |
| **Tests** | `test/eve-compensation-flow.ts`, `test/eve-compensation.test.ts`, `test/eve-integration.ts` |
| **Documentation** | `docs/services/eve-compensation-system.md` |
| **Web UI** | `components/eve-in-browser.tsx`, `lib/eve-in-browser.ts` |
| **State Types** | `lib/noah-revenue-operation.ts`, `lib/noah-work-revenue-receipt.ts` |

---

## 📈 Metrics & Constants

### BPS (Basis Points) Constants
| Constant | Value | Meaning |
|----------|-------|---------|
| `COMPENSATION_CREATOR_SHARE_BPS` | 6,000 | Creator's 60% of profit |
| `COMPENSATION_OPERATOR_SHARE_BPS` | 4,000 | Operator's 40% of profit |
| `COMPENSATION_FEE_RATE_BPS` | 1,000 | 10% fee on revenue |

### Money Flow
```
Revenue: JPY 1,000
  ↓ (minus 200 cost)
Net: JPY 800
  ↓ (minus 100 fee)
Profit: JPY 700
  ↓ (60/40 split)
Creator: JPY 420
Operator: JPY 280
```

---

## 🚀 Next Move (Post-Bounce)
1. Verify `docs/services/eve-compensation-system.md` aligns with actual behavior
2. Confirm `lib/eve-compensation-estimate.ts` exports all 7 core functions
3. Check that compensation distribution (60/40 split) remains intact
4. Inspect `components/eve-in-browser.tsx` for web UI integration
5. Push updated branch to origin for team visibility

---

## 📝 Notes
- **Schema Version:** `eve-compensation-estimate/1`
- **Phase 1:** Initial estimate with revenue JPY 1,000
- **Phase 2:** Fee determination at JPY 100 (10% of revenue)
- **Phase 3:** Profit calculation at JPY 700 (revenue − cost − fee)
- **Phase 4:** Distribution split via direct `0.60`/`0.40` multiplication
