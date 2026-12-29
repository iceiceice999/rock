import type { Database } from 'cloudflare:workers';
import { getScheduleDatabase, getActiveSchedules, createSchedule, pauseSchedule, resumeSchedule, deleteSchedule } from './eve-schedules.ts';
import type { ScheduleId } from './eve-schedules.ts';
import { database } from './fund-store.ts';
import { requestUser } from './fund-store.ts';

/**
 * Eve Schedule Store
 * Factory pattern for schedule operations, mirroring eveDeviceSyncStore
 */
export function eveScheduleStore(
  db: Database = getScheduleDatabase(),
  ownerId: string,
  agentId: string = 'system'
) {
  return {
    ownerId,
    agentId,
    async list() {
      return await getActiveSchedules(db, ownerId, agentId);
    },
    async create(schedule: Partial<ImportMeta> & {
      time: string;
      frequency: ImportMeta.EveScheduleFrequency;
      message: string;
      destination: ImportMeta.EveScheduleDestination;
      state: ImportMeta.EveScheduleState;
    }) {
      return await createSchedule(db, ownerId, agentId, schedule);
    },
    async pause(scheduleId: ScheduleId) {
      return await pauseSchedule(db, scheduleId, ownerId, agentId);
    },
    async resume(scheduleId: ScheduleId) {
      return await resumeSchedule(db, scheduleId, ownerId, agentId);
    },
    async delete(scheduleId: ScheduleId, force = false) {
      return await deleteSchedule(db, scheduleId, ownerId, agentId, force);
    },
    async presence(presence: boolean, deviceId: string) {
      // Store device presence state for offline handling
      const existing = await db.select().from('noah_standing_timers')
        .where(sql`owner_id = ${ownerId} AND agent_id = ${agentId} AND kind = 'schedule'`);
      await db.update('noah_standing_timers')
        .set({ devicePresent: presence, updatedAt: Date.now() })
        .where(sql`owner_id = ${ownerId} AND agent_id = ${agentId} AND kind = 'schedule'`);
      return existing;
    },
  };
}

// SQL helper for the store
const sql = sqlTag;
function sqlTag(strings: TemplateStringsArray, ...values: any[]) {
  let result = '';
  for (let i = 0; i < strings.length; i++) {
    result += strings[i];
    if (i < values.length) result += values[i];
  }
  return result;
}

// Export types
export type EveScheduleState = 'active' | 'paused' | 'done' | 'skipped';
export type EveScheduleFrequency = 'minute' | 'hour' | 'day' | 'week' | 'custom';
export type EveScheduleDestination = 'device' | 'cloud' | 'all';

export interface EveScheduleStore {
  ownerId: string;
  agentId: string;
  list: () => Promise<any[]>;
  create: (schedule: any) => Promise<any>;
  pause: (scheduleId: ScheduleId) => Promise<any>;
  resume: (scheduleId: ScheduleId) => Promise<any>;
  delete: (scheduleId: ScheduleId, force?: boolean) => Promise<void>;
  presence: (presence: boolean, deviceId: string) => Promise<any>;
}