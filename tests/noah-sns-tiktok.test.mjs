import assert from 'node:assert/strict';
import test from 'node:test';
import { noahSnsStage, tiktokAdapter, TIKTOK_SHARE_PATH } from '../lib/noah-sns-tiktok.ts';
import { noahSnsProviderViews } from '../lib/noah-sns-adapters.ts';
import { NOAH_SNS_PROVIDERS } from '../lib/noah-sns-core.ts';
import { NOAH_SNS_MESSAGES } from '../lib/noah-i18n-sns.ts';

void test('TikTok stays review-pending with no writable operation or accepted webhook', async () => {
  assert.deepEqual(tiktokAdapter.ready({}), { ok: false, reason: 'review-pending' });
  assert.deepEqual(tiktokAdapter.capabilities.triggers, []);
  assert.deepEqual(tiktokAdapter.capabilities.actions, []);
  assert.equal(await tiktokAdapter.verifySignature(), false);
  assert.deepEqual(tiktokAdapter.parseWebhook({ event: 'comment.update' }), []);
  assert.deepEqual(await tiktokAdapter.send({}, { fetch: () => assert.fail('must not fetch') }),
    { ok: false, status: 503, code: 'review-pending' });
});

void test('全部の SNS の札に「使える・試行・準備中」と理由があり、TikTok には共有の道がある', () => {
  for (const status of ['ready', 'setup', 'coming']) for (const provider of NOAH_SNS_PROVIDERS) {
    const card = noahSnsStage({ provider, status, waiting: null });
    assert.ok(['使える', '試行', '準備中'].includes(card.stage));
    assert.ok(card.reason, `${provider} の理由`);
    assert.equal(card.path?.href ?? null, provider === 'tiktok' ? '/noah/inbox' : null);
  }
  const views = noahSnsProviderViews({});
  assert.equal(views.length, 8);
  for (const view of views) assert.equal(noahSnsStage(view).stage === '準備中', view.status !== 'ready', view.provider);
  const tiktok = noahSnsStage(views.find((view) => view.provider === 'tiktok'));
  assert.equal(tiktok.stage, '準備中');
  assert.equal(tiktok.reason, tiktokAdapter.setupNote({}));
  assert.equal(tiktok.path.label, 'TikTok の共有から受け取り箱へ入れる');
});

void test('鍵があるだけの SNS は「試行」で、確かめた記録がある時だけ「使える」になる', () => {
  const line = { provider: 'line', status: 'ready', waiting: null };
  assert.equal(noahSnsStage(line).stage, '試行');
  assert.equal(noahSnsStage(line, ['line']).stage, '使える');
  assert.equal(noahSnsStage({ ...line, status: 'setup' }, ['line']).stage, '準備中');
});

void test('札の理由と代わりの道の文が、全部の言葉の辞書にある', () => {
  const texts = ['使える', '試行', '準備中', TIKTOK_SHARE_PATH.label, TIKTOK_SHARE_PATH.note, tiktokAdapter.setupNote({}),
    noahSnsStage({ provider: 'line', status: 'ready', waiting: null }).reason, noahSnsStage({ provider: 'line', status: 'ready', waiting: null }, ['line']).reason,
    noahSnsStage({ provider: 'line', status: 'coming', waiting: null }).reason];
  for (const text of texts) assert.equal(NOAH_SNS_MESSAGES[text]?.length, 5, text);
});
