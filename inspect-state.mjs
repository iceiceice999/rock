import { readFileSync, existsSync } from 'node:fs';
const p = 'mii-sensor-state.json';
if (existsSync(p)) {
  const s = JSON.parse(readFileSync(p, 'utf8'));
  console.log('History:', JSON.stringify(s.history, null, 2));
  console.log('Notifications count:', s.notifications?.length || 0);
  console.log('Recipients:', JSON.stringify(s.recipients, null, 2));
}
