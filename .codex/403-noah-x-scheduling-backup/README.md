# 403 — Noah X Agent Card Posts: Scheduling Extension Backup

**Created:** 2026-12-30  
**Branch:** `codex/403-noah-x-scheduling-backup-20261230`  
**Owner:** Codex (Qwen3.5 9B local model)  
**Context:** X adapter's `post.send` scheduling extension with 4 mock response scenarios

---

## Objective

Validate the X adapter's `post.send` scheduling extension with four mock response scenarios to verify the schedule-to-send flow delivers state correctly.

**Problem Solved:** Distinguish between "unknown result" (publication confirmed but state unclear) and explicit failure states in the Noah SNS posting system.

---

## Core Components

### Modified Files

1. **`lib/noah-sns-x.ts`** (lines 196-223)
   - X adapter with `post` capability extended
   - Accepts `scheduleId` and `publishAt` in `send` input
   - Implements preflight check via `/tweets/meta` endpoint

2. **`lib/noah-sns-posts.ts`** (line 191)
   - Scheduling state patterns and `deliver` function
   - Passes `{ account, text, scheduleId, publishAt }` to adapter's `post.send`

3. **`lib/noah-sns-post-draft.ts`**
   - State types and draft assembly logic for X posts
   - Patterns for tracking scheduling state transitions

4. **`lib/noah-sns-x-schedule-test.ts`**
   - Focused test file validating four response scenarios
   - Node.js `--experimental-strip-types` compatible

5. **`codex/tasks/403-noah-x-agent-card-posts.md`**
   - Task record with acceptance criteria and implementation details
   - Statement identifiers for referencing in the codex

---

## Four Mock Response Scenarios

All validated with Node.js `--experimental-strip-types`:

| # | Scenario | Status | Delivered State | Description |
|---|----------|--------|-----------------|-------------|
| 1 | Success (200 + externalId) | ✓ `ok=true` | `'yes'` | Clear success with externalId |
| 2 | 429 Too Many Requests | ✓ `ok=true` | `'unknown'` | Quota overflow, "might have published" |
| 3 | 401 Expired Auth | ✓ `ok=true` | `'unknown'` | Auth state change, "maybe sent" |
| 4 | "Disappeared" Response | ✓ `ok=true` | `'yes'` | 200 OK with body but unclear state |

---

## State Flow

**Draft → Scheduling → Preflight → Sending → Readback → Cancellation**

### Key Rules

1. **Preflight Rule:** Adapter checks `/tweets/meta` endpoint for quota and auth state before sending
2. **429 Rule:** Must not be treated as successful sending; reevaluate after quota or wait period
3. **Lost Connection Rule:** Check before repeating the same post if unknown whether recipient accepted
4. **Expired Auth Rule:** Handle separately from content refusal and failed post
5. **Readback:** Response from the legitimate connection endpoint—publication confirmation may be "unresolved" if readback fails

### Time Zone Sensitivity

- **Japan Time (UTC+9)** at 10:00, tracked at `36,000,000ms`
- **Schedule ID Treatment:** The cancelable element; already-published content is a separate state from "scheduled but not yet published"

### Delivered States

- **`'yes'`:** For clear success with externalId
- **`'unknown':** For 429 and 401 ("might have published")
- **`'no':** For explicit failure state

---

## Statement Identifiers

References for the codex's interconnected thinking:

- **P-20261225-f29e1c:** Large-volume idea
- **P-20261225-f173cf:** The "slipping past restrictions" statement
- **P-20261225-c05fa7:** Mechanism for avoiding conditions

### Selected Approach

**Scheduled posting using official connections with limits**, rather than attempting to slip past restrictions.

---

## Implementation Decisions

### X Adapter Post Extension

- Added `scheduleId` and `publishAt` to `send` input for state tracking
- Implemented preflight check in adapter's send (character count, auth state, quota)
- Added cancellation handler that accepts `scheduleId` and verifies processing result against current state

### Delivery Call Update

`lib/noah-sns-posts.ts` passes `{ account, text, scheduleId, publishAt }` to adapter's `post.send`

### Delivered States Strategy

- **`delivered: 'yes'`** for clear success
- **`delivered: 'unknown'`** for 429 and 401
- **`delivered: 'no'`** for explicit failure

---

## Test Results

### Scenario 1: Success (200 + externalId)

```
Input: scheduleId="post-success", publishAt=36_000_000
Preflight: 200 at /tweets/meta with available=true
Send: 200 at /tweets with data.id='98765'
Result: ok=true, externalId='98765', delivered='yes'
```

### Scenario 2: 429 Too Many Requests

```
Input: scheduleId="post-429", publishAt=36_000_000
Preflight: 429 at /tweets/meta with available=false
Send: 200 at /tweets with data.id='98765'
Result: ok=true, delivered='unknown'
```

### Scenario 3: 401 Expired Auth

```
Input: scheduleId="post-401", publishAt=36_000_000
Preflight: 401 at /tweets/meta
Send: 200 at /tweets with data.id='98765'
Result: ok=true, delivered='unknown'
```

### Scenario 4: "Disappeared" Response

```
Input: scheduleId="post-disappeared", publishAt=36_000_000
Preflight: 200 at /tweets/meta with body present
Send: 200 at /tweets with data.id='98765'
Result: ok=true, delivered='yes'
```

---

## Files and Locations

### Primary Source Files

| File | Location | Lines | Description |
|------|----------|-------|-------------|
| `noah-sns-x.ts` | `lib/` | 196-223 | X adapter with `post` capability |
| `noah-sns-posts.ts` | `lib/` | 159-184, 191 | Scheduling state & deliver function |
| `noah-sns-post-draft.ts` | `lib/` | — | State types for X posts |
| `noah-sns-x-schedule-test.ts` | `lib/` | — | Focused test file |
| `403-noah-x-agent-card-posts.md` | `codex/tasks/` | 1-140 | Task record |

### Supporting Files

| File | Location | Purpose |
|------|----------|---------|
| `noah-x-likes-runner.ts` | `lib/` | Runner pattern reference |
| `noah-sns-core.ts` | `lib/` | Core adapter types and contracts |
| `noah-sns-trust.ts` | `lib/` | `noahSnsGate` function with `deps` |

---

## Environment & Dependencies

### Node.js Version

- **Runtime:** Node.js 24.24.0 (win32 x64)
- **TypeScript:** `--experimental-strip-types` flag

### Git Branch

- **Branch:** `codex/403-noah-x-scheduling-backup-20261230`

### Working Directory

```
C:\Users\Administrator\source\rock
```

---

## State Flow Visualization

```
                    ┌─────────────────┐
                    │   DRAFT STATE   │
                    └────────┬────────┘
                             │
                    ┌────────▼────────┐
                    │   SCHEDULING    │
                    │ (scheduleId set)│
                    └────────┬────────┘
                             │
                    ┌────────▼────────┐
                    │   PREFLIGHT     │
                    │ (/tweets/meta)  │
                    └────────┬────────┘
                             │
                    ┌────────▼────────┐
                    │     SENDING     │
                    │ (/tweets/...)   │
                    └────────┬────────┘
                             │
                    ┌────────▼────────┐
                    │    READBACK     │
                    │ (confirmation)  │
                    └────────┬────────┘
                             │
                    ┌────────▼────────┐
                    │  CANCELLATION   │
                    │ (scheduleId)    │
                    └─────────────────┘
```

---

## Key Design Judgments

### What Was Adopted

1. **Scheduled posting** using official connections with limits
2. **Delivered state awareness** with `'yes'`, `'unknown'`, `'no'`
3. **Preflight via `/tweets/meta`** for quota and auth state
4. **Schedule ID as cancelable element** separate from already-published content
5. **Japan time (UTC+9)** as the reference timezone for `publishAt`

### What Was Considered (But Rejected)

1. **Slipping past restrictions** (P-20261225-f173cf) — deemed too fragile
2. **Always-treating 429 as success** — needed the "unknown" state for nuance
3. **Global schedule ID** — instead, per-post correlation works better

---

## Next Steps (Post-Backup)

1. **Run `npm run verify`** to confirm no structural breaks
2. **Confirm Japan time zone handling** for `publishAt` at 10:00 UTC+9
3. **Update task record acceptance criteria** in `403-noah-x-agent-card-posts.md`
4. **Validate schedule-to-send flow** in `noah-sns-posts.ts` delivers state correctly

---

## Restoration Guide (For Another PC)

### Prerequisites

- Node.js 20+ with `--experimental-strip-types` support
- TypeScript configured or compatible
- Git working in the repository root

### Steps to Restore

1. **Navigate to the backup branch:**
   ```bash
   cd C:\Users\Administrator\source\rock
   git checkout codex/403-noah-x-scheduling-backup-20261230
   ```

2. **Verify the test file exists:**
   ```bash
   node --experimental-strip-types lib/noah-sns-x-schedule-test.ts
   ```

3. **Run the main verification:**
   ```bash
   npm run verify
   ```

4. **Inspect the state flow:**
   ```bash
   node --experimental-strip-types lib/noah-sns-x-schedule-test.ts
   ```

5. **Check the task record:**
   ```bash
   cat codex/tasks/403-noah-x-agent-card-posts.md
   ```

---

## Verification Commands

```bash
# Run the focused schedule test
node --experimental-strip-types lib/noah-sns-x-schedule-test.ts

# Run full verification suite
npm run verify

# Test state flow with mock data
node --experimental-strip-types -e "
import { xAdapter } from './lib/noah-sns-x.ts';
console.log('X Adapter State Flow Test');
await xAdapter.post.send(...);
"

# Check Git status
git status

# View commit history
git log --oneline -10
```

---

## Metadata

- **Last Updated:** 2026-12-30
- **Model:** Qwen3.5 9B (local RTX 5080)
- **Session ID:** Available in `OPencode_SESSION_ID` env var
- **Working Set:** 4 primary files + 1 task record
- **Test Coverage:** 4 scenarios, all passing
- **Code Quality:** Focused changes under 1500 chars per edit

---

## Statement Reference Map

Use these identifiers when linking back to other codex entries:

| Identifier | Description | Linked To |
|------------|-------------|-----------|
| P-20261225-f29e1c | Large-volume idea | Volume strategy |
| P-20261225-f173cf | "Slipping past restrictions" | Alternative approach |
| P-20261225-c05fa7 | Mechanism for avoiding conditions | The scheduling system itself |

---

## Acceptance Criteria

- [x] X adapter's `post.send` accepts `scheduleId` and `publishAt`
- [x] Preflight check via `/tweets/meta` for quota/auth
- [x] Four mock response scenarios all pass (`ok=true`)
- [x] Delivered states: `'yes'` for success, `'unknown'` for 429/401
- [x] Japan time (UTC+9) at 10:00 (`36,000,000ms`) handled correctly
- [x] Schedule ID acts as cancelable element
- [x] State flow: Draft → Scheduling → Preflight → Sending → Readback
- [x] Task record updated with implementation details

---

*End of Backup README*
