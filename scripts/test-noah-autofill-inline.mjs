/**
 * Noah 自動入力の拡張機能（試作）の「欄の下の候補」と「送らずに離れたフォームから覚える」を、本物の Chrome で確かめる。
 * 画面は tests/fixtures/noah-autofill の試験用フォーム（作り物）。外へは通信しない。値は全部、作り物。
 *
 *   NOAH_PLAYWRIGHT_PACKAGE=<playwright-core の絶対パス> NOAH_CHROME_PATH=<Chrome for Testing か Chromium> \
 *   NOAH_TEST_OUTPUT=<Git の外の出力先> node scripts/test-noah-autofill-inline.mjs
 *
 * 候補は閉じた shadow root の中にあるので、ページのスクリプトからは押せない。試験は、Chrome の開発者向けの口（CDP）で
 * ボタンの位置を調べ、その位置を本物のマウスで押す（本人が押すのと同じ isTrusted のクリック）。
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
const extension = path.join(output, 'extension-inline');
const profile = path.join(output, 'chrome-profile-inline');
await rm(profile, { recursive: true, force: true });
execFileSync(process.execPath, [path.join(root, 'toolkits/noah-autofill-extension/build.mjs'), extension], { stdio: 'pipe' });

const fixtures = { '/signup': 'signup-ja.html', '/travel': 'travel-en.html', '/steps': 'steps-ja.html' };
/** 作り物の本人。実在の人・番号ではない。 */
const basic = {
  fullName: '試験 花子', familyName: '試験', givenName: '花子', fullNameKana: 'シケン ハナコ', familyNameKana: 'シケン', givenNameKana: 'ハナコ',
  familyNameRoman: 'SHIKEN', givenNameRoman: 'HANAKO', email: 'hanako@example.test', phone: '090-0000-1234', postalCode: '1000001',
  prefecture: '東京都', city: '千代田区', addressLine1: '試験町1-2-3', addressLine2: 'テストビル101', birthDate: '1990-04-05',
};
const sensitive = { passportNumber: 'TS0000001', passportIssueDate: '2020-06-07', passportExpiryDate: '2030-06-07', passportCountry: 'JP', nationality: 'JP' };

const context = await chromium.launchPersistentContext(profile, {
  executablePath: process.env.NOAH_CHROME_PATH || '/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  headless: true, viewport: { width: 1280, height: 900 }, locale: 'ja-JP',
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
const report = {};
const errors = [];
let connected = false;
let companionReads = 0;
let paused = false;
const companionScope = 'synthetic-companion-owner';

try {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.protocol === 'chrome-extension:') return route.continue();
    if (url.href === 'https://avoado.si/api/noah/profile?view=companion-autofill') {
      assert.ok(connected, 'companion is read only after explicit connection');
      companionReads++;
      const header = route.request().headers()['x-rock-owner-scope'];
      if (paused) return route.fulfill({ status: 403, json: {} });
      if (!header) return route.fulfill({ json: { ownerScope: companionScope } });
      assert.equal(header, companionScope);
      return route.fulfill({ json: { ownerScope: companionScope, fields: { name: '相棒 太郎', email: 'companion@example.test' } } });
    }
    if (url.pathname === '/english-register' && url.hostname.endsWith('.example.test')) {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html>
        <html lang="en"><meta charset="utf-8"><title>Registration test</title>
        <form action="#submitted">
          <label>Name <input name="full" autocomplete="name"></label>
          <label>Telephone <input name="telephone" autocomplete="tel"></label>
          <label>Passport Number <input name="passport"></label>
          <label>Password <input type="password" name="password"></label>
          <input name="invisible" autocomplete="email" hidden>
          <button type="submit">Submit</button>
        </form></html>` });
    }
    const file = fixtures[url.pathname];
    if (!file || !url.hostname.endsWith('.example.test')) return route.abort();
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body: await readFile(path.join(root, 'tests/fixtures/noah-autofill', file)) });
  });
  const worker = async () => context.serviceWorkers()[0] ?? context.waitForEvent('serviceworker');
  const store = async (local, session) => (await worker()).evaluate(async ([local, session]) => {
    await chrome.storage.local.clear();
    await chrome.storage.session.clear();
    await chrome.storage.local.set(local);
    if (session) await chrome.storage.session.set(session);
  }, [local, session]);
  const stored = async () => (await worker()).evaluate(async () => ({ local: await chrome.storage.local.get(null), session: await chrome.storage.session.get(null) }));
  const values = page => page.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('input, select')).map(e => [e.name, e.type === 'checkbox' ? e.checked : e.value])));
  const chipState = page => page.evaluate(() => document.querySelector('[data-noah-autofill]')?.getAttribute('data-noah-autofill') ?? null);
  const waitChip = (page, state) => page.waitForFunction(state => document.querySelector('[data-noah-autofill]')?.getAttribute('data-noah-autofill') === state, state, { timeout: 5000 });
  const open = async (url, width = 1280) => {
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(`${url}: ${e.message}`));
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url);
    return page;
  };

  /** 閉じた shadow root の中のボタンを、文字で探して、画面の上の中心の位置を返す（CDP は閉じた shadow root も読める）。 */
  async function buttonCenter(page, label) {
    const cdp = await context.newCDPSession(page);
    try {
      const { root: doc } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
      const text = node => (node.nodeType === 3 ? node.nodeValue : (node.children ?? []).map(text).join(''));
      let found = null;
      const walk = node => {
        if (found) return;
        if (node.nodeName === 'BUTTON' && text(node).includes(label)) found = node;
        for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) walk(child);
      };
      walk(doc);
      if (!found) throw Error(`button not found: ${label}`);
      const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: found.backendNodeId });
      const [x1, y1, , , x3, y3] = model.border;
      return { x: (x1 + x3) / 2, y: (y1 + y3) / 2 };
    } finally {
      await cdp.detach();
    }
  }
  const press = async (page, label) => {
    const { x, y } = await buttonCenter(page, label);
    await page.mouse.click(x, y);
  };
  const empty = { sei: '', mei: '', sei_kana: '', mei_kana: '', zip1: '', zip2: '', city: '', banchi: '', building: '', tel1: '', tel2: '', tel3: '', email: '', email2: '' };
  const pick = (got, keys) => Object.fromEntries(keys.map(key => [key, got[key]]));

  await store({ settings: { consented: true, enabled: true, learnBasic: true, inlineSuggest: true }, vault: basic }, { vault: sensitive });

  // 1. 会員登録: 欄を押すと候補が出る。ページのスクリプトからは中身を読めず、押せない。本物のクリックでフォーム全体に入る。
  for (const width of [390, 1280]) {
    const page = await open('https://forms.example.test/signup', width);
    await page.locator('[name=sei]').click();
    await waitChip(page, 'offer');
    const fromPage = await page.evaluate(() => {
      const host = document.querySelector('[data-noah-autofill]');
      const box = host.getBoundingClientRect();
      // ページが作ったクリックでは入らない。
      host.click();
      host.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: box.x + 40, clientY: box.y + 30 }));
      return { shadow: host.shadowRoot, text: host.textContent, left: box.left, right: box.right, width: innerWidth };
    });
    assert.equal(fromPage.shadow, null, 'the page must not reach the shadow root');
    assert.equal(fromPage.text, '', 'the page must not read the suggestion');
    assert.ok(fromPage.left >= 16 && fromPage.right <= fromPage.width - 16, `the suggestion stays inside the screen at ${width}px`);
    assert.deepEqual(pick(await values(page), Object.keys(empty)), empty, 'a click made by the page fills nothing');
    await page.screenshot({ path: path.join(output, `inline-offer-${width}.png`) });
    await page.waitForTimeout(600);
    await press(page, 'Noah で入れる');
    await waitChip(page, 'done');
    const got = await values(page);
    assert.deepEqual(got, {
      sei: '試験', mei: '花子', sei_kana: 'シケン', mei_kana: 'ハナコ', zip1: '100', zip2: '0001', pref: '13', city: '千代田区', banchi: '試験町1-2-3', building: 'テストビル101',
      tel1: '090', tel2: '0000', tel3: '1234', email: 'hanako@example.test', email2: 'hanako@example.test', by: '1990', bm: '4', bd: '5', pw: '', mail_magazine: false,
      trap_display_none: '', trap_opacity: '', trap_offscreen: '', trap_tiny: '', trap_aria_hidden: '',
    });
    assert.equal(await page.evaluate(() => window.appState.email), 'hanako@example.test');
    await page.screenshot({ path: path.join(output, `inline-done-${width}.png`) });
    // 入った値から覚え直さない（Agent が入れた値は、本人が打った値ではない）。
    await page.waitForTimeout(500);
    assert.deepEqual((await stored()).local.pending ?? [], []);
    await page.close();
  }
  report.offer = 'chip on focus, unreadable and unclickable from the page, 18 fields after a real click (390px and 1280px)';

  // Only an actual interaction on the approved origin can fill ordinary fields.
  {
    const origin = 'https://forms.example.test';
    const travelUrl = origin + '/travel';
    const page = await open(travelUrl);
    const extensionHost = new URL((await worker()).url()).host;
    const tabId = await (await worker()).evaluate(async url => (await chrome.tabs.query({ url }))[0]?.id, travelUrl);
    assert.ok(tabId);
    const popup = await open(`chrome-extension://${extensionHost}/popup.html?tabId=${tabId}`, 390);
    await popup.locator('#site-controls summary').click();
    await popup.locator('#auto-fill-site').check();
    await popup.locator('#auto-fill-site:enabled').waitFor();
    assert.deepEqual((await stored()).local.settings.autoFillOrigins, [origin]);
    await popup.close();
    await page.bringToFront();
    await page.locator('[name=family]').evaluate(e => { e.focus(); e.click(); });
    assert.equal((await values(page)).family, '');
    await page.locator('[name=family]').click();
    await page.waitForFunction(() => document.querySelector('[name=family]').value === 'SHIKEN');
    assert.equal((await values(page)).pp_no, '');
    assert.equal(await chipState(page), null);
    await page.close();

    const other = await open('https://other.example.test/signup');
    await other.locator('[name=sei]').click();
    await waitChip(other, 'offer');
    assert.equal((await values(other)).sei, '');
    await other.close();

    const signup = await open(origin + '/signup', 390);
    await signup.keyboard.press('Tab');
    await signup.waitForFunction(() => document.querySelector('[name=sei]').value === '試験');
    assert.equal((await values(signup)).pw, '');
    await signup.close();
    await (await worker()).evaluate(async () => {
      const { settings } = await chrome.storage.local.get('settings');
      await chrome.storage.local.set({ settings: { ...settings, autoFillOrigins: [] } });
    });
    report.automatic = 'site opt-in, real click and Tab filled basic data, an unapproved origin and sensitive fields stayed empty';
  }

  // The previously imported basic Apple name is already spelled in Latin
  // script. Open the approved English page without clicking or focusing a control.
  {
    const origin = 'https://forms.example.test';
    const registration = origin + '/english-register';
    await store({
      settings: { consented: true, enabled: true, inlineSuggest: true },
      vault: { fullName: 'Taro Sources', familyName: 'Sources', givenName: 'Taro', phone: '090-0000-1234', email: 'sample@example.test' },
    }, { vault: sensitive });
    const previous = await open(registration);
    const extensionHost = new URL((await worker()).url()).host;
    const tabId = await (await worker()).evaluate(async url => (await chrome.tabs.query({ url }))[0]?.id, registration);
    const popup = await open(`chrome-extension://${extensionHost}/popup.html?tabId=${tabId}`);
    await popup.locator('#site-controls summary').click();
    await popup.locator('#page-auto-fill-site').check();
    await popup.locator('#page-auto-fill-site:enabled').waitFor();
    assert.deepEqual((await stored()).local.settings.pageAutoFillOrigins, [origin]);
    assert.equal((await values(previous)).full, '');
    await popup.close();
    await previous.close();

    const approved = await open(registration);
    await approved.waitForFunction(() => document.querySelector('[name=full]').value === 'Taro Sources');
    assert.deepEqual(await values(approved), { full: 'Taro Sources', telephone: '09000001234', passport: '', password: '', invisible: '' });
    assert.equal(await approved.evaluate(() => document.activeElement === document.body && !location.hash), true);
    await approved.close();

    const other = await open('https://other.example.test/english-register');
    assert.equal((await values(other)).full, '');
    await other.close();
    await store({ settings: { consented: true, enabled: true, learnBasic: true, inlineSuggest: true }, vault: basic }, { vault: sensitive });
    report.pageAutomatic = 'opening an approved page filled the Latin name and phone with no focus or click';
  }

  // 相棒連携は手動で有効にし、候補を表示した後に再利用を停止しても値を渡さない。
  {
    connected = true;
    const extensionHost = new URL((await worker()).url()).host;
    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionHost}/options.html`);
    await options.getByRole('button', { name: 'Noahの相棒とつなぐ' }).click();
    await options.getByText(/相棒とつながりました/).waitFor();
    assert.equal(companionReads, 1);
    const page = await open('https://forms.example.test/signup', 390);
    await page.locator('[name=sei]').click();
    await waitChip(page, 'offer');
    assert.deepEqual(pick(await values(page), Object.keys(empty)), empty);
    await page.waitForTimeout(600);
    await press(page, 'Noah で入れる');
    await waitChip(page, 'done');
    const got = await values(page);
    assert.deepEqual([got.sei, got.mei, got.email, got.tel1, got.trap_display_none], ['相棒', '太郎', 'companion@example.test', '', '']);
    assert.deepEqual((await stored()).local.vault, basic);
    await page.reload();
    await page.locator('[name=sei]').click();
    await waitChip(page, 'offer');
    paused = true;
    await page.waitForTimeout(600);
    await press(page, 'Noah で入れる');
    await page.waitForFunction(() => !document.querySelector('[data-noah-autofill]'));
    assert.deepEqual(pick(await values(page), Object.keys(empty)), empty);
    assert.ok(companionReads >= 5);
    await options.getByRole('button', { name: '相棒との連携を解除' }).click();
    await options.getByText('相棒との連携を解除しました。').waitFor();
    connected = false;
    await page.close();
    await options.close();
    report.companion = 'explicit linking, own contact available on click only, stopped reuse applies before write';
  }

  // 2. 渡航フォーム: 普通の項目が先。パスポートは、送り先を見せた確かめのボタンを、少し待ってから押した時だけ入る。
  {
    const page = await open('https://forms.example.test/travel');
    await page.locator('[name=family]').click();
    await waitChip(page, 'offer');
    await page.waitForTimeout(600);
    await press(page, 'Noah で入れる');
    await waitChip(page, 'confirm');
    const shownAt = Date.now();
    let got = await values(page);
    assert.deepEqual([got.family, got.given, got.dob_year, got.mail, got.pp_no, got.citizen], ['SHIKEN', 'HANAKO', '1990', 'hanako@example.test', '', '']);
    await page.screenshot({ path: path.join(output, 'inline-confirm-1280.png') });
    // 2 回押し: 確かめのボタンが出てすぐのクリックは受けない。
    await press(page, '確かめて入れる');
    if (Date.now() - shownAt < 800) {
      assert.equal((await values(page)).pp_no, '', 'a click right after the confirmation appears must be ignored');
      report.doubleClick = 'ignored';
    } else {
      report.doubleClick = 'not measured (the click came late)';
    }
    await page.waitForTimeout(1000);
    if ((await chipState(page)) === 'confirm') await press(page, '確かめて入れる');
    await waitChip(page, 'done');
    got = await values(page);
    assert.deepEqual(
      [got.pp_no, got.pp_issuing, got.iss_day, got.iss_month, got.iss_year, got.exp_day, got.exp_month, got.exp_year, got.citizen],
      ['TS0000001', 'JPN', '7', '06', '2020', '7', '06', '2030', 'JPN'],
    );
    assert.deepEqual([got.birth_city, got.p1_family, got.addr1, got.cc, got.cc_exp, got.cc_name], ['', '', '', '', '', '']);
    await page.close();
    report.travel = 'basic first, passport only after the delayed confirmation';
  }

  // 3. 細工: ページが候補を透明にしたら、候補は消え、そのページでは押しても入らない・もう出さない。
  {
    const page = await open('https://forms.example.test/signup');
    await page.locator('[name=sei]').click();
    await waitChip(page, 'offer');
    const { x, y } = await buttonCenter(page, 'Noah で入れる');
    await page.evaluate(() => document.querySelector('[data-noah-autofill]').style.setProperty('opacity', '0', 'important'));
    await page.waitForTimeout(700);
    assert.equal(await chipState(page), null, 'a tampered suggestion is removed');
    await page.mouse.click(x, y);
    await page.locator('[name=mei]').click();
    await page.waitForTimeout(800);
    assert.equal(await chipState(page), null, 'no more suggestions on a page that tampered once');
    assert.equal((await values(page)).sei, '');
    await page.close();
    report.tamperOpacity = 'removed, never filled';
  }

  // 4. 細工: 押しても下へ通り抜ける不透明な板を、候補の上に重ねる。ブラウザが「見えていない」と言うので、押しても入らない。
  {
    const page = await open('https://forms.example.test/signup');
    await page.locator('[name=sei]').click();
    await waitChip(page, 'offer');
    await page.evaluate(() => {
      const box = document.querySelector('[data-noah-autofill]').getBoundingClientRect();
      const cover = document.createElement('div');
      cover.style.cssText = `position:absolute;left:${box.left + scrollX}px;top:${box.top + scrollY}px;width:${box.width}px;height:${box.height}px;background:#fff;z-index:2147483647;pointer-events:none`;
      document.documentElement.appendChild(cover);
    });
    await page.waitForTimeout(700);
    await press(page, 'Noah で入れる');
    await page.waitForTimeout(500);
    assert.equal((await values(page)).sei, '', 'a covered suggestion must not fill');
    // 板を外すと、同じ押し方で入る（止めたのは「覆われていた」ことだけ）。
    await page.evaluate(() => document.documentElement.lastElementChild.remove());
    await page.waitForTimeout(500);
    await press(page, 'Noah で入れる');
    await waitChip(page, 'done');
    assert.equal((await values(page)).sei, '試験');
    await page.close();
    report.tamperCover = 'covered suggestion did not fill; the same click works once the cover is gone';
  }

  // 4b. 細工: マウスが候補の上に来た瞬間に板を重ね、すぐ押させる（ブラウザの知らせが届く前の隙を狙う）。押しても入らない。
  {
    const page = await open('https://forms.example.test/signup');
    await page.locator('[name=sei]').click();
    await waitChip(page, 'offer');
    await page.evaluate(() => {
      const host = document.querySelector('[data-noah-autofill]');
      window.addEventListener('pointermove', event => {
        const box = host.getBoundingClientRect();
        if (window.cover || event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) return;
        window.cover = document.createElement('div');
        window.cover.style.cssText = `position:absolute;left:${box.left + scrollX}px;top:${box.top + scrollY}px;width:${box.width}px;height:${box.height}px;background:#fff;z-index:2147483647;pointer-events:none`;
        document.documentElement.appendChild(window.cover);
      }, true);
    });
    await page.waitForTimeout(700);
    const { x, y } = await buttonCenter(page, 'Noah で入れる');
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
    await page.waitForTimeout(700);
    assert.equal(await page.evaluate(() => !!window.cover), true, 'the cover was placed');
    assert.equal((await values(page)).sei, '', 'a suggestion covered right before the click must not fill');
    await page.close();
    report.tamperLastMoment = 'covered at the last moment: not filled';
  }

  // 4c. 細工: 候補をずっと板で隠しておき（本人には見えない）、ボタンを押し下げた瞬間に板を外す。
  //     押した時には見えていても、押す前から続けて見えていなかったので入らない。人の押し方に合わせ、押してから 120ms で離す。
  {
    const page = await open('https://forms.example.test/signup');
    await page.locator('[name=sei]').click();
    await waitChip(page, 'offer');
    await page.evaluate(() => {
      const box = document.querySelector('[data-noah-autofill]').getBoundingClientRect();
      const cover = document.createElement('div');
      cover.style.cssText = `position:absolute;left:${box.left + scrollX}px;top:${box.top + scrollY}px;width:${box.width}px;height:${box.height}px;background:#fff;z-index:2147483647;pointer-events:none`;
      document.documentElement.appendChild(cover);
      window.addEventListener('pointerdown', () => cover.remove(), { capture: true, once: true });
    });
    await page.waitForTimeout(700);
    const { x, y } = await buttonCenter(page, 'Noah で入れる');
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(120);
    await page.mouse.up();
    await page.waitForTimeout(700);
    assert.equal((await values(page)).sei, '', 'a suggestion uncovered only at the press must not fill');
    await page.close();
    report.tamperUncoverAtPress = 'hidden until the press: not filled';
  }

  // 5. Esc で消える（また押せば出る）。× で閉じたフォームでは、もう出さない。パスワードの欄には出さない。
  {
    const page = await open('https://forms.example.test/signup');
    await page.locator('[name=sei]').click();
    await waitChip(page, 'offer');
    await page.keyboard.press('Escape');
    assert.equal(await chipState(page), null);
    await page.locator('[name=mei]').click();
    await waitChip(page, 'offer');
    await page.waitForTimeout(600);
    await press(page, '×');
    assert.equal(await chipState(page), null);
    await page.locator('[name=sei_kana]').click();
    await page.locator('[name=pw]').click();
    await page.waitForTimeout(800);
    assert.equal(await chipState(page), null, 'no suggestion after closing it for this form, and never on a password field');
    // 打ち始めたら消える。
    const second = await open('https://forms.example.test/signup');
    await second.locator('[name=city]').click();
    await waitChip(second, 'offer');
    await second.keyboard.type('み');
    await second.waitForTimeout(200);
    assert.equal(await chipState(second), null, 'typing hides the suggestion');
    await page.close();
    await second.close();
    report.closeAndKeys = 'Escape hides, close button dismisses for the form, typing hides, no chip on passwords';
  }

  // 6. OFF の間は、候補を出さない。
  {
    await store({ settings: { consented: true, enabled: false, learnBasic: true, inlineSuggest: true }, vault: basic });
    const page = await open('https://forms.example.test/signup');
    await page.locator('[name=sei]').click();
    await page.waitForTimeout(800);
    assert.equal(await chipState(page), null);
    await page.close();
    report.off = 'no suggestion while OFF';
  }

  // 7. 画面を差し替えるだけの手続き: 送らずに離れた値は、聞かずに保存せず、全部を確かめ待ちに置く。住所の検索のボタンでは覚えない。
  {
    await store({ settings: { consented: true, enabled: true, learnBasic: true, inlineSuggest: false } });
    const page = await open('https://forms.example.test/steps');
    await page.locator('[name=fullname]').pressSequentially('見本 次郎');
    await page.locator('[name=email]').pressSequentially('jiro@example.test');
    await page.locator('[name=zip]').pressSequentially('1500001');
    await page.locator('#lookup').click();
    await page.waitForTimeout(300);
    assert.deepEqual((await stored()).local.pending ?? [], [], 'the address lookup button is not a submission');
    await page.locator('[name=city]').pressSequentially('渋谷区');
    await page.locator('#away').click();
    await page.locator('#away-done').waitFor();
    await page.waitForTimeout(600);
    const state = await stored();
    assert.equal(state.local.vault, undefined, 'values left without submitting are never saved silently');
    assert.deepEqual(state.local.pending.map(p => [p.key, p.value, p.host]).sort(), [
      ['city', '渋谷区', 'forms.example.test'], ['email', 'jiro@example.test', 'forms.example.test'],
      ['fullName', '見本 次郎', 'forms.example.test'], ['postalCode', '1500001', 'forms.example.test'],
    ]);
    await page.close();
    report.leave = 'left without submitting: 4 values waiting for the person, none saved';
  }

  // 8. 「次へ」のボタン（type=button）で進む手続きは、送ったのと同じに扱う（普通の新しい値は保存）。
  {
    await store({ settings: { consented: true, enabled: true, learnBasic: true, inlineSuggest: false } });
    const page = await open('https://forms.example.test/steps');
    await page.locator('[name=fullname]').pressSequentially('見本 次郎');
    await page.locator('[name=email]').pressSequentially('jiro@example.test');
    await page.locator('#next').click();
    await page.locator('#done').waitFor();
    await page.waitForTimeout(600);
    const state = await stored();
    assert.deepEqual(state.local.vault, { fullName: '見本 次郎', email: 'jiro@example.test' });
    assert.deepEqual(state.local.pending ?? [], []);
    await page.close();
    report.next = 'a 次へ button counts as sending: new basic values saved';
  }

  assert.deepEqual(errors, []);
  await writeFile(path.join(output, 'inline-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ok: true, report }));
} finally {
  await context.close();
}
