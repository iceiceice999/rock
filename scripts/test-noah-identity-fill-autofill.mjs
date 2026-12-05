/**
 * 「Appleで続ける」「Google で続ける」（登録の 1 ボタン自動入力。指示書 160 の 4.14）と、
 * どこでも自動入力の拡張機能（試作。task 157、PR #187）を、同じ本物の Chrome に入れて確かめる。外へは通信しない。値は全部、作り物。
 * - Noah の画面は、手元の開発サーバー（NOAH_TEST_URL）が描く。Chrome には https://avoado.si の画面として見せる
 *   （本番へは通信しない。下の route が要求を全部横取りして、開発サーバーの答えか、この中の部品の答えを返す）。
 * - 拡張機能は、Noah 自身の画面ではページの側が動かない（manifest の exclude_matches）。欄の下の候補を出さず、
 *   打ちかけの値や「Google で続ける」を、覚える候補にしない。ポップアップは「Noah の画面では使いません」と答える。
 * - 外の画面（作り物の https://forms.example.test/signup）では、今までどおり候補を出す。
 * - NOAH_AUTOFILL_EXTENSION_BEFORE に、直す前（main）の拡張機能を組み立てたフォルダを渡すと、同じ操作でぶつかる事も確かめる。
 * 使い方: NOAH_TEST_URL=http://localhost:5199 NOAH_TEST_OUTPUT=<Git の外> NOAH_CHROME_PATH=<Chrome for Testing>
 *        NOAH_PLAYWRIGHT_PACKAGE=<playwright-core> [NOAH_AUTOFILL_EXTENSION_BEFORE=<組み立てたフォルダ>]
 *        node --experimental-strip-types scripts/test-noah-identity-fill-autofill.mjs
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GOOGLE_IDENTITY, IDENTITY_FLOW_COOKIE, IDENTITY_RESULT_COOKIE, createNoahIdentityFill } from '../lib/noah-identity-fill.ts';
import { createNoahProfileApi } from '../lib/noah-profile-api.ts';
import { createNoahProfileStore } from '../lib/noah-profile-store.ts';
import { NOAH_PUBLIC_ORIGIN } from '../lib/noah-public-origin.ts';

const { chromium } = createRequire(import.meta.url)(process.env.NOAH_PLAYWRIGHT_PACKAGE || '../toolkits/noah-coconala/node_modules/playwright-core');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dev = new URL(process.env.NOAH_TEST_URL || 'http://localhost:5199').origin;
assert.equal(new URL(dev).hostname, 'localhost', 'local development server on localhost required');
const output = process.env.NOAH_TEST_OUTPUT;
if (!output) throw Error('NOAH_TEST_OUTPUT is required');
await mkdir(output, { recursive: true });

/** Chrome に見せる Noah の場所。本番へは通信しない（route が全部を横取りする）。 */
const NOAH = NOAH_PUBLIC_ORIGIN;
const NOAH_HOST = new URL(NOAH).host;
const ISSUER = `http://127.0.0.1:${new URL(dev).port || '80'}/__issuer`;
const ISSUER_ORIGIN = new URL(ISSUER).origin;
const OUTSIDE = 'https://forms.example.test/signup';
const OWNER = 'synthetic-identity-owner';
const GOOGLE_CLIENT = '1234567890-browserfixture.apps.googleusercontent.com';
const person = { name: 'Synthetic Google Person', email: 'google.person@example.test' };
/** 拡張機能に入れておく、作り物の登録情報。 */
const VAULT = { fullName: '試験 花子', familyName: '試験', givenName: '花子', email: 'hanako@example.test', phone: '090-0000-1234', postalCode: '1000001', prefecture: '東京都', city: '千代田区', addressLine1: '試験町1-2-3' };

const b64 = (value) => Buffer.from(value).toString('base64url');
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const { kty, n, e } = await crypto.subtle.exportKey('jwk', pair.publicKey);
const jwk = { kty, n, e, kid: 'autofill-fixture-1', use: 'sig', alg: 'RS256' };
async function sign(claims) {
  const head = b64(JSON.stringify({ alg: 'RS256', kid: jwk.kid, typ: 'JWT' })), body = b64(JSON.stringify(claims));
  return `${head}.${body}.${b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${head}.${body}`))))}`;
}
const keys = { active: 'browser', keys: { browser: randomBytes(32).toString('hex') } };
const authenticate = async () => OWNER;
const fetcher = async (url) => { assert.ok(String(url).startsWith(`${ISSUER}/`), 'only the mock issuer keys'); return Response.json({ keys: [jwk] }); };
const identity = createNoahIdentityFill({
  providers: [{ ...GOOGLE_IDENTITY, id: 'google', clientId: GOOGLE_CLIENT, authorizationUrl: `${ISSUER}/google/authorize`, issuers: [`${ISSUER}/google`], jwksUrl: `${ISSUER}/google/keys` }],
  keys, authenticate, fetcher,
});
const objects = new Map();
let etag = 0;
const store = createNoahProfileStore({
  async get(key) { const item = objects.get(key); return item && { etag: item.etag, size: item.body.length, text: async () => item.body }; },
  async put(key, body, { onlyIf }) { if (onlyIf.etagMatches && objects.get(key)?.etag !== onlyIf.etagMatches) return null; if (onlyIf.etagDoesNotMatch === '*' && objects.has(key)) return null; const item = { etag: String(++etag), body }; objects.set(key, item); return item; },
  async delete(key) { objects.delete(key); },
}, keys);
const profileApi = createNoahProfileApi({ store, authenticate });
const registrationProvider = {
  id: 'fixture', name: 'サンプル登録先', agentIds: ['fixture-agent'], revision: 1,
  providerOrigin: 'https://provider.example.test', executorOrigin: 'https://provider.example.test', executorName: 'サンプル登録先',
  termsUrl: 'https://provider.example.test/terms', termsVersion: 'v1',
  fields: [
    { key: 'fullName', label: '氏名', type: 'text', profileField: 'name', required: true, maxLength: 120 },
    { key: 'contact', label: 'メール', type: 'email', profileField: 'email', required: true, maxLength: 320 },
  ],
};
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
/**
 * 3xx の答えを Chrome に渡すと、Chrome は次の要求を横取りの外で追いかける（https://avoado.si の本番へ届いてしまう）。
 * この中では、同じ先へすぐ移る頁（200）にして返す。Cookie などの見出しはそのまま残す。
 */
function withoutRedirect({ status, headers, body }) {
  const location = headers.location;
  if (status < 300 || status >= 400 || !location) return { status, headers, body };
  const rest = Object.fromEntries(Object.entries(headers).filter(([name]) => !['location', 'content-length', 'content-type'].includes(name)));
  return { status: 200, headers: { ...rest, 'content-type': 'text/html; charset=utf-8' }, body: `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${escape(location)}">` };
}

/** 模擬の発行者（Google の代わり）。本人が許可した事にして、ID トークンを外のサイトから form_post で戻す。 */
async function issuerPage(url) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: `${ISSUER}/google`, aud: GOOGLE_CLIENT, azp: GOOGLE_CLIENT, sub: 'autofill-google-1', email: person.email, email_verified: true, name: person.name, iat: now, exp: now + 3600, nonce: url.searchParams.get('nonce') };
  const fields = { state: url.searchParams.get('state'), id_token: await sign(claims), iss: `${ISSUER}/google` };
  return `<!doctype html><html lang="ja"><meta charset="utf-8"><title>模擬の発行者</title><body><form id="back" method="post" action="${escape(url.searchParams.get('redirect_uri'))}">${Object.entries(fields).map(([name, value]) => `<input type="hidden" name="${escape(name)}" value="${escape(value)}">`).join('')}</form><script>document.getElementById('back').submit();</script></body></html>`;
}

/** Noah の /api/ は、この中の本物の部品（自動入力・登録情報）が答える。 */
async function api(request, url, log) {
  const headers = await request.allHeaders();
  const input = new Request(url, { method: request.method(), headers, ...(['GET', 'HEAD'].includes(request.method()) ? {} : { body: request.postDataBuffer() }) });
  let response;
  if (url.pathname === '/api/noah/identity-fill') response = await identity.handle(input);
  else if (url.pathname.startsWith('/api/noah/identity-fill/callback/')) { log.callbacks.push(headers.origin); response = await identity.callback(input, url.pathname.split('/').at(-1)); }
  else if (url.pathname === '/api/noah/profile') response = await profileApi.collection(input);
  // 外枠（NoahBrowserAccess）は、保存先の準備（POST）が通るまで画面を描かない。
  else if (url.pathname === '/api/noah/session') response = Response.json({ connected: true, created: false });
  else if (url.pathname === '/api/noah/registration' && request.method() === 'GET') response = Response.json({ providers: [registrationProvider] });
  else if (request.method() === 'GET') response = Response.json({
    '/api/noah/discover': { items: [], total: 0, firstJobs: [], nextCursor: null },
    '/api/noah/intake': { items: [] },
    '/api/noah/combinations': [],
    '/api/noah/usage': { meter: null },
  }[url.pathname] ?? {});
  else { log.unexpected.push(`${request.method()} ${url.pathname}`); response = Response.json({}); }
  // 自動入力の道は、Cookie が届いたか・何を返したかを控える（落ちた時に、どこで止まったかを見るため）。
  if (url.pathname.startsWith('/api/noah/identity-fill')) {
    const cookie = headers.cookie ?? '';
    const entry = {
      method: request.method(), path: url.pathname, status: response.status, origin: headers.origin ?? null,
      flowCookie: cookie.includes(`${IDENTITY_FLOW_COOKIE}=`), resultCookie: cookie.includes(`${IDENTITY_RESULT_COOKIE}=`),
      setsCookie: response.headers.getSetCookie().map((value) => value.split(';')[0].split('=')[0] + (/Max-Age=0\b/.test(value) ? '(clear)' : '')),
      location: response.headers.get('location'),
    };
    if (request.method() === 'POST' && url.pathname === '/api/noah/identity-fill') {
      entry.answer = await response.clone().json().then((body) => body.result?.status ?? body.error ?? Object.keys(body).join(','), () => 'unreadable');
    }
    log.identity.push(entry);
  }
  const out = Object.fromEntries([...response.headers].filter(([name]) => name !== 'set-cookie'));
  const cookies = response.headers.getSetCookie();
  if (cookies.length) out['set-cookie'] = cookies.join('\n');
  return { status: response.status, headers: out, body: response.status === 303 ? '' : Buffer.from(await response.arrayBuffer()) };
}

async function wire(context, log) {
  // 開発サーバーの再読み込みの接続は、つながった事にして何も流さない（本番の名前で開発サーバーへはつながないため）。
  await context.routeWebSocket(/.*/, () => undefined);
  await context.route('**/*', async (route) => {
    const request = route.request(), url = new URL(request.url());
    if (url.protocol === 'chrome-extension:') return route.continue();
    if (url.origin === ISSUER_ORIGIN && url.pathname === '/__issuer/google/authorize') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: await issuerPage(url) });
    if (url.href === OUTSIDE) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: await readFile(path.join(root, 'tests/fixtures/noah-autofill/signup-ja.html')) });
    if (url.origin !== NOAH) { log.aborted.add(url.origin); return route.abort(); }
    // Noah の画面の service worker は登録させない（登録されると、要求がここを通らなくなる）。
    if (['/noah-sw.js', '/sw.js'].includes(url.pathname)) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill(withoutRedirect(await api(request, url, log)));
    // 画面と部品は、手元の開発サーバーから取る。送り先の名前（host・origin・referer）と Cookie は渡さない。
    const headers = Object.fromEntries(Object.entries(await request.allHeaders()).filter(([name]) => !name.startsWith(':') && !['host', 'origin', 'referer', 'cookie'].includes(name)));
    const response = await route.fetch({ url: `${dev}${url.pathname}${url.search}`, headers, maxRedirects: 0 });
    if (response.status() >= 300 && response.status() < 400) {
      const location = response.headers().location ?? '';
      return route.fulfill(withoutRedirect({ status: response.status(), headers: { location: location.startsWith(dev) ? `${NOAH}${location.slice(dev.length)}` : location }, body: '' }));
    }
    return route.fulfill({ response });
  });
}

const chipState = (page) => page.evaluate(() => document.querySelector('[data-noah-autofill]')?.getAttribute('data-noah-autofill') ?? null);
async function waitOffer(page, timeout) {
  try {
    await page.waitForFunction(() => document.querySelector('[data-noah-autofill]')?.getAttribute('data-noah-autofill') === 'offer', null, { timeout });
  } catch { /* 出なかった。下で今の状態を返す。 */ }
  return chipState(page);
}

/** 1 つの拡張機能を入れた Chrome で、外の画面と Noah の登録の画面を通す。before は直す前（main）の拡張機能。 */
async function run(name, extension, before) {
  const profile = path.join(output, `chrome-profile-${name}`);
  await rm(profile, { recursive: true, force: true });
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.NOAH_CHROME_PATH || '/usr/bin/google-chrome',
    headless: true, viewport: { width: 1280, height: 900 }, locale: 'ja-JP',
    // 守りの網: 横取りの外へ出た要求は、つながらない proxy へ向けて失敗させる（本番へも外へも届かない）。
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, '--proxy-server=http://127.0.0.1:9'],
  });
  const log = { callbacks: [], unexpected: [], aborted: new Set(), identity: [], console: [] }, errors = [], result = { name, identity: log.identity, console: log.console };
  try {
    await wire(context, log);
    const worker = async () => context.serviceWorkers()[0] ?? context.waitForEvent('serviceworker');
    const id = new URL((await worker()).url()).host;
    await (await worker()).evaluate(async (local) => { await chrome.storage.local.clear(); await chrome.storage.session.clear(); await chrome.storage.local.set(local); }, { settings: { consented: true, enabled: true, learnBasic: true, inlineSuggest: true }, vault: VAULT });
    const stored = async () => (await worker()).evaluate(async () => ({ local: await chrome.storage.local.get(null), session: await chrome.storage.session.get(null) }));
    const savedVault = (await stored()).local.vault;
    /** 拡張機能の裏で動く部分から、そのタブのページの側に届くか（ページの側が動いているか）。 */
    const reaches = async (pattern) => (await worker()).evaluate(async (pattern) => {
      const [tab] = await chrome.tabs.query({ url: pattern });
      if (!tab?.id) return 'no-tab';
      try { await chrome.tabs.sendMessage(tab.id, { type: 'noah:collect' }); return 'reached'; } catch { return 'not-reached'; }
    }, pattern);

    // 1. 外の画面: 今までどおり、空の欄を押すと候補が出る。
    const outside = await context.newPage();
    outside.on('pageerror', (error) => errors.push(`outside: ${error.message}`));
    await outside.goto(OUTSIDE);
    await outside.locator('[name=sei]').click();
    result.outside = { chip: await waitOffer(outside, 5000), reaches: await reaches('https://forms.example.test/*') };
    assert.deepEqual(result.outside, { chip: 'offer', reaches: 'reached' }, `${name}: the extension must still work outside Noah`);
    await outside.screenshot({ path: path.join(output, `${name}-outside-chip-1280.png`) });
    await outside.close();

    // 2. Noah の Agent ごとの登録: 氏名を打ちかけてから「Google で続ける」を押し、戻ると氏名とメールが入る。
    for (const width of before ? [1280] : [390, 1280]) {
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(`noah ${width}: ${error.message}`));
      page.on('console', (message) => { if (message.type() === 'error') log.console.push(`${width}: ${message.text().slice(0, 300)}`); });
      await page.setViewportSize({ width, height: 900 });
      try {
      await page.goto(`${NOAH}/noah/registration?agent=fixture-agent`);
      await page.getByRole('button', { name: 'Google で続ける' }).waitFor();
      const fullName = page.locator('#noah-registration-fullName');
      await fullName.click();
      const chip = await waitOffer(page, before ? 5000 : 2000);
      const reach = await reaches(`${NOAH}/noah/registration*`);
      await page.screenshot({ path: path.join(output, `${name}-noah-registration-focused-${width}.png`) });
      await fullName.pressSequentially('途中');
      await page.getByRole('button', { name: 'Google で続ける' }).click();
      await page.waitForURL(/\/noah\/registration\?agent=fixture-agent&noah-identity=1$/, { waitUntil: 'commit' });
      // 戻った後は、欄に入るか、「受け取れませんでした」が出るかのどちらか。先に出た方を見る。
      await page.waitForFunction(() => document.querySelector('#noah-registration-contact')?.value === 'google.person@example.test' || document.body?.innerText.includes('受け取れませんでした'));
      assert.equal(await page.locator('#noah-registration-contact').inputValue(), person.email, `${name} ${width}: the page says it could not receive the values: ${JSON.stringify(log.identity)}`);
      const filled = [await fullName.inputValue(), await page.locator('#noah-registration-contact').inputValue()];
      await page.waitForTimeout(800);
      const state = await stored();
      const fromNoah = [...(state.local.pending ?? []), ...(state.session.pending ?? [])].filter((item) => item.host === NOAH_HOST).map(({ key, value, host }) => ({ key, value, host }));
      const entry = { chip, reach, filled, pendingFromNoah: fromNoah, vaultUnchanged: JSON.stringify(state.local.vault) === JSON.stringify(savedVault) };
      result[`noah${width}`] = entry;
      await page.locator('#noah-registration-fullName').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(output, `${name}-noah-registration-filled-${width}.png`) });
      // 両方とも動く: 拡張機能が入っていても、「Google で続ける」で氏名とメールが入る。
      assert.deepEqual(filled, [person.name, person.email], `${name} ${width}: identity fill`);
      if (before) {
        // 直す前: Noah の画面でも拡張機能のページの側が動き、同じ欄に候補を出し、打ちかけの値を覚える候補にしていた（ぶつかる）。
        assert.equal(reach, 'reached', `${name}: before the fix the extension ran on Noah pages`);
        assert.equal(chip, 'offer', `${name}: before the fix the extension offered on Noah's own fields`);
        assert.ok(fromNoah.some((item) => String(item.value).includes('途中')), `${name}: before the fix the half-typed value from Noah was learned: ${JSON.stringify(fromNoah)}`);
      } else {
        assert.equal(reach, 'not-reached', `${name} ${width}: the extension must not run on Noah pages`);
        assert.equal(chip, null, `${name} ${width}: no suggestion on Noah's own fields`);
        assert.deepEqual(fromNoah, [], `${name} ${width}: nothing learned from Noah pages`);
        assert.equal(entry.vaultUnchanged, true, `${name} ${width}: the extension's saved information is unchanged`);
        if (width === 1280) {
          // ポップアップの「このページに入れる」も、Noah の画面では使わない事を伝える。
          const tabId = await (await worker()).evaluate(async (pattern) => (await chrome.tabs.query({ url: pattern }))[0]?.id, `${NOAH}/noah/registration*`);
          const popup = await context.newPage();
          popup.on('pageerror', (error) => errors.push(`popup: ${error.message}`));
          await popup.setViewportSize({ width: 360, height: 640 });
          await popup.goto(`chrome-extension://${id}/popup.html?tabId=${tabId}`);
          await popup.locator('#fill').click();
          await popup.locator('#result').waitFor();
          entry.popup = await popup.locator('#result').innerText();
          assert.equal(entry.popup, 'Noah の画面では使いません（Noah の外のページで使えます）。');
          await popup.screenshot({ path: path.join(output, `${name}-popup-on-noah.png`) });
          await popup.close();
        }
      }
      } catch (error) {
        // 落ちた時は、その時の画面の写真・文字・自動入力の道の控えを残す（原因を後から見られるように）。
        await page.screenshot({ path: path.join(output, `${name}-failure-${width}.png`), fullPage: true }).catch(() => undefined);
        const text = await page.evaluate(() => document.body?.innerText ?? '').catch(() => '');
        await writeFile(path.join(output, `${name}-failure-${width}.txt`), `${page.url()}\n${JSON.stringify({ identity: log.identity, console: log.console, unexpected: log.unexpected, aborted: [...log.aborted] }, null, 2)}\n${text}\n`);
        throw error;
      }
      await page.close();
    }
    assert.deepEqual(log.unexpected.filter((entry) => entry.includes('/api/noah/registration')), [], `${name}: filling never sends the registration`);
    assert.deepEqual(errors, [], `${name}: page errors`);
    result.callbacks = log.callbacks;
    result.abortedOrigins = [...log.aborted];
    return result;
  } finally {
    await context.close();
  }
}

// 直した後の拡張機能を先に通す。直す前の物は比べるためだけに通し、どちらかが落ちても、もう一方は最後まで通す。
const report = [], failures = [];
try {
  const after = path.join(output, 'extension-after');
  execFileSync(process.execPath, [path.join(root, 'toolkits/noah-autofill-extension/build.mjs'), after], { stdio: 'pipe' });
  const runs = [['after', after, false]];
  if (process.env.NOAH_AUTOFILL_EXTENSION_BEFORE) runs.push(['before', path.resolve(process.env.NOAH_AUTOFILL_EXTENSION_BEFORE), true]);
  for (const [name, extension, before] of runs) {
    try {
      report.push(await run(name, extension, before));
    } catch (error) {
      failures.push(`${name}: ${error.message}`);
      report.push({ name, error: String(error.stack ?? error) });
    }
  }
} finally {
  await writeFile(path.join(output, 'identity-autofill-report.json'), `${JSON.stringify(report, null, 2)}\n`);
}
console.log(JSON.stringify(report));
if (failures.length) throw Error(failures.join('\n'));
