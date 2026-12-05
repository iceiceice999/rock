// Server-only catalog index. The browser receives at most 50 summaries per page.
// The index is read from a static file, not bundled (see lib/noah-research-index-loader.ts).
import { env } from 'cloudflare:workers';
import pointer from '../data/noah-research-index-asset.json' with { type: 'json' };
import {
  cachedNoahResearchCatalog,
  loopbackNoahResearchAssets,
  NoahResearchIndexUnavailable,
  readNoahResearchCatalog,
  type NoahResearchAssetFetcher,
  type NoahResearchCatalog,
} from './noah-research-index-loader.ts';

export type { NoahResearchCatalog } from './noah-research-index-loader.ts';

const cached = cachedNoahResearchCatalog<NoahResearchAssetFetcher>((assets) => readNoahResearchCatalog(assets, pointer));

// Pass the incoming request: only `vinext dev` (no ASSETS binding) uses it, for a loopback origin.
export function noahResearchCatalog(request?: Request): Promise<NoahResearchCatalog> {
  const assets = (env as unknown as { ASSETS?: NoahResearchAssetFetcher }).ASSETS ?? loopbackNoahResearchAssets(request?.url);
  return assets ? cached(assets) : Promise.reject(new NoahResearchIndexUnavailable('The ASSETS binding is missing.'));
}

// For callers that can work without the catalog (tags on the home feed, feedback names).
export const noahResearchCatalogOrNull = (request?: Request): Promise<NoahResearchCatalog | null> =>
  noahResearchCatalog(request).catch((error: unknown) => {
    console.warn('noah-research-catalog unavailable', error instanceof Error ? error.message : error);
    return null;
  });

export const noahResearchCatalogUnavailable = () =>
  Response.json({ error: '調査カタログを読み込めませんでした。少し待ってから再試行してください。' }, {
    status: 503, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Retry-After': '60' },
  });
