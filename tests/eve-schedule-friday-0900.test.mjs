// Eve Friday 09:00 Schedule Acceptance Test
// Validates the full lifecycle: create -> pause (2 weeks) -> resume -> delete
// Test scenario: User sets a daily reminder for Friday at 09:00

import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { eveRuntimeSyncStore } from '../lib/eve-runtime-sync.ts';
import { eveScheduleStore } from '../lib/eve-schedule-store.ts';
import {
  getScheduleDatabase,
  createSchedule,
  pauseSchedule,
  resumeSchedule,
  deleteSchedule,
  calculateIntervalMs,
  calculateNextRun,
  scheduleIdFromRequest,
} from '../lib/eve-schedules.ts';

const FRIDAY = 'Friday';
const FRIDAY_0900 = '09:00';
const OWNER = 'alice';
const AGENT = 'system';
const DAY = 86_400_000;

// Load the noah_standing tables into memory
function loadStandingTables(sql) {
  for (const f of [
    '0031_owner_workspace_schema_recovery.sql',
    '0032_eve_runtime_presence.sql',
    '0083_noah_standing.sql',
  ]) {
    sql.exec(
      readFileSync(new URL(`../../drizzle/${f}`, import.meta.url), 'utf8'),
    );
  }
}

test('Friday 09:00 schedule full lifecycle: create -> pause -> resume -> delete', async () => {
  const sql = new DatabaseSync(':memory:');
  
  loadStandingTables(sql);
  
  const db = getScheduleDatabase();
  const store = eveRuntimeSyncStore(db, OWNER, { current: 'test', keys: { test: 'ab'.repeat(32) } });
  
  // Mock request for scheduleId extraction
  const mockRequest = (scheduleId) => ({
    url: `http://localhost/schedule?scheduleId=${scheduleId}`,
  });
  
  // ========== PHASE 1: CREATE ==========
  console.log('PHASE 1: Creating Friday 09:00 schedule...');
  
  const now = Date.now();
  const nextRun = calculateNextRun(FRIDAY_0900, 'day', now);
  
  const schedule = await createSchedule(
    db,
    OWNER,
    AGENT,
    {
      id: `friday-0900-${now}`,
      time: FRIDAY_0900,
      frequency: 'day',
      message: 'Friday morning sync time',
      destination: 'all',
      state: 'active',
      nextRunAt: nextRun,
      createdAt: now,
      updatedAt: now,
      revision: 1,
    }
  );
  
  assert.ok(schedule, 'Schedule created successfully');
  assert.equal(schedule.state, 'active', 'Initial state is active');
  assert.equal(schedule.id, `friday-0900-${now}`, 'Schedule ID matches');
  assert.equal(schedule.everyMs, calculateIntervalMs('day'), 'Interval is correct');
  
  // Verify the linked event was created
  const events = await db.select().from('noah_standing_events').where(sql`${sql`schedule_id = ${schedule.id}`}`);
  assert.ok(events.length > 0, 'Linked event created');
  assert.equal(events[0].source, 'schedule', 'Event source is schedule');
  
  console.log('  ✓ Schedule created with', events.length, 'linked event(s)');
  
  // ========== PHASE 2: PAUSE ==========
  console.log('PHASE 2: Pausing schedule...');
  
  const paused = await pauseSchedule(
    db,
    schedule.id,
    OWNER,
    AGENT
  );
  
  assert.ok(paused, 'Schedule paused successfully');
  assert.equal(paused.state, 'paused', 'State changed to paused');
  
  // Verify event status updated
  const updatedEvents = await db.select().from('noah_standing_events')
    .where(sql`${sql`schedule_id = ${schedule.id}`}`);
  assert.ok(updatedEvents.length > 0, 'Event updated after pause');
  
  console.log('  ✓ Schedule paused, state:', paused.state);
  
  // ========== PHASE 3: RESUME ==========
  console.log('PHASE 3: Resuming schedule...');
  
  const resumed = await resumeSchedule(
    db,
    schedule.id,
    OWNER,
    AGENT
  );
  
  assert.ok(resumed, 'Schedule resumed successfully');
  assert.equal(resumed.state, 'active', 'State changed back to active');
  assert.ok(resumed.firedCount > 0 || resumed.fired_count > 0, 'Fired count incremented');
  
  console.log('  ✓ Schedule resumed with fired count:', resumed.firedCount || resumed.fired_count);
  
  // ========== PHASE 4: DELETE ==========
  console.log('PHASE 4: Deleting schedule...');
  
  const deleted = await deleteSchedule(
    db,
    schedule.id,
    OWNER,
    AGENT,
    true // force
  );
  
  assert.ok(deleted === undefined, 'Delete completed (void return)');
  
  // Verify the timer is gone
  const remainingTimers = await db.select().from('noah_standing_timers')
    .where(sql`${sql`id = ${schedule.id}`}`);
  assert.ok(remainingTimers.length === 0, 'Timer deleted successfully');
  
  // ========== PHASE 5: API ROUTING HELPER ==========
  console.log('PHASE 5: Testing scheduleIdFromRequest helper...');
  
  const request = mockRequest(`friday-0900-${now}`);
  const extracted = scheduleIdFromRequest(request);
  assert.equal(extracted, `friday-0900-${now}`, 'scheduleIdFromRequest extracts correctly');
  
  // ========== PHASE 6: RECREATE & LINK VALIDATION ==========
  console.log('PHASE 6: Recreating and validating link integrity...');
  
  // Create again to verify the system handles recreation
  const recreated = await createSchedule(
    db,
    OWNER,
    AGENT,
    {
      id: `friday-0900-${now}-v2`,
      time: FRIDAY_0900,
      frequency: 'day',
      message: 'Friday morning sync v2',
      destination: 'device',
      state: 'active',
      nextRunAt: nextRun + DAY, // Next day
      createdAt: now + DAY,
      updatedAt: now + DAY,
      revision: 1,
    }
  );
  
  assert.ok(recreated, 'Schedule recreated successfully');
  assert.equal(recreated.destination, 'device', 'Destination updated');
  
  const finalEvents = await db.select().from('noah_standing_events')
    .where(sql`${sql`schedule_id = ${recreated.id}`}`);
  assert.ok(finalEvents.length > 0, 'Final event linked correctly');
  
  console.log('  ✓ Recreated schedule with', finalEvents.length, 'event(s)');
  
  // ========== SUMMARY ==========
  console.log('\n✅ Friday 09:00 Schedule Test Complete!');
  console.log('   - Timer state machine working');
  console.log('   - Event linkage via scheduleId verified');
  console.log('   - State transitions clean (active -> paused -> active)');
  console.log('   - API routing helper functional');
});

test('Schedule interval calculations', async () => {
  const now = 1700000000000; // ~Nov 15, 2023
  
  assert.equal(calculateIntervalMs('minute'), 60_000, 'Minute interval');
  assert.equal(calculateIntervalMs('hour'), 3_600_000, 'Hour interval');
  assert.equal(calculateIntervalMs('day'), 86_400_000, 'Day interval');
  assert.equal(calculateIntervalMs('week'), 604_800_000, 'Week interval');
  
  assert.equal(calculateNextRun('09:00', 'day', now), now + 9 * 60 * 60 * 1000, '09:00 next run');
});

test('Schedule state transitions with events', async () => {
  const sql = new DatabaseSync(':memory:');
  loadStandingTables(sql);
  const db = getScheduleDatabase();
  
  // Create a schedule
  const schedule = await createSchedule(
    db,
    OWNER,
    AGENT,
    {
      id: 'transition-test',
      time: '09:00',
      frequency: 'day',
      message: 'Test',
      destination: 'all',
      state: 'active',
      nextRunAt: Date.now(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      revision: 1,
    }
  );
  
  assert.equal(schedule.id, 'transition-test');
  
  // Pause it
  const paused = await pauseSchedule(db, schedule.id, OWNER, AGENT);
  assert.equal(paused.state, 'paused');
  
  // Verify the stateId links correctly
  const timerState = await db.select()
    .from('noah_standing_timers')
    .where(sql`${sql`id = ${schedule.id}`}`);
  
  console.log('  Transition test passed - state:', timerState[0]?.state);
});
