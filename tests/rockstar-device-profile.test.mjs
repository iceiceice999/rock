import assert from 'node:assert/strict';
import test from 'node:test';
import { LEGACY_PIXEL_PROFILE, parseDeviceProfile } from '../lib/rockstar-device-profile.ts';

const profile = {
  schema: 'rockstar-device-profile/1',
  connection: 'app',
  os: 'macos',
  hardwareProfile: 'avocado-mini',
  compute: { memoryMiB: 16_384, accelerator: 'gpu', maxModelBytes: 4_000_000_000 },
  io: { screen: 'large', microphone: true, speaker: true, camera: false },
  power: 'mains',
  background: 'yes',
  budget: { promptBytes: 8_192, outputTokens: 1_024, planSeconds: 600, maxTools: 4 },
};

void test('device profiles accept the strict nine-key shape and are deterministic', () => {
  assert.deepEqual(parseDeviceProfile(profile), profile);
  assert.deepEqual(parseDeviceProfile(profile), parseDeviceProfile(JSON.parse(JSON.stringify(profile))));
  assert.equal(parseDeviceProfile({ ...profile, extra: true }), null);
  assert.equal(parseDeviceProfile({ ...profile, compute: { ...profile.compute, memoryMiB: 1_048_577 } }), null);
  assert.equal(parseDeviceProfile({ ...profile, budget: { ...profile.budget, maxTools: 9 } }), null);
  assert.equal(parseDeviceProfile({ ...profile, hardwareProfile: '../private' }), null);
});

void test('relay declarations cannot claim execution budget', () => {
  assert.equal(parseDeviceProfile({ ...profile, connection: 'relay' }), null);
  const relay = parseDeviceProfile({
    ...profile,
    connection: 'relay',
    budget: { promptBytes: 0, outputTokens: 0, planSeconds: 0, maxTools: 0 },
  });
  assert.deepEqual(relay?.budget, { promptBytes: 0, outputTokens: 0, planSeconds: 0, maxTools: 0 });
});

void test('the legacy Pixel projection keeps the mobile budget and is not mutable through a parse', () => {
  assert.equal(parseDeviceProfile(undefined), null);
  assert.deepEqual(LEGACY_PIXEL_PROFILE, {
    schema: 'rockstar-device-profile/1', connection: 'app', os: 'android', hardwareProfile: null,
    compute: { memoryMiB: 0, accelerator: 'unknown', maxModelBytes: 4 * 1024 * 1024 * 1024 },
    io: { screen: 'phone', microphone: true, speaker: true, camera: true }, power: 'battery', background: 'limited',
    budget: { promptBytes: 2048, outputTokens: 512, planSeconds: 180, maxTools: 2 },
  });
  assert.throws(() => { LEGACY_PIXEL_PROFILE.budget.promptBytes = 1; });
});
