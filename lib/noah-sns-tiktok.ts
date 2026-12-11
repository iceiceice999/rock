import type { NoahSnsAdapter } from './noah-sns-core.ts';

/** Business access for the supported account and region has to be confirmed first. */
export const tiktokAdapter: NoahSnsAdapter = {
  provider: 'tiktok',
  label: 'TikTok',
  capabilities: { triggers: [], actions: [], replyMaxChars: 0, dmMaxBytes: 0, replyAllowsLinks: false, pricing: 'free', pollEveryMs: null },
  ready: () => ({ ok: false, reason: 'review-pending' }),
  setupNote: () => 'TikTok の公式の口は、利用できる事業アカウントが決まっています。承認と対象地域の確認を待っています。',
  verifySignature: async () => false,
  parseWebhook: () => [],
  canSend: () => ({ ok: false, reason: 'review-pending' }),
  send: async () => ({ ok: false, status: 503, code: 'review-pending' }),
};
