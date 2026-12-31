const version='eve-local-noah-VERSION'
const assets=['./','./index.html','./ui.css','./app.js','./engine.js','./wllama.wasm','./wllama-compat.wasm','./manifest.webmanifest','./icon.svg']
self.addEventListener('install',e=>e.waitUntil(caches.open(version).then(c=>c.addAll(assets))))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('eve-local-noah-')&&k!==version)await caches.delete(k)
 await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
 const allowed=assets.some(asset=>new URL(asset,self.registration.scope).href===e.request.url)
 e.respondWith((async()=>allowed&&(await (await caches.open(version)).match(e.request))||Response.error())())
})
