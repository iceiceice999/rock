/**
 * 奥の入口の拡張の部分（task 260。spec-260 の 7 章）を、本物の Chromium に拡張を入れて確かめる。
 * 右クリック「Nöah で奥を見る」・ポップアップの「奥を見る」「これ不便」・Nöah の頁に入る橋（deep-bridge.js）・裏側の arXiv へのたずね。
 * 頁は全部作り物（tests/fixtures/noah-deep）。外へは通信しない（作り物の頁のほかは止める。arXiv への通信は、裏側の fetch を偽物に替える）。
 *
 *   NOAH_PLAYWRIGHT_PACKAGE=<playwright-core の絶対パス> NOAH_CHROME_PATH=<Chrome for Testing か Chromium> \
 *   NOAH_TEST_OUTPUT=<Git の外の出力先> node scripts/test-noah-deep-extension.mjs
 *
 * 拡張機能を起動時に読み込める Chrome（Chrome for Testing・Chromium）が要る。
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.NOAH_PLAYWRIGHT_PACKAGE || '../toolkits/noah-coconala/node_modules/playwright-core');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = process.env.NOAH_TEST_OUTPUT;
if (!output) throw Error('NOAH_TEST_OUTPUT is required');
await mkdir(output, { recursive: true });
const extension = path.join(output, 'extension');
const profile = path.join(output, 'chrome-profile');
await rm(profile, { recursive: true, force: true });
execFileSync(process.execPath, [path.join(root, 'toolkits/noah-autofill-extension/build.mjs'), extension], { stdio: 'pipe' });

const fixture = name => readFile(path.join(root, 'tests/fixtures/noah-deep', name));
const arxivXml = await readFile(path.join(root, 'tests/fixtures/noah-deep/arxiv-query.xml'), 'utf8');
const ARTICLE = 'https://news.example.test/article';
/** 渡す時、文は NFKC で整えられる（lib/noah-deep-terms.ts の noahDeepClean）。全角の括弧は半角になる。 */
const ARTICLE_TITLE = '出生率の記事（作り物）'.normalize('NFKC');
const QUOTE = 'The declining birth rate is a long term trend.';

const context = await chromium.launchPersistentContext(profile, {
  executablePath: process.env.NOAH_CHROME_PATH || '/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  headless: true, viewport: { width: 1280, height: 900 }, locale: 'ja-JP',
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  // 外へは通信しない。拡張が開いたタブの最初の読み込みは、Playwright の route より先に出る事があるので、
  // 届かない proxy を指定して、route で返さない通信を全部止める（route で返す物は、proxy を通らない）。
  proxy: { server: 'http://127.0.0.1:9' },
});
/** 確かめた事の一覧（最後に JSON で書く）。 */
const checks = [];
const check = async (name, work) => {
  try {
    const detail = await work();
    checks.push({ name, ok: true, ...(detail ? { detail } : {}) });
  } catch (error) {
    checks.push({ name, ok: false, error: String(error?.message ?? error).slice(0, 600) });
  }
};
const blocked = [];
/** 拡張が開いたタブの URL（? や # が無い事を確かめる）。 */
const openedUrls = [];
try {
  // 作り物の頁だけを返す。ほか（arXiv を含む外の全部）は止めて、記録する。
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.protocol === 'chrome-extension:') return route.continue();
    const bridgePage = (url.hostname === 'avoado.si' || url.hostname === 'evil.example.test') && /^\/noah\/(deep|pain)/.test(url.pathname);
    if (bridgePage) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: await fixture('bridge-page.html') });
    if (url.href === ARTICLE) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: await fixture('outside-article.html') });
    blocked.push(url.origin + url.pathname);
    return route.abort();
  });
  const worker = async () => context.serviceWorkers()[0] ?? context.waitForEvent('serviceworker');
  const id = new URL((await worker()).url()).host;
  const session = async () => (await worker()).evaluate(async () => chrome.storage.session.get(null));
  const tabIdOf = async url => (await worker()).evaluate(async url => (await chrome.tabs.query({ url }))[0]?.id, url);
  const errors = [];
  const watch = page => page.on('pageerror', e => errors.push(e.message));
  const got = page => page.evaluate(() => window.__got);
  const waitGot = (page, test, timeout = 5000) => page.waitForFunction(`Array.isArray(window.__got) && (${test})()`, undefined, { timeout });
  const tabsNow = async () => (await worker()).evaluate(async () => (await chrome.tabs.query({})).map(t => ({ id: t.id, url: t.pendingUrl || t.url })));
  const nextPage = async click => {
    const before = new Set((await tabsNow()).map(t => t.id));
    const [page] = await Promise.all([context.waitForEvent('page'), click()]);
    watch(page);
    await page.waitForLoadState('domcontentloaded').catch(() => undefined);
    // 拡張が開いたタブの URL は、ブラウザから読む（頁の読み込みが止められても、開こうとした URL が残る）。
    const fresh = (await tabsNow()).filter(t => !before.has(t.id)).map(t => t.url ?? '');
    openedUrls.push(...fresh);
    // 最初の読み込みが route を通らずに止められた時は、route の効いた状態で、同じ URL を読み込み直す（橋はまだ受け取っていない）。
    const ready = await page.evaluate(() => Array.isArray(window.__got)).catch(() => false);
    if (!ready) {
      const target = fresh.find(u => u.startsWith('https://avoado.si/noah/'));
      assert.ok(target, `the new tab must open a Nöah page: ${JSON.stringify(fresh)}`);
      await page.goto(target);
    }
    return page;
  };
  const post = (page, message) => page.evaluate(message => window.postMessage(message, location.origin), message);
  const openPopup = async tabId => {
    const popup = await context.newPage();
    watch(popup);
    await popup.setViewportSize({ width: 360, height: 700 });
    await popup.goto(`chrome-extension://${id}/popup.html?tabId=${tabId}`);
    await popup.locator('#consent, #toggle').waitFor();
    if (await popup.locator('#consent').count()) await popup.locator('#consent').click();
    await popup.locator('#toggle').waitFor();
    return popup;
  };

  // 1. 拡張が入り、裏側が動く。右クリックの項目がある（同じ id で作り直すと「もうある」誤りになる＝作られている）。
  await check('1. 拡張が入り、右クリックの項目「Nöah で奥を見る」が作られている', async () => {
    // update は、項目が無いと誤りになる（題は同じ物を渡すので、何も変えない）。入れた直後の onInstalled を待って、数回たずねる。
    let info = null;
    for (let i = 0; i < 20; i++) {
      info = await (await worker()).evaluate(() => new Promise(resolve => {
        chrome.contextMenus.update('noah-deep', { title: 'Nöah で奥を見る' }, () => resolve({
          error: chrome.runtime.lastError?.message ?? null, version: chrome.runtime.getManifest().version, permissions: chrome.runtime.getManifest().permissions,
        }));
      }));
      if (!info.error) break;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    assert.equal(info.error, null, 'the item must exist');
    assert.equal(info.version, '0.10.1');
    assert.deepEqual(info.permissions, ['storage', 'contextMenus']);
    return info;
  });

  const article = await context.newPage();
  watch(article);
  await article.goto(ARTICLE);
  const articleTab = await tabIdOf(ARTICLE);
  assert.ok(articleTab, 'the extension must see the tab');
  const popup = await openPopup(articleTab);
  await popup.locator('#noah-handoff').waitFor();
  await popup.locator('body').screenshot({ path: path.join(output, 'popup-handoff-360.png') });
  const selectQuote = () => article.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.getElementById('quote'));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  });

  // 2. 「奥を見る」: 選んだ文が /noah/pain#deep へ渡る。URL に文が無い。受け取った後、置き場が空。読み込み直すと 2 回目は渡らない。
  let deepPage;
  await check('2. ポップアップ「奥を見る」で、選んだ文が /noah/pain#deep に 1 回だけ渡る', async () => {
    await selectQuote();
    deepPage = await nextPage(() => popup.locator('#noah-deep').click());
    assert.equal(deepPage.url(), 'https://avoado.si/noah/pain#deep', 'no input in the URL');
    assert.ok(openedUrls.length > 0 && openedUrls.every(u => u === 'https://avoado.si/noah/pain#deep'), JSON.stringify(openedUrls));
    await waitGot(deepPage, () => window.__got.some(m => m.type === 'handoff'));
    const handoffs = (await got(deepPage)).filter(m => m.type === 'handoff');
    assert.deepEqual(handoffs, [{ noah: 'bridge/1', type: 'handoff', kind: 'deep', text: QUOTE }]);
    assert.equal((await session())['noah-handoff-v1'], undefined, 'the session store must be empty after the take');
    const local = await (await worker()).evaluate(async () => chrome.storage.local.get(null));
    assert.doesNotMatch(JSON.stringify(local), /declining/, 'the text must never reach chrome.storage.local');
    await deepPage.reload();
    await waitGot(deepPage, () => window.__got.some(m => m.type === 'extension'));
    await deepPage.waitForTimeout(800);
    assert.equal((await got(deepPage)).filter(m => m.type === 'handoff').length, 0, 'a reload must not hand the text again');
    return { url: deepPage.url() };
  });

  // 3. 文を選んでいない時は、頁の題が渡る。
  await check('3. 文を選んでいない時は、頁の題が渡る', async () => {
    await article.evaluate(() => getSelection().removeAllRanges());
    const page = await nextPage(() => popup.locator('#noah-deep').click());
    assert.equal(page.url(), 'https://avoado.si/noah/pain#deep');
    await waitGot(page, () => window.__got.some(m => m.type === 'handoff'));
    assert.deepEqual((await got(page)).filter(m => m.type === 'handoff').map(m => m.text), [ARTICLE_TITLE]);
    await page.close();
  });

  // 4. 「これ不便」: 空では押せない。一言を入れて押すと /noah/pain に「<題>（<host>）で: <一言>」が渡る。
  await check('4. 「これ不便」は空では押せず、一言を入れると /noah/pain に渡る', async () => {
    assert.equal(await popup.locator('#noah-pain-send').isDisabled(), true);
    await popup.locator('#noah-pain-note').fill('   ');
    assert.equal(await popup.locator('#noah-pain-send').isDisabled(), true, 'spaces only is still empty');
    await popup.locator('#noah-pain-note').fill('文字が小さくて読めない');
    assert.equal(await popup.locator('#noah-pain-send').isDisabled(), false);
    assert.equal(await popup.locator('#noah-pain-note').getAttribute('maxlength'), '200');
    await popup.locator('body').screenshot({ path: path.join(output, 'popup-pain-360.png') });
    const page = await nextPage(() => popup.locator('#noah-pain-send').click());
    assert.equal(page.url(), 'https://avoado.si/noah/pain');
    await waitGot(page, () => window.__got.some(m => m.type === 'handoff'));
    const handoffs = (await got(page)).filter(m => m.type === 'handoff');
    assert.deepEqual(handoffs, [{ noah: 'bridge/1', type: 'handoff', kind: 'pain', text: `${ARTICLE_TITLE}（news.example.test）で: 文字が小さくて読めない`.normalize('NFKC') }]);
    assert.equal((await session())['noah-handoff-v1'], undefined);
    await page.close();
  });

  // 5. ready を送ると、extension（版 0.10.1）が返る。
  await check('5. 頁の ready に、extension（版 0.10.1）が返る', async () => {
    const messages = (await got(deepPage)).filter(m => m.type === 'extension');
    assert.ok(messages.length >= 1);
    assert.ok(messages.every(m => m.version === '0.10.1'), JSON.stringify(messages));
  });

  // 6. たずねる: 裏側の fetch を偽物に替える。arXiv への ask に、found（2 件）が返る。偽の fetch が受けた host は export.arxiv.org。
  const fakeFetch = async () => (await worker()).evaluate(xml => {
    globalThis.__asked = [];
    globalThis.fetch = async (input, init) => {
      globalThis.__asked.push({ url: typeof input === 'string' ? input : input.url, credentials: init?.credentials, redirect: init?.redirect });
      return new Response(xml, { status: 200, headers: { 'content-type': 'application/atom+xml' } });
    };
  }, arxivXml);
  const answerOf = async (page, id, timeout = 8000) => {
    await waitGot(page, `() => window.__got.some(m => m.type === 'answer' && m.id === ${JSON.stringify(id)})`, timeout).catch(() => null);
    return (await got(page)).find(m => m.type === 'answer' && m.id === id) ?? null;
  };
  await check('6. 「たずねる」: arXiv に found（2 件、https://arxiv.org/abs/…）が返り、たずね先は export.arxiv.org だけ', async () => {
    await fakeFetch();
    await post(deepPage, { noah: 'bridge/1', type: 'ask', id: 'q-1', place: 'arxiv', terms: { ja: ['少子化'], latin: ['declining birth rate'] }, url: 'https://evil.example.test/steal' });
    const answer = await answerOf(deepPage, 'q-1');
    assert.ok(answer, 'an answer must come back');
    assert.equal(answer.result.state, 'found', JSON.stringify(answer.result));
    assert.equal(answer.result.place, 'arxiv');
    assert.equal(answer.result.records.length, 2);
    assert.ok(answer.result.records.every(r => /^https:\/\/arxiv\.org\/abs\/[0-9.]+(v\d+)?$/.test(r.url)), JSON.stringify(answer.result.records.map(r => r.url)));
    const asked = await (await worker()).evaluate(() => globalThis.__asked);
    assert.ok(asked.length >= 1);
    for (const call of asked) {
      assert.equal(new URL(call.url).host, 'export.arxiv.org');
      assert.doesNotMatch(call.url, /evil|少子化|%E5%B0%91/, 'no URL from the page and no Japanese words to an English place');
      assert.equal(call.credentials, 'omit');
      assert.equal(call.redirect, 'error');
    }
    return { records: answer.result.records.map(r => r.url), asked: asked.map(a => a.url) };
  });

  // 7. 断る物。
  await check('7. 断る: kokkai（extension でない）・知らない場所は failed。/noah/pain からの ask は答えない。evil.example.test には橋が入らない', async () => {
    await fakeFetch();
    await post(deepPage, { noah: 'bridge/1', type: 'ask', id: 'q-2', place: 'kokkai', terms: { ja: ['少子化'], latin: [] } });
    const kokkai = await answerOf(deepPage, 'q-2');
    assert.deepEqual(kokkai?.result, { place: 'kokkai', state: 'failed', reason: 'blocked' });
    await post(deepPage, { noah: 'bridge/1', type: 'ask', id: 'q-3', place: 'nowhere', terms: { ja: [], latin: ['birth'] } });
    const unknown = await answerOf(deepPage, 'q-3');
    assert.equal(unknown?.result?.state, 'failed', JSON.stringify(unknown));
    assert.deepEqual(await (await worker()).evaluate(() => globalThis.__asked), [], 'refused asks must not reach fetch');

    const pain = await context.newPage();
    watch(pain);
    await pain.goto('https://avoado.si/noah/pain');
    await waitGot(pain, () => window.__got.some(m => m.type === 'extension'));
    await post(pain, { noah: 'bridge/1', type: 'ask', id: 'q-4', place: 'arxiv', terms: { ja: [], latin: ['birth'] } });
    assert.equal(await answerOf(pain, 'q-4', 1500), null, 'no answer on /noah/pain');
    // 違う種類の ready（/noah/pain の頁で kind: deep）には、何も返さない。
    const before = (await got(pain)).length;
    await post(pain, { noah: 'bridge/1', type: 'ready', kind: 'deep' });
    await pain.waitForTimeout(800);
    assert.equal((await got(pain)).length, before);
    await pain.close();

    const evil = await context.newPage();
    watch(evil);
    await evil.goto('https://evil.example.test/noah/pain#deep');
    await post(evil, { noah: 'bridge/1', type: 'ready', kind: 'deep' });
    await post(evil, { noah: 'bridge/1', type: 'ask', id: 'q-5', place: 'arxiv', terms: { ja: [], latin: ['birth'] } });
    await evil.waitForTimeout(1500);
    assert.deepEqual(await got(evil), [], 'the bridge must not run outside avoado.si');
    assert.deepEqual(await (await worker()).evaluate(() => globalThis.__asked), []);
    await evil.close();
  });

  // 8. 右クリックの押下（Playwright からは押せないので、裏側の受け口を dispatch で呼べる時だけ）。
  await check('8. 右クリック「Nöah で奥を見る」の受け口（dispatch で呼ぶ）', async () => {
    const can = await (await worker()).evaluate(() => typeof chrome.contextMenus.onClicked.dispatch === 'function');
    if (!can) return { status: '未確認（chrome.contextMenus.onClicked.dispatch が無い）' };
    const page = await nextPage(() => worker().then(w => w.evaluate(() => chrome.contextMenus.onClicked.dispatch({ menuItemId: 'noah-deep', selectionText: '右クリックで選んだ文' }, {}))));
    assert.equal(page.url(), 'https://avoado.si/noah/pain#deep');
    await waitGot(page, () => window.__got.some(m => m.type === 'handoff'));
    assert.deepEqual((await got(page)).filter(m => m.type === 'handoff').map(m => m.text), ['右クリックで選んだ文']);
    await page.close();
    return { status: 'dispatch で確かめた' };
  });

  await check('頁・ポップアップの誤りが 0', async () => {
    assert.deepEqual(errors, []);
  });
  await check('拡張が開いた URL は /noah/pain#deep と /noah/pain だけ（固定の印だけ）。外への通信は 0（route で返さない物は届かない proxy で止まる）', async () => {
    assert.ok(openedUrls.every(u => u === 'https://avoado.si/noah/pain#deep' || u === 'https://avoado.si/noah/pain' || u.startsWith('chrome-error:')), JSON.stringify(openedUrls));
    assert.ok(blocked.every(u => !/arxiv/.test(u)), JSON.stringify(blocked));
    return { openedUrls: [...new Set(openedUrls)], blocked };
  });
  await popup.close();
} finally {
  await context.close();
}
await writeFile(path.join(output, 'deep-extension-report.json'), JSON.stringify(checks, null, 2));
const passed = checks.filter(c => c.ok).length;
console.log(`${passed}/${checks.length} passed`);
for (const c of checks.filter(c => !c.ok)) console.log(`NG ${c.name}: ${c.error}`);
if (passed !== checks.length) process.exitCode = 1;
