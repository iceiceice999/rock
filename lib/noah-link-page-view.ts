import { previewMetadata } from './noah-social-preview.ts';
/**
 * リンクのページに出す物を組み立てる式（task 233 の手順 3・5・6）。通信も保存もしない。
 * 読む所（lib/noah-profile-sharing-server.ts）が、保存した物と掲載の一覧を渡す。ここで、本人が公開した物だけに絞る。
 */
import { profilePublishedAgents, type ProfileAgent } from './noah-profile-agent-view.ts';
import { parseNoahProfileLinks, type NoahProfileLink } from './noah-profile-links.ts';
import type { StoredSkyToolPackage } from './sky-tool-package-store.ts';
import { NOAH_LINK_PAGE_DEFAULTS, noahLinkPageItems, noahLinkStatsDay, type NoahLinkPageOrder, type NoahLinkPageSettings } from './noah-link-page.ts';

export type NoahLinkPageView = {
  displayName: string; avatar?: string; handle: string; bio: string; order: NoahLinkPageOrder; indexable: boolean;
  agents: ProfileAgent[]; links: NoahProfileLink[];
};

/** 頁に出す物。Agent は、本人の掲載中の物と、足した物（今も掲載中の物だけ）。リンクは今の決まり（http・https、12 個まで）を通った物だけ。 */
export function noahLinkPageView({ card, handle, page, ownPackages, pinnedPackages, links }: {
  card: { displayName: string; avatar?: string }; handle: string; page: NoahLinkPageSettings | null;
  ownPackages: readonly StoredSkyToolPackage[]; pinnedPackages: readonly StoredSkyToolPackage[]; links: unknown;
}): NoahLinkPageView {
  const settings = page ?? NOAH_LINK_PAGE_DEFAULTS;
  const pinnedKeys = new Set(settings.pinned);
  // 足した Agent は、本人が選んだ順に並べる。
  const pinned = profilePublishedAgents(settings.pinned.flatMap(key => pinnedPackages.filter(item => item.packageKey === key && pinnedKeys.has(key))));
  const shownLinks = parseNoahProfileLinks(links) ?? [];
  const agents = noahLinkPageItems({ own: profilePublishedAgents(ownPackages), pinned, links: [], order: 'agents-first' })
    .flatMap(item => item.type === 'agent' ? [publicAgent(item.agent)] : []);
  return {
    displayName: card.displayName, ...(card.avatar ? { avatar: card.avatar } : {}), handle, bio: settings.bio,
    order: settings.order, indexable: settings.indexable, agents, links: shownLinks,
  };
}

/** 頁へ渡すのは、見せる欄だけ（published などの内側の印は渡さない）。 */
function publicAgent({ id, name, summary, href, cover, characterId }: ProfileAgent): ProfileAgent {
  return { id, name, summary, href, ...(cover ? { cover } : {}), ...(characterId ? { characterId } : {}) };
}

/** 頁にある、数えてよい物の名前（`view`・`agent:<id>`・`link:<順番>`）。 */
export function noahLinkPageCountable(view: Pick<NoahLinkPageView, 'agents' | 'links' | 'order'>) {
  return new Set(['view', ...noahLinkPageItems({ own: view.agents, pinned: [], links: view.links, order: view.order }).map(item => item.key)]);
}

export type NoahLinkStatsRow = { day: string; item: string; count: number };
/** uses は「使われた」数（Agent の `agent:<id>` ごと）。表が無い・切り替えが閉じている時は null（画面は「準備中」）。 */
export type NoahLinkStatsPeriod = { views: number; items: Array<{ key: string; label: string; count: number }>; uses: Record<string, number> | null };
export type NoahLinkStats = { today: NoahLinkStatsPeriod; week: NoahLinkStatsPeriod; month: NoahLinkStatsPeriod };

/** 日ごとの数を、今日・7 日・30 日（どれも今日を含む。日本時間）にまとめる。今の頁に無い物は出さない。 */
export function noahLinkStatsSummary(rows: readonly NoahLinkStatsRow[], view: Pick<NoahLinkPageView, 'agents' | 'links' | 'order'> | null, now: number, usesReady = false): NoahLinkStats {
  const items = view ? noahLinkPageItems({ own: view.agents, pinned: [], links: view.links, order: view.order }) : [];
  const labels = new Map<string, string>(items.map(item => [item.key, item.type === 'agent' ? item.agent.name : item.link.label]));
  const since = (days: number) => noahLinkStatsDay(now - (days - 1) * 24 * 60 * 60 * 1000);
  const period = (days: number): NoahLinkStatsPeriod => {
    const from = since(days), counts = new Map<string, number>(), uses: Record<string, number> = {};
    for (const item of items) if (item.type === 'agent') uses[item.key] = 0;
    let views = 0;
    for (const row of rows) {
      if (row.day < from || !Number.isSafeInteger(row.count) || row.count < 0) continue;
      if (row.item === 'view') views += row.count;
      else if (row.item.startsWith('used:')) {
        const key = `agent:${row.item.slice(5)}`;
        if (Object.hasOwn(uses, key)) uses[key] += row.count;
      } else if (labels.has(row.item)) counts.set(row.item, (counts.get(row.item) ?? 0) + row.count);
    }
    return { views, items: items.map(item => ({ key: item.key, label: labels.get(item.key) ?? '', count: counts.get(item.key) ?? 0 })), uses: usesReady ? uses : null };
  };
  return { today: period(1), week: period(7), month: period(30) };
}

/** 頁の題・説明・検索の決まり（app/u/[handle]/page.tsx の generateMetadata）。初めは検索に出さない。 */
export function noahLinkPageMetadata(view: Pick<NoahLinkPageView, 'displayName' | 'handle' | 'bio' | 'indexable'>) {
  return {
    ...previewMetadata('handle', view.handle, `/u/${view.handle}`, view.displayName.trim() || view.handle, view.bio),
    robots: view.indexable ? { index: true, follow: false } : { index: false, follow: false },
  };
}
