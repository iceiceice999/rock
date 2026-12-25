/**
 * 任せ方の組み立て（作業票 298・docs/services/noah-trust.md）。環境変数・D1・知らせ・接続ごとの任せる範囲をつなぐ。
 * 開いているのは、NOAH_TRUST === 'on' で、D1 がある時だけ。それ以外は closedNoahTrust（D1 に触らない）。例外を外に出さない。
 * ほかの仕組み（報酬さがし・端末の許可など）は、サーバーの中から noahTrustService().request(owner, {...}) と .consume(owner, requestId) を呼ぶ。
 */
import { env } from 'cloudflare:workers';
import { requestUser } from './fund-store';
import { noahDigestFolded } from './noah-daily-digest-server';
import { handApprovedEvent } from './noah-hands-trust';
import { noahProfileStore } from './noah-profile-server';
import { noahPushService } from './noah-push-server';
import { noahTrustDelegationOf } from './noah-trust';
import { closedNoahTrust, createNoahTrustService, noahTrustNotifier } from './noah-trust-api';
import { createNoahTrustStore } from './noah-trust-store';

export function noahTrustService() {
  const config = env as unknown as { NOAH_TRUST?: string; DB?: D1Database };
  try {
    if (config.NOAH_TRUST !== 'on' || !config.DB) return closedNoahTrust();
    return createNoahTrustService({
      open: true,
      authenticate: requestUser,
      store: createNoahTrustStore({ db: config.DB }),
      // 今ある知らせ（lib/noah-push.ts）。中身の無い合図を鳴らすだけで、記録に残るのは source（行の id）だけ。
      notify: (owner, source) => noahTrustNotifier(noahPushService())(owner, source),
      folded: noahDigestFolded(config.DB),
      // 手の許可が出たら、その Agent を起こす。続けて任せるの組み立ては、手の組み立てを通してこの file を読む。輪にならないよう、使う時に読む。
      approved: async (owner, row) => {
        const event = handApprovedEvent(owner, row, Date.now());
        if (!event) return;
        const { noahStandingService } = await import('./noah-standing-server');
        await noahStandingService().enqueue(event);
      },
      // 今ある「接続ごとの任せる範囲」を読むだけ（書かない）。読めない時は deny（止めを飛ばさない。authorizeRevision と同じ考え）。
      delegation: async (owner, connection) => {
        try {
          const { profile } = await noahProfileStore().load(owner);
          return noahTrustDelegationOf(profile, connection);
        } catch { return 'deny'; }
      },
    });
  } catch {
    return closedNoahTrust();
  }
}
