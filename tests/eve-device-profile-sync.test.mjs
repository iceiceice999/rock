import assert from 'node:assert/strict';
import test from 'node:test';
import { LEGACY_PIXEL_PROFILE } from '../lib/rockstar-device-profile.ts';
import { EveHistoryError } from '../lib/eve-history.ts';
import { runtimeFixture } from './helpers/eve-runtime-fixture.mjs';

const macProfile = {
  schema: 'rockstar-device-profile/1', connection: 'app', os: 'macos', hardwareProfile: null,
  compute: { memoryMiB: 16_384, accelerator: 'gpu', maxModelBytes: 4_000_000_000 },
  io: { screen: 'large', microphone: true, speaker: true, camera: false }, power: 'mains', background: 'yes',
  budget: { promptBytes: 4_096, outputTokens: 512, planSeconds: 180, maxTools: 2 },
};
const relayProfile = { ...macProfile, connection: 'relay', budget: { promptBytes: 0, outputTokens: 0, planSeconds: 0, maxTools: 0 } };

function request(f, p, patch = {}) {
  return {
    id: crypto.randomUUID(), threadId: crypto.randomUUID(), deviceId: f.device,
    agentId: p.agents[0].id, agentSha256: p.agents[0].sha256, modelSha256: p.models[0].sha256,
    input: '短い依頼', confirm: 'run-on-device', ...patch,
  };
}

void test('a valid profile is stored only in the encrypted presence and is returned', async t => {
  const f = runtimeFixture(t), p = await f.announce();
  p.profile = macProfile;
  await f.legacy().presence(p, f.device);
  const devices = await f.legacy().devices();
  assert.deepEqual(devices[0].profile, macProfile);
  const row = f.sql.prepare('SELECT * FROM eve_device_presence').get();
  assert.deepEqual(Object.keys(row).sort(), ['device_id', 'envelope', 'owner_id', 'updated_at']);
  assert.equal(row.envelope.includes('rockstar-device-profile/1'), false);
  assert.equal(row.envelope.includes('macos'), false);
});

void test('old encrypted presence payloads project to the legacy Pixel profile', async t => {
  const f = runtimeFixture(t), p = await f.announce();
  const old = {
    deviceId: f.device, name: p.name, phase: p.phase,
    agents: p.agents.map(({ id, name, sha256, modelId }) => ({ id, name, sha256, modelId })),
    models: p.models.map(({ id, name, sha256 }) => ({ id, name, sha256 })),
    preparedModels: p.preparedModels, updatedAt: Date.now(),
  };
  const envelope = await f.history().sealRecord(old, `presence:${f.device}`);
  f.sql.prepare('INSERT INTO eve_device_presence(owner_id,device_id,envelope,updated_at) VALUES(?,?,?,?)').run('alice', f.device, envelope, old.updatedAt);
  assert.deepEqual((await f.legacy().devices())[0].profile, LEGACY_PIXEL_PROFILE);
});

void test('session expiry and owner-bound encryption hide a copied presence', async t => {
  const f = runtimeFixture(t), p = await f.announce();
  p.profile = macProfile;
  await f.legacy().presence(p, f.device);
  const envelope = f.sql.prepare('SELECT envelope FROM eve_device_presence').get().envelope;
  const other = f.addDevice('bob');
  f.sql.prepare('INSERT INTO eve_device_presence(owner_id,device_id,envelope,updated_at) VALUES(?,?,?,?)').run('bob', other, envelope, Date.now());
  await assert.rejects(f.legacy('bob').devices());
  await assert.rejects(f.history('bob').unsealRecord(envelope, `presence:${f.device}`));
  f.sql.prepare('UPDATE rockstar_device_sessions SET expires_at=0 WHERE id=?').run(f.device);
  assert.deepEqual(await f.legacy().devices(), []);
});

void test('run-on-device and old run-on-pixel both work, while relay and UTF-8 budget do not', async t => {
  const f = runtimeFixture(t), p = await f.announce();
  p.profile = macProfile;
  await f.legacy().presence(p, f.device);
  await f.legacy().enqueue(request(f, p));
  await f.legacy().enqueue(request(f, p, { confirm: 'run-on-pixel' }));

  const relay = runtimeFixture(t), relayPresence = await relay.announce();
  relayPresence.profile = relayProfile;
  await relay.legacy().presence(relayPresence, relay.device);
  await assert.rejects(relay.legacy().enqueue(request(relay, relayPresence)), error =>
    error instanceof EveHistoryError && error.status === 409 && error.message === 'この端末は中継なので、仕事を直接動かせません。');

  const budget = runtimeFixture(t), budgetPresence = await budget.announce();
  budgetPresence.profile = { ...macProfile, budget: { ...macProfile.budget, promptBytes: 2 } };
  await budget.legacy().presence(budgetPresence, budget.device);
  await assert.rejects(budget.legacy().enqueue(request(budget, budgetPresence, { input: 'あ' })), error =>
    error instanceof EveHistoryError && error.status === 409 && error.message === '端末の入力予算を超えています。');
});
