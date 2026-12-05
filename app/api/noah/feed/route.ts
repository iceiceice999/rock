import { database, requestUser } from '@/lib/fund-store';
import { createNoahFeedApi } from '@/lib/noah-feed';
import { noahResearchCatalogOrNull } from '@/lib/noah-research-catalog';
// Public tags come from the research catalog. Without it, the feed still answers (no tags).
const api = async (request: Request) => {
  const catalog = await noahResearchCatalogOrNull(request);
  return createNoahFeedApi({ db: database(), authenticate: requestUser,publicTags:id=>catalog?.get(id)?.entry.tags??[] });
};
export const GET = async (request: Request) => (await api(request)).get(request);
export const PUT = (request: Request) => createNoahFeedApi({ db: database(), authenticate: requestUser }).set(request);
