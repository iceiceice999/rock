/** Instagram の返信条件だけを共有する。接続・通信や送信の関数は持たない。 */
import type { NoahSnsAdapter } from './noah-sns-core.ts';

export const IG_REPLY_MAX_CHARS = 300;
export const IG_DM_MAX_BYTES = 1000;
export const instagramReplyLimits: Pick<NoahSnsAdapter, 'provider' | 'capabilities'> = {
  provider: 'instagram',
  capabilities: {
    triggers: ['comment', 'dm'], actions: ['reply', 'dm'], replyMaxChars: IG_REPLY_MAX_CHARS,
    dmMaxBytes: IG_DM_MAX_BYTES, replyAllowsLinks: false, pricing: 'free', pollEveryMs: 5 * 60_000,
  },
};
