/**
 * Eve Schedule Types
 * Type definitions for user-controlled schedule state machines.
 */

export type ScheduleState = 'active' | 'paused' | 'done' | 'skipped';
export type ScheduleFrequency = 'minute' | 'hour' | 'day' | 'week' | 'custom';
export type ScheduleDestination = 'device' | 'cloud' | 'all';
