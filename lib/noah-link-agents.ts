/**
 * リンクのページの編集に出す、Agent の一覧（W-eve-link-page-4・7）。保存しない。お金の計算もしない。
 * - own: ページに載る、自分の掲載中の Agent。money は「お金が入る形か」だけで、額は返さない（R-eve-link-page-09）。
 * - ページに Agent が 0 の時だけ、足す候補を返す。本人が作った物（まだ掲載していない物）が先、ほかの人の掲載中の物が後。
 *   ほかの人の物は、掲載が新しい順。お金で順番を変えない。
 */
import { isNoahAgentPackage } from './noah-agent-package-view.ts';
import { NOAH_LINK_AGENT_LIMIT } from './noah-link-page.ts';
import { profilePublishedAgents } from './noah-profile-agent-view.ts';
import type { StoredSkyToolPackage } from './sky-tool-package-store.ts';

/** ほかの人の Agent の候補の数（候補）。 */
export const NOAH_LINK_CANDIDATE_LIMIT = 6;

/** paid: 値段か応援がある。free: どちらも無い。unknown: 確かめられない・試しの値段だけ（どちらの文も出さない）。 */
export type NoahLinkAgentMoney = 'paid' | 'free' | 'unknown';
export type NoahLinkAgents = {
  own: Array<{ id: string; name: string; money: NoahLinkAgentMoney }>;
  drafts: Array<{ id: string; name: string }>;
  others: Array<{ packageKey: string; name: string }>;
};
/** 作者が付けた、有効な値段（sky_commerce_offers）。 */
export type NoahLinkOffer = { packageKey: string; mode: string };

export function noahLinkAgents({ owned, listed, registry, pinnedAvailable, offers, support }: {
  /** 自分の物の全部（掲載していない物を含む。新しい順）。 */
  owned: readonly StoredSkyToolPackage[];
  /** 自分の掲載中の物（ページと同じ読み方）。 */
  listed: readonly StoredSkyToolPackage[];
  /** ほかの人の物を含む、掲載中の物（新しい順）。 */
  registry: readonly StoredSkyToolPackage[];
  /** 足した Agent のうち、今も掲載中の数。 */
  pinnedAvailable: number;
  /** 読めない時は null。 */
  offers: readonly NoahLinkOffer[] | null;
  /** 応援の受け付け。live: 本物のお金で開いている。test: 試しだけ。null: 閉じている。 */
  support: 'live' | 'test' | null;
}): NoahLinkAgents {
  const idOf = new Map([...owned, ...listed].map(item => [item.packageKey, item.manifest.id]));
  const live = new Set<string>(), trial = new Set<string>();
  for (const offer of offers ?? []) {
    const id = idOf.get(offer.packageKey);
    if (id) (offer.mode === 'live' ? live : trial).add(id);
  }
  const money = (id: string): NoahLinkAgentMoney => support === 'live' || live.has(id) ? 'paid' : support || offers === null || trial.has(id) ? 'unknown' : 'free';
  const own = profilePublishedAgents(listed).slice(0, NOAH_LINK_AGENT_LIMIT).map(({ id, name }) => ({ id, name, money: money(id) }));
  if (own.length || pinnedAvailable > 0) return { own, drafts: [], others: [] };
  const mine = new Set<string>(), drafts: NoahLinkAgents['drafts'] = [];
  for (const { manifest } of owned) {
    if (!isNoahAgentPackage(manifest) || mine.has(manifest.id)) continue;
    mine.add(manifest.id);
    if (drafts.length < NOAH_LINK_AGENT_LIMIT) drafts.push({ id: manifest.id, name: manifest.name });
  }
  const seen = new Set<string>(), others: NoahLinkAgents['others'] = [];
  for (const item of registry) {
    if (others.length >= NOAH_LINK_CANDIDATE_LIMIT) break;
    const [agent] = profilePublishedAgents([item]);
    if (!agent || mine.has(agent.id) || seen.has(agent.id)) continue;
    seen.add(agent.id);
    others.push({ packageKey: item.packageKey, name: agent.name });
  }
  return { own, drafts, others };
}

/** 作者が付けた、有効な値段を読む。表が無い・読めない時は null（「無料」と言い切らない）。 */
export async function readNoahLinkOffers(db: Pick<D1Database, 'prepare'>, owner: string): Promise<NoahLinkOffer[] | null> {
  try {
    const rows = await db.prepare(`SELECT package_key AS packageKey, mode FROM sky_commerce_offers
      WHERE seller_user_id = ? AND active = 1 AND amount_minor > 0`).bind(owner).all<NoahLinkOffer>();
    return rows.results;
  } catch { return null; }
}
