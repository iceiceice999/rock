const CACHE = 'rockstaros-shell-v5';
const OFFLINE_PAGE = '/offline.html';
const NOAH_SHARE_CACHE = 'noah-share-in-v1';
const NOAH_SHARE_REQUEST = '/__noah-share-target-pending';
const NOAH_SHARE_MAX_AGE = 60 * 60 * 1000;
const NOAH_SHARE_MAX_BYTES = 8 * 1024 * 1024 + 256 * 1024;
const CACHE_PREFIXES = ['rockstaros-shell-', 'loop-app-', 'noah-share-'];

async function boundedShareBody(request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('missing-body');
  const chunks = [];
  let size = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > NOAH_SHARE_MAX_BYTES) {
      await reader.cancel();
      throw new Error('share-too-large');
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(OFFLINE_PAGE)));
});
self.addEventListener('message', (event) => {
  if (
    event.origin !== self.location.origin ||
    event.data?.type !== 'ROCKSTAROS_ACTIVATE_UPDATE' ||
    event.source?.type !== 'window' ||
    typeof event.source.id !== 'string' ||
    !event.source.id
  )
    return;

  // A waiting worker can receive the update request from a page controlled by
  // the previous worker. Resolve the sender without requiring this controller.
  event.waitUntil(
    self.clients
      .get(event.source.id)
      .then((client) => {
        if (
          client?.type !== 'window' ||
          new URL(client.url).origin !== self.location.origin
        )
          return;
        return self.skipWaiting();
      })
      // A closed client, failed lookup or invalid URL cannot authorize activation.
      .catch(() => {}),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                CACHE_PREFIXES.some((prefix) => key.startsWith(prefix)) &&
                key !== CACHE &&
                key !== NOAH_SHARE_CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method === 'POST' &&
    url.origin === self.location.origin &&
    url.pathname === '/api/noah/inbox/share-target'
  ) {
    event.respondWith((async () => {
      try {
        const cache = await caches.open(NOAH_SHARE_CACHE);
        const existing = await cache.match(NOAH_SHARE_REQUEST);
        if (existing) {
          const savedAt = Number(existing.headers.get('X-Noah-Share-Saved-At') || 0);
          if (Number.isFinite(savedAt) && Date.now() - savedAt <= NOAH_SHARE_MAX_AGE) return Response.redirect(new URL('/noah/inbox?shared=pending', self.location.origin), 303);
          await cache.delete(NOAH_SHARE_REQUEST);
        }
        const bytes = await boundedShareBody(request);
        const form = await new Response(bytes, { headers: { 'Content-Type': request.headers.get('content-type') || '' } }).formData();
        // Cache entries are GET-addressed; Response.formData() preserves the image
        // and text until /noah/inbox consumes and deletes this one pending share.
        await cache.put(NOAH_SHARE_REQUEST, new Response(form, { headers: { 'X-Noah-Share-Saved-At': String(Date.now()) } }));
        return Response.redirect(new URL('/noah/inbox?shared=1', self.location.origin), 303);
      } catch {
        return Response.redirect(new URL('/noah/inbox?shared=retry', self.location.origin), 303);
      }
    })());
    return;
  }
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/signin') ||
    url.pathname.startsWith('/signout') ||
    url.searchParams.has('_rsc')
  )
    return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (
          response.ok &&
          !response.redirected &&
          !(response.headers.get('Cache-Control') || '').match(/no-store|private/i) &&
          ((request.mode === 'navigate' &&
            url.pathname === '/' &&
            !url.search) ||
            url.pathname.startsWith('/_next/static/') ||
            url.pathname.startsWith('/assets/') ||
            url.pathname.startsWith('/loop-icon-') ||
            url.pathname.startsWith('/rock-icon-') ||
            url.pathname.startsWith('/company-mark'))
        ) {
          const copy = response.clone();
          event.waitUntil(
            caches
              .open(CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => {}),
          );
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === 'navigate') {
          return (await caches.match(OFFLINE_PAGE)) || Response.error();
        }
        return Response.error();
      }),
  );
});

// Empty Web Push payloads deliberately keep private work out of push services.
self.addEventListener('push', (event) => {
  event.waitUntil(self.registration.showNotification('Noah', {
    body: '確認できる更新があります。Noahを開いて確認してください。',
    tag: 'noah-work-update',
    data: { path: '/noah/activity' },
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(new URL('/noah/activity', self.location.origin).href));
});
