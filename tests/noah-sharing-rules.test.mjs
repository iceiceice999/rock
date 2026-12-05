import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compareVersion, isSharingVersion, parseSharingRules } from '../lib/noah-sharing-rules.ts';

const source = JSON.parse(readFileSync(new URL('../public/noah-shared-compute/sharing-rules.json', import.meta.url), 'utf8'));
const defaults = parseSharingRules(source);

void test('the published sharing rules are unchanged by parsing', () => {
  assert.deepEqual(defaults, source);
});

void test('out-of-range bounded values are clamped, including the stop-percent relationship', () => {
  const value = structuredClone(source);
  value.idleSeconds = 1;
  value.phone.onBattery.startPercent = 101;
  value.phone.onBattery.stopPercent = 101;
  value.phone.onBattery.maxSessionMinutes = 721;
  value.phone.onBattery.workers = 0;
  value.phone.onPower.maxSessionMinutes = -1;
  value.phone.onPower.workers = 9;
  value.phone.resumeAfterCoolMinutes = 0;
  value.computer.onPower.workersFraction = 2;
  value.computer.helperHeartbeatSeconds = 1;
  value.invite.maxPerDayWhenOn = 9;
  value.invite.minDaysBetweenWhenOff = 0;
  value.invite.delaySecondsAfterLeaving = 1;
  const parsed = parseSharingRules(value);
  assert.deepEqual({
    idleSeconds: parsed.idleSeconds,
    startPercent: parsed.phone.onBattery.startPercent,
    stopPercent: parsed.phone.onBattery.stopPercent,
    batteryMinutes: parsed.phone.onBattery.maxSessionMinutes,
    batteryWorkers: parsed.phone.onBattery.workers,
    powerMinutes: parsed.phone.onPower.maxSessionMinutes,
    powerWorkers: parsed.phone.onPower.workers,
    coolMinutes: parsed.phone.resumeAfterCoolMinutes,
    fraction: parsed.computer.onPower.workersFraction,
    heartbeat: parsed.computer.helperHeartbeatSeconds,
    maxPerDay: parsed.invite.maxPerDayWhenOn,
    offDays: parsed.invite.minDaysBetweenWhenOff,
    delay: parsed.invite.delaySecondsAfterLeaving,
  }, {
    idleSeconds: 60,
    startPercent: 100,
    stopPercent: 95,
    batteryMinutes: 720,
    batteryWorkers: 1,
    powerMinutes: 0,
    powerWorkers: 4,
    coolMinutes: 1,
    fraction: 0.75,
    heartbeat: 10,
    maxPerDay: 3,
    offDays: 1,
    delay: 10,
  });
  assert.ok(parsed.phone.onBattery.stopPercent < parsed.phone.onBattery.startPercent);
});

void test('malformed or incomplete shapes fall back to the exact defaults', () => {
  assert.deepEqual(parseSharingRules(null), defaults);
  assert.deepEqual(parseSharingRules({ ...source, idleSeconds: '180' }), defaults);
  const missing = structuredClone(source);
  delete missing.phone.onPower;
  assert.deepEqual(parseSharingRules(missing), defaults);
  assert.deepEqual(parseSharingRules({ ...source, extra: true }), defaults);
});

void test('versions compare numerically and accept only three numeric components', () => {
  assert.equal(compareVersion('0.1.0', '0.1.1'), -1);
  assert.equal(compareVersion('0.10.0', '0.2.0'), 1);
  assert.equal(compareVersion('1.0.0', '1.0.0'), 0);
  assert.equal(isSharingVersion('0.1.0'), true);
  assert.equal(isSharingVersion('0.1'), false);
  assert.throws(() => compareVersion('0.1', '0.1.0'), TypeError);
});
