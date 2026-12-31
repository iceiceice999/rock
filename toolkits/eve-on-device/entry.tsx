import React from 'react';
import { createRoot } from 'react-dom/client';
import EveLocalWorkbench from '../../components/eve-local-workbench';

const root = document.getElementById('eve-root');
if (root) createRoot(root).render(<EveLocalWorkbench />);
// App-shell resources contain no account or conversation data. Models remain in IndexedDB.
if ('serviceWorker' in navigator && window.isSecureContext)
  void navigator.serviceWorker.register('./sw.js', { scope: './' }).then(async () => {
    await navigator.serviceWorker.ready;
    const cache = await caches.open('eve-on-device-v1');
    const files = ['index.html', 'app.js', 'app.css', 'engine.js', 'wllama.wasm', 'wllama-compat.wasm'];
    if ((await Promise.all(files.map(file => cache.match(new URL(file, location.href).href)))).every(Boolean))
      window.dispatchEvent(new Event('eve-offline-ready'));
  }).catch(() => {});
