const CACHE_PREFIX = 'noah-offline-';
const CACHE = CACHE_PREFIX + '__OFFLINE_REVISION__';
const OFFLINE_PAGE = '/noah-offline.html';

self.addEventListener('install', (event) => {
  const page = new Request(new URL(OFFLINE_PAGE, self.location.origin), {
    cache: 'reload',
    credentials: 'omit',
    redirect: 'error',
  });
  event.waitUntil(caches.open(CACHE).then(cache => cache.add(page)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE).map(key => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== 'GET' ||
    request.mode !== 'navigate' ||
    url.origin !== self.location.origin ||
    (url.pathname !== '/noah' && !url.pathname.startsWith('/noah/')) ||
    url.searchParams.has('_rsc')
  ) return;

  event.respondWith(fetch(request).catch(async () =>
    await caches.match(OFFLINE_PAGE, { cacheName: CACHE }) ?? Response.error(),
  ));
});

// ロック画面に相談の種類、名前や入力内容を出さない。開く先は常に自分の受信箱。
self.addEventListener('push', (event) => {
  event.waitUntil(self.registration.showNotification('Noah', {
    body: '確認できる更新があります。Noahを開いて確認してください。',
    tag: 'noah-work-update',
    renotify: true,
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(new URL('/noah/activity', self.location.origin).href));
});
