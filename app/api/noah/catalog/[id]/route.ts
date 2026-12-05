import { noahResearchCatalog, noahResearchCatalogUnavailable } from '@/lib/noah-research-catalog';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const catalog = await noahResearchCatalog(request).catch(() => null);
  if (!catalog) return noahResearchCatalogUnavailable();
  const result = catalog.get(id);
  return result ? Response.json(result, { headers: { 'Cache-Control': 'no-store' } }) : Response.json({ error: '調査カタログに見つかりません。' }, { status: 404 });
}
