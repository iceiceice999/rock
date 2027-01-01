import { NOAH_INLINE_DESTINATIONS, NOAH_LOCAL_LABS, noahPageRedirect, noahRedirectURL, noahShortPageDestination } from './noah-page-routes.mjs';
import { MAIN_DISCOVERY_PATHS, mainPageStatus, mainPageUnavailable, isEveVoiceDocument, eveVoicePermissions } from './main-page-policy.mjs';

// Keep outer-router responses under the same policy as application responses.
// The exact values are checked against data/web-security-policy.json.
const UNIVERSAL_RESPONSE_HEADERS = Object.freeze({
  "Content-Security-Policy": "base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "bluetooth=(), camera=(), geolocation=(), hid=(), microphone=(), payment=(), serial=(), usb=()"
});

// This is the existing /_next/static/* policy, independent of _headers parsing.
async function fetchBuildAsset(request, assets) {
  const response = await assets.fetch(request);
  const headers = new Headers(response.headers);
  if ([200, 206, 304].includes(response.status) &&
      !headers.has('set-cookie') &&
      !/\b(?:private|no-store)\b/i.test(headers.get('cache-control') || ''))
    headers.set('cache-control', 'public, max-age=31536000, immutable');
  return new Response(response.body, {
    status: response.status, statusText: response.statusText, headers,
  });
}

export function secureResponse(response, request) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(UNIVERSAL_RESPONSE_HEADERS)) {
    // Multiple CSP policies are enforced together. Keep stricter per-response
    // restrictions (notably inert owner exports) while applying the common floor.
    const existing = headers.get(name);
    if (name === 'Content-Security-Policy' && existing && existing !== value)
      headers.append(name, value);
    else headers.set(name, value);
  }
  if (request && ['GET', 'HEAD'].includes(request.method) && isEveVoiceDocument(new URL(request.url), response))
    headers.set('Permissions-Policy', eveVoicePermissions(UNIVERSAL_RESPONSE_HEADERS['Permissions-Policy']));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
    ...(response.webSocket ? { webSocket: response.webSocket } : {}),
  });
}

const MINI_ORIGIN = 'https://avocadomini.noellesugar1.chatgpt.site';
const MINI_PUBLIC_HOST = 'avoado.si';
const COLUMBIA_HOST = 'columbia.avoado.si';
const GENERATED_SITE_SUFFIX = '.chatgpt.site';
const MATOU_ORIGIN = 'https://matou-kimono-closet.noellesugar1.chatgpt.site';
const MATOU_PUBLIC_ALIASES = new Map([
  ['/MATOU', '/'],
  ['/MATOU/', '/'],
  ['/MATOU/giving', '/giving'],
  ['/MATOU/giving/', '/giving/'],
  ['/MATOU/story', '/story'],
  ['/MATOU/story/', '/story/'],
]);

const JENNIFER_PRIVATE_API_PREFIXES = [
  '/api/jennifer',
  '/api/amc',
  '/api/jobs',
  '/api/work-jobs',
  '/api/runs',
  '/api/operations',
  '/api/agent-control-plane',
  '/api/sky/a2a-delegations',
];

const SKY_PREFIXES = [
  '/eye',
  '/_next',
  '/api',
  '/activity',
  '/account',
  '/add',
  '/amc',
  '/campus',
  '/guide',
  '/chat',
  '/coconala-team',
  '/connect',
  '/csv',
  '/fitness',
  '/fund',
  '/income',
  '/market',
  '/noah',
  '/noah-research',
  '/noah-downloads',
  '/os',
  '/polymarket',
  '/princeton',
  '/settings',
  '/sky',
  '/studio',
  '/wallet',
  '/work',
  '/zema',
  '/manifest.webmanifest',
  '/company-mark.png',
  '/brand',
  '/rock-icon-',
  '/loop-icon-',
  '/toolkits',
];

const isPath = (path, prefix) =>
  path === prefix || path.startsWith(`${prefix}/`);
const usesCanonicalSkyPrefix = (hostname) =>
  hostname === MINI_PUBLIC_HOST || hostname.endsWith(`.${MINI_PUBLIC_HOST}`);
// Shared OS navigation uses /os/sky on the isolated local preview as well.
// This changes routing only; authentication and allowed origins remain enforced.
const supportsOsSkyAlias = (hostname) =>
  usesCanonicalSkyPrefix(hostname) ||
  ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
const isJenniferPrivateApi = (path) =>
  JENNIFER_PRIVATE_API_PREFIXES.some((prefix) => isPath(path, prefix));
const isJenniferPrivateUi = (path) =>
  isPath(path, '/chat') || isPath(path, '/work') || isPath(path, '/zema');

function canonicalPrivateResponse(source) {
  return Response.json({
    error: 'canonical_origin_required',
    canonicalOrigin: MINI_PUBLIC_HOST,
    path: source.pathname,
  }, {
    status: 409,
    headers: { 'cache-control': 'no-store' },
  });
}

function columbiaSkyDestination(source) {
  if (source.hostname !== COLUMBIA_HOST) return null;
  const path = source.pathname;
  const campusHome = isPath(path, '/os/sky/campus/columbia');
  const localCard = /^\/os\/sky\/tools\/(mr-citations|rockstar-amc|rockstar-patent-assistant)$/.test(path)
    && source.searchParams.get('entry') === 'columbia-card';
  if (campusHome || localCard) return null;
  if (!isPath(path, '/os/sky') && !isPath(path, '/chat') &&
      !isPath(path, '/work') && !isPath(path, '/zema') &&
      path !== '/signin-with-chatgpt') return null;
  const destination = new URL(source);
  destination.hostname = MINI_PUBLIC_HOST;
  return destination.href;
}

export function routesToSky(path) {
  if (isPath(path, '/api/preorders') || isPath(path, '/api/admin'))
    return false;
  if (path === '/eve/try') return true;
  if (path === '/sw.js') return true;
  // The legacy install entry is handled by the service's fixed-target page.
  if (path === '/install' || path === '/install/') return true;
  return SKY_PREFIXES.some((prefix) =>
    prefix.endsWith('-') ? path.startsWith(prefix) : isPath(path, prefix),
  );
}

async function proxyMini(request, upstreamFetch) {
  const source = new URL(request.url);
  const destination = new URL(
    `${source.pathname}${source.search}`,
    MINI_ORIGIN,
  );
  const headers = new Headers(request.headers);
  for (const name of [
    'host',
    'cookie',
    'oai-authenticated-user-id',
    'oai-authenticated-user-email',
    'oai-authenticated-user-full-name',
    'x-dispatched-app',
  ])
    headers.delete(name);

  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    const origin = request.headers.get('origin');
    const webhook = source.pathname === '/api/preorders/webhook';
    if ((!origin && !webhook) || (origin && origin !== source.origin))
      return Response.json({ error: 'invalid_origin' }, { status: 403 });
    if (origin) headers.set('origin', MINI_ORIGIN);
  }

  const upstream = await upstreamFetch(
    new Request(destination, {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      redirect: 'manual',
      ...(request.body ? { duplex: 'half' } : {}),
    }),
  );
  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.delete('set-cookie');
  const location = responseHeaders.get('location');
  if (location) {
    const redirect = new URL(location, MINI_ORIGIN);
    if (redirect.origin === MINI_ORIGIN) {
      redirect.protocol = source.protocol;
      redirect.host = source.host;
      responseHeaders.set('location', redirect.href);
    }
  }
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}

async function canonicalManifest(response, path) {
  if (!response.headers.get('content-type')?.includes('text/html'))
    return response;
  const campus = path.match(
    /^\/os\/sky\/campus\/(nyu|fit|columbia|fordham|johnjay)(?:\/|$)/,
  );
  const manifest = path === '/' ? '/manifest.webmanifest' : campus
    ? `/os/sky/campus/${campus[1]}/manifest.webmanifest`
    : isPath(path, '/os/sky')
      ? '/os/sky/manifest.webmanifest'
      : '/os/manifest.webmanifest';
  const html = await response.text();
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  headers.delete('etag');
  return new Response(
    html.replaceAll('href="/manifest.webmanifest"', `href="${manifest}"`),
    {
      status: response.status,
      statusText: response.statusText,
      headers,
    },
  );
}

/**
 * 掲載中の Agent の詳細ページを、サイトマップに足す（前は決まった 5 ページだけで、Agent のページが 1 つも入っていなかった）。
 * 条件は、公開の一覧（lib/noah-intake-store.ts の counts）と同じ。一覧を公開していない時・DB を読めない時・失敗した時は、何も足さない
 * （サイトマップのために画面を止めない）。ID は XML の中に置くので、URL の符号化の後に & だけを置き換える。
 */
export async function listedAgentLocations(env) {
  if (env?.NOAH_INTAKE_PUBLIC !== 'true' || typeof env?.DB?.prepare !== 'function') return [];
  try {
    const { results } = await env.DB.prepare(
      `SELECT f.id, COALESCE(k.l1_at, f.updated_at) AS observed_at
       FROM noah_intake_families f
       LEFT JOIN noah_intake_checks k ON k.candidate_id = f.representative_id
       WHERE f.listed=1 AND f.level>=1 AND f.withdrawn_at IS NULL AND f.hidden_at IS NULL
         /* listed=1 AND level>=1 AND withdrawn_at IS NULL AND hidden_at IS NULL */
       ORDER BY f.id LIMIT 5000`,
    ).all();
    return (Array.isArray(results) ? results : [])
      .map(row => ({ id: row?.id, observedAt: row?.observed_at ?? row?.observedAt }))
      .filter(row => typeof row.id === 'string' && row.id.length >= 3 && row.id.length <= 400 && !/[\u0000-\u001f\u007f]/.test(row.id))
      .map(({ id, observedAt }) => ({
        loc: 'https://avoado.si/noah/ready/agent?id=' + encodeURIComponent(id).replace(/&/g, '&amp;').replace(/'/g, '%27'),
        lastModified: sitemapLastModified(observedAt),
      }));
  } catch {
    return [];
  }
}

function sitemapLastModified(value, now = Date.now()) {
  const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Date.parse(value) : NaN;
  if (!Number.isFinite(number) || number <= 0) return undefined;
  const milliseconds = number < 100_000_000_000 ? number * 1000 : number;
  if (!Number.isFinite(milliseconds) || milliseconds > now) return undefined;
  const date = new Date(milliseconds);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function withMiniSite(skyWorker, upstreamFetch = fetch) {
  const routedWorker = {
    fetch(request, env, context) {
      const source = new URL(request.url);
      const path = source.pathname;
      if (source.hostname === MINI_PUBLIC_HOST || source.hostname.endsWith(GENERATED_SITE_SUFFIX)) {
        const legacy = noahPageRedirect(path);
        const compatibility = new Map([
          ['/os', '/noah'], ['/rockstaros', '/noah'], ['/rockstaros/crowdfunding', '/noah'],
          ['/chat', '/os/eve?mode=tools'], ['/activity', '/os/eve?mode=tools&view=work'],
          ['/work', '/os/eve?mode=tools&view=work'],
          ['/noah/agents', '/noah?tab=catalog'], ['/noah/ready', '/noah?tab=ready'],
          ['/noah/tools', '/noah?tab=tools'], ['/noah/features', '/noah'],
          ['/noah/boards', '/noah/saved?tab=boards'], ['/noah/library', '/noah/saved?tab=agents'],
          ['/noah/data', '/noah/saved?tab=results'], ['/noah/data/saved', '/noah/saved?tab=results'],
          ['/noah/outputs', '/noah/saved?tab=files'], ['/noah/launch', '/noah/activity'],
          ['/coconala-team', '/noah/tools/coconala'],
        ]);
        const destination = legacy || compatibility.get(path.replace(/\/$/, ''));
        const targetPath = destination ? new URL(destination, source).pathname : path;
        const shortPage = noahShortPageDestination(targetPath);
        const lab = NOAH_LOCAL_LABS.some(name => ['/sky/', '/os/sky/'].some(prefix => path.replace(/\/$/, '') === prefix + name));
        const status = mainPageStatus(lab ? '/noah' : shortPage?.split('?')[0] ?? targetPath);
        if (status === 404 || status === 410) return mainPageUnavailable(status, request.method);
        if (['GET', 'HEAD'].includes(request.method)) {
          if (path === '/sitemap.xml' || path === '/noah/sitemap.xml') {
            const body = agents => '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
              [...MAIN_DISCOVERY_PATHS.map(page => ({ loc: 'https://avoado.si' + page })), ...agents]
                .map(({ loc, lastModified }) => `<url><loc>${loc}</loc>${lastModified ? `<lastmod>${lastModified}</lastmod>` : ''}</url>`).join('') + '</urlset>\n';
            const headers = { 'content-type': 'application/xml; charset=utf-8' };
            if (request.method === 'HEAD') return new Response(null, { headers });
            return listedAgentLocations(env).then(agents => new Response(body(agents), { headers }));
          }
          if (destination && (source.hostname === MINI_PUBLIC_HOST || NOAH_INLINE_DESTINATIONS.some(([old]) => old === path.replace(/\/$/, ''))))
            return Response.redirect(noahRedirectURL(source, destination).href, 308);
        }
        if (shortPage) return skyWorker.fetch(request, env, context);
      }
      // Preserve campus-specific deployments and all API/mutation routing.
      if ((source.hostname === MINI_PUBLIC_HOST || ['localhost', '127.0.0.1', '[::1]'].includes(source.hostname)) && ['GET', 'HEAD'].includes(request.method)) {
        const legacy = noahPageRedirect(path);
        if (legacy) return Response.redirect(noahRedirectURL(source, legacy).href, 308);
        if (source.hostname === MINI_PUBLIC_HOST && NOAH_LOCAL_LABS.some(lab => ['/sky/', '/os/sky/'].some(prefix => path.replace(/\/$/, '') === prefix + lab)))
          return Response.redirect(noahRedirectURL(source, '/noah').href, 307);
      }
      // Owner-approved retirement of duplicate screens; keep installation guidance.
      if (source.hostname === MINI_PUBLIC_HOST) {
        const matouPath = MATOU_PUBLIC_ALIASES.get(path);
        if (matouPath && ['GET', 'HEAD'].includes(request.method)) {
          const destination = new URL(matouPath, MATOU_ORIGIN);
          destination.search = source.search;
          return new Response(null, {
            status: 302,
            headers: {
              location: destination.href,
              'cache-control': 'no-store',
            },
          });
        }
        const retired = new Map([['/rockstaros', '/os'], ['/rockstaros/crowdfunding', '/os']]);
        const destination = path.replace(/\/$/, '') === '/avocado-mini' ? 'https://avocadomini.si/' : path.replace(/\/$/, '') === '/studio' ? '/os/sky/publish' : retired.get(path.replace(/\/$/, ''));
        if (destination && ['GET', 'HEAD'].includes(request.method)) {
          const target = new URL(destination, source);
          if (target.origin === source.origin) target.search = source.search;
          return Response.redirect(target.href, 308);
        }
        if (isPath(path, '/rockstaros/guide')) return skyWorker.fetch(request, env, context);
      }
      if (source.hostname.endsWith(GENERATED_SITE_SUFFIX) &&
          (isJenniferPrivateUi(path) || isJenniferPrivateApi(path))) {
        if (['GET', 'HEAD'].includes(request.method) && isJenniferPrivateUi(path)) {
          source.hostname = MINI_PUBLIC_HOST;
          source.protocol = 'https:';
          source.port = '';
          return Response.redirect(source.href, 307);
        }
        return canonicalPrivateResponse(source);
      }
      if (source.hostname === COLUMBIA_HOST && isJenniferPrivateApi(path))
        return canonicalPrivateResponse(source);
      const columbiaDestination = columbiaSkyDestination(source);
      if (columbiaDestination && ['GET', 'HEAD'].includes(request.method))
        return Response.redirect(columbiaDestination, 307);
      // Worker-first delivery must serve build assets through the configured
      // binding; the framework treats already-built static requests as missing.
      // Keep all other routes and methods under their existing application rules.
      if ((/^\/noah-research\/[a-f0-9]{16}\/[a-f0-9]{2}\.json$/.test(path) || /^\/noah-downloads\/Noah-Mac\.zip(?:\.sha256)?$/.test(path) || path === '/brand/avokado-rainbow-transparent-66dfbd0d.png') &&
          ['GET', 'HEAD'].includes(request.method) && env?.ASSETS?.fetch)
        return env.ASSETS.fetch(request);
      if (path.startsWith('/_next/static/') &&
          ['GET', 'HEAD'].includes(request.method) && env?.ASSETS?.fetch)
        return fetchBuildAsset(request, env.ASSETS);
      if (supportsOsSkyAlias(source.hostname) && isPath(path, '/sky')) {
        source.pathname = `/os${path}`;
        return Response.redirect(source.href, 308);
      }
      if (supportsOsSkyAlias(source.hostname) && isPath(path, '/os/sky')) {
        source.pathname = path.slice(3);
        return Promise.resolve(
          skyWorker.fetch(new Request(source, request), env, context),
        ).then((response) => canonicalManifest(response, path));
      }
      if (source.hostname !== MINI_PUBLIC_HOST)
        return skyWorker.fetch(request, env, context);
      if (path === '/sw.js')
        return new Response(
          'self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));',
          {
            headers: {
              'content-type': 'application/javascript; charset=utf-8',
              'cache-control': 'no-cache, no-store, must-revalidate',
              'Service-Worker-Allowed': '/',
            },
          },
        );
      // Main domain runs WebOS; /os remains compatible with existing devices.
      if (path === '/' || path === '/os')
        return Promise.resolve(skyWorker.fetch(request, env, context)).then(
          (response) => canonicalManifest(response, path),
        );
      return routesToSky(path)
        ? skyWorker.fetch(request, env, context)
        : proxyMini(request, upstreamFetch);
    },
    scheduled(event, env, context) {
      return skyWorker.scheduled?.(event, env, context);
    },
  };
  return {
    async fetch(request, env, context) {
      return secureResponse(await routedWorker.fetch(request, env, context), request);
    },
    scheduled(event, env, context) {
      return routedWorker.scheduled(event, env, context);
    },
  };
}
