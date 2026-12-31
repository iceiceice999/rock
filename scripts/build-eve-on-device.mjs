// Developer-only workbench. Never place the trial app or its service worker in the public site.
import { stageEveLocalRuntime } from './stage-eve-local-runtime.mjs';
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const out = resolve(root, 'work/eve-on-device/eve-local');
mkdirSync(out, { recursive: true });
await stageEveLocalRuntime({ outDir: out });
await build({ absWorkingDir: root, entryPoints: ['toolkits/eve-on-device/entry.tsx'], outfile: resolve(out, 'app.js'),
  bundle: true, format: 'esm', target: ['safari16.4'], jsx: 'automatic', minify: true,
  define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'info' });
for (const name of ['index.html', 'sw.js']) copyFileSync(resolve(root, 'toolkits/eve-on-device', name), resolve(out, name));
writeFileSync(resolve(out, 'manifest.webmanifest'), JSON.stringify({ name: 'Eve', short_name: 'Eve',
  start_url: './index.html', scope: './', display: 'standalone', lang: 'en', theme_color: '#080808', background_color: '#080808' }));
