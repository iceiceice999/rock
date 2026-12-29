# MII Sensor Monitor

## Objective
Diagnose and fix the 3-consecutive-logic state machine timing issue in `mii-sensor-monitor.mjs` where the dominant state in the history buffer was being consumed or misidentified, causing premature or duplicated state transitions.

## Requirements
- **Sensor States:** 7 distinct states (`unknown`, `active`, `low`, `motion`, `no-detect`, `no-comm`, `low-batt`) with 3 time contexts.
- **3-Consecutive Logic:** 3 identical readings in the last 10 history entries promote to `STATE_NO_COMM`.
- **Event ID Granularity:** 100ms buckets (`${state}-${floor(timestamp/100)}`) to allow sub-second resolution while preventing near-duplicate notifications.
- **Resample Window:** 45-second window to allow state chaining without duplicate fatigue.
- **History Buffer:** Last 50 states retained for state chaining.
- **Raw Value Thresholds:** Low battery (`< 200`), Motion (`> 1000 and < 4000`), No detection (`>= 100 and < 1000`), Active (everything else).
- **Dominant State Logic:** First item in recent history becomes the dominant state; count its occurrences in the last 10 entries.

## Design Decisions
- **Event ID Format:** `${state}-${floor(timestamp/100)}` for 100ms resampling granularity.
- **Fictional Persona:** A "fictional person A" designated to test deletion handling.
- **No Signal Logic:** "No communication" = information not arriving; distinguish from "no detection" (a reading of zero) and "motion" (a reading of movement).
- **Raw Value Behavior:** Values normalized internally—numeric inputs pass through, state-string inputs map to sensible defaults (1500 for active, 2000 for others).
- **State Refresh Strategy:** `wasNotified` refreshes the state file's `sentAt` timestamp on each match to prevent near-duplicate blocking.
- **DEBUG Enhancement:** Added `rawValue` to DEBUG output to trace both the incoming input and the normalized value.
