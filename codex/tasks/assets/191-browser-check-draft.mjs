// 下書き（2026-12-06、Fable の検証で使った物）。task 191 で、リポジトリの道具に仕上げる。
// このままでは動かない所が 3 つある: (1) require と規約の正本の場所が、検証した機械の
// 絶対パス（/home/claude/rock）になっている。(2) board.json（本物の形の状態の応答）を、
// 別の小さい試験で作っていた（tests/fixtures/noah/compute-pool.mjs の poolApp(t).board('host') を
// JSON にした物）。(3) 引数は「origin 写真の置き場」の 2 つ。
// 使い方（検証した時）: node browser-check.mjs http://127.0.0.1:8791 <写真の置き場>
// Browser checks for task 186 / 187 against a local Worker. The pool API is mocked in the
// browser (identity needs an eSIM entitlement); the pages, programs and bundles are real.
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
const require = createRequire('/home/claude/rock/package.json');
const { chromium } = require('playwright');
const origin = process.argv[2];
const out = process.argv[3];
mkdirSync(out, { recursive: true });
const board0 = JSON.parse(readFileSync(new URL('./board.json', import.meta.url), 'utf8'));
const terms = readFileSync('/home/claude/rock/docs/noah/terms-compute-sharing.md', 'utf8');
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); };

function mockPool(page, options = {}) {
  const state = { board: structuredClone(board0), posts: [], failGets: 0, closed: false, gets: 0, ...options };
  page.route('**/api/noah/shared-compute/pool**', async (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      state.gets++;
      if (state.failGets > 0) { state.failGets--; return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"x"}' }); }
      if (state.closed) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"open":false}' });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(state.board) });
    }
    const body = JSON.parse(request.postData() ?? '{}');
    state.posts.push({ ...body, deviceToken: body.deviceToken ? '(token)' : undefined, hasCookieHeader: 'cookie' in request.headers() });
    if (body.action === 'enroll') {
      state.board.devices.push({ id: body.deviceId, kind: body.kind, enrolledAt: Date.now(), active: true, proven: false, trusted: false, validTotal: 0, invalidTotal: 0, quarantinedUntil: null, lastClaimAt: null });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ deviceToken: 'tok_browser_check_secret' }) });
    }
    if (body.action === 'claim') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ leases: [], retryAfterMs: 1000, now: Date.now() }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  return state;
}

async function settle(page) { await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => undefined); await page.waitForTimeout(800); }
async function open(page, url) { await page.goto(url, { waitUntil: 'load' }); await settle(page); }

const browser = await chromium.launch();
try {
  // ---- terms pages (390 and 1280)
  for (const width of [390, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ja-JP' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await open(page, origin + '/noah/terms');
    check(`terms index ${width}: lists the compute-sharing terms`, await page.locator('a[href="/noah/terms/compute-sharing"]').count() >= 1);
    await page.locator('a[href="/noah/terms/compute-sharing"]').first().click();
    await page.waitForURL('**/noah/terms/compute-sharing');
    await settle(page);
    const text = (await page.locator('main').innerText()).replace(/\s+/g, '');
    const shown = terms.slice(terms.indexOf('\n---\n\n') + 6);
    const expected = shown.split('\n').filter((line) => line.trim())
      .map((line) => line.replace(/^#{2,3} /, '').replace(/^\d+\. /, '').replace(/\*\*/g, '').replace(/\s+/g, ''));
    const missing = expected.filter((line) => !text.includes(line));
    check(`terms page ${width}: every line of the canonical text is shown`, missing.length === 0, missing.slice(0, 3).join(' / '));
    check(`terms page ${width}: says consent is given by the join button`, text.includes('「同意して参加する」を押すと、この規約に同意した事になります。'));
    check(`terms page ${width}: no page error`, errors.length === 0, errors.join(' | '));
    await page.screenshot({ path: `${out}/terms-${width}.png`, fullPage: true });

    await open(page, origin + '/noah/help');
    const faq = page.locator('#compute-sharing');
    check(`help ${width}: compute-sharing FAQ has 6 questions`, (await faq.locator('dt').count()) === 6, String(await faq.locator('dt').count()));
    check(`help ${width}: FAQ links to the terms`, (await faq.locator('a[href="/noah/terms/compute-sharing"]').count()) === 1);
    const faqText = await faq.innerText();
    check(`help ${width}: FAQ shows no money amount`, !/[¥￥]|円|\$\d/.test(faqText), faqText.match(/[¥￥]|円|\$\d/)?.[0] ?? '');
    await faq.screenshot({ path: `${out}/faq-${width}.png` });
    await context.close();
  }

  // ---- embed page: bridge, phases, start/stop, no token in messages
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.addInitScript(() => {
      window.__android = [];
      window.__ios = [];
      window.__events = [];
      window.NoahPoolAndroid = { postMessage: (value) => window.__android.push(value) };
      window.webkit = { messageHandlers: { noahPool: { postMessage: (value) => window.__ios.push(value) } } };
      window.addEventListener('noah-pool-embed', (event) => window.__events.push(event.detail));
    });
    // 1) no entitlement: the real API answers 401.
    await open(page, origin + '/noah/shared-compute/embed');
    await page.waitForFunction(() => window.noahPoolEmbed?.state().phase === 'signedOut', null, { timeout: 15000 }).catch(() => {});
    check('embed: without an entitlement the phase is signedOut', (await page.evaluate(() => window.noahPoolEmbed?.state().phase)) === 'signedOut');
    check('embed: start() without an entitlement does not enroll', await page.evaluate(async () => { await window.noahPoolEmbed.start({ workers: 1, kind: 'browser' }); return window.noahPoolEmbed.state().phase; }) === 'signedOut');
    check('embed: page shows only a status line (no button)', (await page.locator('button').count()) === 0 && (await page.locator('output').count()) === 1);

    // 2) outdated app version
    await open(page, origin + '/noah/shared-compute/embed?app=android&v=0.0.9');
    await page.waitForFunction(() => window.noahPoolEmbed?.state().phase === 'updateRequired', null, { timeout: 15000 }).catch(() => {});
    check('embed: an outdated app version gets updateRequired', (await page.evaluate(() => window.noahPoolEmbed?.state().phase)) === 'updateRequired');

    // 3) open board (mocked API): idle -> start -> sharing -> stop -> idle
    const mock = mockPool(page);
    await open(page, origin + '/noah/shared-compute/embed?app=ios&v=0.1.0');
    await page.waitForFunction(() => window.noahPoolEmbed?.state().phase === 'idle', null, { timeout: 15000 }).catch(() => {});
    check('embed: with an open board the phase is idle', (await page.evaluate(() => window.noahPoolEmbed?.state().phase)) === 'idle');
    const started = await page.evaluate(async () => { await window.noahPoolEmbed.start({ workers: 9, kind: 'browser' }); return window.noahPoolEmbed.state(); });
    check('embed: start() reaches sharing with the real, hash-checked programs', started.phase === 'sharing', JSON.stringify(started));
    check('embed: workers are bounded to 4', started.workers === 4, String(started.workers));
    const enrolls = mock.posts.filter((post) => post.action === 'enroll');
    check('embed: enroll sends the current terms version and acceptThirdParty', enrolls.length === 1 && enrolls[0].consentVersion === 'pool-participant-v2' && enrolls[0].acceptThirdParty === true && enrolls[0].kind === 'browser', JSON.stringify(enrolls));
    await page.waitForFunction(() => window.__events.some((state) => state.phase === 'sharing'), null, { timeout: 10000 }).catch(() => {});
    await page.evaluate(async () => { await Promise.all([window.noahPoolEmbed.start({ workers: 1 }), window.noahPoolEmbed.start({ workers: 1 })]); });
    check('embed: a second start() does not enroll again', mock.posts.filter((post) => post.action === 'enroll').length === 1);
    const hidden = await page.evaluate(async () => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((resolve) => setTimeout(resolve, 2500));
      return window.noahPoolEmbed.state().phase;
    });
    check('embed: a hidden page keeps sharing', hidden === 'sharing', hidden);
    const claimsBefore = mock.posts.filter((post) => post.action === 'claim').length;
    const stopped = await page.evaluate(async () => { await window.noahPoolEmbed.stop(); return window.noahPoolEmbed.state(); });
    check('embed: stop() returns to idle', stopped.phase === 'idle' && stopped.workers === 0, JSON.stringify(stopped));
    await page.waitForTimeout(2500);
    check('embed: no claim is sent after stop()', mock.posts.filter((post) => post.action === 'claim').length === claimsBefore);
    check('embed: device calls carry no cookie', mock.posts.filter((post) => post.action === 'claim').every((post) => post.hasCookieHeader === false));
    const transports = await page.evaluate(() => ({ android: window.__android, ios: window.__ios, events: window.__events.length }));
    check('embed: state reaches Android, iOS and the DOM event', transports.android.length > 0 && transports.ios.length > 0 && transports.events > 0, JSON.stringify({ android: transports.android.length, ios: transports.ios.length, events: transports.events }));
    const all = [...transports.android, ...transports.ios].join('\n');
    check('embed: no token or device id in bridge messages', !all.includes('tok_browser_check_secret') && !/deviceToken|deviceId|"token"/.test(all));
    const shape = JSON.parse(transports.android.at(-1));
    check('embed: state has the agreed fields', ['v', 'phase', 'workers', 'passedTotal', 'passedToday', 'earnedThisMonth', 'balance', 'restUntil', 'message'].every((key) => key in shape) && shape.v === 1, JSON.stringify(shape));
    const saved = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('noah.pool')));
    check('embed: the device is remembered in page storage', saved.includes('noah.pool.browser-device.v1'), saved.join(','));

    // 4) restart reuses the device
    await page.reload({ waitUntil: 'load' }); await settle(page);
    await page.waitForFunction(() => window.noahPoolEmbed?.state().phase === 'idle', null, { timeout: 15000 }).catch(() => {});
    await page.evaluate(async () => { await window.noahPoolEmbed.start({ workers: 1, kind: 'browser' }); });
    check('embed: after a reload the same device is used', mock.posts.filter((post) => post.action === 'enroll').length === 1);

    // 5) one failed read keeps sharing; a closed pool stops it; reopening brings idle back by itself
    mock.failGets = 1;
    await page.evaluate(() => window.noahPoolEmbed.refresh());
    check('embed: one failed status read keeps the session', (await page.evaluate(() => window.noahPoolEmbed.state().phase)) === 'sharing');
    mock.closed = true;
    await page.evaluate(() => window.noahPoolEmbed.refresh());
    await page.waitForFunction(() => window.noahPoolEmbed.state().phase === 'closed', null, { timeout: 10000 }).catch(() => {});
    check('embed: a closed pool stops sharing', (await page.evaluate(() => window.noahPoolEmbed.state().phase)) === 'closed');
    mock.closed = false;
    const t0 = Date.now();
    await page.waitForFunction(() => window.noahPoolEmbed.state().phase === 'idle', null, { timeout: 80000 }).catch(() => {});
    const waited = Math.round((Date.now() - t0) / 1000);
    check('embed: when the pool opens again the phase returns to idle by itself', (await page.evaluate(() => window.noahPoolEmbed.state().phase)) === 'idle', `waited ${waited}s`);
    check('embed: no page error', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- join screen: no consent checkbox, the terms sentence and "同意して参加する"
  for (const width of [390, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ja-JP' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    const mock = mockPool(page);
    await open(page, origin + '/noah/shared-compute');
    await page.waitForTimeout(1500);
    const body = await page.locator('body').innerText();
    check(`join ${width}: the terms sentence is shown`, body.includes('計算共有の規約') && body.includes('に沿って、この端末の計算を貸します。いつでも止められます。'), '');
    check(`join ${width}: the old consent checkbox text is gone`, !body.includes('他の人の仕事を、この端末の電力と通信で計算することに同意します'));
    const joinButtons = page.getByRole('button', { name: '同意して参加する' });
    check(`join ${width}: the join button says 同意して参加する`, (await joinButtons.count()) >= 1, String(await joinButtons.count()));
    check(`join ${width}: the terms link opens the terms page`, (await page.locator('a[href="/noah/terms/compute-sharing"]').count()) >= 1);
    check(`join ${width}: the requester's consent checkbox is still there`, /同意/.test(await page.locator('input[type="checkbox"]').evaluateAll((nodes) => nodes.map((node) => node.closest('label')?.innerText ?? '').join('\n'))), '');
    await page.screenshot({ path: `${out}/join-${width}.png`, fullPage: true });
    check(`join ${width}: no page error`, errors.length === 0, errors.join(' | '));
    results.push({ name: `join ${width}: checkbox labels`, ok: true, detail: (await page.locator('input[type="checkbox"]').evaluateAll((nodes) => nodes.map((node) => (node.closest('label')?.innerText ?? '').slice(0, 40)))).join(' | ') });
    void mock;
    await context.close();
  }
} finally {
  await browser.close();
}
const failed = results.filter((result) => !result.ok);
for (const result of results) console.log((result.ok ? 'PASS ' : 'FAIL ') + result.name + (result.detail ? '  — ' + result.detail.slice(0, 260) : ''));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
