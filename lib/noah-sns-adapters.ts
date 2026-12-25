/** Provider registry and the public metadata for the eight SNS cards. */
import type { NoahSnsAdapter, NoahSnsConfig, NoahSnsProvider } from './noah-sns-core.ts';
import { NOAH_SNS_PROVIDERS } from './noah-sns-core.ts';
import { instagramAdapter } from './noah-sns-instagram.ts';
import { threadsAdapter } from './noah-sns-threads.ts';
import { tiktokAdapter } from './noah-sns-tiktok.ts';
import { xAdapter } from './noah-sns-x.ts';
import { createYouTubeAdapter, type YouTubeQuota } from './noah-sns-youtube.ts';
import { slackAdapter } from './noah-sns-slack.ts';
import { lineAdapter } from './noah-sns-line.ts';
import { mailAdapter } from './noah-sns-mail.ts';

export function noahSnsAdapters(youtubeQuota?: YouTubeQuota): Partial<Record<NoahSnsProvider, NoahSnsAdapter>> {
  return {
    instagram: instagramAdapter,
    threads: threadsAdapter,
    x: xAdapter,
    youtube: createYouTubeAdapter(youtubeQuota),
    tiktok: tiktokAdapter,
    slack: slackAdapter,
    line: lineAdapter,
    mail: mailAdapter,
  };
}

/** 画面の札。label は他社の名前（ロゴの画像は置かない）。can はできる事の 1 行。waiting は「準備中」を押した時の 1〜2 行。 */
export const NOAH_SNS_CARDS: Record<NoahSnsProvider, { label: string; can: string; waiting: string; note?: string }> = {
  instagram: { label: 'Instagram', can: 'コメントに返す・コメントした人に DM・DM に返す', waiting: 'Meta のアプリの鍵を、運営が入れるのを待っています。', note: 'プロアカウントが要ります（無料で切り替えられます）。' },
  threads: { label: 'Threads', can: '自分の投稿への返信と、@ に返す', waiting: 'Meta の審査と会社の確認を待っています。' },
  x: { label: 'X', can: '自分の投稿への返信・@・DM に返す', waiting: 'X の開発者の鍵と、従量の料金の確かめを待っています。' },
  youtube: { label: 'YouTube', can: '自分の動画のコメントに返す', waiting: 'Google の同意の画面の審査と、1 日の枠の申請を待っています。' },
  tiktok: { label: 'TikTok', can: 'コメントへの対応は準備中です（今は使えません）', waiting: 'TikTok の承認と、対象地域の確認を待っています。' },
  line: { label: 'LINE', can: '公式アカウントへのメッセージに返す', waiting: 'LINE Developers で公式アカウントの秘密とトークンを用意します。管理画面の応答メッセージはオフにしてください。' },
  mail: { label: 'メール', can: '届いたメールに返す（送り主を確かめたメールだけ）', waiting: '受け取り用ドメインの設定を待っています。DMARC が Cloudflare で合格したメールだけ自動返信します。' },
  slack: { label: 'Slack', can: 'DM・@・選んだチャンネルに返す', waiting: 'Slack アプリの鍵・署名用の秘密・管理者の許可を用意します。返信はアプリ名で行います。' },
};

export type NoahSnsProviderView = { provider: NoahSnsProvider; label: string; can: string; status: 'ready' | 'setup' | 'coming'; note: string | null; waiting: string | null; triggers: string[]; actions: string[]; replyMaxChars: number | null; dmMaxBytes: number | null; replyAllowsLinks: boolean; aiReplyAllowed?: boolean;
  /** 予約投稿の決まり。公式の文書で確かめていない SNS は null（準備中）。 */
  posting: { maxChars: number; weight?: 'x' | 'threads'; maxImages: number; scope: string } | null };
/** 画面に出す 8 つの札の状態。鍵が無いつなぎ役は setup（準備中）。つなぎ役が無い SNS は coming（準備中）。 */
export function noahSnsProviderViews(config: NoahSnsConfig, adapters = noahSnsAdapters()): NoahSnsProviderView[] {
  return NOAH_SNS_PROVIDERS.map((provider) => {
    const card = NOAH_SNS_CARDS[provider], adapter = adapters[provider];
    if (!adapter) return { provider, label: card.label, can: card.can, status: 'coming', note: card.note ?? null, waiting: card.waiting, triggers: [], actions: [], replyMaxChars: null, dmMaxBytes: null, replyAllowsLinks: false, posting: null };
    const ready = adapter.ready(config);
    const setupNote = adapter.setupNote?.(config) ?? null;
    return {
      provider, label: adapter.label, can: card.can, status: ready.ok ? 'ready' : 'setup', note: [card.note, ready.ok ? setupNote : null].filter(Boolean).join(' ') || null,
      waiting: ready.ok ? null : setupNote ?? card.waiting, triggers: adapter.capabilities.triggers, actions: adapter.capabilities.actions,
      ...(provider === 'x' ? { aiReplyAllowed: config.NOAH_X_SNS_AI_APPROVED === '1' } : {}),
      replyMaxChars: adapter.capabilities.replyMaxChars, dmMaxBytes: adapter.capabilities.dmMaxBytes, replyAllowsLinks: adapter.capabilities.replyAllowsLinks,
      posting: adapter.post?.checkedOn ? { maxChars: adapter.post.maxChars, weight: adapter.post.weight, maxImages: adapter.post.maxImages, scope: adapter.post.scope } : null,
    };
  });
}
