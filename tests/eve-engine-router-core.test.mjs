import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  validateStepProfile, assignEngine, classifyStall, decideFallback, tallySavings,
} from '../lib/eve-engine-router.ts';
import { LEGACY_PIXEL_PROFILE } from '../lib/rockstar-device-profile.ts';

// 既定のカルテ（data/eve/step-profiles.json）を読む。
const DEFAULTS = JSON.parse(readFileSync(new URL('../data/eve/step-profiles.json', import.meta.url), 'utf8'));

// 検査の通る棚の候補を 1 件作る。ownerKind は own にして、掲載の柵が立たない形にする。
function cand(modelRef, over = {}) {
  return {
    modelRef, ownerKind: 'own', examPassed: true,
    accepted30d: 100, attempts30d: 100, costMilliYen30d: 1000,
    examScoreBps: 10000, medianSeconds: 1, sponsorTier: 0,
    smarts: 3,
    ...over,
  };
}
// 端末の byte 上限だけを小さくしたプロファイル。
function deviceWithLimit(maxModelBytes) {
  return { ...LEGACY_PIXEL_PROFILE, compute: { ...LEGACY_PIXEL_PROFILE.compute, maxModelBytes } };
}
const bigDevice = deviceWithLimit(8e9);
const profile = (over = {}) => ({ kind: 'draft', minSmarts: 1, fitPlaces: ['cloud'], typicalTokens: 1000, stallRisk: 0, fallback: ['cloud'], ...over });

// ---- 2 章: validateStepProfile ----

void test('既定のカルテは 8 件で、どれも検査を通り、工程の種類が表のとおり', () => {
  assert.equal(DEFAULTS.schema, 'eve-step-profiles/1');
  assert.equal(DEFAULTS.profiles.length, 8);
  const kinds = DEFAULTS.profiles.map((p) => validateStepProfile(p).kind);
  assert.deepEqual([...kinds].sort((a, b) => a.localeCompare(b)), ['classify', 'draft', 'extract', 'format', 'harvest', 'implement', 'research', 'review']);
  // 表の値を 1 件、そのまま確かめる。
  const implement = DEFAULTS.profiles.find((p) => p.kind === 'implement');
  assert.deepEqual(validateStepProfile(implement), { kind: 'implement', minSmarts: 3, fitPlaces: ['codex-local', 'cloud'], typicalTokens: 12000, stallRisk: 2, fallback: ['cloud'] });
});

void test('validateStepProfile は、形や値が正しくないカルテを日本語で弾く', () => {
  assert.throws(() => validateStepProfile(null), /工程カルテの形/);
  assert.throws(() => validateStepProfile([]), /工程カルテの形/);
  assert.throws(() => validateStepProfile(profile({ kind: 'cook' })), /工程の種類/);
  assert.throws(() => validateStepProfile(profile({ minSmarts: 0 })), /必要な賢さ/);
  assert.throws(() => validateStepProfile(profile({ minSmarts: 4 })), /必要な賢さ/);
  assert.throws(() => validateStepProfile(profile({ stallRisk: 3 })), /止まりやすさ/);
  assert.throws(() => validateStepProfile(profile({ typicalTokens: 0 })), /トークン量/);
  assert.throws(() => validateStepProfile(profile({ typicalTokens: 1.5 })), /トークン量/);
  assert.throws(() => validateStepProfile(profile({ fitPlaces: [] })), /向く置き場/);
  assert.throws(() => validateStepProfile(profile({ fitPlaces: ['space'] })), /向く置き場/);
  assert.throws(() => validateStepProfile(profile({ fallback: [] })), /代替の置き場/);
});

// ---- 3 章: assignEngine ----

void test('assignEngine は、同じ入力なら同じ割り当て。候補の並びを変えても同じ', () => {
  const a = cand('model-a', { costMilliYen30d: 3000 }); // unitCost 30
  const b = cand('model-b', { costMilliYen30d: 1000 }); // unitCost 10（一番安い）
  const c = cand('model-c', { costMilliYen30d: 2000 }); // unitCost 20
  const p = profile({ fitPlaces: ['cloud'] });
  const forward = assignEngine(p, { cloud: [a, b, c] }, bigDevice);
  const reversed = assignEngine(p, { cloud: [c, b, a] }, bigDevice);
  assert.deepEqual(forward, { place: 'cloud', model: 'model-b' });
  assert.deepEqual(forward, reversed);
  // もう一度呼んでも同じ（決め打ち）。
  assert.deepEqual(assignEngine(p, { cloud: [a, b, c] }, bigDevice), forward);
});

void test('assignEngine は、fitPlaces の順に降り、勝手に一番強いエンジンへ上げない', () => {
  const p = profile({ fitPlaces: ['device', 'cloud'] });
  // device には候補が無い → cloud へ降りる。
  const r = assignEngine(p, { cloud: [cand('cloud-model')] }, bigDevice);
  assert.deepEqual(r, { place: 'cloud', model: 'cloud-model' });
  // どの置き場にも候補が無ければ held（上げない）。
  assert.deepEqual(assignEngine(p, {}, bigDevice), { held: 'no-engine' });
});

void test('assignEngine は、必要な賢さの下限を満たす候補が無ければ held', () => {
  const p = profile({ fitPlaces: ['cloud'], minSmarts: 3 });
  // 賢さ 1・2 しか無い → held。
  assert.deepEqual(assignEngine(p, { cloud: [cand('m1', { smarts: 1 }), cand('m2', { smarts: 2 })] }, bigDevice), { held: 'no-engine' });
  // 賢さ 3 が 1 件でもあれば、それが選ばれる。
  assert.deepEqual(assignEngine(p, { cloud: [cand('m1', { smarts: 1 }), cand('m3', { smarts: 3 })] }, bigDevice), { place: 'cloud', model: 'm3' });
});

void test('assignEngine は、device / offline では byte 上限を超えるモデルを外す', () => {
  const p = profile({ fitPlaces: ['device'], minSmarts: 1 });
  const dp = deviceWithLimit(1e9);
  const small = cand('small', { bytes: 5e8, costMilliYen30d: 2000 }); // 0.5GB・unitCost 20
  const big = cand('big', { bytes: 3e9, costMilliYen30d: 1000 });     // 3GB・unitCost 10（安いが大きすぎる）
  // 安い big は上限超えで外れ、small が残る。
  assert.deepEqual(assignEngine(p, { device: [small, big] }, dp), { place: 'device', model: 'small' });
  // 全部が上限超えなら、その置き場は飛ばす（ここでは fitPlaces が device だけ → held）。
  assert.deepEqual(assignEngine(p, { device: [big] }, dp), { held: 'no-engine' });
  // cloud では byte で絞らない（同じ big が cloud なら選ばれる）。
  const pc = profile({ fitPlaces: ['cloud'], minSmarts: 1 });
  assert.deepEqual(assignEngine(pc, { cloud: [cand('big', { bytes: 3e9 })] }, dp), { place: 'cloud', model: 'big' });
});

// ---- 守る線: 無検閲は自動で選ばない ----

void test('assignEngine は、無検閲モデルを自動では返さない。明示選択と同意がある時だけ返す', () => {
  const p = profile({ fitPlaces: ['cloud'], minSmarts: 1 });
  const unfiltered = (over) => cand('local-uncensored-7b', { costMilliYen30d: 100, ...over }); // 無検閲で一番安い
  const normal = cand('normal-model', { costMilliYen30d: 5000 });                               // 検閲つきで高い

  // 1. 無検閲が一番安くても、印が無ければ返さない（検閲つきの方が返る）。
  assert.deepEqual(assignEngine(p, { cloud: [unfiltered(), normal] }, bigDevice), { place: 'cloud', model: 'normal-model' });
  // 2. 無検閲だけで、印が無ければ held（自動では選ばない）。
  assert.deepEqual(assignEngine(p, { cloud: [unfiltered()] }, bigDevice), { held: 'no-engine' });
  // 3. chosen だけ・consented だけでは、まだ返さない。
  assert.deepEqual(assignEngine(p, { cloud: [unfiltered({ chosen: true })] }, bigDevice), { held: 'no-engine' });
  assert.deepEqual(assignEngine(p, { cloud: [unfiltered({ consented: true })] }, bigDevice), { held: 'no-engine' });
  // 4. 本人が明示で選び（chosen）、同意を見せた（consented）時だけ、候補に入り、返りうる。
  assert.deepEqual(assignEngine(p, { cloud: [unfiltered({ chosen: true, consented: true }), normal] }, bigDevice), { place: 'cloud', model: 'local-uncensored-7b' });
});

// ---- 4 章: classifyStall / decideFallback ----

void test('classifyStall は、手がかりを 4 つ＋不明に分け、あいまいな失敗は不明にする', () => {
  assert.equal(classifyStall('content-refusal'), 'content-refusal');
  assert.equal(classifyStall({ refused: true }), 'content-refusal');
  assert.equal(classifyStall({ toolMissing: true }), 'tool-missing');
  assert.equal(classifyStall({ status: 429 }), 'rate-limit');
  assert.equal(classifyStall({ status: 504 }), 'timeout');
  assert.equal(classifyStall({ status: 408 }), 'timeout');
  assert.equal(classifyStall({ errorName: 'TimeoutError' }), 'timeout');
  assert.equal(classifyStall({ code: 'ETIMEDOUT' }), 'timeout');
  // つながらない等は、自動では回さず止めるため不明にする（安全側）。
  assert.equal(classifyStall({ code: 'ECONNREFUSED' }), 'unknown');
  assert.equal(classifyStall(null), 'unknown');
  assert.equal(classifyStall(42), 'unknown');
  // 中身の拒否を先に見る（拒否と時間切れが重なっても拒否にする）。
  assert.equal(classifyStall({ refused: true, status: 504 }), 'content-refusal');
});

void test('明示の拒否は、原因・HTTP ステータス・道具不足が同時に届いても優先する', () => {
  const choice = profile({ fallback: ['cloud', 'device'] });
  for (const cause of ['timeout', 'rate-limit', 'tool-missing', 'unknown', 'content-refusal', 'unexpected', null]) {
    for (const status of [408, 429, 504, undefined]) {
      const classified = classifyStall({ refused: true, cause, toolMissing: true, status });
      assert.equal(classified, 'content-refusal');
      assert.deepEqual(decideFallback(classified, choice), { action: 'hold', holdKind: 'content-review' });
    }
  }
  assert.equal(classifyStall({ refused: 'true', cause: 'timeout' }), 'timeout');
  assert.deepEqual(decideFallback(classifyStall({ unexpected: true }), choice), { action: 'stop' });
});

void test('decideFallback は、中身を断られた工程を必ず止める。無検閲もほかのモデルも返さない', () => {
  // どのカルテでも hold:content-review。place も model も付けない。
  for (const over of [{ fallback: ['cloud'] }, { fallback: ['cloud', 'device'] }, { minSmarts: 3 }]) {
    const r = decideFallback('content-refusal', profile(over));
    assert.deepEqual(r, { action: 'hold', holdKind: 'content-review' });
    assert.ok(!('place' in r) && !('model' in r), '無検閲やほかのモデルへ回す鍵は無い');
  }
});

void test('decideFallback は、時間切れ・混雑で別の置き場へ 1 回回し、不明では止める', () => {
  const p = profile({ fallback: ['cloud', 'device'] });
  assert.deepEqual(decideFallback('timeout', p), { action: 'retry-other-place', place: 'cloud' });
  assert.deepEqual(decideFallback('rate-limit', p), { action: 'retry-other-place', place: 'cloud' });
  assert.deepEqual(decideFallback('tool-missing', p), { action: 'add-tool' });
  assert.deepEqual(decideFallback('unknown', p), { action: 'stop' });
});

// ---- 5 章: tallySavings ----

void test('tallySavings は、基準との差を正しく出し、選んだ合計が actual と一致する', () => {
  const rows = [
    { stepId: 's1', place: 'cloud', model: 'big', tokens: 100, milliYen: 1000 },  // 基準モデル。単価 10 milliYen/トークン
    { stepId: 's2', place: 'device', model: 'small', tokens: 200, milliYen: 400 },
  ];
  const report = tallySavings(rows, 'big');
  // actual = 選んだエンジンの実費の合計。
  assert.equal(report.actualMilliYen, 1400);
  assert.equal(report.actualMilliYen, rows.reduce((s, r) => s + r.milliYen, 0));
  // baseline = 各工程のトークン × 基準の単価（10）。s1=1000, s2=2000。
  assert.equal(report.baselineMilliYen, 3000);
  assert.equal(report.savedMilliYen, 1600);
  // savedTokens = 基準モデル以外で済んだトークン（s2 の 200）。
  assert.equal(report.savedTokens, 200);
  assert.equal(report.rows.length, 2);
});

void test('tallySavings は、基準モデルの記録が無ければ、作り話にせず止める', () => {
  const rows = [{ stepId: 's1', place: 'cloud', model: 'small', tokens: 200, milliYen: 400 }];
  assert.throws(() => tallySavings(rows, 'big'), /基準モデルの単価/);
  // 記録や名前の形が違う時も日本語で弾く。
  assert.throws(() => tallySavings([{ stepId: 's1', place: 'cloud', model: 'm', tokens: -1, milliYen: 0 }], 'm'), /トークン量/);
  assert.throws(() => tallySavings([{ stepId: 's1', place: 'nowhere', model: 'm', tokens: 1, milliYen: 0 }], 'm'), /置き場/);
});
