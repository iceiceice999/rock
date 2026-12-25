import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { noahProfileStore } from './noah-profile-server';
import { createNoahProfileSharing } from './noah-profile-sharing';
import { createNoahProfileSharingApi } from './noah-profile-sharing-api';
import { skyToolPackageStore } from './sky-tool-package-store';
import { profilePublishedAgents } from './noah-profile-agent-view';
import { parseNoahProfileLinks } from './noah-profile-links';
import { sha256Hex } from './noah-connect-requirements';
import { noahLinkPageCountable, noahLinkPageView, noahLinkStatsSummary } from './noah-link-page-view';
import { noahLinkUseOpen, noahLinkUsesReady } from './noah-link-use';
import { createNoahLinkMarketApi, readNoahLinkMarket, recordNoahLinkPageMade } from './noah-link-market';
import { revenueAccount } from './eve-revenue-identity';
import { noahIsOperator, type NoahOperatorConfig } from './noah-operator';
import { noahLinkAgents, readNoahLinkOffers } from './noah-link-agents';
import { parseAkiraFlags } from './noah-akira-config';
import { parseNoahSupportFlag } from './noah-support';
import { NOAH_LINK_HANDLE_CHECKS_PER_MINUTE, createNoahLinkPageHitApi, readNoahLinkStatsRows, withinMinuteLimit } from './noah-link-page-stats';

function sharing() {
  const { BUCKET } = env as unknown as { BUCKET?: R2Bucket };
  return BUCKET ? createNoahProfileSharing(BUCKET) : null;
}

/** 「使われた」の数を出してよいか（設定が開いていて、表がある時だけ）。 */
async function linkUsesReady() {
  return noahLinkUseOpen((env as unknown as Record<string, string | undefined>).NOAH_LINK_USE_STATS) && await noahLinkUsesReady(database());
}

/** 掲載中の Agent を packageKey で引く。掲載が止まった物・Agent でない物は null。 */
async function findPublishedAgent(packageKey: string) {
  const [agent] = profilePublishedAgents(await skyToolPackageStore(database()).listRegistry({ packageKey }));
  return agent ? { packageKey, name: agent.name } : null;
}

export async function noahProfileShareRequest(request: Request) {
  const store = sharing();
  if (!store) return Response.json({ error: 'プロフィールの共有は準備中です。' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  return createNoahProfileSharingApi({
    authenticate: requestUser, sharing: store, loadProfile: async owner => (await noahProfileStore().load(owner)).profile,
    allowHandleCheck: owner => withinMinuteLimit(database(), owner, 'noah-link:handle', NOAH_LINK_HANDLE_CHECKS_PER_MINUTE),
    findPublishedAgent,
    readStats: async (owner, handle) => {
      const rows = await readNoahLinkStatsRows(database(), await sha256Hex(owner));
      if (!rows) return null;
      const page = handle ? await readNoahLinkPage(handle).catch(() => null) : null;
      return noahLinkStatsSummary(rows, page, Date.now(), await linkUsesReady());
    },
    pageMade: async owner => { await recordNoahLinkPageMade(database(), await sha256Hex(owner)); },
    readAgents: async (owner, pinned) => {
      const store = skyToolPackageStore(database()), config = env as unknown as Record<string, string | undefined>;
      const akira = parseAkiraFlags(config);
      const [owned, listed, offers, pinnedAgents] = await Promise.all([
        store.listOwner(owner), store.listRegistry({ owner, forTimeline: true }), readNoahLinkOffers(database(), owner),
        Promise.all(pinned.map(key => findPublishedAgent(key).catch(() => null))),
      ]);
      const pinnedAvailable = pinnedAgents.filter(Boolean).length;
      // ほかの人の物は、ページに Agent が 0 の時だけ読む。
      const registry = pinnedAvailable || profilePublishedAgents(listed).length ? [] : await store.listRegistry();
      return noahLinkAgents({ owned, listed, registry, pinnedAvailable, offers, support: akira.open && parseNoahSupportFlag(config) ? akira.realm : null });
    },
  })(request);
}

export async function readNoahPublicProfile(slug: string) {
  const shared = await sharing()?.readPublic(slug);
  if (!shared) return null;
  const profiles = noahProfileStore();
  const [packages, saved] = await Promise.all([
    skyToolPackageStore(database()).listRegistry({ owner: shared.owner, forTimeline: true }),
    profiles.available ? profiles.load(shared.owner) : null,
  ]);
  return { ...shared.card, agents: profilePublishedAgents(packages), links: parseNoahProfileLinks(saved?.profile.links) ?? [] };
}

/** リンクのページ（`/u/<名前>`）に出す物。名前が無い・手放された・共有を止めた時は null。数える表には触らない。 */
export async function readNoahLinkPage(handle: string) {
  return (await loadNoahLinkPage(handle))?.view ?? null;
}

async function loadNoahLinkPage(handle: string) {
  const shared = await sharing()?.readPublicByHandle(handle);
  if (!shared) return null;
  const store = skyToolPackageStore(database());
  const profiles = noahProfileStore();
  const pinned = shared.page?.pinned ?? [];
  const [ownPackages, pinnedPackages, saved] = await Promise.all([
    store.listRegistry({ owner: shared.owner, forTimeline: true }),
    Promise.all(pinned.map(packageKey => store.listRegistry({ packageKey }))).then(lists => lists.flat()),
    profiles.available ? profiles.load(shared.owner) : null,
  ]);
  return { owner: shared.owner, view: noahLinkPageView({ card: shared.card, handle: shared.handle, page: shared.page, ownPackages, pinnedPackages, links: saved?.profile.links }) };
}

/** 数える時に読む、ページの持ち主と、今載っている物の名前。サーバーの中だけで使う（持ち主の番号を外へ出さない）。 */
export async function readNoahLinkPageOwner(handle: string) {
  const page = await loadNoahLinkPage(handle);
  return page ? { owner: page.owner, ownerHash: await sha256Hex(page.owner), countable: noahLinkPageCountable(page.view) } : null;
}

/** POST /api/noah/link-page/hit。 */
export const noahLinkPageHitRequest = createNoahLinkPageHitApi({
  db: database, readPage: readNoahLinkPageOwner, viewer: request => requestUser(request).catch(() => null),
});

/** GET /api/noah/link-page/market。運営の人の確かめは、Eye の「運転」と同じ（lib/noah-operator.ts）。 */
export const noahLinkMarketRequest = createNoahLinkMarketApi({
  operator: async request => {
    const owner = await revenueAccount(request);
    return Boolean(owner) && noahIsOperator(owner!, env as unknown as NoahOperatorConfig);
  },
  read: async () => readNoahLinkMarket(database(), Date.now(), await linkUsesReady()),
});
