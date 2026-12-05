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
    if (outDir) await page.screenshot({ path: join(outDir, `${String(results.length + 1).padStart(2, '0')}-${name.replace(/[^a-z0-9]+/gi, '-')}.png`), fullPage: true });
    results.push({ name, status: 'PASS', path: new URL(page.url()).pathname, ...details });
  } catch (error) {
    results.push({ name, status: 'FAIL', path: new URL(page.url()).pathname, error: String(error).slice(0, 500) });
  }
}

await step('home-community-detail-author-md-back', async () => {
  await open('/noah');
  for (const href of ['/noah/community', '/noah/blog', '/noah/contests']) {
    if (await page.locator(`header a[href="${href}"]`).count() < 1) throw new Error(`header is missing ${href}`);
  }
  const section = page.locator('[data-noah-community-projects], section:has-text("EXPLORE COMMUNITY PROJECTS"), section:has-text("Explore Community Projects")').first();
  await section.waitFor({ state: 'visible', timeout: 10_000 });
  const choices = section.locator('[data-noah-community-choice], button[aria-pressed]');
  if (await choices.count() < 2) throw new Error('Community needs at least two selectable projects');
  const before = await section.locator('[data-agent-id]').first().getAttribute('data-agent-id');
  await choices.nth(1).click();
  await page.waitForTimeout(250);
  if (new URL(page.url()).pathname !== '/noah') throw new Error('selecting a Community project left Home');
  const after = await section.locator('[data-agent-id]').first().getAttribute('data-agent-id');
  if (before && after && before === after) throw new Error('the second Community selection did not change agentId');
  const detail = section.locator('[data-noah-community-detail], a[href*="/noah/ready/agent"], a[href*="/noah/agents/"], a[href*="/noah/discover/agent"]').first();
  const detailHref = await detail.getAttribute('href');
  if (!detailHref) throw new Error('selected Community project has no canonical detail link');
  await detail.click();
  await settle();
  if (new URL(page.url()).pathname === '/noah') throw new Error('Community detail did not open');
  if (await page.locator('video, [data-noah-tutorial-fallback]').count() < 1) throw new Error('detail has neither tutorial video nor text fallback');
  const author = page.locator('a[href^="/noah/u/"]').first();
  const authorHref = await author.getAttribute('href');
  if (authorHref) {
    if (!/^\/noah\/u\/[a-f0-9-]{36}$/.test(authorHref)) throw new Error('public-author link does not use a UUID');
    await author.click();
    await settle();
    if (!new URL(page.url()).pathname.startsWith('/noah/u/')) throw new Error('author profile did not open');
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await settle();
  } else if (await page.getByText(/提供:|Created by|作者/).count() < 1) {
    throw new Error('detail has neither a public-author UUID link nor an author label');
  }
  if (await page.locator('[data-noah-md-diagram], [data-noah-md-text], section:has-text("AgentのMD図")').count() < 1) throw new Error('detail has no MD diagram or text alternative');
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await settle();
  if (new URL(page.url()).pathname !== '/noah') throw new Error('Back did not restore Home');
  return { selectedAgentId: after ?? null, detailHref, authorHref };
});

await step('blog-list-and-article', async () => {
  await open('/noah/blog');
  const article = page.locator('main a[href^="/noah/blog/"]:not([href="/noah/blog/creatorstories"]), #noah-content a[href^="/noah/blog/"]:not([href="/noah/blog/creatorstories"])').first();
  const href = await article.getAttribute('href');
  if (!href || href === '/noah/blog/creatorstories') throw new Error('Blog has no published article link');
  await article.click(); await settle();
  if (!new URL(page.url()).pathname.startsWith('/noah/blog/')) throw new Error('Blog article did not open');
  return { href };
});

await step('contest-list-and-detail', async () => {
  await open('/noah/contests');
  const contest = page.locator('main a[href^="/noah/contests/"], #noah-content a[href^="/noah/contests/"]').first();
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

await browser.close();
const report = { status: results.every(result => result.status === 'PASS') ? 'PASS' : 'FAIL', origin, checkedAt: new Date().toISOString(), results };
console.log(JSON.stringify(report, null, 2));
if (report.status !== 'PASS') process.exitCode = 1;
