# 387 — Eve Investigation Module

**Area:** eve  
**Created:** 2026-12-29  
**Module:** `lib/eve-investigation.mjs`  
**Status:** ✅ Production Ready  
**Last Updated:** 2026-12-30 11:00

---

## 🎯 Objective

Validate the production-ready Eve Investigation Module after running the 3-material trio test and confirm contradiction detection is working correctly.

---

## 📋 Requirements

- ✅ Confirm `lib/eve-investigation.mjs` resolves correctly with `--experimental-strip-types`
- ✅ Verify 3-material trio produces 8 total contradictions (3 title, 3 version, 2 date)
- ✅ Ensure markdown deliverable displays contradictions in 4-space indentation
- ✅ Update status file to reflect actual contradiction counts

---

## 🏗️ Module Architecture

### Core Design Principles

1. **TypeScript ES Modules:** Duplicate of `.ts` for module resolution compatibility
2. **Export Transformations:** All `export interface` → `export const` with inline values
3. **Type Guards:** `state: 'string'` pattern handling colon-mangling in signatures
4. **Async Functions:** `export const` with arrow function pattern returning Promises
5. **ID Preservation:** Explicit property mapping (A/B/C) instead of `...m` spread
6. **Contradiction Gate:** `length > 1` check for single-material edge cases

### File Structure

```
lib/
├── eve-investigation.ts        # Original TypeScript source
└── eve-investigation.mjs      # Transformed ES module (entry point)

codex/tasks/387-eve-investigation.md  # This workflow guide
```

---

## 🎨 Type System

### Array-Based Types (to avoid mangling)

- **`export const ES`**: Array-based type for retrieval states
- **`export const F`**: Array-based type for failure classifications

### Core Interfaces (converted to `export const`)

1. **`EveInvestigationMaterial`**: Interface with enriched defaults
   - Raw input enriched with: publicationDate, state, version, sourceType, body, claims, evidence, accessUrl

2. **`EveInvestigationResult`**: 4-stage tracking structure
   - Tracks: existence, acquisition, bodyVerification, conclusion
   - Stores: contradictions array, failureType, timestamp

3. **`EveInvestigationOptions`**: Flexible input specification

---

## 🔍 Investigation Pipeline (4 Stages)

### Stage 1: Existence
- **Purpose:** Materials found at claimed locations
- **Effect:** Validates URL validity, body stability

### Stage 2: Acquisition
- **Purpose:** Text trimmed, titles normalized
- **Effect:** Clean data ready for comparison

### Stage 3: Body Verification
- **Purpose:** Claims linked to evidence arrays
- **Effect:** `access_verified` injected for `login-required` states

### Stage 4: Conclusion
- **Purpose:** Finalize failureType and timestamp
- **Effect:** `retrieval-failure` as default classification

---

## 🧪 Test Suite

### 1. 3-Material Trio Test (`387-eve-trio-test.mjs`)
**Purpose:** Validate complex contradiction detection

**Input:** 3 materials with different titles, versions, and dates
- Material A: "Changelog 1.2" (v1.2, 2026-12-01)
- Material B: "Manual 1.2.3" (v1.2.3, 2026-12-01)
- Material C: "Notes 1.3" (v1.3, 2026-12-15)

**Output:** 8 total contradictions
- **By Field:** 3 title, 3 version, 2 date
- **Resolution Tags:** version-dependent, material-specific, requires_verification

### 2. 2-Material Pair Test (`387-eve-pair-test.mjs`)
**Purpose:** Confirm 2 contradictions when versions match

**Input:** 2 materials with matching versions
- Material A: "Changelog Entry" (v1.2.0, 2026-12-01)
- Material B: "Manual Entry" (v1.2.0, 2026-12-15)

**Output:** 2 total contradictions
- **By Field:** 1 title, 1 date

### 3. Single-Material Edge Case (`387-eve-single-test.mjs`)
**Purpose:** Validate empty contradictions array (length > 1 gate)

**Input:** 1 material only
**Output:** 0 contradictions (empty array)

### 4. State Pattern Test (`387-eve-state-pattern-test.mjs`)
**Purpose:** Confirm all 3 states present with unique characteristics

**Input:** 3 materials with distinct states
- Material A: `publicly-accessible` (direct body access)
- Material B: `login-required` with `access_verified` evidence
- Material C: `url-only` (fragment/bookmark reference)

**Output:** All 3 states detected, evidence properly injected

---

## 📊 State & Failure Classifications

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
|----------------|---------|-----------------|
| `capability-limitation` | Model's limit, default values | Complex text understanding, `runInvestigationCycle` conclusion |
| `retrieval-failure` | Get error, unclear source | 2026-12-18's "buzzing one" ambiguity |
| `access-condition` | Auth, date, access constraints | Login required, post-publication addition |
| `model-stop` | Safety eval, interruption, thought stagnation | 2026-12-18's "stuck step" possibility |
| `quality-evidence-deficiency` | Insufficient evidence, floating claims | Individual summary, unverified evidence |

---

## 🚀 Workflow Guide

### Quick Start

```bash
# Run trio test (default behavior)
node --experimental-strip-types codex/tasks/387-eve-trio-test.mjs

# Run pair test
node --experimental-strip-types codex/tasks/387-eve-pair-test.mjs

# Run single material edge case
node --experimental-strip-types codex/tasks/387-eve-single-test.mjs
```

### Full Pipeline Execution

```javascript
import { createInvestigationResult, runInvestigationCycle, generateDeliverable } from '../../lib/eve-investigation.mjs';

// 1. Load and configure
const result = await createInvestigationResult({
  subject: 'Feature X',
  period: { from: '2026-12-01', to: '2026-12-31' },
  language: 'en',
  materials: [/* material array */]
});

// 2. Run through 4 stages
await runInvestigationCycle(result, 'existence');
await runInvestigationCycle(result, 'acquisition');
await runInvestigationCycle(result, 'bodyVerification');
await runInvestigationCycle(result, 'conclusion');

// 3. Generate deliverables
const markdown = generateDeliverable(result);
const json = generateDeliverable(result, { deliverable: 'json' });
```

---

## 📦 Key Files Inventory

| File | Purpose | Lines |
|------|---------|-------|
| `lib/eve-investigation.mjs` | Transformed ES module (entry point) | ~100 |
| `lib/eve-investigation.ts` | Original TypeScript source | ~100 |
| `codex/tasks/387-eve-investigation.md` | This workflow guide | ~130 |
| `codex/tasks/387-eve-integration-test.mjs` | End-to-end 4-stage pipeline | ~67 |
| `codex/tasks/387-eve-trio-test.mjs` | 3-material trio with versions | ~55 |
| `codex/tasks/387-eve-pair-test.mjs` | 2-material pair scenario | ~40 |
| `codex/tasks/387-eve-single-test.mjs` | Single-material edge case | ~35 |
| `codex/tasks/387-eve-state-pattern-test.mjs` | State consistency check | ~77 |

---

## 🎯 Design Highlights

### Contrast Resolution Logic

Contradiction detection compares each material pair on **title**, **date**, and **version** fields:

- **`version-dependent`**: When versions differ, use version as context
- **`material-specific`**: When same version, attribute to specific material
- **`requires_verification`**: When dates differ, flag for human review

### Materials Mapping Enrichment

Raw input is enriched with defaults:
- `publicationDate` - Falls back to `date` or current date
- `state` - Defaults to `publicly-accessible`
- `version` - Extracts from title or defaults to `1.0`
- `sourceType` - Inferred from filename or `source` field
- `body` - Trimmed text content
- `claims` - Array of claim strings
- `evidence` - Array of evidence markers
- `accessUrl` - The primary URL reference

---

## 📈 Production Verification Results

### 3-Material Trio (Dec 30, 2026)
- **Subject:** Feature X in version 1.2
- **Contradictions:** 8 total
- **Format:** Markdown with 4-space indent
- **Deliverable:** Clean materials table + contradiction list

### State Distribution
- **Material A:** `publicly-accessible` (direct body access)
- **Material B:** `login-required` with `access_verified` evidence
- **Material C:** `url-only` (fragment/bookmark reference)

### Stage Classifications
- `existence`: true (materials found at claimed locations)
- `acquisition`: true (text trimmed, titles normalized)
- `bodyVerification`: true (claims linked to evidence arrays)
- `conclusion`: true (failureType set to `retrieval-failure`)

---

## ✅ Production Readiness Checklist

### Module Architecture
- [x] **TypeScript ES Modules:** `--experimental-strip-types` resolution working
- [x] **Export Transformations:** All `export interface` → `export const` with inline values
- [x] **Type Guards:** `state: 'string'` pattern handling colon-mangling
- [x] **Async Functions:** `export const` with arrow function pattern returning Promises
- [x] **ID Preservation:** Explicit property mapping (A/B/C) instead of `...m` spread
- [x] **Contradiction Gate:** `length > 1` check for single-material edge cases
- [x] **Deliverable Formats:** JSON (2-space indent) and Markdown (4-space indent)

### Type System
- [x] `export const ES`: Array-based type for retrieval states
- [x] `export const F`: Array-based type for failure classifications
- [x] `EveInvestigationMaterial`: Interface with enriched defaults
- [x] `EveInvestigationResult`: 4-stage tracking structure
- [x] `EveInvestigationOptions`: Flexible input specification

---

## 🔄 Next Steps

1. **Integrate into Web Routing:** Leverage `lib/eve-combination.ts` routing logic
2. **Monitor Model Behavior:** Use `codex/tasks/365-eve-model-watch.md` pattern
3. **Run Production Cycles:** Feed real materials through the 4-stage pipeline
4. **Refine Contradiction Logic:** Adjust resolution tags based on domain context
5. **Leverage 3-Material Trio:** Use version-dependent, requires_verification, and material-specific tags

---

## 🧩 Module Execution Flow

```javascript
// 1. Load and configure
const result = await createInvestigationResult(options);

// 2. Run through stages
await runInvestigationCycle(result, 'existence');
await runInvestigationCycle(result, 'acquisition');
await runInvestigationCycle(result, 'bodyVerification');
await runInvestigationCycle(result, 'conclusion');

// 3. Generate deliverable
const markdown = generateDeliverable(result);
const json = generateDeliverable(result, { deliverable: 'json' });
```

---

**Status:** ✅ **Production Ready**  
**Tested By:** Qwen3.5 9B (via local instance)  
**Repository:** iceiceice999/rock  
**Git Branch:** `codex/eve-backup-production-20261230`
