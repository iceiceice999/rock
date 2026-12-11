import type { NoahPinHomePage } from '@/components/noah-pin-home';
import { noahHomePageKey } from './noah-home-first-page-key.ts';

export type NoahHomeFirstPageRequest = { cookie: string | null; url: string };
export type NoahHomeFirstPageDependencies = {
  api?: (request: Request) => Promise<Response>;
  now?: () => number;
  hasCookie?: (cookie: string | null) => boolean;
};

let publicApi: Promise<(request: Request) => Promise<Response>> | undefined;
let cachedAnonymous: { at: number; page: { key: string; page: NoahPinHomePage } } | null = null;
const PAGE_KEY = noahHomePageKey({ lang: 'ja', firstJobs: true, homeVideos: true });
const CACHE_MS = 60_000;
const TIMEOUT_MS = 1_200;

async function productionApi(): Promise<(request: Request) => Promise<Response>> {
  publicApi ??= Promise.all([
    import('./noah-agent-directory-api'),
    import('./noah-pins-server'),
    import('./noah-agent-directory-server'),
  ]).then(([directoryApi, pins, directory]) =>
    directoryApi.createNoahDirectoryApi({ ...pins.noahPinsDependencies(), directory: directory.noahAgentDirectory }),
  );
  return publicApi;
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

async function readPage(api: (request: Request) => Promise<Response>, request: Request): Promise<NoahPinHomePage | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const response = await Promise.race([
      api(request),
      new Promise<Response>((_, reject) => { timer = setTimeout(() => reject(Error('timeout')), TIMEOUT_MS); }),
    ]);
    if (!response.ok) return null;
    const body = await response.json() as Partial<NoahPinHomePage>;
    if (!Array.isArray(body.items) || typeof body.total !== 'number' || typeof body.ownerScope !== 'string' && body.ownerScope !== null ||
      typeof body.nextCursor !== 'string' && body.nextCursor !== null) return null;
    return { items: body.items, total: body.total, ownerScope: body.ownerScope, nextCursor: body.nextCursor, ...(Array.isArray(body.firstJobs) ? { firstJobs: body.firstJobs } : {}) };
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
  const owner = hasCookie(input.cookie);
  if (!owner && cachedAnonymous && now() - cachedAnonymous.at < CACHE_MS) return cachedAnonymous.page;
  const api = deps.api ?? await productionApi().catch(() => null);
  if (!api) return null;
  const page = await readPage(api, requestFor(input));
  if (!page) return null;
  const result = { key: PAGE_KEY, page };
  if (!owner) cachedAnonymous = { at: now(), page: result };
  return result;
}

/** Exported for focused tests and to make the SSR/browser parity explicit. */
export const noahHomeFirstPageKey = PAGE_KEY;
