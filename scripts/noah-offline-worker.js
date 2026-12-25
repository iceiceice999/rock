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

// 合図には中身が無い。いま鳴らした任せ方の記録があるかを、本人の Noah に聞く。読めない・遅い（3 秒。候補）・閉じている時は、偽。
// 10 分（候補）より前に鳴らした物と、鳴らさないまま 24 時間（候補。鳴らし直しの窓）を過ぎた物は、この合図の物とみなさない。
async function trustNews() {
  try {
    const response = await fetch('/api/noah/trust', { cache: 'no-store', signal: AbortSignal.timeout(3000) });
    const view = response.ok ? await response.json() : null;
    if (view?.open !== true) return false;
    // 1 日のまとめ。まだ送った印が無い間と、送ってから 10 分は、この合図の物とみなす。
    if (view.digest && (view.digest.sentAt === null || Date.now() - view.digest.sentAt < 600_000)) return true;
    return view.recent.some(row => !row.quiet && !row.digest && (row.notifiedAt === null ? Date.now() - row.createdAt < 86_400_000 : Date.now() - row.notifiedAt < 600_000));
  } catch { return false; }
}

// ロック画面に相談の種類、名前や入力内容を出さない。開く先は自分の受信箱か、任せ方の節の 2 つだけ。
self.addEventListener('push', (event) => {
  event.waitUntil(trustNews().then(trust => self.registration.showNotification('Noah', {
    body: '確認できる更新があります。Noahを開いて確認してください。',
    tag: 'noah-work-update',
    renotify: true,
    ...(trust ? { data: { trust: true } } : {}),
  })));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = event.notification.data?.trust === true ? '/noah/preferences#noah-trust-title' : '/noah/activity';
  event.waitUntil(self.clients.openWindow(new URL(path, self.location.origin).href));
});
