import { createResearchCatalog, type ResearchIndex } from './noah-research-query.ts';

// The research index (about 80,000 records, 11 MB) is not bundled into the Web Worker:
// Cloudflare limits the compressed Worker upload to 10 MiB, and the index alone took a
// quarter of it. The build copies data/noah-research-index.json to the content-addressed
// static file named in data/noah-research-index-asset.json
// (scripts/stage-noah-research-index.mjs). Each isolate reads it once through ASSETS.

export type NoahResearchCatalog = ReturnType<typeof createResearchCatalog>;
export type NoahResearchIndexPointer = { revision: string; sha256: string; bytes: number; path: string };
export type NoahResearchAssetFetcher = { fetch(input: Request): Promise<Response> };

export class NoahResearchIndexUnavailable extends Error {}

export async function readNoahResearchCatalog(
  assets: NoahResearchAssetFetcher | undefined,
  pointer: NoahResearchIndexPointer,
): Promise<NoahResearchCatalog> {
  if (!assets) throw new NoahResearchIndexUnavailable('The ASSETS binding is missing.');
  // Only the pathname selects the asset. The host is a fixed placeholder, never a client value.
  const response = await assets.fetch(new Request(new URL(pointer.path, 'https://assets.invalid')));
  if (!response.ok) throw new NoahResearchIndexUnavailable(`The research index answered ${response.status}.`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength !== pointer.bytes)
    throw new NoahResearchIndexUnavailable(`The research index has ${bytes.byteLength} bytes, not ${pointer.bytes}.`);
  const index = JSON.parse(new TextDecoder().decode(bytes)) as ResearchIndex;
  if (index.revision !== pointer.revision)
    throw new NoahResearchIndexUnavailable(`The research index is revision ${index.revision}, not ${pointer.revision}.`);
  return createResearchCatalog(index);
}

// `vinext dev` has no ASSETS binding. There the dev server itself serves the index at the same
// path (scripts/stage-noah-research-index.mjs), so a request that reached a loopback address may
// read it from its own origin. A public host never does: its Host header is chosen by the client.
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
export function loopbackNoahResearchAssets(
  requestUrl: string | undefined,
  fetchImpl: (input: Request) => Promise<Response> = (input) => fetch(input),
): NoahResearchAssetFetcher | undefined {
  if (!requestUrl) return undefined;
  const origin = new URL(requestUrl);
  if (!LOOPBACK.has(origin.hostname)) return undefined;
  return { fetch: (input) => fetchImpl(new Request(new URL(new URL(input.url).pathname, origin.origin))) };
}

// One read per isolate. A failed read is shared for `retryAfterMs`, so an outage of the
// asset store does not make every request download the index again.
export function cachedNoahResearchCatalog<Context = never>(
  read: (context?: Context) => Promise<NoahResearchCatalog>,
  { retryAfterMs = 60_000, now = () => Date.now() }: { retryAfterMs?: number; now?: () => number } = {},
): (context?: Context) => Promise<NoahResearchCatalog> {
  let pending: Promise<NoahResearchCatalog> | null = null;
  let failedAt: number | null = null;
  return (context?: Context) => {
    if (pending && failedAt !== null && now() - failedAt >= retryAfterMs) pending = null;
    if (!pending) {
      failedAt = null;
      const attempt = read(context);
      pending = attempt;
      attempt.catch(() => {
        if (pending === attempt) failedAt = now();
      });
    }
    return pending;
  };
}
