# MII Sensor Monitor Character

## Input Flow
1. **Raw Input:** Incoming sensor value (numeric or state-string) arrives with a timestamp.
2. **State Evaluation:** `evaluateSensorInput` normalizes the raw value against the current history buffer to determine the sensor's current state.
3. **Notification Decision:** `sendNotification` checks if the state has been seen recently using 100ms event IDs and a 45-second resample window.
4. **History Growth:** Each notification appends its result to the state file's `history` array, which feeds back into the next evaluation.

## The History Paradox
The state file maintains its own `history` array. Each time `sendNotification` evaluates an input, it:
1. Reads `stateData.history` from the file
2. Spreads it into a new array: `[...(stateData.history || []), result]`
3. Pushes the result, growing the buffer to 50 entries

**The Mystery:**
- Iteration 0: `currentHistory` empty, result is a fresh object
- Iteration 1: `currentHistory` has 1 `'motion'` item
- Iteration 2: `results[2].state` is `'no-detect'`, which normalizes to `'motion'` again!
- Pattern: `'no-detect'` (200) → 2000 → `'motion'`, repeating for all 4 inputs

The 3-consecutive-logic should trigger "no-communication" on the 4th motion, but the state file's own history is shifting the dominant state mid-stream.
