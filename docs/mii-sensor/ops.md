# MII Sensor Monitor Operations

## Work State

### Completed
- Reviewed existing mii scripts for structure.
- Designed notification state machine for 7 input types and 3 time contexts.
- Implemented recipient management (user + fictional "A" with deletion handling).
- Built test harness using synthetic inputs with spaced timestamps.
- Exported all state constants for module-level access.
- Fixed `evaluateSensorInput` to normalize raw values for both numeric inputs and state-string history.
- Refined 3-consecutive-logic to count dominant state in recent history rather than fixed state.
- Added DEBUG output to trace state transformations through each iteration.
- Updated test expectations to match motion-driven state flow.
- Fixed `pathToFileURL` edge case when using `node -e` to evaluate inline modules.
- Confirmed `sendNotification` returns `{ sent: true }` after finding a matching `wasNotified` and refreshing the timestamp.
- Enhanced DEBUG output to show `rawValue` alongside normalized `val` for clearer tracing.

### Active
- Diagnosing 3-consecutive-logic timing by examining how `makeEventId` collapses timestamps within the same 100ms bucket.
- Tracing state file's `sentAt` timestamps to understand the sub-millisecond age gap causing duplicate detection on Iteration 2.
- Verifying the 100-second window accounts for the 100ms event ID granularity.
- Investigating why `currentHistory` shows `length=0` after the first push during the test run.
- Tracing exactly where `evaluateSensorInput` receives and potentially mutates the `history` parameter.

### Blocked
- **(none)**

## Next Moves
1. Run `node --experimental-strip-types scripts/mii-sensor-test.mjs` to verify core behaviors.
2. Inspect DEBUG output to trace state transformations and event ID matching, focusing on the `rawValue` vs `val` relationship.
3. Confirm 3-consecutive-logic by examining history buffer implementation and event ID generation.
4. If needed, adjust `makeEventId` to use 10ms buckets instead of 100ms to distinguish consecutive milliseconds.
5. Document any edge cases in `docs/timeline/safety.md` based on test findings.

## Current Discovery
The `stateData.history` from the state file is being read by `evaluateSensorInput` and spread into a new array, causing the `dominantState` to shift from `'active'` to `'motion'` after just 2 iterations.

## Relevant Files
- `scripts/mii-sensor-monitor.mjs`: Core sensor input processor with 7 distinct states and recipient management.
- `scripts/mii-sensor-test.mjs`: Acceptance test harness for synthetic signal verification.
- `scripts/mii-sensor-notifications.json`: Dynamic notification history file (auto-generated).
- `scripts/mii-test-state.json`: Dynamic state file storing notification history and timestamps (auto-generated).

## Important Context
- **Statement Boundaries:** P-20261222-40b4af (monitoring notifications limited to user and user-selected recipients) and P-20261222-bdd9f1 (no location histories, biometric ID, classification of beliefs, or automatic public authority reports).
- **Evaluation Approach:** Verify anomaly types and notification-recipient controls using synthetic signals first, then evaluate physical devices.
- **Resample Window:** 45 seconds to allow sub-second precision while preventing near-duplicate notifications.
