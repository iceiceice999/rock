const publicOrigin = 'https://avoado.si';
const catalog = '/api/noah/discover';
const project = `${catalog}/project`;

export function noahPreviewCatalogUrl(method, url, hostname) {
  if (method !== 'GET' || !url?.startsWith('/') || !['localhost', '127.0.0.1', '[::1]'].includes(hostname) || !URL.canParse(url, publicOrigin)) return null;
  const target = new URL(url, publicOrigin);
  if (target.origin !== publicOrigin) return null;
  if (target.pathname === catalog || target.pathname === '/api/noah/combinations') return target;
  if (target.pathname === project && !target.searchParams.has('open') && !target.searchParams.has('check')) return target;
  return null;
}

export function createNoahPublicCatalogPreview() {
  return {
    name: 'noah-public-catalog-preview',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const hostname = request.headers.host?.replace(/:\d+$/, '');
        const target = noahPreviewCatalogUrl(request.method, request.url, hostname);
        if (!target) return next();
        response.setHeader('Cache-Control', 'no-store');
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.setHeader('X-Content-Type-Options', 'nosniff');
        try {
          const upstream = await fetch(target, {
            headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(12000),
          });
          if (!upstream.headers.get('content-type')?.startsWith('application/json')) throw Error('Expected catalog JSON');
          const body = await upstream.text();
          response.statusCode = upstream.status;
          response.end(body);
        } catch {
          response.statusCode = 502;
          response.end(JSON.stringify({ error: '公開カタログを読み込めませんでした。時間をおいて読み直してください。' }));
        }
      });
    },
  };
}
