/** Runs the Safari extension UI and injected scripts on Chromium with a mocked Safari-native transport. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)(process.env.NOAH_PLAYWRIGHT_PACKAGE ||
  '../toolkits/noah-coconala/node_modules/playwright-core');
const output = process.env.NOAH_TEST_OUTPUT;
assert.ok(output, 'NOAH_TEST_OUTPUT is required');
await mkdir(output, { recursive: true });
const bundle = join(output, 'web-extension');
execFileSync(process.execPath, ['toolkits/noah-ios-autofill/build-web.mjs', bundle]);
const contact = { name: '試験 花子', address: '試験町23番地', email: 'synthetic@example.test', phone: '09000001234' };
const profile = 'https://avoado.si/aries?from=companion';
const external = 'https://forms.example.test/register';
const popupURL = 'https://safari-extension.example.test/popup.html';
const browser = await chromium.launch({
  executablePath: process.env.NOAH_CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
});
const report = [];

try {
  for (const width of [390, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: 'block' });
    let linked = false;
    let posted = 0;
    let stopped = false;
    const injected = new Map();
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === 'https://safari-extension.example.test') {
        const file = url.pathname.slice(1);
        assert.ok(['popup.html', 'popup.js', 'popup.css', 'icon.png', 'connection-background.jpg'].includes(file));
        const body = await readFile(join(bundle, file));
        const contentType = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', jpg: 'image/jpeg' }[file.split('.').at(-1)];
        return route.fulfill({ body, contentType });
      }
      if (url.origin === 'https://avoado.si') {
        if (url.search === '?view=companion-autofill') return route.fulfill({ json: { ownerScope: 'synthetic-scope' } });
        if (url.search === '?view=companion-device') {
          assert.equal(request.method(), 'POST');
          assert.equal(request.headers()['x-rock-owner-scope'], 'synthetic-scope');
          assert.equal(request.headers().origin, 'https://avoado.si');
          posted++;
          return route.fulfill({ json: { token: 'af1.synthetic', expiresAt: Date.now() + 3_600_000 } });
        }
        return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><h1>相棒の登録情報</h1>' });
      }
      if (url.href === external) return route.fulfill({ contentType: 'text/html', body: `
        <!doctype html><html lang="ja"><meta charset="utf-8"><h1>新規登録</h1>
        <form><label>氏名 <input autocomplete="name"></label>
        <label>住所 <input autocomplete="street-address"></label>
        <label>メール <input type="email" autocomplete="email"></label>
        <label>電話番号 <input type="tel" autocomplete="tel"></label>
        <label>所属 <input autocomplete="organization" value="保持する値"></label>
        <label>パスワード <input type="password" autocomplete="new-password"></label>
        <input autocomplete="email" hidden></form></html>` });
      return route.abort();
    });
    const tab = await context.newPage();
    await tab.addInitScript(() => {
      window.browser = { runtime: { id: 'mock-safari', onMessage: { addListener(listener) {
        window.receiveFromExtension = message => new Promise(resolve => {
          const returned = listener(message, { id: 'mock-safari' }, resolve);
          if (returned !== true) resolve(null);
        });
      } } } };
    });
    tab.on('framenavigated', () => injected.clear());
    const popup = await context.newPage();
    const errors = [];
    popup.on('pageerror', error => errors.push(error.message));
    await popup.exposeBinding('sendToSafari', async (_source, action, args) => {
      switch (action) {
        case 'query': return [{ id: 1, url: tab.url() }];
        case 'inject': {
          for (const file of args.files) {
            if (injected.has(file)) continue;
            injected.set(file, true);
            await tab.addScriptTag({ path: join(bundle, file) });
          }
          return [];
        }
        case 'message': return tab.evaluate(message => window.receiveFromExtension(message), args);
        case 'native':
          if (args.type === 'status') return { ok: true, connected: linked };
          if (args.type === 'connect') {
            assert.equal(args.token, 'af1.synthetic');
            linked = true;
            return { ok: true };
          }
          if (args.type === 'disconnect') {
            linked = false;
            return { ok: true };
          }
          if (args.type === 'read') return linked && !stopped ? { ok: true, fields: contact } : { ok: false };
          throw Error('unexpected native operation');
        default: throw Error('unexpected Safari operation');
      }
    });
    await popup.addInitScript(() => {
      const send = (type, args) => window.sendToSafari(type, args);
      window.browser = {
        runtime: { sendNativeMessage: (_id, args) => send('native', args) },
        tabs: { query: () => send('query'), sendMessage: (_id, args) => send('message', args) },
        scripting: { executeScript: args => send('inject', args) },
      };
    });
    await tab.goto(profile);
    const background = popup.waitForResponse(response => response.url().endsWith('/connection-background.jpg') && response.ok());
    await popup.goto(popupURL);
    await background;
    assert.match(await popup.locator('main').evaluate(element => getComputedStyle(element).backgroundImage), /connection-background\.jpg/);
    const power = popup.getByRole('switch', { name: '相棒との接続' });
    await popup.getByRole('switch', { checked: false }).waitFor();
    await popup.waitForFunction(() => document.querySelector('#power img').naturalWidth > 0);
    const bounds = await power.boundingBox();
    assert.equal(bounds.x + bounds.width / 2, width / 2);
    assert.equal(bounds.y + bounds.height / 2, 844 / 2);
    assert.ok(bounds.width >= 44 && bounds.height >= 44);
    assert.equal(await popup.getByRole('button').count(), 0);
    assert.equal(await popup.getByRole('heading').count(), 0);
    await popup.screenshot({ path: join(output, `safari-power-off-${width}.png`) });
    await power.click();
    await popup.getByRole('switch', { checked: true }).waitFor();
    assert.equal(linked, true);
    await popup.screenshot({ path: join(output, `safari-power-on-${width}.png`) });
    await power.click();
    await popup.getByRole('switch', { checked: false }).waitFor();
    assert.equal(linked, false);
    await popup.reload();
    await power.click();
    await popup.getByRole('switch', { checked: true }).waitFor();
    assert.equal(posted, 2);
    await tab.goto(external);
    await popup.reload();
    await popup.getByRole('button', { name: 'Noahで入れる' }).waitFor();
    assert.equal(await popup.locator('main').evaluate(element => getComputedStyle(element).backgroundImage), 'none');
    await popup.getByRole('button', { name: 'Noahで入れる' }).click();
    await popup.getByText(/4項目を入力しました/).waitFor();
    for (const [field, value] of Object.entries(contact)) {
      const hint = { address: 'street-address', phone: 'tel' }[field] ?? field;
      assert.equal(await tab.locator(`input[autocomplete="${hint}"]:visible`).inputValue(), value);
    }
    assert.equal(await tab.locator('input[type=password]').inputValue(), '');
    assert.equal(await tab.locator('input[hidden]').inputValue(), '');
    assert.equal(await tab.locator('input[autocomplete=organization]').inputValue(), '保持する値');
    assert.ok(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(await popup.getByRole('button', { name: 'Noahで入れる' }).evaluate(element => element.offsetHeight >= 44));
    await popup.screenshot({ path: join(output, `safari-popup-${width}.png`) });
    await tab.reload();
    stopped = true;
    await popup.getByRole('button', { name: 'Noahで入れる' }).click();
    await popup.getByText(/登録情報を開けません/).waitFor();
    assert.equal(await tab.locator('input[autocomplete=name]').inputValue(), '');
    await popup.getByRole('button', { name: 'このiPhoneの連携を解除' }).click();
    await popup.getByText('このiPhoneの連携を解除しました。').waitFor();
    assert.equal(linked, false);
    assert.deepEqual(errors, []);
    report.push({ width, paired: posted, filled: 4, stoppedReuseWrites: 0, errors: errors.length });
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
}
console.log(JSON.stringify(report));
