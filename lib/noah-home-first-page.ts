import type { NoahPinHomePage } from '@/components/noah-pin-home';
import { noahHomePageKey } from './noah-home-first-page-key.ts';

export type NoahHomeFirstPageRequest = { cookie: string | null; url: string; discover?: boolean };
export type NoahHomeFirstPageDependencies = {
  api?: (request: Request) => Promise<Response>;
  now?: () => number;
  hasCookie?: (cookie: string | null) => boolean;
};

type FirstPage = { key: string; page: NoahPinHomePage };
type AnonymousRead = { cached?: { at: number; result: FirstPage }; pending?: Promise<FirstPage | null> };
const anonymousByApi = new WeakMap<NonNullable<NoahHomeFirstPageDependencies['api']>, Map<string, AnonymousRead>>();
const PAGE_KEY = noahHomePageKey({ lang: 'ja', firstJobs: true, homeVideos: true });
const CACHE_MS = 60_000;
const TIMEOUT_MS = 1_200;

// Give the explicit list route time to finish the same read while the
// loading shell streams. Keep the short deadline for other entry points.
const DISCOVER_TIMEOUT_MS = 5_000;

async function productionApi(request: Request): Promise<Response> {
  // The module is cached, but the route creates fresh reviewer and DB
  // dependencies per request. Do not keep request-local state in a worker.
  const { GET } = await import('../app/api/noah/discover/route');
  return GET(request);
}

function defaultHasCookie(cookie: string | null): boolean {
  // requestUser accepts several cookie-backed identities.  A shared anonymous
  // page is safe only when the request has no cookies at all; checking one
  // session name would let another authenticated cookie seed the shared cache.
  return Boolean(cookie?.trim());
}

function requestFor(input: NoahHomeFirstPageRequest): Request {
  const url = new URL('/api/noah/discover?q=&source=&order=hot&cursor=0&firstJobs=1&homeVideos=1&lang=ja', input.url || 'https://avoado.si');
  return new Request(url, { headers: input.cookie ? { cookie: input.cookie } : undefined });
}

async function readPage(api: (request: Request) => Promise<Response>, request: Request, timeout: number): Promise<NoahPinHomePage | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      api(request).then(async response => {
        if (!response.ok) return null;
        const body = await response.json() as Partial<NoahPinHomePage>;
        if (!Array.isArray(body.items) || typeof body.total !== 'number' || typeof body.ownerScope !== 'string' && body.ownerScope !== null ||
          typeof body.nextCursor !== 'string' && body.nextCursor !== null) return null;
        return { items: body.items, total: body.total, ownerScope: body.ownerScope, nextCursor: body.nextCursor, ...(Array.isArray(body.firstJobs) ? { firstJobs: body.firstJobs } : {}) };
      }),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), timeout); }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Read the first public home page on the server without making an HTTP hop. */
export async function noahHomeFirstPage(input: NoahHomeFirstPageRequest, deps: NoahHomeFirstPageDependencies = {}): Promise<{ key: string; page: NoahPinHomePage } | null> {
  const now = deps.now ?? Date.now;
  const hasCookie = deps.hasCookie ?? defaultHasCookie;
  const api = deps.api ?? productionApi;
  const timeout = input.discover ? DISCOVER_TIMEOUT_MS : TIMEOUT_MS;
  const request = requestFor(input);
  if (hasCookie(input.cookie) || request.headers.has('cookie')) {
    const page = await readPage(api, request, timeout);
    return page ? { key: PAGE_KEY, page } : null;
  }

  let byUrl = anonymousByApi.get(api);
  if (!byUrl) {
    byUrl = new Map();
    anonymousByApi.set(api, byUrl);
  }
  // A short landing request must not cut off an explicit list read, or vice versa.
  const cacheKey = `${timeout}:${request.url}`;
  let entry = byUrl.get(cacheKey);
  if (!entry) {
    entry = {};
    byUrl.set(cacheKey, entry);
  }
  if (entry.cached && now() - entry.cached.at < CACHE_MS) return entry.cached.result;
  if (entry.pending) return entry.pending;

  const read = entry;
  read.pending = readPage(api, request, timeout).then(page => {
    if (!page || page.ownerScope !== null) return null;
    const result = { key: PAGE_KEY, page };
    read.cached = { at: now(), result };
    return result;
  }).finally(() => { delete read.pending; });
  return read.pending;
}

/** Exported for focused tests and to make the SSR/browser parity explicit. */
export const noahHomeFirstPageKey = PAGE_KEY;
