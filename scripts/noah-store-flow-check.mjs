#!/usr/bin/env node
// Read-only browser acceptance for the public Noah discovery loop added on 2026-12-05.
// Run against a local preview before production; the release owner runs it again on avoado.si.
// Usage: node scripts/noah-store-flow-check.mjs [origin] [--out=/tmp/noah-store-flow]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); }
catch { console.error('Playwright が見つかりません。Playwright のある環境で実行してください。'); process.exit(2); }

const args = process.argv.slice(2);
const origin = (args.find(value => !value.startsWith('--')) ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
const outDir = args.find(value => value.startsWith('--out='))?.slice(6);
if (outDir) mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'ja-JP' });
page.setDefaultTimeout(15_000);
const results = [];
const pageErrors = [];
page.on('pageerror', error => pageErrors.push(String(error).slice(0, 240)));

async function settle() {
  await page.waitForLoadState('networkidle', { timeout: 12_000 }).catch(() => undefined);
  await page.waitForTimeout(350);
}

async function open(path) {
  const response = await page.goto(origin + path, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await settle();
  if (!response || response.status() !== 200) throw new Error(`${path}: HTTP ${response?.status() ?? 'no response'}`);
  return response;
}

async function step(name, run) {
  const errorsAtStart = pageErrors.length;
  try {
    const details = await run();
    const errors = pageErrors.slice(errorsAtStart);
    if (errors.length) throw new Error(`browser errors: ${errors.join(' | ')}`);
    if (outDir) await page.screenshot({ path: join(outDir, `${String(results.length + 1).padStart(2, '0')}-${name.replace(/[^a-z0-9]+/gi, '-')}.png`), animations: 'disabled', timeout: 45_000 });
    results.push({ name, status: 'PASS', path: new URL(page.url()).pathname, ...details });
  } catch (error) {
    results.push({ name, status: 'FAIL', path: new URL(page.url()).pathname, error: String(error).slice(0, 650), visibleHeadings: await page.locator('h1,h2').allTextContents().catch(() => []) });
  }
}

await step('logo-home-discovery-community-detail-author-md-back', async () => {
  await open('/noah');
  await page.locator('#noah-collection[data-noah-view="discover"]').waitFor();
  await page.getByRole('link', { name: /^困りごとから選ぶ/ }).waitFor();
  if (await page.locator('#street-poll').count()) throw new Error('the retired poll is still rendered');
  if (await page.locator('[data-noah-storefront], [data-noah-wish-hero]').count()) throw new Error('canonical discovery exposes the old storefront or wish hero');
  const learn = page.locator('header a[href="/noah/learn"]');
  await learn.waitFor({ state: 'visible' });
  await page.locator('header').getByRole('button', { name: '検索', exact: true }).click();
  const globalSearch = page.getByRole('searchbox', { name: 'NoahのAgentを検索' });
  await globalSearch.waitFor({ state: 'visible' });
  if (!await globalSearch.evaluate(input => input === document.activeElement)) throw new Error('global search did not receive focus');
  const suggestionArt = page.getByRole('region', { name: '検索', exact: true }).locator('[data-noah-motion="pin"]');
  await suggestionArt.first().waitFor({ state: 'visible' });
  const coversFit = await suggestionArt.evaluateAll(covers => covers.every(cover => {
    const image = cover.getBoundingClientRect();
    const thumbnail = cover.parentElement.getBoundingClientRect();
    return image.top >= thumbnail.top - 1 && image.bottom <= thumbnail.bottom + 1
      && image.left >= thumbnail.left - 1 && image.right <= thumbnail.right + 1;
  }));
  if (!coversFit) throw new Error('a search suggestion cover extends outside its thumbnail');
  await page.getByRole('button', { name: '検索を閉じる' }).click();
  const desktopHeader = await page.locator('header[data-public-navigation]').evaluate(element => {
    const items = [...element.children].filter(child => getComputedStyle(child).display !== 'none');
    const centers = items.map(item => {
      const box = item.getBoundingClientRect();
      return box.top + box.height / 2;
    });
    return { overflow: element.scrollWidth > element.clientWidth, rowSpread: Math.max(...centers) - Math.min(...centers) };
  });
  if (desktopHeader.overflow || desktopHeader.rowSpread > 3) throw new Error('1280px header is not a single non-overflowing row');
  await learn.click();
  await page.waitForURL(url => url.pathname === '/noah/learn');
  await page.locator('[data-noah-storefront]').waitFor();
  await page.getByRole('heading', { name: '継続利用のeSIM' }).waitFor();
  await page.getByRole('button', { name: /^(メニュー|menu)$/i }).click();
  const desktopAccount = page.locator('[popover]:popover-open').filter({ has: page.locator('a[href="/noah/community"]') }).first();
  await desktopAccount.locator('a[href="/noah/community"]').click();
  await page.waitForURL(url => url.pathname === '/noah/community');
  const section = page.getByRole('region', { name: '注目の公開Agent' });
  const active = section.locator('[data-position="active"] a');
  const originalHref = await active.getAttribute('href');
  await section.getByRole('button', { name: '次のAgent' }).click();
  const selectedHref = await active.getAttribute('href');
  if (!selectedHref || selectedHref === originalHref) throw new Error('Community did not change the selected project');
  // The curated CowAgent project has a photographed tutorial and published Markdown.
  const detail = page.getByRole('link', { name: /CowAgent.*の使い方を見る/ }).first();
  for (let attempt = 0; attempt < 8 && !await detail.count(); attempt++) {
    await section.getByRole('button', { name: '次のAgent' }).click();
  }
  const detailHref = await detail.getAttribute('href');
  if (!detailHref) throw new Error('selected Community project has no canonical detail link');
  await detail.click();
  await settle();
  if (new URL(page.url()).pathname === '/noah/community') throw new Error('Community detail did not open');
  if (await page.locator('video, [data-noah-tutorial-fallback]').count() < 1) throw new Error('detail has neither tutorial video nor text fallback');
  const author = page.locator('a[href^="/noah/u/"]').first();
  const authorHref = await author.count() ? await author.getAttribute('href') : null;
  if (authorHref) {
    if (!/^\/noah\/u\/[a-f0-9-]{36}$/.test(authorHref)) throw new Error('public-author link does not use a UUID');
    await author.click();
    await settle();
    if (!new URL(page.url()).pathname.startsWith('/noah/u/')) throw new Error('author profile did not open');
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await settle();
  } else if (await page.getByText(/提供[:：]|Created by|作者|Provider/).count() < 1) {
    throw new Error('detail has neither a public-author UUID link nor an author label');
  }
  if (await page.locator('[data-noah-md-diagram], [data-noah-md-text], section:has-text("AgentのMD図")').count() < 1) throw new Error('detail has no MD diagram or text alternative');
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await settle();
  if (new URL(page.url()).pathname !== '/noah/community') throw new Error('Back did not restore Community');
  await page.getByRole('link', { name: 'Nöah', exact: true }).click();
  await page.locator('#noah-collection[data-noah-view="discover"]').waitFor();
  return { alternativeDetailHref: selectedHref, detailHref, authorHref };
});

await step('blog-list-and-article', async () => {
  await open('/noah/blog');
  const article = page.getByRole('link', { name: /記事を読む|Read now/i }).first();
  const href = await article.getAttribute('href');
  if (!href || href === '/noah/blog/creatorstories') throw new Error('Blog has no published article link');
  await article.click(); await settle();
  if (!new URL(page.url()).pathname.startsWith('/noah/blog/')) throw new Error('Blog article did not open');
  return { href };
});

async function openContestsFromEve() {
  const invitation = page.getByRole('region', { name: 'コンテストに参加しませんか？' });
  const link = invitation.getByRole('link', { name: 'コンテストを見る' });
  await link.waitFor({ state: 'visible' });
  if (!(await invitation.evaluate(section => section === section.parentElement.lastElementChild))) {
    throw new Error('Contest invitation is not at the end of Eve');
  }
  if ((await link.boundingBox()).height < 44) throw new Error('Contest invitation link is shorter than 44px');
  await link.click();
  await page.waitForURL(url => url.pathname === '/noah/contests');
}

await step('contest-list-and-detail', async () => {
  await open('/noah/engineering');
  await openContestsFromEve();
  const contest = page.getByRole('link', { name: /規約案を読む|Read draft rules/i }).first();
  const href = await contest.getAttribute('href');
  if (!href) throw new Error('Contests has no public contest detail link');
  await contest.click(); await settle();
  if (!new URL(page.url()).pathname.startsWith('/noah/contests/')) throw new Error('Contest detail did not open');
  return { href };
});

for (const path of [
  '/noah/guides/eve-workshop',
  '/noah/guides/claude-mcp',
  '/noah/guides/agent-gif',
  '/noah/guides/how-to-use-noah',
]) {
  await step(`guide-${path.split('/').at(-1)}`, async () => {
    await open(path);
    if (await page.locator('h1').count() !== 1) throw new Error(`${path}: expected one h1`);
    if (await page.locator('main a[href], #noah-content a[href], main button, #noah-content button').count() < 1) throw new Error(`${path}: no usable next action`);
    return {};
  });
}

await step('mobile-shell-navigation', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open('/noah');
  await page.locator('header a[href="/noah/learn"]').waitFor({ state: 'visible' });
  const bottom = page.locator('nav:visible').filter({ has: page.locator('a[href*="view=saved"]:visible') }).first();
  await bottom.waitFor({ state: 'visible' });
  if (await bottom.getByRole('link', { name: '探す', exact: true }).getAttribute('href') !== '/noah' ||
      await bottom.getByRole('button', { name: '検索' }).count() !== 1 ||
      await bottom.locator('a[href*="view=saved"]').count() !== 1) {
    throw new Error('mobile discovery, search or saved navigation is incomplete');
  }
  await bottom.getByRole('button', { name: '検索' }).click();
  const focused = await page.getByRole('searchbox', { name: 'NoahのAgentを検索' }).evaluate(input => input === document.activeElement);
  if (!focused) throw new Error('mobile search did not focus the Agent search field');
  await page.getByRole('button', { name: '検索を閉じる' }).click();
  await page.getByRole('button', { name: /^(メニュー|menu)$/i }).click();
  const account = page.locator('[popover]:popover-open').filter({ has: page.locator('a[href="/noah/community"]') }).first();
  await account.waitFor({ state: 'visible' });
  for (const href of ['/noah/community', '/noah/blog']) {
    if (await account.locator(`a[href="${href}"]`).count() < 1) throw new Error(`mobile account menu is missing ${href}`);
  }
  if (await account.locator('a[href="/noah/contests"]').count()) throw new Error('Contest link remains in the account menu');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  if (overflow) throw new Error('390px page overflows horizontally');
  await account.getByRole('link', { name: 'Eve', exact: true }).click();
  await page.waitForURL(url => url.pathname === '/noah/engineering');
  await openContestsFromEve();
  return {};
});

await browser.close();
const report = { status: results.every(result => result.status === 'PASS') ? 'PASS' : 'FAIL', origin, checkedAt: new Date().toISOString(), results };
console.log(JSON.stringify(report, null, 2));
if (report.status !== 'PASS') process.exitCode = 1;
