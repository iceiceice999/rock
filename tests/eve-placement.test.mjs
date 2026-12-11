import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseEvePlacement } from '../lib/eve-placement.ts';
import { LEGACY_PIXEL_PROFILE } from '../lib/rockstar-device-profile.ts';

const agent = { id: 'agent-a', sha256: 'a'.repeat(64), modelId: 'qwen3:4b', keepOnDevice: false };
const now = 1_000_000;
function device(deviceId, patch = {}) {
  return {
    deviceId, name: deviceId, phase: 'ready', updatedAt: now - 5_000,
    agents: [{ id: agent.id, sha256: agent.sha256, modelId: agent.modelId, name: '担当' }],
    models: [{ id: agent.modelId, sha256: 'b'.repeat(64), name: 'モデル' }], preparedModels: [agent.modelId],
    profile: LEGACY_PIXEL_PROFILE, ...patch,
  };
}

void test('the requester wins, then a fresh matching trusted device is selected deterministically', () => {
  assert.deepEqual(chooseEvePlacement({ requesterDeviceId: 'phone', devices: [device('phone'), device('mac')], agent, allowCloud: true, now }), { place: 'device', deviceId: 'phone' });
  const waiting = device('phone', { phase: 'preparing' });
  const sameTime = device('zeta', { updatedAt: now - 1_000 });
  const newer = device('alpha', { updatedAt: now - 500 });
  assert.deepEqual(chooseEvePlacement({ requesterDeviceId: 'phone', devices: [waiting, sameTime, newer], agent, allowCloud: true, now }), { place: 'device', deviceId: 'alpha' });
  const tie = [device('zeta', { updatedAt: now - 1_000 }), device('alpha', { updatedAt: now - 1_000 })];
  assert.deepEqual(chooseEvePlacement({ requesterDeviceId: 'missing', devices: tie, agent, allowCloud: true, now }), { place: 'device', deviceId: 'alpha' });
});

void test('stale, mismatched, relayed, or untrusted devices cannot be selected', () => {
  const stale = device('stale', { updatedAt: now - 30_001 });
  const mismatch = device('mismatch', { agents: [{ id: agent.id, sha256: 'c'.repeat(64), modelId: agent.modelId, name: '担当' }] });
  const relay = device('relay', { profile: { ...LEGACY_PIXEL_PROFILE, connection: 'relay', budget: { promptBytes: 0, outputTokens: 0, planSeconds: 0, maxTools: 0 } } });
  const untrusted = device('untrusted', { trusted: false });
  assert.deepEqual(chooseEvePlacement({ requesterDeviceId: 'missing', devices: [stale, mismatch, relay, untrusted], agent, allowCloud: true, now }), { place: 'cloud' });
});

void test('cloud is last and keepOnDevice produces none', () => {
  const devices = [device('waiting', { phase: 'preparing' })];
  assert.deepEqual(chooseEvePlacement({ requesterDeviceId: 'waiting', devices, agent, allowCloud: false, now }), { place: 'none', reason: '端末の準備ができていません。' });
  assert.deepEqual(chooseEvePlacement({ requesterDeviceId: 'waiting', devices, agent: { ...agent, keepOnDevice: true }, allowCloud: true, now }), { place: 'none', reason: 'この担当は端末の外へ出さない設定です。' });
  const first = chooseEvePlacement({ requesterDeviceId: 'missing', devices, agent, allowCloud: true, now });
  const second = chooseEvePlacement({ requesterDeviceId: 'missing', devices, agent, allowCloud: true, now });
  assert.deepEqual(first, second);
});
