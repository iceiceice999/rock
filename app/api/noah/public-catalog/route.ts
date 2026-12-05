import { noahResearchCatalog, noahResearchCatalogUnavailable } from '@/lib/noah-research-catalog';
import { createNoahPublicCatalogApi } from '@/lib/noah-public-catalog-api';
export async function GET(request: Request) {
  const catalog = await noahResearchCatalog(request).catch(() => null);
  return catalog ? createNoahPublicCatalogApi(catalog)(request) : noahResearchCatalogUnavailable();
}
