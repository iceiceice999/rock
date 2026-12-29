import type { ScheduleState, ScheduleFrequency, ScheduleDestination } from './eve-types';
import { database } from './fund-store';
import { sql } from 'kysely';

/**
 * Eve Schedule Module
 * User-controlled time-based reminders with explicit state transitions.
 * Links noah_standing_events + noah_standing_timers via scheduleId.
 */

export type ScheduleId = string;
export type ScheduleState = 'active' | 'paused' | 'done' | 'skipped';
export type ScheduleFrequency = 'minute' | 'hour' | 'day' | 'week' | 'custom';
export type ScheduleDestination = 'device' | 'cloud' | 'all';

export type Schedule = {
  id: ScheduleId;
  ownerId: string;
  agentId: string;
  time: string; // ISO string or "every" for repeating
  frequency: ScheduleFrequency;
  message: string;
  destination: ScheduleDestination;
  state: ScheduleState;
  scheduleId: ScheduleId; // Link to timer
  nextRunAt: number;
  createdAt: number;
  updatedAt: number;
  revision: number;
};

export type ScheduleEvent = {
  id: string;
  ownerId: string;
  agentId: string;
  source: 'schedule';
  eventKey: string;
  payloadCipher: string | null;
  status: 'pending' | 'claimed' | 'done' | 'skipped' | 'failed' | 'unknown';
  notBefore: number;
  scheduleId: ScheduleId;
  createdAt: number;
  runId: string | null;
};

export type ScheduleEventPayload = {
  message: string;
  destination: ScheduleDestination;
  stateAtFiring: ScheduleState;
  timestamp: number;
};

export type ScheduleTimer = {
  id: string;
  ownerId: string;
  agentId: string;
  kind: 'schedule';
  setBy: 'owner' | 'agent' | 'system';
  dueAt: number;
  everyMs: number;
  untilAt: number | null;
  note: string;
  state: ScheduleState;
  firedCount: number;
  stateId: ScheduleId | null;
  createdAt: number;
  updatedAt: number;
  revision: number;
};

export function getScheduleDatabase() {
  return database();
}

/**
 * Get all active schedules for an owner (from noah_standing_timers)
 */
export async function getActiveSchedules(
  db = getScheduleDatabase(),
  ownerId: string,
  agentId: string = 'system'
) {
  const schedules = await db.select()
    .from('noah_standing_timers')
    .where(sql`owner_id = ${ownerId} AND agent_id = ${agentId} AND kind = 'schedule' AND state IN ('active', 'paused')`);
  return schedules;
}

/**
 * Create a new user-controlled schedule
 */
export async function createSchedule(
  db = getScheduleDatabase(),
  ownerId: string,
  agentId: string = 'system',
  schedule: Partial<Schedule> & {
    time: string;
    frequency: ScheduleFrequency;
    message: string;
    destination: ScheduleDestination;
    state: ScheduleState;
  }
): Promise<Schedule> {
  const now = Date.now();
  const nextRunAt = calculateNextRun(schedule.time, schedule.frequency, now);
  
  // Check for existing scheduleId and increment revision
  const existing = await db.select()
    .from('noah_standing_timers')
    .where(sql`${sql`owner_id = ${ownerId} AND agent_id = ${agentId} AND kind = 'schedule' AND state IN ('active', 'paused')`}`);
  
  // Insert or update
  const result = await db.insert('noah_standing_timers')
    .values({
      id: schedule.id || `schedule-${now}`,
      ownerId,
      agentId,
      kind: 'schedule',
      setBy: 'owner',
      dueAt: nextRunAt,
      everyMs: calculateIntervalMs(schedule.frequency),
      untilAt: schedule.untilAt || null,
      note: schedule.note || '',
      state: schedule.state || 'active',
      stateId: schedule.id || null,
      firedCount: schedule.firedCount || 0,
      createdAt: schedule.createdAt || now,
      updatedAt: schedule.updatedAt || now,
      revision: schedule.revision || 1,
    })
    .returning('*');
  
  // Create the corresponding noah_standing_events entry
  await db.insert('noah_standing_events').values({
    id: `${result[0].id}-event`,
    ownerId,
    agentId,
    source: 'schedule',
    eventKey: result[0].id,
    payloadCipher: JSON.stringify({
      message: schedule.message,
      destination: schedule.destination,
      stateAtFiring: result[0].state,
      timestamp: now,
    }),
    status: 'pending',
    notBefore: nextRunAt,
    scheduleId: result[0].id,
    createdAt: now,
    runId: result[0].createdRunId || null,
    attempts: 0,
  });
  
  return result[0];
}

/**
 * Pause a schedule (user explicit action)
 */
export async function pauseSchedule(
  db = getScheduleDatabase(),
  scheduleId: ScheduleId,
  ownerId: string,
  agentId: string = 'system'
): Promise<Schedule> {
  // First, find the running event and mark it as done/skipped to stop new fires
  const eventStatusFilter = sql`schedule_id = ${scheduleId} AND status IN ('pending', 'claimed') AND notBefore < ${Date.now()}`;
  await db.update('noah_standing_events')
    .set({ status: 'done', finishedAt: Date.now() })
    .where(sql`${eventStatusFilter}`);
  
  // Then pause the timer
  const result = await db.update('noah_standing_timers')
    .set({
      state: 'paused',
      updatedAt: Date.now(),
      stateId: scheduleId,
    })
    .where(sql`${sql`id = ${scheduleId}`}`)
    .returning('*');
  
  // Update the schedule ID in noah_standing_events for reference
  await db.update('noah_standing_events')
    .set({ scheduleId })
    .where(sql`${sql`schedule_id = ${scheduleId} AND stateId IS NULL`}`);
  
  return result[0];
}

/**
 * Resume a paused schedule
 */
export async function resumeSchedule(
  db = getScheduleDatabase(),
  scheduleId: ScheduleId,
  ownerId: string,
  agentId: string = 'system'
): Promise<Schedule> {
  const now = Date.now();
  
  // Calculate next run time
  const existingEvent = await db.select()
    .from('noah_standing_events')
    .where(sql`${sql`schedule_id = ${scheduleId} AND status = 'done' ORDER BY finished_at DESC LIMIT 1`}`);
  
  // Resume the timer
  const result = await db.update('noah_standing_timers')
    .set({
      state: 'active',
      dueAt: calculateNextRun('every', 'day', now),
      updatedAt: now,
      stateId: scheduleId,
      firedCount: sql`${sql`fired_count + 1`}`,
    })
    .where(sql`${sql`id = ${scheduleId} AND state = 'paused'}`})
    .returning('*');
  
  return result[0];
}

/**
 * Delete a schedule with confirmation
 */
export async function deleteSchedule(
  db = getScheduleDatabase(),
  scheduleId: ScheduleId,
  ownerId: string,
  agentId: string = 'system',
  force = false
): Promise<void> {
  // Check if there are pending events first
  const eventStatusFilter = sql`schedule_id = ${scheduleId} AND status IN ('pending', 'claimed') AND notBefore < ${Date.now()}`;
  const pending = await db.select().from('noah_standing_events')
    .where(sql`${eventStatusFilter}`);
  
  if (pending.length > 0 && !force) {
    // Either mark them as done or force delete
    const eventStatusFilter = sql`schedule_id = ${scheduleId} AND status IN ('pending', 'claimed') AND notBefore < ${Date.now()}`;
    await db.update('noah_standing_events')
      .set({ status: 'done', finishedAt: Date.now() })
      .where(sql`${eventStatusFilter}`});
  }
  
  // Delete the timer
  await db.delete('noah_standing_timers')
    .where(sql`${sql`id = ${scheduleId}`}`);
}

/**
 * Helper: Calculate interval in milliseconds
 */
function calculateIntervalMs(frequency: ScheduleFrequency): number {
  switch (frequency) {
    case 'minute': return 60_000;
    case 'hour': return 3_600_000;
    case 'day': return 86_400_000;
    case 'week': return 604_800_000;
    default: return 86_400_000; // default to day
  }
}

/**
 * Helper: Calculate next run time based on time and frequency
 */
function calculateNextRun(time: string, frequency: ScheduleFrequency, from: number): number {
  const date = new Date(from);
  
  if (time === 'every') return from;
  
  // Parse time format: "09:00" or "15:30:45"
  const parts = time.split(':').map(Number);
  
  if (parts.length >= 2) {
    // Has hours and minutes
    date.setHours(parts[0], parts[1] || 0, parts[2] || 0, 0);
  } else {
    // Just hours
    date.setHours(parts[0] || 0, 0, 0, 0);
  }
  
  // If the time is in the past, move to next cycle
  if (date.getTime() < from) {
    date.setUTCDate(date.getUTCDate() + 1);
  }
  
  return date.getTime();
}

/**
 * Extract scheduleId from request for API routing
 */
export function scheduleIdFromRequest(request: Request): ScheduleId | null {
  const searchParams = new URL(request.url).searchParams;
  return searchParams.get('scheduleId') || null;
}

// SQL helper for the module
const sql = sqlTag;
function sqlTag(strings: TemplateStringsArray, ...values: any[]) {
  let result = '';
  for (let i = 0; i < strings.length; i++) {
    result += strings[i];
    if (i < values.length) result += values[i];
  }
  return result;
}
