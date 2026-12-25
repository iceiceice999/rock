import assert from 'node:assert/strict';
import test from 'node:test';
import { PHONE_LLM_FLOOR, choosePhonePlacement, measurePhoneRun, phoneLlmVerdict, phoneModelSource } from '../lib/eve-phone-llm.ts';
import { LEGACY_PIXEL_PROFILE } from '../lib/rockstar-device-profile.ts';
import { NOAH_MODELS, NOAH_PHONE_MODELS, isNoahUnfilteredModelName } from '../lib/noah-model-catalog.mjs';

const model = NOAH_PHONE_MODELS[0], now = 2_000_000_000_000, day = 86_400_000;
const measure = (patch = {}) => ({ modelDigest: model.digest, measuredAt: now - day, firstCharMs: 5_000, charsPerSecond: 5, batteryDrop: null, memoryBytes: null, ...patch });
const verdict = patch => phoneLlmVerdict(measure(patch), model.digest, now);
const agent = { id: 'agent-a', sha256: 'a'.repeat(64), modelId: model.id, keepOnDevice: false };
const device = (deviceId, patch = {}) => ({
  deviceId, phase: 'ready', updatedAt: now - 1_000, preparedModels: [model.id], profile: LEGACY_PIXEL_PROFILE,
  agents: [{ id: agent.id, sha256: agent.sha256, modelId: agent.modelId, name: '担当' }], ...patch,
});
const place = ({ phone = {}, ...patch } = {}) => choosePhonePlacement({
  requesterDeviceId: 'phone', devices: [device('phone'), device('mac')], agent, allowCloud: true, now,
  phone: { modelId: model.id, modelDigest: model.digest, modelReady: true, measure: measure(), ...phone }, ...patch,
});

void test('端末用のモデルは、台帳の Qwen で、無検閲ではなく、Ollama の一覧とは別', () => {
  assert.match(model.name, /Qwen/);
  assert.match(model.digest, /^[0-9a-f]{64}$/);
  assert.equal(isNoahUnfilteredModelName(model.id), false);
  assert.ok(!NOAH_MODELS.some(row => row.id === model.id || row.digest === model.digest));
});

void test('下限ちょうどは合格。どちらか片方でも下回れば不合格', () => {
  assert.deepEqual([PHONE_LLM_FLOOR.charsPerSecond, PHONE_LLM_FLOOR.firstCharMs], [5, 5_000]);
  assert.deepEqual(verdict(), { ok: true });
  assert.deepEqual(verdict({ firstCharMs: 5_001, charsPerSecond: 50 }), { ok: false, reason: 'first-char' });
  assert.deepEqual(verdict({ firstCharMs: 10, charsPerSecond: 4.99 }), { ok: false, reason: 'speed' });
});

void test('測っていない・壊れた・古い・未来の・別の版の数字では、合格にしない', () => {
  assert.deepEqual(phoneLlmVerdict(null, model.digest, now), { ok: false, reason: 'not-measured' });
  for (const broken of [{ firstCharMs: NaN }, { firstCharMs: -1 }, { firstCharMs: '1' }, { charsPerSecond: Infinity }, { charsPerSecond: undefined }])
    assert.deepEqual(verdict(broken), { ok: false, reason: 'not-measured' });
  assert.deepEqual(verdict({ measuredAt: now - 30 * day }), { ok: true });
  for (const measuredAt of [now - 30 * day - 1, now + 1, NaN]) assert.deepEqual(verdict({ measuredAt }), { ok: false, reason: 'old' });
  assert.deepEqual(verdict({ modelDigest: 'b'.repeat(64) }), { ok: false, reason: 'model' });
});

void test('速さは、最初の 1 文字の後に出た字だけで数える。絵文字と濁点は見た目の 1 字', () => {
  const pieces = [{ at: 1_100, text: '' }, { at: 3_000, text: '会議' }, { at: 3_500, text: 'メモ' }, { at: 4_000, text: '👨‍👩‍👧か\u3099' }];
  assert.deepEqual(measurePhoneRun(1_000, pieces), { firstCharMs: 2_000, charsPerSecond: 4 });
});

void test('1 回で全部出た・何も出ない・時刻が戻った時は、数字を作らない', () => {
  for (const pieces of [[], [{ at: 2, text: 'あいう' }], [{ at: 2, text: 'あ' }, { at: 2, text: 'い' }], [{ at: 0, text: 'あ' }, { at: 5, text: 'い' }], [{ at: 2, text: '' }, { at: 9, text: '' }]])
    assert.equal(measurePhoneRun(1, pieces), null);
});

void test('回す順番: 下限を超えた携帯 → 本人の別の端末 → クラウド', () => {
  assert.deepEqual(place(), { place: 'device', deviceId: 'phone' });
  const slow = { measure: measure({ charsPerSecond: 1 }) };
  assert.deepEqual(place({ phone: slow }), { place: 'device', deviceId: 'mac' });
  assert.deepEqual(place({ phone: slow, devices: [device('phone')] }), { place: 'cloud' });
  assert.deepEqual(place({ phone: slow, devices: [device('phone'), device('other', { trusted: false })] }), { place: 'cloud' });
});

void test('遅い携帯は、端末の一覧で「準備ができた」と出ていても選ばれず、外へ出さない担当は止まる', () => {
  const only = { devices: [device('phone')], phone: { measure: null } };
  assert.deepEqual(place({ ...only, allowCloud: false }), { place: 'none', reason: '端末の準備ができていません。' });
  assert.equal(place({ ...only, agent: { ...agent, keepOnDevice: true } }).place, 'none');
});

void test('台帳に無い版・入っていないモデル・担当と違うモデルでは、速くても携帯の中で動かさない', () => {
  const fake = 'c'.repeat(64);
  for (const phone of [{ modelDigest: fake, measure: measure({ modelDigest: fake }) }, { modelReady: false }, { modelId: 'qwen3:4b' }])
    assert.deepEqual(place({ phone }), { place: 'device', deviceId: 'mac' });
});

void test('モデルの手に入れ方: 入っている → 別の端末に頼む → 同じ Wi-Fi で写す → 取り込む', () => {
  const source = patch => phoneModelSource({ modelReady: false, placement: { place: 'cloud' }, requesterDeviceId: 'phone', sameWifiShare: true, ...patch });
  const mac = place({ phone: { modelReady: false } });
  assert.equal(source({ modelReady: true, placement: mac }), 'ready');
  assert.equal(source({ placement: mac }), 'ask-own-device');
  assert.equal(source({}), 'copy-same-wifi');
  assert.equal(source({ sameWifiShare: false }), 'download');
});
