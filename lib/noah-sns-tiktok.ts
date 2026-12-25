import type { NoahSnsAdapter, NoahSnsProvider } from './noah-sns-core.ts';

const WAITING = 'TikTok の公式の口は、利用できる事業アカウントが決まっています。承認と対象地域の確認を待っています。';

/** Business access for the supported account and region has to be confirmed first. */
export const tiktokAdapter: NoahSnsAdapter = {
  provider: 'tiktok',
  label: 'TikTok',
  capabilities: { triggers: [], actions: [], replyMaxChars: 0, dmMaxBytes: 0, replyAllowsLinks: false, pricing: 'free', pollEveryMs: null },
  ready: () => ({ ok: false, reason: 'review-pending' }),
  setupNote: () => WAITING,
  verifySignature: async () => false,
  parseWebhook: () => [],
  canSend: () => ({ ok: false, reason: 'review-pending' }),
  send: async () => ({ ok: false, status: 503, code: 'review-pending' }),
};

/** 公式の口が使えない間の、代わりの道。今ある受け取り箱へ案内するだけで、TikTok を操作しない。 */
export const TIKTOK_SHARE_PATH = {
  href: '/noah/inbox',
  label: 'TikTok の共有から受け取り箱へ入れる',
  note: '見ている動画のリンクを、共有から Noah の受け取り箱に入れられます。スマホでの入れ方は、受け取り箱にあります。',
} as const;

/** 本物のアカウントで、受ける・返す・二重に返さない・止めるを確かめた記録がある SNS。記録ができたら、ここに足す。 */
export const NOAH_SNS_CONFIRMED: readonly NoahSnsProvider[] = [];

export type NoahSnsStage = { stage: '使える' | '試行' | '準備中'; reason: string; path: typeof TIKTOK_SHARE_PATH | null };
/** つなぐ札に出す「使える・試行・準備中」と、その理由と、代わりの道。鍵があるだけの SNS を「使える」と言わない。 */
export function noahSnsStage(view: { provider: NoahSnsProvider; status: 'ready' | 'setup' | 'coming'; waiting: string | null }, confirmed: readonly NoahSnsProvider[] = NOAH_SNS_CONFIRMED): NoahSnsStage {
  const path = view.provider === 'tiktok' ? TIKTOK_SHARE_PATH : null;
  if (view.status !== 'ready') return { stage: '準備中', reason: view.waiting || '公式の口の準備を待っています。', path };
  return confirmed.includes(view.provider)
    ? { stage: '使える', reason: '本物のアカウントで、受ける・返す・止めるを確かめました。', path }
    : { stage: '試行', reason: '本物のアカウントで確かめた記録が、まだありません。小さく試してから使ってください。', path };
}
