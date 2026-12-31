const CACHE = 'eve-on-device-v1';
const FILES = ['./index.html', './app.js', './app.css', './engine.js', './wllama.wasm', './wllama-compat.wasm', './manifest.webmanifest'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES))));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url), scope = new URL(self.registration.scope);
  if (event.request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  // Never cache model files, requests, account endpoints or user-generated artifacts here.
  const rootNavigation = url.pathname === scope.pathname && event.request.mode === 'navigate';
  const file = rootNavigation ? './index.html' : './' + url.pathname.slice(scope.pathname.length);
  if (!FILES.includes(file) || url.search) return;
  // A bookmark may omit index.html. Keep both navigation URLs on the same shell
  // resource without widening the allowlist to other paths or request variants.
  const request = rootNavigation ? new URL('index.html', scope).href : event.request;
  event.respondWith(fetch(request).then(response => {
    if (response.ok && !response.redirected) {
      const copy = response.clone(); event.waitUntil(caches.open(CACHE).then(cache => cache.put(request, copy)));
    }
    return response;
  }).catch(async () => (await caches.open(CACHE)).match(request).then(saved => saved || Response.error())));
});
