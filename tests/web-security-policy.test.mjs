import test from 'node:test';
import assert from 'node:assert/strict';
import nextConfig, { WEB_SECURITY_RESPONSE_HEADERS } from '../next.config.ts';
import { secureWebResponse } from '../lib/web-security-response.mjs';
import { withMiniSite } from '../services/sky-web/domain-router.mjs';

const expected = new Map([
  [
    'Content-Security-Policy',
    "base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  ],
  ['Cross-Origin-Opener-Policy', 'same-origin'],
  ['Cross-Origin-Resource-Policy', 'same-origin'],
  ['Referrer-Policy', 'no-referrer'],
  ['Strict-Transport-Security', 'max-age=31536000; includeSubDomains'],
  ['X-Content-Type-Options', 'nosniff'],
  ['X-Frame-Options', 'DENY'],
  [
    'Permissions-Policy',
    'bluetooth=(), camera=(), geolocation=(), hid=(), microphone=(), payment=(), serial=(), usb=()',
  ],
]);

void test('every application response receives the fixed browser security baseline', async () => {
  assert.equal(typeof nextConfig.headers, 'function');
  const rules = await nextConfig.headers();
  const root = rules.find((rule) => rule.source === '/');
  const global = rules.find((rule) => rule.source === '/:path*');
  assert.ok(root);
  assert.ok(global);
  assert.equal(WEB_SECURITY_RESPONSE_HEADERS.length, expected.size);
  assert.deepEqual(new Map(root.headers.map((header) => [header.key, header.value])), expected);
  assert.deepEqual(new Map(global.headers.map((header) => [header.key, header.value])), expected);
});

void test('the policy refuses framing, plugin objects, foreign form targets and sensitive browser capabilities', () => {
  const policy = expected.get('Content-Security-Policy');
  for (const directive of [
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ]) {
    assert.match(policy, new RegExp(directive.replaceAll("'", "\\'")));
  }
  assert.equal(expected.get('X-Frame-Options'), 'DENY');
  assert.equal(expected.get('X-Content-Type-Options'), 'nosniff');
  assert.match(expected.get('Permissions-Policy'), /camera=\(\)/);
  assert.match(expected.get('Permissions-Policy'), /payment=\(\)/);
  assert.match(expected.get('Permissions-Policy'), /usb=\(\)/);
});

void test('only Eve chat documents may request a same-origin microphone', async () => {
  const key = 'Permissions-Policy';
  const baseline = expected.get(key);
  const voice = baseline.replace('microphone=()', 'microphone=(self)');
  const rules = (await nextConfig.headers()).filter(rule => rule.headers.some(h => h.key === key && h.value !== baseline));
  assert.deepEqual(rules.map(rule => rule.source), ['/noah/engineering', '/capricorn']);
  for (const rule of rules) {
    assert.deepEqual(rule.headers, [{ key, value: voice }]);
    assert.equal(rule.has[0].type, 'host');
    const host = new RegExp('^' + rule.has[0].value + '$');
    assert.ok(host.test('avoado.si') && host.test('127.0.0.1') && !host.test('avoado.si.example.org'));
    assert.deepEqual(rule.missing.map(entry => entry.key), ['personal', 'mii', 'mode']);
  }
  const html = () => new Response('Eve', { headers: { 'content-type': 'text/html; charset=utf-8', [key]: 'microphone=*' } });
  const app = withMiniSite({ fetch: html }, html);
  for (const [url, policy] of [
    ['https://avoado.si/noah/engineering?step=create', voice],
    ['https://avoado.si/capricorn', voice],
    ['https://sky-marketplace.noellesugar1.chatgpt.site/noah/engineering', voice],
    ['http://127.0.0.1:8787/noah/engineering', voice],
    ['https://avoado.si/noah/engineering?personal=list', baseline],
    ['https://avoado.si/noah/engineering?mii=1', baseline],
    ['https://avoado.si/capricorn?mode=device', baseline],
    ['https://avoado.si/noah/engineering/table', baseline],
    ['https://avoado.si/noah', baseline],
    ['https://avoado.si/api/eve/history', baseline],
    ['https://avoado.si/eye/noah/engineering', baseline],
    ['https://columbia.avoado.si/noah/engineering', baseline],
    ['https://other.chatgpt.site/noah/engineering', baseline],
    ['https://avoado.si.example.org/noah/engineering', baseline],
  ]) {
    const response = await app.fetch(new Request(url));
    assert.equal(response.headers.get(key), policy, url);
    assert.equal(secureWebResponse(html(), url).headers.get(key), policy, url);
  }
  const url = 'https://avoado.si/noah/engineering';
  assert.equal((await app.fetch(new Request(url, { method: 'POST' }))).headers.get(key), baseline);
  for (const init of [
    { status: 503, headers: { 'content-type': 'text/html' } },
    { headers: { 'content-type': 'text/x-component' } },
    { headers: { 'content-type': 'text/html', 'content-disposition': 'attachment' } },
  ]) {
    const worker = withMiniSite({ fetch: () => new Response(null, init) });
    assert.equal((await worker.fetch(new Request(url))).headers.get(key), baseline);
  }
});

void test('service worker and manifest updates are never held behind a stale immutable cache', async () => {
  const rules = await nextConfig.headers();
  const worker = rules.find((rule) => rule.source === '/sw.js');
  const manifest = rules.find((rule) => rule.source === '/manifest.webmanifest');
  assert.deepEqual(worker?.headers, [
    { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
    { key: 'Service-Worker-Allowed', value: '/' },
  ]);
  assert.deepEqual(manifest?.headers, [
    { key: 'Cache-Control', value: 'no-cache, must-revalidate' },
  ]);
  const staticAssets = rules.find((rule) => rule.source === '/_next/static/:path*');
  assert.deepEqual(staticAssets?.headers, [
    { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
  ]);
});
