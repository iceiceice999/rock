import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { EVE_MEDIA_SCRIPT, eveVoiceLines, eveVideoCues, eveMediaVerdict } from '../lib/eve-earn-media.ts';
import input from '../data/eve-verifications/415-cover.json' with { type: 'json' };
import local from '../data/eve-verifications/415-local-media.json' with { type: 'json' };
import { EVE_VERIFIED } from '../lib/eve-combination-catalog.ts';
import { noahPlanBlueprints } from '../lib/noah-business.ts';

void test('無料の候補だけ。広告表示と台本を保ち、全字幕と音声が15秒に収まる。途中で切らない', async () => {
  const spoken = eveVoiceLines(EVE_MEDIA_SCRIPT);
  const samples = [73000, 72000, 70000, 74000];
  const { cover, cues } = await eveVideoCues(EVE_MEDIA_SCRIPT, input, samples);
  assert.equal(cover.sha256, input.sha256);
  assert.deepEqual(cues.map((c) => c.text), spoken);
  assert.equal(spoken.join(''), '広告です。' + EVE_MEDIA_SCRIPT.slice(3).replaceAll('\n', ''));
  assert.equal(cues[0].start, 0);
  assert.equal(cues.at(-1).end, 360);
  for (const [i, c] of cues.entries()) {
    if (i) assert.equal(c.start, cues[i - 1].end);
    assert.ok((c.end - c.start) * 22050 >= samples[i] * 24);
  }
  await assert.rejects(() => eveVideoCues(EVE_MEDIA_SCRIPT, input, [100000, 100000, 100000, 100000]), /超え/u);
  await assert.rejects(() => eveVideoCues(EVE_MEDIA_SCRIPT, input, [1, 2, 3]), /欠落/u);
  await assert.rejects(() => eveVideoCues(EVE_MEDIA_SCRIPT, { ...input, sha256: '0'.repeat(64) }, samples));
  for (const text of [EVE_MEDIA_SCRIPT.slice(3), EVE_MEDIA_SCRIPT + 'https://example.test/', EVE_MEDIA_SCRIPT + '暗証番号',
    EVE_MEDIA_SCRIPT + '見込額', EVE_MEDIA_SCRIPT + '電話', EVE_MEDIA_SCRIPT + '[[rate 500]]', 'PR\n短い。']) {
    assert.throws(() => eveVoiceLines(text));
  }
});

void test('見本の版と実ファイルから読み戻した記録を照合。声・画・字幕の欠落を拒む', () => {
  const hash = (text) => createHash('sha256').update(text).digest('hex');
  assert.equal(local.scriptSha256, hash(EVE_MEDIA_SCRIPT));
  assert.equal(local.imageSha256, input.sha256);
  assert.equal(local.version, hash(['lib/eve-earn-media.ts', 'scripts/eve-check-media.mjs']
    .map((file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')).join('\n')));
  assert.match(local.voiceSha256, /^[a-f0-9]{64}$/u);
  assert.match(local.videoSha256, /^[a-f0-9]{64}$/u);
  assert.equal(local.passed, true);
  assert.equal(local.localOnly, true);
  assert.equal(eveMediaVerdict(local.result), true);
  assert.equal(local.result.cueCount, eveVoiceLines(EVE_MEDIA_SCRIPT).length);
  for (const patch of [{ width: 1280 }, { height: 720 }, { duration: 14.98 }, { frames: 359 }, { codec: 'png' },
    { pictured: [true, true, false, true] }, { bytes: 0 }, { audioSeconds: 0 }, { audioRate: 0 }, { sound: '' }, { visible: [true] },
    { audible: [true, false, true, true] }, { visible: [false, true, true, true] }]) {
    assert.equal(eveMediaVerdict({ ...local.result, ...patch }), false);
  }
});

void test('手元の見本だけで商用公開の版を登録しない。費用が掛かる既存の工程を無料扱いしない', () => {
  assert.equal(EVE_VERIFIED['content.voice'], undefined);
  assert.equal(EVE_VERIFIED['content.video'], undefined);
  const plans = noahPlanBlueprints(EVE_VERIFIED).filter((plan) => plan.steps.some((s) => s.capability === 'content.video'));
  assert.ok(plans.length > 0);
  for (const p of plans) {
    assert.ok(p.gaps.length > 0);
    assert.ok(p.steps.some((s) => s.capability === 'content.video' && s.costYen > 0));
  }
});
