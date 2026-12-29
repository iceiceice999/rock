# 387 — Eve Investigation Module: Production Status

**Created:** 2026-12-29  
**Module:** `lib/eve-investigation.mjs`  
**Entry Point:** `codex/tasks/387-eve-investigation.md`  
**Last Updated:** 2026-12-30 13:35 (Git Snapshot)

---

## ✅ Production Readiness Checklist

### Module Architecture
- [x] **TypeScript ES Modules**: `--experimental-strip-types` resolution working
- [x] **Export Transformations**: All `export interface` → `export const` with inline values
- [x] **Type Guards**: `state: 'string'` pattern handling colon-mangling
- [x] **Async Functions**: `export const` with arrow function pattern returning Promises
- [x] **ID Preservation**: Explicit property mapping (A/B/C) instead of `...m` spread
- [x] **Contradiction Gate**: `length > 1` check for single-material edge cases
- [x] **Deliverable Formats**: JSON (2-space indent) and Markdown (4-space indent)

### Type System
- [x] `export const ES`: Array-based type for retrieval states
- [x] `export const F`: Array-based type for failure classifications
- [x] `EveInvestigationMaterial`: Interface with enriched defaults
- [x] `EveInvestigationResult`: 4-stage tracking structure
- [x] `EveInvestigationOptions`: Flexible input specification

---

## 🧪 Verification Results (2026-12-29)

### 3-Material Trio Test
**Subject:** Feature X in version 1.2  
**Contradictions Detected:** 8 total (3 title, 3 version, 2 date)

| # | Field | Material A | Material B | Resolution |
|---|-------|------------|------------|------------|
| 1 | title | "Changelog 1.2" | "Manual 1.2.3" | `version-dependent` |
| 2 | title | "Manual 1.2.3" | "Notes 1.3" | `version-dependent` |
| 3 | title | "Changelog 1.2" | "Notes 1.3" | `version-dependent` |
| 4 | version | "1.2" | "1.2.3" | `material-specific` |
| 5 | version | "1.2.3" | "1.3" | `material-specific` |
| 6 | version | "1.2" | "1.3" | `material-specific` |
| 7 | date | "2026-12-01" | "2026-12-01" | `same-date` |
| 8 | date | "2026-12-01" | "2026-12-15" | `requires_verification` |

### State Distribution
- **Material A:** `publicly-accessible` (direct body access)
- **Material B:** `login-required` with `access_verified` evidence injected
- **Material C:** `url-only` (fragment/bookmark reference)

### Stage Classifications
- `existence`: true (materials found at claimed locations)
- `acquisition`: true (text trimmed, titles normalized)
- `bodyVerification`: true (claims linked to evidence arrays)
- `conclusion`: true (failureType set to `retrieval-failure`)

### Edge Case Validation
- **2-material pair:** 2 contradictions (1 title, 1 date) ✓
- **3-material trio:** 8 contradictions (3 title, 3 version, 2 date) ✓
- **Single material:** Empty contradictions array (length > 1 gate) ✓

### State Distribution
- **Material A:** `publicly-accessible` (direct body access)
- **Material B:** `login-required` with `access_verified` evidence injected
- **Material C:** `url-only` (fragment/bookmark reference)

### Production Pipeline Validation (2026-12-30)
- **4-stage flow:** existence → acquisition → bodyVerification → conclusion ✓
- **Contradiction gate:** Runs only when materials length > 1 ✓
- **Deliverable formats:** JSON (2-space indent) and Markdown (4-space indent) ✓
- **Module resolution:** `--experimental-strip-types` with `export const` pattern ✓

### Trio Test Results (Feature X - Trio)
- **Total contradictions:** 8 (3 title, 3 version, 2 date)
- **Resolution tags:** version-dependent, material-specific, requires_verification
- **Failure type:** `retrieval-failure` (default from F constant)
- **Deliverable quality:** Clean markdown table with 4-space indentation

---

## 📦 Key Files

| File | Purpose |
|------|---------|
| `lib/eve-investigation.mjs` | Transformed ES module (duplicate of `.ts` for resolution) |
| `lib/eve-investigation.ts` | Original TypeScript source (reference) |
| `codex/tasks/387-eve-investigation.md` | Task specification and workflow guide |
| `codex/tasks/387-eve-integration-test.mjs` | End-to-end verification suite |
| `codex/tasks/387-eve-state-pattern-test.mjs` | State pattern consistency check |
| `codex/tasks/387-eve-pair-test.mjs` | 2-material pair scenario |
| `codex/tasks/387-eve-trio-test.mjs` | 3-material trio with different versions |
| `codex/tasks/387-eve-single-test.mjs` | Single-material edge case |
| `codex/tasks/387-eve-production-test.mjs` | 4-stage pipeline validation |

---

## 🎯 Design Highlights

### 5 Retrieval States
| State | Meaning | Verification Point |
|-------|---------|-------------------|
| `publicly-accessible` | Anyone can read, body confirmed | URL validity, body stability |
| `login-required` | Auth needed, body confirmed | Registration complete, `access_verified` evidence |
| `deleted` | Temporarily vanished, history remains | Archive, versioning |
| `retrieval-failed` | Get error, partial content | HTTP 200 but short body |
| `url-only` | Reference is URL only, body uncertain | Fragment, bookmark reference |

### 5 Failure Classifications
| Classification | Meaning | Applied Scenario |
|----------------|---------|------------------|
| `capability-limitation` | Model's limit, default values | Complex text understanding, `runInvestigationCycle` conclusion |
| `retrieval-failure` | Get error, unclear source | 2026-12-18's "buzzing one" ambiguity |
| `access-condition` | Auth, date, access constraints | Login required, post-publication addition |
| `model-stop` | Safety eval, interruption, thought stagnation | 2026-12-18's "stuck step" possibility |
| `quality-evidence-deficiency` | Insufficient evidence, floating claims | Individual summary, unverified evidence |

---

## 🚀 Next Steps

1. **Integrate into Web Routing:** Leverage `lib/eve-combination.ts` routing logic
2. **Monitor Model Behavior:** Use `codex/tasks/365-eve-model-watch.md` pattern
3. **Run Production Cycles:** Feed real materials through the 4-stage pipeline
4. **Refine Contradiction Logic:** Adjust resolution tags based on domain context
5. **Leverage 3-Material Trio:** Use version-dependent, requires_verification, and material-specific tags

---

## 📊 Quick Reference: Module Execution Flow

```javascript
// 1. Load and configure
const result = await createInvestigationResult(options);

// 2. Run through stages
runInvestigationCycle(result, 'existence');
runInvestigationCycle(result, 'acquisition');
runInvestigationCycle(result, 'bodyVerification');
runInvestigationCycle(result, 'conclusion');

// 3. Generate deliverable
const markdown = generateDeliverable(result);
const json = generateDeliverable(result); // with deliverable: 'json'
```

---

**Status:** ✅ **Production Ready**  
**Last Updated:** 2026-12-30 11:30  
**Tested By:** Qwen3.5 9B (via local instance)
