/**
 * 登録の 1 ボタン自動入力（指示書 160 の 4.14）を、本物の Chrome で通す。外へは通信しない。
 * - 画面は手元の開発サーバー（NOAH_TEST_URL）が描く。/api/ は全部、この中の本物の部品（登録情報・自動入力）へつなぐ。
 * - 模擬の発行者の頁（http://127.0.0.1:<同じポート>/__issuer。画面の localhost とは別のサイト）は、この中で作った RSA の鍵で
 *   ID トークンに署名し、Apple・Google と同じく外のサイトから form_post で戻す。Chrome が流れの Cookie（SameSite=None）を
 *   外からの POST に付け、戻りの 303 の Cookie を受け取り、画面が結果を 1 回だけ読むところまで確かめる。
 * 使い方: NOAH_TEST_URL=http://localhost:5199 NOAH_TEST_OUTPUT=<Git の外> NOAH_CHROME_PATH=<Chrome>
 *        NOAH_PLAYWRIGHT_PACKAGE=<playwright-core> node --experimental-strip-types scripts/test-noah-identity-fill-browser.mjs
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { APPLE_IDENTITY, GOOGLE_IDENTITY, IDENTITY_FLOW_COOKIE, IDENTITY_RESULT_COOKIE, createNoahIdentityFill } from '../lib/noah-identity-fill.ts';
import { createNoahProfileApi } from '../lib/noah-profile-api.ts';
import { createNoahProfileStore } from '../lib/noah-profile-store.ts';
import { NOAH_PROFILE_DATA_HREF } from '../lib/noah-management-routes.ts';

const { chromium } = createRequire(import.meta.url)(process.env.NOAH_PLAYWRIGHT_PACKAGE || '../toolkits/noah-coconala/node_modules/playwright-core');
const base = new URL(process.env.NOAH_TEST_URL || 'http://localhost:5199').origin;
assert.equal(new URL(base).hostname, 'localhost', 'local test server on localhost required (127.0.0.1 is the mock issuer site)');
const output = process.env.NOAH_TEST_OUTPUT;
if (output) await mkdir(output, { recursive: true });

// 模擬の発行者は、画面（localhost）と別のサイトとして扱われる 127.0.0.1 に置く（http から http へ送るので、安全でないフォームの警告が出ない）。
const ISSUER = `http://127.0.0.1:${new URL(base).port || '80'}/__issuer`;
const ISSUER_ORIGIN = new URL(ISSUER).origin;
assert.notEqual(ISSUER_ORIGIN, base, 'the mock issuer must be another site');
const OWNER = 'synthetic-identity-owner';
const GOOGLE_CLIENT = '1234567890-browserfixture.apps.googleusercontent.com';
const APPLE_CLIENT = 'test.noah.identity.browser';
const b64 = (value) => Buffer.from(value).toString('base64url');
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const { kty, n, e } = await crypto.subtle.exportKey('jwk', pair.publicKey);
const jwk = { kty, n, e, kid: 'browser-fixture-1', use: 'sig', alg: 'RS256' };
async function sign(claims) {
  const head = b64(JSON.stringify({ alg: 'RS256', kid: jwk.kid, typ: 'JWT' })), body = b64(JSON.stringify(claims));
  return `${head}.${body}.${b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${head}.${body}`))))}`;
}
const providers = [
  { ...APPLE_IDENTITY, id: 'apple', clientId: APPLE_CLIENT, authorizationUrl: `${ISSUER}/apple/authorize`, issuers: [`${ISSUER}/apple`], jwksUrl: `${ISSUER}/apple/keys` },
  { ...GOOGLE_IDENTITY, id: 'google', clientId: GOOGLE_CLIENT, authorizationUrl: `${ISSUER}/google/authorize`, issuers: [`${ISSUER}/google`], jwksUrl: `${ISSUER}/google/keys` },
];
const keys = { active: 'browser', keys: { browser: randomBytes(32).toString('hex') } };
const authenticate = async () => OWNER;
const fetcher = async (url) => { assert.ok(String(url).startsWith(`${ISSUER}/`), 'only the mock issuer keys'); return Response.json({ keys: [jwk] }); };
const identityWithKeys = createNoahIdentityFill({ providers, keys, authenticate, fetcher });
const identityWithoutKeys = createNoahIdentityFill({ providers: [], keys, authenticate, fetcher });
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

/** 模擬の発行者の頁。本人が許可した事にして、ID トークンを form_post で戻す。 */
async function issuerPage(url, people) {
  const provider = url.pathname.split('/').at(-2), now = Math.floor(Date.now() / 1000);
  const person = people[provider];
  const claims = provider === 'google'
    ? { iss: `${ISSUER}/google`, aud: GOOGLE_CLIENT, azp: GOOGLE_CLIENT, sub: 'browser-google-1', email: person.email, email_verified: true, name: person.name, iat: now, exp: now + 3600, nonce: url.searchParams.get('nonce') }
    : { iss: `${ISSUER}/apple`, aud: APPLE_CLIENT, sub: 'browser-apple-1', email: person.email, email_verified: 'true', is_private_email: 'true', iat: now, exp: now + 600, nonce: url.searchParams.get('nonce') };
  const fields = { state: url.searchParams.get('state'), id_token: await sign(claims), ...(provider === 'apple' ? { code: 'synthetic-code-never-exchanged', user: JSON.stringify({ name: person.user }) } : { iss: `${ISSUER}/google` }) };
  return `<!doctype html><html lang="ja"><meta charset="utf-8"><title>模擬の発行者</title><body><p>模擬の発行者（${escape(provider)}）</p><form id="back" method="post" action="${escape(url.searchParams.get('redirect_uri'))}">${Object.entries(fields).map(([name, value]) => `<input type="hidden" name="${escape(name)}" value="${escape(value)}">`).join('')}</form><script>document.getElementById('back').submit();</script></body></html>`;
}

async function wire(context, { identity, people = {}, log }) {
  await context.route('**/*', async (route) => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin === ISSUER_ORIGIN && url.pathname.startsWith('/__issuer/') && url.pathname.endsWith('/authorize')) {
      // Playwright の URL の絞り込みは、道が / でない Cookie を返さないので、この context の全部から探す。
      log.issuer.push({ provider: url.pathname.split('/').at(-2), cookies: (await context.cookies()).filter((cookie) => cookie.domain === new URL(base).hostname).map((cookie) => ({ name: cookie.name, path: cookie.path, sameSite: cookie.sameSite, secure: cookie.secure, httpOnly: cookie.httpOnly })) });
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: await issuerPage(url, people) });
    }
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const headers = await request.allHeaders();
    const input = new Request(url, { method: request.method(), headers, ...(['GET', 'HEAD'].includes(request.method()) ? {} : { body: request.postDataBuffer() }) });
    let response;
    if (url.pathname === '/api/noah/identity-fill') response = await identity.handle(input);
    else if (url.pathname.startsWith('/api/noah/identity-fill/callback/')) {
      log.callbacks.push({ origin: headers.origin, site: headers['sec-fetch-site'], flowCookieSent: (headers.cookie ?? '').includes(`${IDENTITY_FLOW_COOKIE}=`) });
      response = await identity.callback(input, url.pathname.split('/').at(-1));
    } else if (url.pathname === '/api/noah/profile') response = await profileApi.collection(input);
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
    const out = Object.fromEntries([...response.headers].filter(([name]) => name !== 'set-cookie'));
    const cookies = response.headers.getSetCookie();
    if (cookies.length) out['set-cookie'] = cookies.join('\n');
    return route.fulfill({ status: response.status, headers: out, body: response.status === 303 ? '' : Buffer.from(await response.arrayBuffer()) });
  });
}

const browser = await chromium.launch({ executablePath: process.env.NOAH_CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const report = [];
async function measure(page, name, width) {
  const result = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('button')].filter((button) => button.querySelector('img[src^="/brand/sign-in/"]'));
    return {
      overflow: document.documentElement.scrollWidth > innerWidth,
      buttons: buttons.map((button) => {
        const box = button.getBoundingClientRect(), span = button.querySelector('span'), style = getComputedStyle(button);
        const visible = [...button.querySelectorAll('img')].filter((img) => getComputedStyle(img).display !== 'none');
        return { text: button.textContent, width: Math.round(box.width), height: Math.round(box.height), top: Math.round(box.top), background: style.backgroundColor, color: style.color, clipped: span ? span.scrollWidth > span.clientWidth + 1 : true, logos: visible.map((img) => ({ src: img.getAttribute('src'), loaded: img.complete && img.naturalWidth > 0, height: Math.round(img.getBoundingClientRect().height) })) };
      }),
    };
  });
  assert.equal(result.overflow, false, `${name}: 横にはみ出す`);
  for (const button of result.buttons) {
    assert.ok(button.height >= 44, `${name}: ${button.text} が 44px より低い`);
    assert.equal(button.clipped, false, `${name}: ${button.text} の文字が切れる`);
    assert.ok(button.logos.length === 1 && button.logos[0].loaded, `${name}: ${button.text} のロゴ`);
  }
  if (result.buttons.length === 2) assert.ok(Math.abs(result.buttons[0].width - result.buttons[1].width) <= 1, `${name}: 2 つの幅が違う`);
  // 頁全体の写真は、固定の部品（隠れている「メインコンテンツへ」など）を今の位置に描くので、上まで戻してから撮る。
  if (output) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${output}/${name}-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  report.push({ name, width, ...result });
  return result;
}
/** 登録情報の画面（2026-12-05 にプロフィールから「端末・接続」の保存済み情報へ移った。task 140）を開き、その区画を見せる。 */
const PROFILE_PAGE = NOAH_PROFILE_DATA_HREF;
const PROFILE_RETURN = /\/noah\/manage\/connections\?view=profile-data&noah-identity=1$/;
async function openRegistration(page) {
  await page.locator('#profile-registration').waitFor();
  await page.locator('#profile-registration').evaluate((section) => section.scrollIntoView({ block: 'start' }));
}
const people = {
  google: { name: 'Synthetic Google Person', email: 'google.person@example.test' },
  apple: { email: 'x7browser@privaterelay.appleid.com', user: { firstName: '花子', lastName: '模擬' } },
};
try {
  for (const width of [390, 1280]) {
    // 暗い地（既定）: 登録情報 → 「Google で続ける」 → 模擬の発行者 → 戻って入る → 保存。
    {
      const log = { issuer: [], callbacks: [], unexpected: [] }, errors = [];
      objects.clear();
      const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ja-JP', serviceWorkers: 'block' });
      await wire(context, { identity: identityWithKeys, people, log });
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`${base}${PROFILE_PAGE}`);
      await openRegistration(page);
      await page.getByRole('button', { name: 'Google で続ける' }).waitFor();
      const shown = await measure(page, 'profile-buttons-dark', width);
      assert.deepEqual(shown.buttons.map((button) => button.text), ['Appleで続ける', 'Google で続ける']);
      assert.deepEqual(shown.buttons.map((button) => button.background), ['rgb(255, 255, 255)', 'rgb(19, 19, 20)'], '暗い地: Apple は白、Google は暗い色');
      await page.getByRole('button', { name: 'Google で続ける' }).click();
      // 戻り先は、登録情報の画面（端末・接続の保存済み情報）。印のクエリが付く。
      await page.waitForURL(PROFILE_RETURN, { waitUntil: 'commit' });
      await page.locator('#noah-profile-name').waitFor({ state: 'visible' });
      await page.waitForFunction(() => document.querySelector('#noah-profile-name')?.value === 'Synthetic Google Person');
      assert.equal(await page.locator('#noah-profile-email').inputValue(), 'google.person@example.test');
      assert.doesNotMatch(page.url(), /noah-identity/, '印は読んだら外す');
      const flow = log.issuer[0].cookies.find((cookie) => cookie.name === IDENTITY_FLOW_COOKIE);
      assert.deepEqual(flow, { name: IDENTITY_FLOW_COOKIE, path: '/api/noah/identity-fill/callback', sameSite: 'None', secure: true, httpOnly: true }, 'Chrome が流れの Cookie を受け取った');
      // Playwright は、横取りした要求に sec-fetch-site を見せない事がある。Origin が別のサイトで、Cookie が付いた事を確かめる。
      assert.deepEqual(log.callbacks.map(({ origin, flowCookieSent }) => ({ origin, flowCookieSent })), [{ origin: ISSUER_ORIGIN, flowCookieSent: true }], '別のサイトからの form_post に流れの Cookie が付いた');
      report.push({ name: 'callback-request-google', width, callbacks: log.callbacks });
      assert.deepEqual((await context.cookies()).filter((cookie) => [IDENTITY_FLOW_COOKIE, IDENTITY_RESULT_COOKIE].includes(cookie.name)), [], '流れと結果の Cookie は残らない');
      await page.locator('#noah-profile-name').scrollIntoViewIfNeeded();
      await measure(page, 'profile-google-filled-dark', width);
      assert.equal((await store.load(OWNER)).profile.revision, 0, '確かめる前に保存しない');
      await page.getByRole('button', { name: '同意して保存' }).click();
      await page.getByText('保存済み', { exact: true }).waitFor();
      const saved = (await store.load(OWNER)).profile.fields;
      assert.deepEqual([saved.name, saved.email], ['Synthetic Google Person', 'google.person@example.test']);
      assert.deepEqual(errors, []);
      assert.ok(log.unexpected.every((entry) => !entry.includes('/api/noah/registration')), '入れただけで登録の依頼を送らない');
      report.push({ name: 'other-posts', width, posts: log.unexpected });
      await context.close();
    }
    // 明るい地: 「Appleで続ける」 → 中継の住所はそのまま入り、説明が出る。
    {
      const log = { issuer: [], callbacks: [], unexpected: [] }, errors = [];
      const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ja-JP', serviceWorkers: 'block' });
      await context.addInitScript(() => { try { localStorage.setItem('noah-detail-theme', 'light'); } catch { /* 試験の外 */ } });
      await wire(context, { identity: identityWithKeys, people, log });
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`${base}${PROFILE_PAGE}`);
      await openRegistration(page);
      await page.getByRole('button', { name: 'Appleで続ける' }).waitFor();
      const shown = await measure(page, 'profile-buttons-light', width);
      assert.deepEqual(shown.buttons.map((button) => button.background), ['rgb(0, 0, 0)', 'rgb(255, 255, 255)'], '明るい地: Apple は黒、Google は白');
      await page.getByRole('button', { name: 'Appleで続ける' }).click();
      await page.waitForURL(PROFILE_RETURN, { waitUntil: 'commit' });
      await page.waitForFunction(() => document.querySelector('#noah-profile-email')?.value === 'x7browser@privaterelay.appleid.com');
      assert.equal(await page.locator('#noah-profile-name').inputValue(), '模擬 花子');
      await page.getByText('「メールを非公開」の中継の住所です').waitFor();
      await page.getByText('Appleから氏名とメールを入れました。').scrollIntoViewIfNeeded();
      await measure(page, 'profile-apple-relay-light', width);
      assert.deepEqual(log.callbacks.map(({ origin, flowCookieSent }) => ({ origin, flowCookieSent })), [{ origin: ISSUER_ORIGIN, flowCookieSent: true }]);
      report.push({ name: 'callback-request-apple', width, callbacks: log.callbacks });
      assert.deepEqual(errors, []);
      assert.ok(log.unexpected.every((entry) => !entry.includes('/api/noah/registration')), '入れただけで登録の依頼を送らない');
      report.push({ name: 'other-posts', width, posts: log.unexpected });
      await context.close();
    }
    // Agent ごとの登録: 氏名とメールの欄がある登録先だけにボタンが出て、戻ると欄に入る。
    // 前の段で保存した氏名とメールがあると「保存した情報」が使われてボタンは出ない（正しい動き）ので、保存先を空にして始める。
    {
      objects.clear();
      const log = { issuer: [], callbacks: [], unexpected: [] }, errors = [];
      const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ja-JP', serviceWorkers: 'block' });
      await wire(context, { identity: identityWithKeys, people, log });
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`${base}/noah/registration?agent=fixture-agent`);
      await page.getByRole('button', { name: 'Google で続ける' }).waitFor();
      await page.getByRole('button', { name: 'Appleで続ける' }).scrollIntoViewIfNeeded();
      await measure(page, 'registration-buttons-dark', width);
      await page.getByRole('button', { name: 'Google で続ける' }).click();
      await page.waitForURL(/\/noah\/registration\?agent=fixture-agent&noah-identity=1$/, { waitUntil: 'commit' });
      await page.waitForFunction(() => document.querySelector('#noah-registration-contact')?.value === 'google.person@example.test');
      assert.equal(await page.locator('#noah-registration-fullName').inputValue(), 'Synthetic Google Person');
      await page.locator('#noah-registration-fullName').scrollIntoViewIfNeeded();
      await measure(page, 'registration-google-filled-dark', width);
      assert.deepEqual(errors, []);
      assert.ok(log.unexpected.every((entry) => !entry.includes('/api/noah/registration')), '入れただけで登録の依頼を送らない');
      report.push({ name: 'other-posts', width, posts: log.unexpected });
      await context.close();
    }
    // 鍵が無い時: ボタンは出ず、手入力の欄はそのまま使える。
    {
      const log = { issuer: [], callbacks: [], unexpected: [] }, errors = [];
      const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ja-JP', serviceWorkers: 'block' });
      await wire(context, { identity: identityWithoutKeys, log });
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`${base}${PROFILE_PAGE}`);
      await openRegistration(page);
      await page.locator('#noah-profile-name').waitFor({ state: 'attached' });
      await page.waitForTimeout(500);
      const shown = await measure(page, 'profile-no-keys-dark', width);
      assert.equal(shown.buttons.length, 0, '鍵が無い時はボタンを出さない');
      assert.equal(await page.getByText('AppleかGoogle').count(), 0);
      assert.deepEqual(errors, []);
      await context.close();
    }
  }
  // 6 言語: 390px で、ボタンの文字が切れず、横にはみ出さない（アラビア語は右から左）。
  for (const language of ['ja', 'en', 'zh-CN', 'ko', 'es', 'ar']) {
    const log = { issuer: [], callbacks: [], unexpected: [] };
    const context = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: language, serviceWorkers: 'block' });
    await context.addInitScript((value) => { try { localStorage.setItem('noah-language-v1', value); } catch { /* 試験の外 */ } }, language);
    await wire(context, { identity: identityWithKeys, people, log });
    const page = await context.newPage();
    await page.goto(`${base}${PROFILE_PAGE}`);
    await openRegistration(page);
    await page.locator('section button img[src="/brand/sign-in/google-g.svg"]').waitFor();
    const shown = await measure(page, `profile-buttons-${language}`, 390);
    assert.equal(shown.buttons.length, 2, language);
    await context.close();
  }
} catch (error) {
  // 失敗した時は、その時の頁の写真と文字を残す（原因を後から見られるように）。
  const pages = browser.contexts().flatMap((context) => context.pages());
  if (output && pages.length) {
    try {
      await pages.at(-1).screenshot({ path: `${output}/failure.png`, fullPage: true });
      await writeFile(`${output}/failure.txt`, `${pages.at(-1).url()}\n${await pages.at(-1).evaluate(() => document.body?.innerText ?? '')}\n`);
    } catch { /* 頁が閉じていれば残せない */ }
  }
  throw error;
} finally {
  await browser.close();
  if (output) await writeFile(`${output}/report.json`, `${JSON.stringify(report, null, 2)}\n`);
}
console.log(JSON.stringify(report.map(({ name, width, overflow, buttons, posts, callbacks }) => ({ name, width, overflow, ...(posts ? { posts } : {}), ...(callbacks ? { callbacks } : {}), buttons: buttons?.map(({ text, width: w, height, background }) => ({ text, w, height, background })) }))));
