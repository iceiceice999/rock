import { readFileSync } from 'node:fs';

const rules = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const { onBattery, onPower } = rules.phone;
function bounded(value, min, max) {
  if (!Number.isSafeInteger(value)) throw new Error('Invalid Android sharing rule');
  return Math.min(max, Math.max(min, value));
}
const batteryStart = bounded(onBattery.startPercent, 30, 100);
console.log(`package si.avoado.noah.participant;
final class SharingRuleValues {
    static final long IDLE_MS = ${bounded(rules.idleSeconds, 60, 3600)}_000L;
    static final long BATTERY_SESSION_MS = ${bounded(onBattery.maxSessionMinutes, 0, 720)} * 60_000L;
    static final long COOL_DOWN_MS = ${bounded(rules.phone.resumeAfterCoolMinutes, 1, 60)} * 60_000L;
    static final int BATTERY_START = ${batteryStart};
    static final int BATTERY_STOP = ${bounded(onBattery.stopPercent, 20, batteryStart - 5)};
    static final int BATTERY_WORKERS = ${bounded(onBattery.workers, 1, 4)};
    static final int POWER_WORKERS = ${bounded(onPower.workers, 1, 4)};
}`);
