import assert from 'node:assert/strict';
import test from 'node:test';
import { createNoahSessionApi, noahEsimRequestScope } from '../lib/noah-esim-access.ts';
import { esimCloudRequestScope } from '../lib/esim-cloud-access.ts';
import { noahEsimAccessHref } from '../lib/noah-navigation.ts';
const request = (path, method = 'GET') => new Request(`https://avoado.si${path}`, { method });

void test('Noah eSIM scope grants only the explicit user workflow, never administration', () => {
  for (const [path, methods] of [
    ['/api/noah/shared-compute/pool', ['GET', 'POST']], ['/api/noah/session', ['GET', 'POST']], ['/api/noah/connect', ['GET', 'POST']],
    ['/api/noah/connect/id/tools', ['GET']], ['/api/noah/ask/id', ['GET', 'POST']],
    ['/api/noah/profile', ['GET', 'POST']], ['/api/noah/profile/documents', ['POST']],
    ['/api/noah/profile/documents/id', ['GET']], ['/api/noah/registration', ['GET', 'POST']],
    ['/api/noah/registration/browser', ['GET', 'POST']], ['/api/noah/data', ['GET', 'POST']],
    ['/api/noah/referral', ['GET', 'POST']],
  ]) for (const method of methods) assert.equal(esimCloudRequestScope(request(path, method)), 'noah');
  for (const path of ['/api/noah/shared-compute', '/api/noah/shared-compute/plan', '/api/os/access', '/api/noah/review', '/api/noah/publisher', '/api/noah/intake', '/api/noah/registration/worker', '/api/noah/session/other', '/api/esim/orders/id/cloud-access', '/api/noah/billing']) {
    for (const method of ['GET', 'POST', 'DELETE', 'PATCH']) assert.equal(noahEsimRequestScope(request(path, method)), null);
  }
  assert.equal(noahEsimRequestScope(request('/api/noah/session', 'DELETE')), null);
  assert.equal(noahEsimRequestScope(request('/api/noah/profile', 'DELETE')), null);
});

void test('session observation never exposes owner data or mistakes outages for a missing identity', async () => {
  for (const [authenticate, status, body] of [
    [async () => 'private-owner', 200, { connected: true }],
    [async () => { throw Error('UNAUTHORIZED'); }, 401, { connected: false, esimConfigured: false }],
    [async () => { throw Error('storage secrets must not escape'); }, 503, { error: 'CONNECTION_UNAVAILABLE' }],
  ]) {
    const api = createNoahSessionApi({ authenticate, esimConfigured: false });
    const response = await api(request('/api/noah/session'));
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), body);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal((await api(request('/api/noah/session', 'POST'))).status, 405);
  }
});

void test('Noah eSIM guidance preserves the Agent handoff and rejects unrelated destinations', () => {
  const destination = '/noah/ready/agent?id=agentboard';
  assert.equal(new URL(noahEsimAccessHref(destination), 'https://avoado.si').searchParams.get('returnTo'), destination);
  assert.equal(noahEsimAccessHref('https://evil.test/'), '/noah/esim?returnTo=%2Fnoah');
  assert.equal(noahEsimAccessHref('/noah/esim#conditions'), '/noah/esim');
});

void test('one eSIM order leaves one owner, and a failed save leaves nothing behind', async (t) => {
  // There is no member table. rockstar_accounts holds sign-in recovery, so the entitlement row
  // (one per order, owned by the buyer) is the only record that eSIM use has started.
  const { readFileSync } = await import('node:fs');
  const { Miniflare, convertV4MiniflareOptions } = await import('miniflare');
  const { esimDeviceEntitlementStore } = await import('../lib/esim-device-entitlement-store.ts');
  const worker = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: 'export default {fetch(){return new Response("fixture")}}',
    compatibilityDate: '2026-08-18', d1Databases: ['DB'],
  }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB');
  for (const file of ['0018_sky_commerce', '0030_esim_provider_order_once', '0034_esim_install_receipts',
    '0035_esim_device_gateway_entitlements', '0036_nostalgic_miek', '0038_android_attested_gateway_keys']
    .map(name => `../drizzle-legacy/post-site-bridge/${name}.sql`).concat('../drizzle/0028_rockstar_accounts.sql'))
    for (const sql of readFileSync(new URL(file, import.meta.url), 'utf8').split('--> statement-breakpoint').filter(part => part.trim()))
      await db.prepare(sql).run();
  const now = Date.now(), hash = character => character.repeat(64);
  const insert = (table, row) => db.prepare(`INSERT INTO ${table} (${Object.keys(row).join(",")}) VALUES (${Object.keys(row).map(() => "?").join(",")})`)
    .bind(...Object.values(row)).run();
  const count = async (sql, ...values) => (await db.prepare(sql).bind(...values).first()).n;
  async function order(owner) {
    const id = crypto.randomUUID(), challenge = crypto.randomUUID();
    await insert('sky_commerce_orders', { id, buyer_user_id: owner, seller_user_id: 'seller', mode: 'live', package_key: 'esim',
      manifest_sha256: hash('1'), name: 'eSIM', amount_minor: 1500, commission_minor: 150, refunded_minor: 0, currency: 'jpy',
      account_id: 'account', offer_revision: 1, terms_url: 'https://example.invalid/terms', refund_policy: 'fixture',
      status: 'paid', created_at: now, updated_at: now });
    await insert('esim_provider_orders', { sky_order_id: id, provider: 'esim-go-v3', owner_user_id: owner, package_key: 'esim',
      manifest_sha256: hash('1'), provider_bundle_name: 'bundle', quote_digest: hash('2'), quote_total: '10.00', quote_currency: 'USD',
      state: 'profile_bound', provider_order_reference: `provider-${id}`, profile_digest: hash('a'), created_at: now, updated_at: now });
    await insert('esim_device_install_receipts', { challenge_id: `install-${id}`, sky_order_id: id, owner_user_id: owner,
      profile_digest: hash('a'), device_ref: 'device', issuer_id: 'carrier', key_id: 'key', receipt_sha256: hash('b'),
      evidence_source: 'carrier_privileged', observed_at: now, verified_at: now });
    const shared = { profileDigest: hash('a'), deviceRef: 'device', installReceiptSha256: hash('b'), starterPackId: 'pack',
      starterPackVersion: '1.0.0', starterPackManifestSha256: hash('c'), nonceSha256: hash('d') };
    await esimDeviceEntitlementStore(db).createChallenge({ id: challenge, skyOrderId: id, ownerUserId: owner, ...shared,
      createdAt: now, expiresAt: now + 60_000, consumedAt: null });
    return { challengeId: challenge, skyOrderId: id, ownerUserId: owner, ...shared, authorityId: 'authority', keyId: 'key',
      signatureAlgorithm: 'ES256', devicePublicKeySha256: hash('e'), receiptSha256: hash('f'), observedAt: now, activatedAt: now };
  }
  const store = esimDeviceEntitlementStore(db);
  const members = id => count('SELECT COUNT(DISTINCT owner_user_id) AS n FROM esim_device_entitlements WHERE sky_order_id=?', id);

  const first = await order('buyer-one');
  assert.equal(await store.saveEntitlement(first, now), 'activated');
  assert.equal(await store.saveEntitlement(first, now), 'already_active');
  assert.equal(await count('SELECT COUNT(*) AS n FROM esim_device_entitlements WHERE sky_order_id=?', first.skyOrderId), 1);
  assert.equal(await members(first.skyOrderId), 1);
  assert.equal((await store.entitlementByOrder('buyer-one', first.skyOrderId)).ownerUserId, 'buyer-one');

  // The last statement of the batch fails, after the entitlement insert: everything must roll back.
  const second = await order('buyer-two');
  await db.prepare(`CREATE TRIGGER fail_consume BEFORE UPDATE ON esim_device_gateway_challenges
    BEGIN SELECT RAISE(ABORT, 'storage failure'); END`).run();
  await assert.rejects(store.saveEntitlement(second, now), /storage failure/);
  assert.equal(await members(second.skyOrderId), 0);
  await db.prepare('DROP TRIGGER fail_consume').run();
  assert.equal(await store.saveEntitlement(second, now), 'activated');
  assert.equal(await members(second.skyOrderId), 1);
  // Starting eSIM use must not fabricate a sign-in record whose recovery code nobody was shown.
  assert.equal(await count('SELECT COUNT(*) AS n FROM rockstar_accounts'), 0);
});

void test('the eSIM screens hold no registration form or password input, and lead to the first job', async () => {
  const { existsSync, readFileSync, statSync } = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const base = fileURLToPath(new URL('../', import.meta.url));
  const files = new Map();
  function resolve(from, id) {
    const target = id.startsWith('@/') ? path.join(base, id.slice(2)) : id.startsWith('.') ? path.join(path.dirname(from), id) : null;
    return target && ['', '.tsx', '.ts', '.mjs'].map(suffix => target + suffix)
      .find(file => /\.(tsx?|mjs)$/.test(file) && existsSync(file) && statSync(file).isFile());
  }
  function walk(file) {
    if (files.has(file)) return;
    const source = readFileSync(file, 'utf8');
    files.set(file, source);
    for (const [, id] of source.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
      const next = resolve(file, id);
      if (next) walk(next);
    }
  }
  for (const page of ['noah/esim', 'noah/purchases', 'connect', 'connect/service', 'connect/done'])
    walk(path.join(base, 'app', page, 'page.tsx'));
  const names = [...files.keys()].map(file => path.relative(base, file));
  for (const reached of ['components/esim-catalog.tsx', 'components/sky-commerce.tsx', 'components/esim-purchase-setup.tsx',
    'components/rockstar-service-setup.tsx', 'components/esim-owner-key.tsx']) assert.ok(names.includes(reached), reached);
  assert.ok(!names.includes('components/rockstar-account.tsx'));
  const matching = pattern => names.filter(name => pattern.test(files.get(path.join(base, name))));
  assert.deepEqual(matching(/type=(?:\{\s*)?["'`]password/), []);
  assert.deepEqual(matching(/解約しにくい/), []);
  // Known gap: buying (before the eSIM exists) still needs one platform sign-in. No other eSIM screen may add one.
  assert.deepEqual(matching(/href=[^>\n]*signin-with-chatgpt/).filter(name => name !== 'components/sky-commerce.tsx'), []);
  for (const name of ['components/esim-purchase-setup.tsx', 'components/rockstar-service-setup.tsx'])
    assert.match(files.get(path.join(base, name)), /href="\/noah#first-jobs"/, name);
});

void test('the free Noah home opens without registration or an eSIM', async (t) => {
  const { existsSync, readFileSync } = await import('node:fs');
  const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  // No gate in front of the page, and none in the page or its layout.
  for (const file of ['middleware.ts', 'middleware.js', 'proxy.ts', 'proxy.js']) assert.equal(existsSync(new URL(`../${file}`, import.meta.url)), false, file);
  for (const file of ['app/noah/page.tsx', 'app/noah/layout.tsx', 'components/noah-browser-access.tsx'])
    assert.doesNotMatch(read(file), /\bredirect\(|requestUser|signin-with|\/noah\/esim|href="\/account/, file);
  const { NOAH_REDIRECTS } = await import('../services/sky-web/noah-page-routes.mjs');
  assert.deepEqual(NOAH_REDIRECTS.filter(([source]) => source === '/noah'), []);

  // The page body is shown while the anonymous browser session is still being made, and even when that fails.
  const { noahOpensBeforeSession } = await import('../lib/noah-open-pages.ts');
  assert.equal(noahOpensBeforeSession('/noah', new URLSearchParams()), true);
  const { screen } = await import('./fixtures/noah/screen.mjs');
  for (const startNoahBrowser of [() => new Promise(() => {}), async () => { throw Error('NOAH_ACCESS_UNAVAILABLE'); }]) {
    const page = screen({ modules: {
      'next/navigation': { usePathname: () => '/noah' },
      '@/lib/noah-browser-start': { startNoahBrowser, markNoahBrowserStarted() {} },
      '@/lib/noah-open-pages': { noahOpensBeforeSession },
      './noah-tiger-game': { NoahTigerOffline: () => 'offline', NoahOfflineBar: () => 'offline' },
    } }).mount('components/noah-browser-access.tsx', { children: 'Noah home' });
    await page.flush();
    assert.match(page.text(), /Noah home/);
    assert.doesNotMatch(page.text(), /サインイン|ログイン|会員登録|eSIM/);
  }

  // The list behind the home answers a visitor whom authentication rejects.
  const { createNoahDirectoryApi } = await import('../lib/noah-agent-directory-api.ts');
  const { noahHomeFirstPage } = await import('../lib/noah-home-first-page.ts');
  const { parseNoahFlags } = await import('../lib/noah-flags.ts');
  const { world } = await import('./fixtures/noah/connect-world.mjs');
  const w = await world(t, []);
  const api = createNoahDirectoryApi({ db: w.f.db, authenticate: async () => { throw Error('UNAUTHORIZED'); },
    flags: parseNoahFlags({}), directory: async () => [] });
  const first = await noahHomeFirstPage({ cookie: null, url: 'https://avoado.si/noah' }, { api });
  assert.ok(first, 'the home data is served');
  assert.equal(first.page.ownerScope, null);
});
