import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const root = fileURLToPath(new URL('../', import.meta.url));
const swSource = await readFile(new URL('../toolkits/eve-on-device/sw.js', import.meta.url), 'utf8');
const origin = 'https://eve.example';
const scope = `${origin}/eve-local/`;

/** Execute the shipped worker, with real Request/Response behavior and bounded cache doubles. */
function worker({ fetcher = async () => { throw Error('offline'); } } = {}) {
  const handlers = new Map(), stored = new Map(), installs = [], writes = [];
  let claims = 0, fetches = 0;
  const address = value => new URL(typeof value === 'string' ? value : value.url, scope).href;
  const cache = {
    async addAll(files) { installs.push(...files.map(address)); },
    async put(request, response) { const key = address(request); writes.push(key); stored.set(key, response); },
    async match(request) { return stored.get(address(request))?.clone(); },
  };
  const self = {
    registration: { scope }, clients: { claim: async () => { claims++; } },
    addEventListener: (name, handler) => handlers.set(name, handler),
  };
  vm.runInNewContext(swSource, {
    self, URL, Response,
    caches: { open: async () => cache },
    fetch: async request => { fetches++; return fetcher(request); },
  }, { filename: 'eve-on-device/sw.js' });
  async function dispatch(name, request) {
    const waits = [];
    let response;
    handlers.get(name)?.({ request, waitUntil: value => waits.push(Promise.resolve(value)), respondWith: value => { response = Promise.resolve(value); } });
    const result = await Promise.resolve(response);
    await Promise.all(waits);
    return result;
  }
  return { dispatch, installs, writes, stored, cache, get claims() { return claims; }, get fetches() { return fetches; } };
}

void test('the installed offline shell includes both iPhone-compatible engines and no user material', async () => {
  const instance = worker();
  await instance.dispatch('install');
  assert.deepEqual(new Set(instance.installs), new Set([
    'index.html', 'app.js', 'app.css', 'engine.js', 'wllama.wasm', 'wllama-compat.wasm', 'manifest.webmanifest',
  ].map(file => new URL(file, scope).href)));
  assert.ok(instance.installs.every(url => url.startsWith(scope) && !url.includes('?') && !/\.gguf$|\/api\//.test(url)));
  await instance.dispatch('activate');
  assert.equal(instance.claims, 1);
});

void test('the real service worker reopens the saved EVA page and engine without a network', async () => {
  const instance = worker();
  for (const file of ['index.html', 'app.js', 'wllama-compat.wasm']) {
    const url = new URL(file, scope).href;
    instance.stored.set(url, new Response(`saved:${file}`));
    const response = await instance.dispatch('fetch', new Request(url));
    assert.equal(await response.text(), `saved:${file}`);
  }
  assert.equal(instance.fetches, 3);
  assert.deepEqual(instance.writes, []);
});

// Browsers set navigation mode; the Request constructor cannot opt into it.
const navigationRequest = url => Object.defineProperty(new Request(url), 'mode', { value: 'navigate' });

void test('an exact trailing-slash navigation reopens the canonical saved shell offline', async () => {
  const canonical = `${scope}index.html`, instance = worker();
  instance.stored.set(canonical, new Response('saved canonical shell'));
  const response = await instance.dispatch('fetch', navigationRequest(scope));
  assert.equal(await response.text(), 'saved canonical shell');
  assert.equal(instance.fetches, 1);
  assert.deepEqual(instance.writes, []);
  assert.equal(instance.stored.has(scope), false, 'the directory alias has no separate cached document');
});

void test('trailing-slash refreshes use only the canonical index and do not widen navigation caching', async () => {
  const canonical = `${scope}index.html`, seen = [];
  const instance = worker({ fetcher: async request => { seen.push(typeof request === 'string' ? request : request.url); return new Response('fresh shell'); } });
  assert.equal(await (await instance.dispatch('fetch', navigationRequest(scope))).text(), 'fresh shell');
  assert.deepEqual(seen, [canonical]);
  assert.deepEqual(instance.writes, [canonical]);
  assert.equal(await instance.stored.get(canonical).text(), 'fresh shell');
  for (const request of [new Request(scope), navigationRequest(`${scope}?owner=example`),
    navigationRequest(`${scope}private/`), new Request(scope, { method: 'POST', body: 'private question' })]) {
    assert.equal(await instance.dispatch('fetch', request), undefined);
  }
  assert.equal(instance.fetches, 1);
});

void test('successful app-shell refreshes are cached, but failed or redirected responses are not', async () => {
  const success = worker({ fetcher: async () => new Response('updated engine') });
  const asset = new Request(new URL('engine.js', scope));
  assert.equal(await (await success.dispatch('fetch', asset)).text(), 'updated engine');
  assert.equal(await success.stored.get(asset.url).text(), 'updated engine');

  for (const response of [new Response('unavailable', { status: 503 }), Object.defineProperty(new Response('login'), 'redirected', { value: true })]) {
    const rejected = worker({ fetcher: async () => response });
    await rejected.dispatch('fetch', asset);
    assert.deepEqual(rejected.writes, []);
  }
});

void test('models, account calls, request bodies, query variants and other origins never enter the shell cache', async () => {
  const instance = worker();
  const requests = [
    new Request(`${scope}model.gguf`),
    new Request(`${scope}private-result.json`),
    new Request(`${origin}/api/noah/eve-chat`),
    new Request(`${origin}/signin`),
    new Request(`${scope}index.html?owner=example`),
    new Request(`${scope}app.js`, { method: 'POST', body: 'private question' }),
    new Request('https://other.example/eve-local/app.js'),
    new Request(`${origin}/noah/engineering?local=1`),
  ];
  for (const request of requests) assert.equal(await instance.dispatch('fetch', request), undefined);
  assert.equal(instance.fetches, 0);
  assert.deepEqual(instance.writes, []);
});

void test('an unavailable uncached shell asset fails visibly rather than substituting private content', async () => {
  const instance = worker();
  const response = await instance.dispatch('fetch', new Request(`${scope}app.js`));
  assert.equal(response.type, 'error');
  assert.equal(response.status, 0);
});

void test('the standalone bundle contains the same EVA workbench and real local lifecycle without the connected startup', async () => {
  const result = await build({ absWorkingDir: root, entryPoints: ['toolkits/eve-on-device/entry.tsx'],
    outfile: 'work/eve-shell-check/app.js', write: false, bundle: true, format: 'esm', target: ['safari16.4'],
    jsx: 'automatic', metafile: true, logLevel: 'silent', define: { 'process.env.NODE_ENV': '"production"' } });
  const inputs = Object.keys(result.metafile.inputs).map(path => path.replaceAll('\\', '/'));
  for (const path of ['components/eve-local-workbench.tsx', 'lib/eve-browser-model.ts', 'lib/eve-local-run.ts', 'lib/jev-local-acceptance.ts', 'lib/eve-engine-router.ts'])
    assert.ok(inputs.includes(path), `${path} is missing from the actual app bundle`);
  assert.ok(!inputs.includes('components/noah-engineering-eve.tsx'), 'connected hooks must not be bundled into the offline shell');
  const javascript = result.outputFiles.find(file => file.path.endsWith('.js')).text;
  assert.ok(!javascript.includes('/api/noah/eve-chat'), 'offline shell must not call cloud chat startup or send');
});

void test('the on-device trial is separate from the public Eve page and release build', async () => {
  const [builder, screen, pkg] = await Promise.all([
    readFile(resolve(root, 'scripts/build-eve-on-device.mjs'), 'utf8'),
    readFile(resolve(root, 'components/noah-engineering-eve.tsx'), 'utf8'),
    readFile(resolve(root, 'package.json'), 'utf8'),
  ]);
  assert.ok(builder.includes("'work/eve-on-device/eve-local'"));
  assert.ok(builder.includes('stageEveLocalRuntime({ outDir: out })'));
  assert.ok(!builder.includes('public/eve-local'));
  assert.doesNotMatch(screen, /EveLocalWorkbench|eve-local-workbench|[?&]local=1/u);
  const { build, prebuild } = JSON.parse(pkg).scripts;
  assert.doesNotMatch([build, prebuild].join(' '), /build-eve-on-device/u);
});

void test('the trial renders an English on-device workspace without account or browser globals', async () => {
  const work = resolve(root, 'work');
  await mkdir(work, { recursive: true });
  const temporary = await mkdtemp(join(work, 'eve-shell-render-'));
  try {
    const outfile = join(temporary, 'workbench.mjs');
    await build({ absWorkingDir: root, entryPoints: ['components/eve-local-workbench.tsx'], outfile,
      bundle: true, format: 'esm', platform: 'node', packages: 'external', target: 'node22', jsx: 'automatic',
      loader: { '.css': 'empty' }, logLevel: 'silent' });
    const { default: Workbench } = await import(pathToFileURL(outfile).href);
    const html = renderToStaticMarkup(React.createElement(Workbench));
    assert.match(html, /data-eve-local/);
    assert.match(html, /What would you like to do\?/);
    assert.match(html, /English/);
    assert.match(html, /中文/);
    assert.ok(!html.includes('Cloudflare'));
  } finally {
    const inside = relative(work, temporary);
    assert.ok(inside && !inside.startsWith('..') && !inside.includes(':'));
    await rm(temporary, { recursive: true, force: true });
  }
});

void test('the trial entry only preloads resources from its own directory and keeps the worker scoped there', async () => {
  const [entry, html] = await Promise.all(['entry.tsx', 'index.html'].map(name =>
    readFile(resolve(root, 'toolkits/eve-on-device', name), 'utf8')));
  assert.ok(entry.includes("register('./sw.js', { scope: './' })"));
  const paths = Array.from(html.matchAll(/(?:src|href)="([^"]+)"/gu), match => match[1]);
  assert.deepEqual(paths.filter(path => path !== 'data:,'), ['./manifest.webmanifest', './app.css', './app.js']);
  assert.doesNotMatch(html, /https?:|\.gguf\b|\/api\//u);
});
