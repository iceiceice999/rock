import { database, requestUser } from '@/lib/fund-store';
import { createDiscoveryApi } from '@/lib/noah-discovery-api';
import { noahResearchCatalogOrNull } from '@/lib/noah-research-catalog';
// Public tags come from the research catalog. Without it, discovery still answers (no tags).
const api = async (request: Request) => {
  const catalog = await noahResearchCatalogOrNull(request);
  return createDiscoveryApi({ db: database(), authenticate: requestUser, publicTags:id=>catalog?.get(id)?.entry.tags??[] });
};
export const GET = async (request: Request) => (await api(request))(request);
export const POST = async (request: Request) => (await api(request))(request);
