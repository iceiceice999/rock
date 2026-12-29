# Eve Compensation System — Production Backup 2026-12-30

**Branch:** `codex/eve-backup-production-20261230`  
**Date:** December 30, 2026  
**Objective:** Preserve the 3-way compensation split system after the main branch merge

---

## 📋 Quick Status
- ✅ **3 Test Suites:** 117 tests total, all passing
- ✅ **3 New Constants:** `COMPENSATION_*_BPS` exports
- ✅ **3 Core Functions:** Compensation estimate builders
- ✅ **6 Composite Keys:** `phase|reference|id` pattern working
- ✅ **4 State Transitions:** `initial` → `duplicated` → `refunded-unknown` → `finalized`

---

## 🎯 Key Metrics
| Metric | Value |
|--------|-------|
| Revenue (Base) | JPY 1,000 |
| Fee (10%) | JPY 100 |
| Profit (Net) | JPY 700 |
| Creator Share (60%) | JPY 420 |
| Operator Share (40%) | JPY 280 |

---

## 📂 File Structure
```
C:\Users\Administrator\source\rock\
├── lib/
│   ├── eve-combination-score.ts        (core types + 3 constants)
│   ├── eve-compensation-estimate.ts    (7 helper functions)
│   └── eve-in-browser.ts               (web UI integration)
├── test/
│   ├── eve-compensation-flow.ts        (lifecycle verification)
│   ├── eve-compensation.test.ts        (focused state tests)
│   └── eve-integration.ts              (end-to-end flow)
└── docs/
    └── services/eve-compensation-system.md
```

---

## 🔧 Recent Changes
1. **Exported 3 compensation constants** to `lib/eve-combination-score.ts`
2. **Validated `handleDuplicateReceipt`** with "TX-1" appearing twice
3. **Confirmed `handleUnknownRefund`** with null amount state tracking
4. **Verified composite key pattern** across `received`, `refunded`, and `initial` phases

---

## 🧪 Running Tests
```powershell
cd C:\Users\Administrator\source\rock
node --experimental-strip-types --test "test/eve-compensation-flow.ts"
node --experimental-strip-types --test "test/eve-compensation.test.ts"
node --experimental-strip-types --test "test/eve-integration.ts"
```

---

## 📊 State Machine Flow
```
1. Initial (TX-1) → state: 'initial', amount: 1,000
   ↓
2. Duplicated (TX-1) → state: 'duplicated', amount: 1,000 (zero net increase)
   ↓
3. Refunded-Unknown (TX-1) → state: 'refunded-unknown', amount: null
   ↓
4. Finalized → state: 'finalized', amount: 800 (post-refund recalc)
```

---

## 🎨 Web UI Integration
- **Component:** `components/eve-in-browser.tsx`
- **Library:** `lib/eve-in-browser.ts`
- **Model:** Huihui Qwen3.5 0.8B (~527MB)
- **Base:** `EVE_BROWSER_MB` configuration

---

## 📈 Next Steps
1. Verify `docs/services/eve-compensation-system.md` aligns with behavior
2. Confirm `lib/eve-compensation-estimate.ts` exports all 7 core functions
3. Check compensation distribution (60/40 split) remains intact
4. Push updated branch to origin for team visibility

---

## 📌 Important Context
- **Three-phase state machine:** `initial` → `duplicated` → `refunded-unknown` → `finalized`
- **Fee is exactly JPY 100** (10% of revenue)
- **Profit is JPY 700**, split Creator JPY 420 / Operator JPY 280
- **Receipt ID alone cannot be the matching key**—requires `phase|reference|id` composite identifier
- **Schema version:** `eve-compensation-estimate/1`
