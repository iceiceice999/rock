import type { NoahSnsAdapter } from './noah-sns-core.ts';

/** 札の理由と同じ文。公式の文書で資格を確かめた後に、結果に合わせて直す（docs/noah/sns-setup.md の TikTok の節）。 */
export const TIKTOK_WAITING = 'TikTok の公式の口を使う資格を、まだ確かめていません。';

/** Business access for the supported account and region has to be confirmed first. */
export const tiktokAdapter: NoahSnsAdapter = {
  provider: 'tiktok',
  label: 'TikTok',
  capabilities: { triggers: [], actions: [], replyMaxChars: 0, dmMaxBytes: 0, replyAllowsLinks: false, pricing: 'free', pollEveryMs: null },
  ready: () => ({ ok: false, reason: 'review-pending' }),
  setupNote: () => TIKTOK_WAITING,
  verifySignature: async () => false,
  parseWebhook: () => [],
  canSend: () => ({ ok: false, reason: 'review-pending' }),
  send: async () => ({ ok: false, status: 503, code: 'review-pending' }),
};
