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
  requestId: 'request-1', requesterDeviceId: 'phone', devices: [device('phone'), device('mac')], agent, now,
  phone: { modelId: model.id, modelDigest: model.digest, modelReady: true, measure: measure(), ...phone }, ...patch,
});

void test('端末用のモデルは、台帳の Qwen で、無検閲ではなく、Ollama の一覧とは別', () => {
  assert.match(model.name, /Qwen/);
  assert.match(model.id, /^qwen[\d.]*:0\.5b/); // R-eve-local-llm-08: 一番小さい版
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

const slow = { measure: measure({ charsPerSecond: 1 }) }, late = { measure: measure({ firstCharMs: 5_001 }) };
const chosen = { cloudChoice: { requestId: 'request-1' } };
const slowPhone = reason => ({ reason, notice: 'この端末では遅い' });

void test('遅い携帯では「この端末では遅い」と理由を出し、本人の別の端末を使う', () => {
  assert.deepEqual(place(), { place: 'device', deviceId: 'phone' });
  assert.deepEqual(place({ phone: slow }), { place: 'device', deviceId: 'mac', slowPhone: slowPhone('speed') });
  assert.deepEqual(place({ phone: late }), { place: 'device', deviceId: 'mac', slowPhone: slowPhone('first-char') });
  assert.deepEqual(place({ phone: slow, ...chosen }), { place: 'device', deviceId: 'mac', slowPhone: slowPhone('speed') });
});

void test('遅い携帯で、本人がこの依頼でクラウドを選ばない時、クラウドへの送信は 0 回', () => {
  let sent = 0;
  const run = result => { if (result.place === 'cloud') sent += 1; return result; };
  const noOther = [[], [device('phone')], [device('phone'), device('other', { trusted: false })], [device('phone'), device('mac', { updatedAt: now - 30_001 })]];
  // 未指定・空・前の依頼の番号・端末の設定の持ち越し（allowCloud や true）は、選んだ事にしない。
  const notChosen = [{}, { cloudChoice: undefined }, { cloudChoice: null }, { cloudChoice: true }, { cloudChoice: {} }, { cloudChoice: { requestId: 'request-0' } },
    { allowCloud: true }, { requestId: '', cloudChoice: { requestId: '' } }, { requestId: undefined, cloudChoice: {} }];
  for (const phone of [slow, late]) for (const patch of notChosen) {
    for (const devices of noOther) {
      const result = run(place({ phone, devices, ...patch }));
      assert.equal(result.place, 'none');
      assert.equal(result.reason, 'この端末では遅い');
      assert.equal(result.slowPhone.notice, 'この端末では遅い');
    }
    assert.equal(run(place({ phone, ...patch })).deviceId, 'mac');
  }
  for (const phone of [{ measure: null }, { modelReady: false }]) for (const patch of notChosen)
    assert.equal(run(place({ phone, devices: [device('phone')], ...patch })).place, 'none');
  assert.equal(sent, 0);
  assert.deepEqual(run(place({ phone: slow, devices: [device('phone')], ...chosen })), { place: 'cloud', slowPhone: slowPhone('speed') });
  assert.equal(sent, 1);
});

void test('測っていない携帯は、端末の一覧で「準備ができた」と出ていても選ばれず、「遅い」とも言わない', () => {
  const only = { devices: [device('phone')], phone: { measure: null } };
  assert.deepEqual(place(only), { place: 'none', reason: '端末の準備ができていません。' });
  assert.deepEqual(place({ ...only, ...chosen }), { place: 'cloud' });
});

void test('外へ出さない担当は、本人がクラウドを選んでも、クラウドへ出ずに止まる', () => {
  const only = { devices: [device('phone')], agent: { ...agent, keepOnDevice: true }, ...chosen };
  assert.equal(place({ ...only, phone: { measure: null } }).place, 'none');
  assert.deepEqual(place({ ...only, phone: slow }), { place: 'none', reason: 'この担当は端末の外へ出さない設定です。', slowPhone: slowPhone('speed') });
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
