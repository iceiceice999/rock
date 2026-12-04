import { noahResearchCatalog, noahResearchCatalogUnavailable } from '@/lib/noah-research-catalog';
import { createNoahPublicCatalogApi } from '@/lib/noah-public-catalog-api';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const catalog = await noahResearchCatalog(request).catch(() => null);
  return catalog ? createNoahPublicCatalogApi(catalog)(request, id) : noahResearchCatalogUnavailable();
}
