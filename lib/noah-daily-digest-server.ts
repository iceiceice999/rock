/**
 * 1 日 1 回のまとめの組み立て（R-noah-trust-notify-06・08。docs/services/noah-trust.md の「1 日 1 回のまとめ」）。環境変数・D1・知らせをつなぐ。
 * - noahMandateDigestTick: 任せ方（NOAH_TRUST）が閉じている間も、手（NOAH_HANDS）が送った事を、委任状の文のとおり 1 日 1 回知らせる。
 * - noahDigestFolded・noahDigestedSince: まとめと、続けて任せるの知らせ（report）を、同じ日に 2 通にしない。
 */
import { env } from 'cloudflare:workers';
import { noahPushService } from './noah-push-server';
import { standingLocalDayStart } from './noah-standing-contract';
import { createNoahStandingStore } from './noah-standing-store';
import { noahMandateDigest, noahTrustNotifier } from './noah-trust-api';
import { createNoahTrustStore } from './noah-trust-store';

const config = () => env as unknown as { NOAH_HANDS?: string; NOAH_TRUST?: string; DB?: D1Database };

/** その人へ、今日（本人の地域の日）もう report を鳴らしたか。地域が 2 つ以上ある時は、いちばん早い日の始まりから見る。 */
export const noahDigestFolded = (db: D1Database) => async (owner: string): Promise<boolean> => {
  const store = createNoahStandingStore({ db }), now = Date.now(), agents = await store.agents(owner);
  return agents.length > 0 && await store.sentReports(owner, Math.min(...agents.map((a) => standingLocalDayStart(now, a.timeZone)))) > 0;
};

/** since より後に、その人へまとめを送ったか。任せ方も手も閉じている時は D1 に触らない。 */
export const noahDigestedSince = (db: D1Database) => async (owner: string, since: number): Promise<boolean> =>
  (config().NOAH_TRUST === 'on' || config().NOAH_HANDS === 'on') && await createNoahTrustStore({ db }).digestedSince(owner, since);

/** 毎分の合図。手が閉じている時と、任せ方が開いている時（任せ方の tick が送る）は、何もしない。 */
export async function noahMandateDigestTick() {
  const { NOAH_HANDS, NOAH_TRUST, DB } = config();
  if (NOAH_HANDS !== 'on' || NOAH_TRUST === 'on' || !DB) return { disabled: true as const };
  return noahMandateDigest({ store: createNoahTrustStore({ db: DB }), notify: (owner, source) => noahTrustNotifier(noahPushService())(owner, source), folded: noahDigestFolded(DB) });
}
