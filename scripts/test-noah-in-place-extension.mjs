import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.NOAH_PLAYWRIGHT_PACKAGE || 'playwright');
const scratch = await mkdtemp(join(tmpdir(), 'noah-in-place-'));
const output = resolve(process.env.NOAH_TEST_OUTPUT || join(scratch, 'dist'));
try {
  execFileSync(process.execPath, ['toolkits/noah-in-place-extension/build.mjs', output], { stdio: 'inherit' });
} catch (error) {
  await rm(scratch, { recursive: true, force: true });
  throw error;
}
const manifest = JSON.parse(await readFile(join(output, 'manifest.json'), 'utf8'));
assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'sidePanel', 'storage']);
assert.equal(manifest.host_permissions, undefined);
assert.deepEqual(manifest.externally_connectable, { matches: ['https://avoado.si/*'] });
assert.equal(manifest.content_scripts, undefined);
const fixture = await readFile(new URL('../tests/fixtures/noah-in-place/page.html', import.meta.url));
const server = createServer((_, response) => response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(fixture));
await new Promise(resolveReady => server.listen(0, '127.0.0.1', resolveReady));
const { port } = server.address();
const fixtureUrl = `http://127.0.0.1:${port}`;
const external = [];
let context;
try {
  context = await chromium.launchPersistentContext(join(scratch, 'profile'), {
    ...(process.env.NOAH_CHROME_PATH ? { executablePath: process.env.NOAH_CHROME_PATH } : { channel: 'chromium' }),
    headless: true, ignoreDefaultArgs: ['--disable-extensions'], args: ['--enable-unsafe-extension-debugging'],
  });
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'chrome-extension:' || (['127.0.0.1', 'localhost'].includes(url.hostname) && url.port === String(port))) await route.continue();
    else { external.push(url.origin); await route.abort(); }
  });
  const cdp = await context.browser().newBrowserCDPSession();
  const { id } = await cdp.send('Extensions.loadUnpacked', { path: output });
  const worker = context.serviceWorkers().find(item => item.url().includes(id)) ?? await context.waitForEvent('serviceworker', candidate => candidate.url().includes(id));
  const page = context.pages()[0] ?? await context.newPage();
  const pageSession = await context.newCDPSession(page);
  const injected = [];
  pageSession.on('Debugger.scriptParsed', ({ url }) => {
    if (url.startsWith(`chrome-extension://${id}/`)) injected.push(url.split('/').at(-1));
  });
  await pageSession.send('Debugger.enable');
  await page.goto(`${fixtureUrl}/?PRIVATE_QUERY_MARKER=1#PRIVATE_FRAGMENT_MARKER`);
  await page.bringToFront();
  const version = await cdp.send('Browser.getVersion');
  const targets = (await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] })).targetInfos;
  const targetId = targets.find(target => target.url === page.url())?.targetId;
  assert.ok(targetId, 'Chrome should expose the fixture as a tab target');
  const dispatched = async () => await page.evaluate(() => globalThis.noahFixtureChanges());
  assert.equal(await dispatched(), 0);
  const panelUrl = `chrome-extension://${id}/side-panel.html`;
  await cdp.send('Extensions.triggerAction', { id, targetId });
  let panel = context.pages().find(candidate => candidate.url() === panelUrl);
  let nativePanel = Boolean(panel);
  if (!panel) {
    panel = await context.waitForEvent('page', { predicate: candidate => candidate.url() === panelUrl, timeout: 1500 }).catch(() => null);
    nativePanel = Boolean(panel);
  }
  if (!panel) {
    // Headless Chrome may not expose its panel as a Page. Keep the fixture tab active.
    const opened = context.waitForEvent('page');
    await worker.evaluate(url => chrome.tabs.create({ url, active: false }), panelUrl);
    panel = await opened;
    await panel.waitForURL(panelUrl);
  }
  await panel.locator('#share').waitFor({ state: 'visible' });
  assert.equal(await dispatched(), 0);
  assert.deepEqual(injected, []);
  const hasNativeContext = await worker.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] })).length > 0);
  assert.equal(await panel.locator('#tool-row').getAttribute('data-state'), 'before');
  await panel.evaluate(() => {
    globalThis.noahFixtureStates = [];
    const row = document.querySelector('#tool-row');
    new MutationObserver(() => globalThis.noahFixtureStates.push(row.dataset.state)).observe(row, { attributes: true });
  });
  await panel.locator('#share').click();
  await panel.locator('#tool-row[data-state=entered]').waitFor();
  assert.ok(await panel.evaluate(() => globalThis.noahFixtureStates.includes('working')));
  assert.equal(await panel.locator('#readback-page').textContent(), `合成の画面 · ${fixtureUrl}/`);
  assert.deepEqual(await panel.locator('#readback-headings li').allTextContents(), ['見えている見出し', '次の見出し']);
  assert.doesNotMatch(await panel.locator('#readback').textContent(), /PRIVATE_/u);
  assert.equal(await page.locator('[data-noah-office-card]').count(), 1);
  assert.deepEqual(injected, ['page-reader.js', 'office-card.js']);
  assert.equal(await page.locator('[data-noah-office-card]').evaluate(node => node.shadowRoot === null), true);
  const data = await worker.evaluate(() => chrome.storage.local.get('lastNoahScreenShare'));
  assert.deepEqual(Object.keys(data.lastNoahScreenShare).sort(), ['count', 'input', 'times', 'tool']);

  for (const width of [320, 390, 400, 480, 1280]) {
    await panel.setViewportSize({ width, height: 900 });
    const measured = await panel.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      small: [...document.querySelectorAll('button:not([hidden]),textarea')].filter(node => {
        const { width, height } = node.getBoundingClientRect();
        return width > 0 && height > 0 && (width < 44 || height < 44);
      }).length,
    }));
    assert.deepEqual(measured, { width, small: 0 });
  }
  await panel.locator('#pain').fill('宇宙船の操縦をしたい');
  await panel.locator('#plan').click();
  await panel.locator('#plan-output h2').waitFor();
  assert.equal(await panel.locator('#plan-output [data-noah-make-answer="wait"]').count(), 1);
  assert.match(await panel.locator('#plan-output').textContent(), /その場で作る判定/u);
  // 押すまで外へ出ない。押すと、言葉は拡張の中だけに置かれ、開く URL には札の番号だけが載る。
  assert.deepEqual(external, []);
  await panel.evaluate(() => { globalThis.noahOpened = []; chrome.tabs.create = async ({ url }) => { globalThis.noahOpened.push(url); return {}; }; });
  const oneTap = process.env.NOAH_IN_PLACE_ONE_TAP === 'true';
  await panel.locator('#plan-output button', { hasText: oneTap ? 'この Agent を作る' : /^作る$/u }).click();
  await panel.waitForFunction(() => globalThis.noahOpened.length === 1);
  const opened = new URL(await panel.evaluate(() => globalThis.noahOpened[0]));
  const ticket = (await worker.evaluate(() => chrome.storage.session.get('noah-make-ticket-v1')))['noah-make-ticket-v1'];
  assert.equal(opened.origin, 'https://avoado.si');
  assert.doesNotMatch(decodeURIComponent(opened.href), /宇宙船/u);
  if (oneTap) {
    assert.equal(opened.searchParams.get('makeTicket'), ticket.token);
    assert.equal(ticket.words, '宇宙船の操縦をしたい');
  } else {
    // 既定の版は、前の「作る」のまま。札を作らず、「送って作ります」とも言わない。
    assert.equal(opened.href, 'https://avoado.si/noah/engineering?step=create&lang=ja#eve-compose');
    assert.equal(ticket, undefined);
    assert.doesNotMatch(await panel.locator('#plan-output').textContent(), /送って作ります/u);
  }
  await panel.locator('#pain').fill('Instagram の保存済み投稿を一覧にする');
  await panel.locator('#plan').click();
  assert.equal(await panel.locator('#plan-output [data-noah-make-answer]').count(), 0);
  await panel.locator('#plan-output button', { hasText: 'どれも違う' }).click();
  await panel.locator('#plan-output [data-noah-make-answer="unavailable"]').waitFor();
  assert.match(await panel.locator('#plan-output').textContent(), /受け取り箱/u);
  assert.equal(await panel.locator('#plan-output button', { hasText: '作る' }).count(), 0);
  await page.goto(`http://localhost:${port}/other`);
  await panel.locator('#tool-row[data-state=refused]').waitFor();
  assert.match(await panel.locator('#tool-line').textContent(), /タブが変わりました/u);
  assert.equal(await page.locator('[data-noah-office-card]').count(), 0);
  assert.deepEqual(external, []);
  console.log(`${version.product}: before/working/entered/refused; width 320/390/400/480/1280; external=0; native side panel context=${hasNativeContext}; directly measured panel page=${nativePanel}`);
} finally {
  await context?.close();
  server.closeAllConnections();
  await new Promise(resolveClose => server.close(resolveClose));
  await rm(scratch, { recursive: true, force: true });
}
