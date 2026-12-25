/** Provider registry and the public metadata for the eight SNS cards. */
import type { NoahSnsAdapter, NoahSnsConfig, NoahSnsProvider } from './noah-sns-core.ts';
import { NOAH_SNS_PROVIDERS } from './noah-sns-core.ts';
import { instagramAdapter } from './noah-sns-instagram.ts';
import { threadsAdapter } from './noah-sns-threads.ts';
import { tiktokAdapter, TIKTOK_WAITING } from './noah-sns-tiktok.ts';
import type { NoahSnsAlternative, NoahSnsBlockKind } from './noah-sns-stages.ts';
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

/** 画面の札。label は他社の名前（ロゴの画像は置かない）。can はできる事の 1 行。waiting は使えない間の理由の 1 行、block はその種類、alternative は代わりの道（lib/noah-sns-stages.ts）。 */
export const NOAH_SNS_CARDS: Record<NoahSnsProvider, { label: string; can: string; waiting: string; block: NoahSnsBlockKind; alternative: NoahSnsAlternative; note?: string }> = {
  instagram: { label: 'Instagram', can: 'コメントに返す・コメントした人に DM・DM に返す', waiting: 'Meta の審査と、アプリの鍵の用意が、まだ済んでいません。', block: 'unconfirmed', alternative: 'share', note: 'プロアカウントが要ります（無料で切り替えられます）。' },
  threads: { label: 'Threads', can: '自分の投稿への返信と、@ に返す', waiting: 'Meta の審査と会社の確認が、まだ済んでいません。', block: 'unconfirmed', alternative: 'share' },
  x: { label: 'X', can: '自分の投稿への返信・@・DM に返す', waiting: 'X の自動返信の承認と、開発者の鍵の用意が、まだ済んでいません。', block: 'unconfirmed', alternative: 'share' },
  youtube: { label: 'YouTube', can: '自分の動画のコメントに返す', waiting: 'Google の同意の画面の審査と、鍵の用意が、まだ済んでいません。', block: 'unconfirmed', alternative: 'share' },
  tiktok: { label: 'TikTok', can: 'コメントや DM に返す事は、まだできません', waiting: TIKTOK_WAITING, block: 'unconfirmed', alternative: 'share' },
  line: { label: 'LINE', can: '公式アカウントへのメッセージに返す', waiting: 'LINE の公式アカウントの鍵を受け取る用意の確かめが、まだ済んでいません。', block: 'unconfirmed', alternative: 'paste' },
  mail: { label: 'メール', can: '届いたメールに返す（送り主を確かめたメールだけ）', waiting: '受け取り用のドメインの設定と確かめが、まだ済んでいません。', block: 'unconfirmed', alternative: 'paste' },
  slack: { label: 'Slack', can: 'DM・@・選んだチャンネルに返す', waiting: 'Slack アプリの鍵の用意と、管理者の許可の確かめが、まだ済んでいません。', block: 'unconfirmed', alternative: 'paste' },
};

export type NoahSnsProviderView = { provider: NoahSnsProvider; label: string; can: string; status: 'ready' | 'setup' | 'coming'; note: string | null; waiting: string | null; block: NoahSnsBlockKind | null; alternative: NoahSnsAlternative; triggers: string[]; actions: string[]; replyMaxChars: number | null; dmMaxBytes: number | null; replyAllowsLinks: boolean; aiReplyAllowed?: boolean;
  /** 予約投稿の決まり。公式の文書で確かめていない SNS は null（準備中）。 */
  posting: { maxChars: number; weight?: 'x' | 'threads'; maxImages: number; scope: string } | null };
/** 画面に出す 8 つの札の状態。鍵か審査がまだのつなぎ役は setup。つなぎ役が無い SNS は coming。どちらも、札の理由の 1 行と代わりの道を持つ。 */
export function noahSnsProviderViews(config: NoahSnsConfig, adapters = noahSnsAdapters()): NoahSnsProviderView[] {
  return NOAH_SNS_PROVIDERS.map((provider) => {
    const card = NOAH_SNS_CARDS[provider], adapter = adapters[provider];
    if (!adapter) return { provider, label: card.label, can: card.can, status: 'coming', note: card.note ?? null, waiting: card.waiting, block: card.block, alternative: card.alternative, triggers: [], actions: [], replyMaxChars: null, dmMaxBytes: null, replyAllowsLinks: false, posting: null };
    const ready = adapter.ready(config);
    const setupNote = adapter.setupNote?.(config) ?? null;
    return {
      provider, label: adapter.label, can: card.can, status: ready.ok ? 'ready' : 'setup', note: [card.note, ready.ok ? setupNote : null].filter(Boolean).join(' ') || null,
      waiting: ready.ok ? null : card.waiting, block: ready.ok ? null : card.block, alternative: card.alternative, triggers: adapter.capabilities.triggers, actions: adapter.capabilities.actions,
      ...(provider === 'x' ? { aiReplyAllowed: config.NOAH_X_SNS_AI_APPROVED === '1' } : {}),
      replyMaxChars: adapter.capabilities.replyMaxChars, dmMaxBytes: adapter.capabilities.dmMaxBytes, replyAllowsLinks: adapter.capabilities.replyAllowsLinks,
      posting: adapter.post?.checkedOn ? { maxChars: adapter.post.maxChars, weight: adapter.post.weight, maxImages: adapter.post.maxImages, scope: adapter.post.scope } : null,
    };
  });
}
