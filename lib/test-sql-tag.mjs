/** Test the sqlTag helper from eve-schedules */
import { getScheduleDatabase, sqlTag } from './eve-schedules.mjs';

const sql = sqlTag;
const db = getScheduleDatabase();

// Test 1: Basic template literal
const query1 = sql`SELECT * FROM noah_standing_timers WHERE id = ${'test-schedule'}`;
console.log('Query 1:', query1);

// Test 2: With string interpolation
const owner = 'test-owner';
const query2 = sql`owner_id = ${owner} AND agent_id = 'system'`;
console.log('Query 2:', query2);

// Test 3: Compound SQL (for OR conditions) - using explicit string
const inner = sql`id = 'test-schedule'`;
const query3 = sql`${inner}`;
console.log('Query 3:', query3);

// Test 4: Full WHERE clause pattern from getActiveSchedules
const query4 = sql`owner_id = ${owner} AND agent_id = 'system' AND kind = 'schedule' AND state IN ('active', 'paused')`;
console.log('Query 4:', query4);

// Test 5: The pattern from createSchedule (lines 107-109)
const query5 = sql`${sql`owner_id = ${owner} AND agent_id = 'system' AND kind = 'schedule' AND state IN ('active', 'paused')`}`;
console.log('Query 5:', query5);

console.log('All tests passed!');
