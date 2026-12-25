// 本物のホームを Chromium で開き、「場所を見る」案内と、上の 3 つ（1 文・成果・使い方）の見え方を測る（docs/precedents/rulings/noah-home.md の R-noah-home-03・04・05・10・11）。
// 印が付いただけでなく「見えている」を見る: 指す部品の 81 点のうち、案内の箱にも、頭の帯や下のボタンにも隠れずに押せる点の割合。
//   npm run dev -- --port 8872   （訳の表は predev が作る。無いと、どの言葉でも日本語のままになる）
//   NOAH_PLAYWRIGHT_PACKAGE=<playwright> NOAH_CHROME_PATH=<chrome> [NOAH_TEST_URL=http://localhost:8872] [NOAH_TEST_OUTPUT=<Git の外の dir>] node --experimental-strip-types scripts/test-noah-home-guide-browser.mjs
// API の返事は、この file の見本に置き換える。外へは送らない。
import { createRequire } from 'node:module';
import { mkdtemp, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { noahTranslate } from '../lib/noah-i18n.ts';
import { NOAH_GUIDE_TEXT } from '../lib/noah-home-guide.ts';

const { chromium } = createRequire(import.meta.url)(process.env.NOAH_PLAYWRIGHT_PACKAGE || 'playwright-core');
const base = process.env.NOAH_TEST_URL || 'http://localhost:8872';
const output = process.env.NOAH_TEST_OUTPUT || await mkdtemp(join(tmpdir(), 'noah-home-guide-'));
await mkdir(output, { recursive: true });
const VISIBLE = 80, scope = 'owner-v1:' + 'a'.repeat(64), now = Date.now();
const poster = n => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="576" height="324"><rect width="576" height="324" fill="hsl(${n * 37},50%,60%)"/></svg>`);
const items = Array.from({ length: 40 }, (_, n) => ({ id: 'family-' + n, feedbackId: 'project-' + n, name: 'Agent ' + n, summary: 'An agent that does work ' + n, summaryJa: '仕事 ' + n, provider: 'maker',
  host: 'plain.example', external: false, users: 0, oneTap: true, topic: 'work', shape: n % 3, savedIn: [],
  ...(n < 12 ? { homeVideo: true, pinVideo: { url: 'https://media.test/a.mp4', poster: poster(n), width: 576, height: 324, seconds: 6, source: 'other', sourceId: 'a', sourceUrl: 'https://media.test/a', ai: false } } : {}) }));
const jobs = [1, 2, 3, 4].map(n => ({ id: 'job-' + n, connectionId: 'c' + n, workId: 'w' + n, state: 'succeeded', mode: 'tool', revision: 1, tool: 'lookup', host: 'agent.example', stopRequested: false,
  createdAt: now - n * 36e5, updatedAt: now, finishedAt: now - n * 36e5 }));

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--no-proxy-server'], ...(process.env.NOAH_CHROME_PATH ? { executablePath: process.env.NOAH_CHROME_PATH } : {}) });
async function open({ width, height, lang, owner = null, results = false, seen = false, askDelay = 0 }) {
  const context = await browser.newContext({ viewport: { width, height }, locale: lang, hasTouch: width < 600, isMobile: width < 600 });
  await context.addInitScript(value => { try { localStorage.setItem('noah-language-v1', value); } catch { /* 言葉を選べない時は、ブラウザの言葉。 */ } }, lang);
  if (seen) await context.addCookies([{ name: 'noah_howto', value: 'closed', url: base + '/noah' }]);
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/noah/**', async route => {
    const url = new URL(route.request().url()), json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/noah/discover') {
      if (url.searchParams.get('scope')) return json({ ownerScope: owner });
      const offset = Number(url.searchParams.get('cursor').split('.')[0]);
      return json({ items: items.slice(offset, offset + 20), total: 40, nextCursor: offset + 20 < 40 ? `${offset + 20}.${'a'.repeat(64)}` : null, ownerScope: owner });
    }
    if (url.pathname === '/api/noah/ask') { await new Promise(done => setTimeout(done, askDelay)); return owner ? json({ asks: results ? jobs : [], ownerScope: owner }) : json({ error: 'x' }, 401); }
    const job = jobs.find(row => url.pathname === '/api/noah/ask/' + row.id);
    if (job) return json({ ...job, ownerScope: owner, result: { text: `調べ物の結果。資料を ${job.id} にまとめました。` } });
    if (url.pathname === '/api/noah/combinations') return json([]);
    if (url.pathname === '/api/noah/shelf') return json({ error: 'x' }, 404);
    return route.continue();
  });
  const home = async (path = '/noah') => { await page.goto(base + path, { waitUntil: 'domcontentloaded', timeout: 120_000 }); await page.locator('[data-agent-pin-id]').first().waitFor({ timeout: 90_000 }); };
  return { context, page, errors, home };
}
const guide = page => page.locator('[data-noah-home-guide]');
const measure = page => page.evaluate(() => {
  const box = document.querySelector('[data-noah-home-guide]'), mark = box.getAttribute('data-noah-home-guide');
  const target = [...document.querySelectorAll(`[data-noah-guide="${mark}"]`)].find(element => element.getClientRects().length), rect = target.getBoundingClientRect();
  let clear = 0, free = 0;
  for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) {
    const x = rect.left + rect.width * i / 10, y = rect.top + rect.height * j / 10, hit = document.elementFromPoint(x, y);
    // 歩くキャラクターが上を通る事は、数えない。
    if (hit && (target.contains(hit) || hit.closest('[data-noah-mascot]'))) clear++;
    const b = box.getBoundingClientRect();
    if (!(x >= b.left && x <= b.right && y >= b.top && y <= b.bottom)) free++;
  }
  const places = document.querySelector('[data-noah-howto-card] button:not([aria-label])')?.getBoundingClientRect(), b = box.getBoundingClientRect();
  const text = box.querySelector('output');
  return { mark, step: box.querySelector('strong').textContent, seen: Math.round(clear / 81 * 100), free: Math.round(free / 81 * 100), box: [Math.round(b.top), Math.round(b.bottom)],
    inside: b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth && text.scrollWidth <= text.clientWidth,
    placesFree: !places || places.bottom <= b.top || places.top >= b.bottom, over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
});
const report = [];
try {
  for (const [width, height] of [[390, 664], [390, 844], [1280, 800]]) for (const lang of ['ja', 'en', 'zh-CN', 'ko', 'es', 'ar']) {
    const { context, page, errors, home } = await open({ width, height, lang });
    await home();
    await guide(page).waitFor({ timeout: 30_000 });
    await page.waitForTimeout(2500);
    // 画面が本当にその言葉になっているかを見る。
    assert.ok((await guide(page).textContent()).includes(noahTranslate(lang, NOAH_GUIDE_TEXT.genre)), `${lang} の画面になっていない`);
    assert.equal(await page.evaluate(() => scrollY), 0, '自動の 1 段目は、画面を動かさない');
    const marks = [];
    for (let step = 0; step < 4; step++) {
      const row = await measure(page);
      report.push({ size: `${width}x${height}`, lang, ...row });
      console.log(JSON.stringify(report.at(-1)));
      if (['ja', 'en', 'ar'].includes(lang)) await page.screenshot({ path: join(output, `${width}x${height}-${lang}-${step + 1}.png`) });
      marks.push(row.mark);
      assert.ok(row.seen >= VISIBLE, JSON.stringify(report.at(-1)));
      assert.ok(row.inside && row.over <= 0, JSON.stringify(report.at(-1)));
      if (step === 0) assert.ok(row.placesFree, '「場所を見る」のボタンが、箱に隠れない');
      if (step < 3) { await guide(page).locator('button').nth(step ? 1 : 0).click(); await page.waitForTimeout(1200); }
    }
    assert.deepEqual(marks, ['genre', 'card', 'results', 'eve']);
    assert.deepEqual(errors, []);
    await context.close();
  }
  // 閉じずに別の頁へ行って戻っても、読み直しても、自動ではもう出ない。本人が押せば出る。
  {
    const { context, page, home } = await open({ width: 390, height: 844, lang: 'ja' });
    await home();
    await guide(page).waitFor({ timeout: 30_000 });
    await page.locator('a[href="/noah/learn"]').first().evaluate(link => link.click());
    await page.waitForURL('**/noah/learn');
    await page.goBack();
    await page.locator('[data-agent-pin-id]').first().waitFor({ timeout: 60_000 });
    await page.waitForTimeout(3000);
    assert.equal(await guide(page).count(), 0, '戻った時');
    await home();
    await page.waitForTimeout(3000);
    assert.equal(await guide(page).count(), 0, '読み直した時');
    await home('/noah?guide=1');
    await guide(page).waitFor({ timeout: 30_000 });
    await page.keyboard.press('Escape');
    assert.equal(await guide(page).count(), 0, 'Esc で閉じる');
    await context.close();
  }
  // ほかの窓を Esc で閉じた時、案内は残る。もう一度押すと、案内が閉じる。
  {
    const { context, page, home } = await open({ width: 1280, height: 800, lang: 'ja' });
    await home();
    await guide(page).waitFor({ timeout: 30_000 });
    await page.evaluate(() => { const dialog = document.createElement('dialog'); dialog.id = 'probe'; dialog.textContent = 'x'; document.body.append(dialog); dialog.showModal(); });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#probe').open);
    assert.equal(await guide(page).count(), 1, 'ほかの窓だけが閉じる');
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('Escape');
    assert.equal(await guide(page).count(), 0);
    await context.close();
  }
  // 前に成果があった人は、2 回目から、成果が遅れて届いても最初の表紙が跳ばない。
  for (const [width, height] of [[390, 844], [1280, 800]]) {
    const { context, page, home } = await open({ width, height, lang: 'ja', owner: scope, results: true, seen: true, askDelay: 2500 });
    const top = () => page.locator('[data-agent-pin-id]').first().evaluate(element => Math.round(element.getBoundingClientRect().top + scrollY));
    const jump = [];
    for (let visit = 0; visit < 2; visit++) {
      await home();
      await page.locator('[data-noah-results="line"]').waitFor({ timeout: 30_000 });
      await page.waitForTimeout(1200);
      const before = await top();
      await page.locator('[data-noah-results="list"]').waitFor({ timeout: 30_000 });
      await page.waitForTimeout(500);
      jump.push(await top() - before);
    }
    console.log(JSON.stringify({ size: `${width}x${height}`, jump }));
    assert.ok(Math.abs(jump[1]) <= 4, `2 回目の跳び: ${jump[1]}px`);
    await context.close();
  }
  // 前の人の記憶がある端末を、未サインインの人と別の人が開いても、空きが出ず、記憶が消える。
  for (const [width, height] of [[390, 844], [1280, 800]]) for (const owner of [null, 'owner-v1:' + 'b'.repeat(64)]) {
    const { context, page, home } = await open({ width, height, lang: 'ja', owner, seen: true, askDelay: 1500 });
    await context.addInitScript(value => { if (!sessionStorage.getItem('set')) { sessionStorage.setItem('set', '1'); localStorage.setItem('noah-results-space', value); } }, JSON.stringify({ scope, height: 380, narrow: width <= 600 }));
    await context.addInitScript(() => {
      window.tallest = 0;
      const look = () => { window.tallest = Math.max(window.tallest, document.querySelector('#noah-results')?.offsetHeight ?? 0); requestAnimationFrame(look); };
      look();
    });
    await home();
    await page.waitForTimeout(4000);
    const row = await page.evaluate(() => ({ tallest: window.tallest, memory: localStorage.getItem('noah-results-space') }));
    console.log(JSON.stringify({ size: `${width}x${height}`, owner: owner ? 'other' : 'guest', ...row }));
    assert.ok(row.tallest > 0 && row.tallest <= 60 && row.memory === null, JSON.stringify(row));
    await context.close();
  }
  // 成果が無い人: 最初の動く表紙の上の端が、最初の 1 画面の中にある。一覧より上にあるのは、1 文・成果の 1 行・案内のカードだけ（R-noah-home-10。受入 10・11）。
  // 初めての人（案内のカードが出ている）と、2 回目の人（閉じた後）の両方で測る。390x664 は、測った値を出すだけ（合否は 390x844 と 1280x800 で見る）。
  for (const [width, height] of [[390, 664], [390, 844], [1280, 800]]) for (const seen of [false, true]) {
    const { context, page, home } = await open({ width, height, lang: 'ja', seen });
    await home();
    await page.locator('[data-noah-results="line"]').waitFor({ timeout: 30_000 });
    await page.waitForTimeout(2500);
    const row = await page.evaluate(() => {
      const first = document.querySelector('[data-agent-pin-id]'), top = first.getBoundingClientRect().top + scrollY;
      const shown = selector => [...document.querySelectorAll(selector)].filter(element => element.getClientRects().length);
      // 3 つのどれでもない物（願いの入口・パッケージの列・動く表紙の段の後へ移した段）が、最初の表紙より上に出ていないか。
      const above = ['[data-noah-wish-hero]', '[data-noah-package-row]', '[data-noah-after-covers]'].filter(selector => shown(selector).some(element => element.getBoundingClientRect().top + scrollY < top));
      return { firstCoverTop: Math.round(top), first: first.getAttribute('data-agent-pin-id'), above, lines: shown('[data-noah-purpose]').map(element => Math.round(element.getBoundingClientRect().height)),
        howto: shown('[data-noah-howto]').length, over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    console.log(JSON.stringify({ size: `${width}x${height}`, seen, ...row }));
    assert.equal(row.first, 'family-0', '一覧の 1 枚目は、動く表紙（この file の見本の 1 枚目）');
    assert.deepEqual(row.above, [], JSON.stringify(row));
    assert.equal(row.howto, seen ? 0 : 1, JSON.stringify(row));
    assert.ok(row.over <= 0, JSON.stringify(row));
    if (height >= 800) assert.ok(row.firstCoverTop < height, `最初の動く表紙の上の端が、最初の 1 画面の外: ${JSON.stringify(row)}`);
    await context.close();
  }
  // 昭和の画面と 2027 の画面で、カードの順が同じ。シルバと Eve への文字の入口が、一覧の表示設定の中で押せる（44px 以上）。中身の無い段は隠れる（R-noah-home-10・11。受入 7・12）。
  for (const [width, height] of [[390, 844], [1280, 800]]) {
    const orders = [];
    for (const era of ['showa', '2027']) {
      const { context, page, errors, home } = await open({ width, height, lang: 'ja', seen: true });
      await home('/noah?era=' + era);
      await page.waitForTimeout(2500);
      assert.equal(await page.locator('[data-era]').first().getAttribute('data-era'), era);
      orders.push(await page.locator('[data-agent-pin-id]').evaluateAll(cards => cards.slice(0, 20).map(card => card.getAttribute('data-agent-pin-id'))));
      assert.ok(await page.locator('li[data-noah-after-covers]').evaluateAll(rows => rows.every(row => row.offsetHeight === 0 || row.textContent.trim())), '空の 1 段が見えている');
      if (width < 600) await page.locator('[popovertarget="noah-mobile-feed-controls"]').first().click();
      await page.locator('summary[aria-label="一覧の表示設定"]').first().click();
      await page.waitForTimeout(500);
      const entrances = await page.locator('[data-noah-text-entrances] > *').evaluateAll(all => all.map(element => { const box = element.getBoundingClientRect(); return { text: element.textContent, height: Math.round(box.height), inside: box.left >= 0 && box.right <= innerWidth }; }));
      await page.screenshot({ path: join(output, `${width}x${height}-${era}-entrances.png`) });
      await page.locator('[data-noah-text-entrances] button').click();
      await page.locator('dialog[open] #noah-silva-title').waitFor({ timeout: 10_000 });
      console.log(JSON.stringify({ size: `${width}x${height}`, era, entrances }));
      assert.deepEqual(entrances.map(row => row.text), ['シルバ: 銘柄情報', 'Eve を開く']);
      assert.ok(entrances.every(row => row.height >= 44 && row.inside), JSON.stringify(entrances));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
      assert.deepEqual(errors, []);
      await context.close();
    }
    assert.ok(orders[0].length > 0);
    assert.deepEqual(orders[0], orders[1]);
  }
} finally { await browser.close(); }
const low = {};
for (const row of report) low[row.size] = Math.min(low[row.size] ?? 100, row.seen);
console.log(JSON.stringify({ ok: true, lowestSeen: low, output }));
