// Verify the guest tour and store against a non-English browser and saved language.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const origin = process.argv[2] ?? 'http://localhost:5194';
const out = process.argv[3];
if (out) mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const width of [390, 1280]) {
    const mobile = width === 390;
    const page = await browser.newPage({
      locale: 'ja-JP', viewport: { width, height: mobile ? 844 : 900 },
      isMobile: mobile, hasTouch: mobile,
    });
    page.setDefaultTimeout(60000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const go = path => page.goto(origin + path, { waitUntil: 'domcontentloaded' });
    const press = locator => mobile ? locator.tap() : locator.click();
    const capture = async (name) => {
      if (out) await page.screenshot({ path: join(out, width + '-' + name + '.png') });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      console.log(width, name, new URL(page.url()).pathname);
    };
    const english = async (name) => {
      await page.waitForFunction(() => document.documentElement.lang === 'en' &&
        document.querySelector('#eye-host')?.lang === 'en' &&
        document.body.innerText.includes('Skip to content'));
      await capture(name);
      assert.doesNotMatch(await page.locator('body').innerText(), /Agent not found/i);
      assert.equal(await page.evaluate(() => localStorage.getItem('noah-language-v1')), 'ja');
      assert.doesNotMatch(await page.locator('body').innerText(), /[ぁ-ヿ一-龥]/u);
    };
    await go('/noah');
    await page.evaluate(() => localStorage.setItem('noah-language-v1', 'ja'));
    await go('/eye');
    await press(page.getByRole('button', { name: /Master key.*click to enter/i }));
    await page.getByRole('heading', { name: 'This is Noah.' }).waitFor();
    await capture('welcome');
    await press(page.locator('#eye-host #tSkip'));
    await page.getByText('Find agents', { exact: true }).first().waitFor({ state: 'attached' });
    const link = page.locator('li[data-agent-pin-id] a[href^="/noah/ready/agent"]').first();
    await link.waitFor();
    await english('home');
    await press(link);
    await press(page.locator('#eye-host #rows .row').filter({ hasText: 'Open this page' }).first());
    await page.waitForURL(u => u.pathname === '/eye/noah/ready/agent' && !!u.searchParams.get('id'));
    const heading = page.locator('[data-noah-fullscreen-detail] h1:visible').first();
    await heading.waitFor();
    await page.getByRole('button', { name: 'Connect', exact: true }).first().waitFor();
    await english('detail');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await heading.waitFor();
    await page.getByRole('button', { name: 'Connect', exact: true }).first().waitFor();
    await english('reload');
    await press(page.locator('#eye-host #bExit'));
    await page.waitForURL(u => u.pathname.startsWith('/noah/'));
    await page.locator('#eye-host').waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.documentElement.lang === 'ja' &&
      localStorage.getItem('noah-language-v1') === 'ja');
    await capture('exit');
    await page.close();
  }
} finally {
  await browser.close();
}
