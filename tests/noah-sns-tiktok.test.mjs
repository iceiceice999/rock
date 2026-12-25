import assert from 'node:assert/strict';
import test from 'node:test';
import { tiktokAdapter, TIKTOK_WAITING } from '../lib/noah-sns-tiktok.ts';
import { noahSnsStage } from '../lib/noah-sns-stages.ts';
import { noahSnsTemplateSpec, noahSnsWishPlan } from '../lib/noah-sns-wish.ts';
import { noahSnsProviderViews } from '../lib/noah-sns-adapters.ts';

void test('TikTok stays review-pending with no writable operation or accepted webhook', async () => {
  assert.deepEqual(tiktokAdapter.ready({}), { ok: false, reason: 'review-pending' });
  assert.deepEqual(tiktokAdapter.capabilities.triggers, []);
  assert.deepEqual(tiktokAdapter.capabilities.actions, []);
  assert.equal(await tiktokAdapter.verifySignature(), false);
  assert.deepEqual(tiktokAdapter.parseWebhook({ event: 'comment.update' }), []);
  assert.deepEqual(await tiktokAdapter.send({}, { fetch: () => assert.fail('must not fetch') }),
    { ok: false, status: 503, code: 'review-pending' });
});

void test('TikTok の札は、資格を確かめていない事と、共有から受け取り箱へ入れる道を出す', () => {
  const view = noahSnsProviderViews({}).find((item) => item.provider === 'tiktok');
  for (const available of [true, false]) {
    const card = noahSnsStage(view, available);
    assert.equal(card.stage, 'まだ使えない');
    assert.equal(card.reason, 'TikTok の公式の口を使う資格を、まだ確かめていません。');
    assert.deepEqual([card.path.href, card.path.label.replace('{name}', view.label)], ['/noah/inbox', 'TikTok の共有から受け取り箱へ入れる']);
    assert.equal(card.done, 0);
  }
  assert.equal(tiktokAdapter.setupNote({}), TIKTOK_WAITING);
});

void test('インスタの「@ で呼ばれたら」は開かず、コメントの知らせに黙って替えない', () => {
  const views = noahSnsProviderViews({}), instagram = views.find((view) => view.provider === 'instagram');
  assert.equal(instagram.triggers.includes('mention'), false);
  assert.equal(noahSnsTemplateSpec('mention', instagram), null);
  assert.deepEqual(noahSnsTemplateSpec('comment-notify', instagram).trigger.kinds, ['comment']);
  const plan = noahSnsWishPlan('インスタで @ で呼ばれたら知らせて', views, ['instagram']);
  assert.deepEqual([plan.template, plan.choices, plan.blocked], ['mention', [], ['instagram']]);
});
