/**
 * Noah 自動入力の拡張機能（試作）を、本物の Chrome に入れて確かめる。
 * 画面は tests/fixtures/noah-autofill の試験用フォーム（作り物）。外へは通信しない。値は全部、作り物。
 *
 *   NOAH_PLAYWRIGHT_PACKAGE=<playwright-core の絶対パス> NOAH_CHROME_PATH=<Chrome for Testing か Chromium> \
 *   NOAH_TEST_OUTPUT=<Git の外の出力先> node scripts/test-noah-autofill-extension.mjs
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

const fixtures = { '/signup': 'signup-ja.html', '/travel': 'travel-en.html' };
/** 作り物の本人。実在の人・番号ではない。建物名はわざと入れない（後で覚えさせる）。 */
const person = {
  familyName: '試験', givenName: '花子', familyNameKana: 'しけん', givenNameKana: 'はなこ', familyNameRoman: 'shiken', givenNameRoman: 'hanako',
  email: 'hanako@example.test', phone: '090-0000-1234', postalCode: '100-0001', prefecture: '東京', city: '千代田区', addressLine1: '試験町1-2-3',
  birthDate: '1990/4/5', passportNumber: 'ts0000001', passportIssueDate: '2020-06-07', passportExpiryDate: '2030-06-07', passportCountry: '日本', nationality: 'Japan',
};

const context = await chromium.launchPersistentContext(profile, {
  executablePath: process.env.NOAH_CHROME_PATH || '/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  headless: true, viewport: { width: 1280, height: 900 }, locale: 'ja-JP',
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
const report = {};
try {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.protocol === 'chrome-extension:') return route.continue();
    const file = fixtures[url.pathname];
    if (!file || !url.hostname.endsWith('.example.test')) return route.abort();
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body: await readFile(path.join(root, 'tests/fixtures/noah-autofill', file)) });
  });
  const worker = async () => context.serviceWorkers()[0] ?? context.waitForEvent('serviceworker');
  const id = new URL((await worker()).url()).host;
  const stored = async () => (await worker()).evaluate(async () => ({ local: await chrome.storage.local.get(null), session: await chrome.storage.session.get(null) }));
  const tabIdOf = async url => (await worker()).evaluate(async url => (await chrome.tabs.query({ url }))[0]?.id, url);
  const values = page => page.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('input, select')).map(e => [e.name, e.type === 'checkbox' ? e.checked : e.value])));
  const errors = [];
  const watch = page => page.on('pageerror', e => errors.push(e.message));
  const openPopup = async tabId => {
    const popup = await context.newPage();
    watch(popup);
    await popup.setViewportSize({ width: 360, height: 640 });
    await popup.goto(`chrome-extension://${id}/popup.html?tabId=${tabId}`);
    const controls = popup.locator('#site-controls summary');
    await popup.locator('#consent, #toggle').waitFor();
    if (await controls.count()) await controls.click();
    return popup;
  };

  // 1. 登録情報の画面: 書いた値が形をそろえて保存され、形が合わない値は保存されない。
  const options = await context.newPage();
  watch(options);
  await options.goto(`chrome-extension://${id}/options.html`);
  const card = [
    'BEGIN:VCARD', 'VERSION:3.0', 'FN:試験 花子', 'N:試験;花子;;;',
    'item1.EMAIL;TYPE=WORK:other@example.test', 'EMAIL;TYPE=INTERNET,PREF:hanako@example.test',
    'TEL;TYPE=CELL:090-0000-1234', 'ADR;TYPE=HOME:;;試験町1-2-3;千代田区;東京;100-0001;Japan',
    'NOTE:do not import notes', 'END:VCARD',
  ].join('\r\n');
  const chooseCard = buffer => options.locator('input[type=file]').setInputFiles({
    name: 'my-card.vcf', mimeType: 'text/vcard', buffer: Buffer.from(buffer),
  });
  await options.setViewportSize({ width: 390, height: 850 });
  await options.getByText('連絡先ファイルを使う', { exact: true }).click();
  await chooseCard(card);
  await options.getByText('連絡先を下の欄に反映しました。', { exact: false }).waitFor();
  assert.equal(await options.locator('[name=fullName]').inputValue(), '試験 花子');
  assert.equal(await options.locator('[name=email]').inputValue(), 'hanako@example.test');
  assert.equal(await options.locator('[name=postalCode]').inputValue(), '1000001');
  assert.equal((await stored()).local.vault, undefined);
  assert.equal(await options.evaluate(() => document.documentElement.scrollWidth), 390);
  await options.screenshot({ path: path.join(output, 'options-import-390.png') });
  await chooseCard(card + '\r\n' + card);
  await options.getByText('1人分の連絡先', { exact: false }).waitFor();
  await options.locator('[name=fullName]').fill('');
  await options.setViewportSize({ width: 1280, height: 900 });
  for (const [key, value] of Object.entries(person)) {
    if (key !== 'email') await options.locator(`[name=${key}]`).fill(value);
  }
  await options.locator('[name=bankNumber]').fill('abc');
  await options.locator('#save').click();
  await options.getByText('1 個の項目を保存できませんでした').waitFor();
  assert.equal(await options.locator('[name=bankNumber]').getAttribute('aria-invalid'), 'true');
  let state = await stored();
  assert.deepEqual(state.local.vault, {
    familyName: '試験', givenName: '花子', familyNameKana: 'シケン', givenNameKana: 'ハナコ', familyNameRoman: 'SHIKEN', givenNameRoman: 'HANAKO',
    email: 'hanako@example.test', phone: '090-0000-1234', postalCode: '1000001', prefecture: '東京都', city: '千代田区', addressLine1: '試験町1-2-3', birthDate: '1990-04-05',
  });
  assert.deepEqual(state.session.vault, { passportNumber: 'TS0000001', passportIssueDate: '2020-06-07', passportExpiryDate: '2030-06-07', passportCountry: 'JP', nationality: 'JP' });
  assert.doesNotMatch(JSON.stringify(state.local), /TS0000001/, 'passport items must not be written to disk storage');
  await options.screenshot({ path: path.join(output, 'options-1280.png'), fullPage: true });
  report.options = 'saved 13 basic + 5 sensitive, rejected 1 malformed';

  // 2. 同意の前は、何も入れない。同意して押すと、会員登録の画面に入る。
  const signup = await context.newPage();
  watch(signup);
  await signup.goto('https://forms.example.test/signup');
  const signupTab = await tabIdOf('https://forms.example.test/signup');
  assert.ok(signupTab, 'the extension must see the tab');
  let popup = await openPopup(signupTab);
  await popup.locator('#consent').waitFor();
  assert.equal((await values(signup)).sei, '');
  await popup.screenshot({ path: path.join(output, 'popup-consent.png') });
  await popup.locator('#consent').click();
  for (const width of [390, 1280]) {
    await popup.setViewportSize({ width, height: 740 });
    const sizing = await popup.locator('.connection-panel').evaluate(panel => {
      const switchButton = panel.querySelector('button');
      const { width, height } = switchButton.getBoundingClientRect();
      return { width, height, popupWidth: panel.getBoundingClientRect().width, overflow: document.documentElement.scrollWidth > innerWidth, background: getComputedStyle(panel).backgroundImage };
    });
    assert.deepEqual([sizing.width, sizing.height, sizing.popupWidth, sizing.overflow], [116, 116, 360, false]);
    assert.match(sizing.background, /connection-background\.jpg/);
    await popup.locator('body').screenshot({ path: path.join(output, `popup-connection-${width}.png`) });
  }
  await popup.locator('#site-controls summary').click();
  await popup.locator('#fill').click();
  await popup.locator('#result').waitFor();
  assert.match(await popup.locator('#result').innerText(), /17 個の欄に入れました/);
  assert.match(await popup.locator('#site').innerText(), /forms\.example\.test/);
  let got = await values(signup);
  assert.deepEqual(got, {
    sei: '試験', mei: '花子', sei_kana: 'シケン', mei_kana: 'ハナコ', zip1: '100', zip2: '0001', pref: '13', city: '千代田区', banchi: '試験町1-2-3', building: '',
    tel1: '090', tel2: '0000', tel3: '1234', email: 'hanako@example.test', email2: 'hanako@example.test', by: '1990', bm: '4', bd: '5', pw: '', mail_magazine: false,
    trap_display_none: '', trap_opacity: '', trap_offscreen: '', trap_tiny: '', trap_aria_hidden: '',
  });
  assert.equal(await signup.evaluate(() => window.appState.email), 'hanako@example.test');
  await popup.screenshot({ path: path.join(output, 'popup-filled.png') });
  await popup.close();
  report.signup = '17 fields filled including the email imported from a vCard, 5 hidden traps and the password untouched';
  const agentSwitch = options.getByRole('switch', { name: 'Nöah 登録Agent' });
  await options.locator('#toggle[aria-checked=true]').waitFor();
  await agentSwitch.click();
  await options.locator('#toggle[aria-checked=false]').waitFor();
  assert.equal((await stored()).local.settings.enabled, false);
  await agentSwitch.click();
  await options.locator('#toggle[aria-checked=true]').waitFor();
  assert.equal((await stored()).local.settings.enabled, true);
  report.agentSwitch = 'settings logo switched the existing registration Agent off and back on';
  const [download] = await Promise.all([
    options.waitForEvent('download'),
    options.getByRole('button', { name: 'Agent設定を書き出す（JSON）' }).click(),
  ]);
  assert.equal(download.suggestedFilename(), 'noah-agent.json');
  assert.deepEqual(JSON.parse(await readFile(await download.path(), 'utf8')), {
    schemaVersion: 1, name: 'Nöah', kind: 'chrome-autofill',
    settings: { enabled: true, learnBasic: true, inlineSuggest: true, companionConnected: false },
  });
  report.agentExport = 'JSON download contained only the feature switches and connection status';

  await options.evaluate(() => {
    chrome.permissions.request = async ({ permissions }) => permissions.includes('nativeMessaging');
    chrome.runtime.sendNativeMessage = async (host, request) => {
      if (host !== 'si.avoado.noah.contacts' || request.type !== 'read-my-card') throw new Error('unexpected host request');
      return { status: 'ok', values: { fullName: '連絡 試験', email: 'apple-card@example.test', passportNumber: 'ignored' } };
    };
  });
  await options.getByRole('button', { name: '自分のカードを読み込んで保存' }).click();
  await options.getByText('自分のカードから 2 項目を保存しました。').waitFor();
  assert.equal(await options.locator('[name=email]').inputValue(), 'apple-card@example.test');
  state = await stored();
  assert.equal(state.local.vault.email, 'apple-card@example.test');
  assert.equal(state.local.vault.phone, '090-0000-1234');
  assert.equal(state.session.vault.passportNumber, 'TS0000001');
  await (await worker()).evaluate(async () => {
    const { vault } = await chrome.storage.local.get('vault');
    delete vault.fullName;
    await chrome.storage.local.set({ vault: { ...vault, email: 'hanako@example.test' } });
  });
  report.appleContacts = 'one click applied a synthesized native reply, preserving fields absent from My Card and all sensitive fields';

  // 3. 渡航フォーム: 普通の項目だけ先に入る。パスポートは、送り先を見せて、本人が押してから入る。
  const travel = await context.newPage();
  watch(travel);
  await travel.goto('https://forms.example.test/travel');
  popup = await openPopup(await tabIdOf('https://forms.example.test/travel'));
  await popup.locator('#fill').click();
  await popup.locator('#waiting').waitFor();
  got = await values(travel);
  assert.deepEqual([got.family, got.given, got.dob_year, got.mail, got.pp_no, got.citizen], ['SHIKEN', 'HANAKO', '1990', 'hanako@example.test', '', '']);
  const waiting = await popup.locator('#waiting').innerText();
  assert.match(waiting, /送り先: forms\.example\.test/);
  assert.match(waiting, /パスポート番号/);
  assert.doesNotMatch(await popup.locator('body').innerText(), /TS0000001/, 'the popup must not show the value before the person confirms');
  await popup.screenshot({ path: path.join(output, 'popup-confirm.png') });
  await popup.locator('#confirm').click();
  await popup.locator('#waiting').waitFor({ state: 'detached' });
  got = await values(travel);
  assert.deepEqual(
    [got.pp_no, got.pp_issuing, got.iss_day, got.iss_month, got.iss_year, got.exp_day, got.exp_month, got.exp_year, got.citizen],
    ['TS0000001', 'JPN', '7', '06', '2020', '7', '06', '2030', 'JPN'],
  );
  assert.deepEqual([got.birth_city, got.p1_family, got.addr1, got.cc, got.cc_exp, got.cc_name], ['', '', '', '', '', '']);
  assert.match(await popup.locator('#result').innerText(), /15 個の欄に入れました/);
  await popup.close();
  await travel.close();
  report.travel = '6 basic fields first, 9 passport fields only after the confirmation';

  // 4. 覚える: 本人が打って送ったフォームから。新しい項目（建物名）は保存、保存済みと違う値（メール）は確かめ待ち。
  const second = await context.newPage();
  watch(second);
  await second.goto('https://forms.example.test/signup');
  await second.locator('[name=building]').pressSequentially('テストビル101');
  await second.locator('[name=email]').press('ControlOrMeta+A');
  await second.locator('[name=email]').pressSequentially('new@example.test');
  await second.locator('[name=pw]').pressSequentially('not-a-real-secret');
  await second.locator('button[type=submit]').click();
  await second.waitForTimeout(500);
  state = await stored();
  assert.equal(state.local.vault.addressLine2, 'テストビル101');
  assert.equal(state.local.vault.email, 'hanako@example.test', 'a changed value must wait for the person');
  assert.deepEqual(state.local.pending.map(p => [p.key, p.value, p.current, p.host]), [['email', 'new@example.test', 'hanako@example.test', 'forms.example.test']]);
  assert.doesNotMatch(JSON.stringify(state), /not-a-real-secret/, 'passwords must never reach the extension storage');
  popup = await openPopup(await tabIdOf('https://forms.example.test/signup'));
  await popup.locator('#pending').waitFor();
  assert.match(await popup.locator('#pending').innerText(), /new@example\.test[\s\S]*今の登録: hanako@example\.test/);
  await popup.screenshot({ path: path.join(output, 'popup-pending.png') });
  await popup.locator('[data-accept=email]').click();
  await popup.locator('#pending').waitFor({ state: 'detached' });
  state = await stored();
  assert.equal(state.local.vault.email, 'new@example.test');
  assert.deepEqual(state.local.pending, []);
  report.learn = 'new building saved, changed e-mail asked then accepted, password never stored';

  // 5. OFF: 入れない・覚えない。
  await popup.locator('#toggle').click();
  await popup.locator('#toggle[aria-checked=false]').waitFor();
  assert.equal(await popup.locator('#fill').isDisabled(), true);
  await popup.close();
  const third = await context.newPage();
  watch(third);
  await third.goto('https://forms.example.test/signup');
  await third.locator('[name=city]').pressSequentially('みほん市');
  await third.locator('button[type=submit]').click();
  await third.waitForTimeout(500);
  state = await stored();
  assert.equal(state.local.vault.city, '千代田区');
  assert.deepEqual(state.local.pending, []);
  report.off = 'nothing filled, nothing learned';

  // 6. 全部消す: 2 回押して消える。
  await options.reload();
  await options.locator('#clear').click();
  await options.locator('#clear').click();
  await options.getByText('全部消しました。').waitFor();
  state = await stored();
  assert.equal(state.local.vault, undefined);
  assert.equal(state.session.vault, undefined);
  report.clear = 'both stores emptied';

  // 7. ロゴの一括切り替え。ChromeのページとNöahの同一オリジン経由の書き込みを実際に通す。
  const ownerScope = 'owner-v1:' + 'a'.repeat(64);
  let power = { ownerScope, paused: false, revision: 1 };
  let writes = 0;
  await context.route('https://avoado.si/noah/preferences?view=network', route =>
    route.fulfill({ contentType: 'text/html', body: '<title>Nöah 接続の管理</title>' }));
  const powerRoute = async route => {
    const request = route.request();
    const headers = await request.allHeaders();
    if (headers['x-rock-owner-scope'] && headers['x-rock-owner-scope'] !== ownerScope) {
      return route.fulfill({ status: 409, json: { error: 'owner changed' } });
    }
    if (request.method() === 'POST') {
      const { paused, revision } = request.postDataJSON();
      assert.equal(headers.origin, 'https://avoado.si');
      assert.equal(headers['x-rock-owner-scope'], ownerScope);
      assert.equal(revision, power.revision);
      power = { ...power, paused, revision: revision + 1 };
      writes++;
    }
    await route.fulfill({ json: power });
  };
  const powerURL = 'https://avoado.si/api/noah/profile/agent-power';
  await context.route(powerURL, powerRoute);
  popup = await openPopup(await tabIdOf('https://forms.example.test/signup'));
  await popup.route(powerURL, route => route.fulfill({ status: 401 }));
  await popup.getByRole('button', { name: '接続したAgentも管理' }).click();
  await popup.getByText('接続したAgentのみオン').waitFor();
  assert.equal(writes, 0);
  const master = popup.getByRole('switch', { name: 'NöahのAgentを一括切り替え' });
  await master.click();
  await popup.getByText('接続したAgentはオフ').waitFor();
  assert.equal(await master.getAttribute('aria-checked'), 'false');
  assert.equal(power.paused, true);
  assert.equal((await stored()).local.settings.enabled, false);
  await master.click();
  await popup.getByText('接続したAgentはオン').waitFor();
  assert.equal(await master.getAttribute('aria-checked'), 'true');
  assert.equal(power.paused, false);
  assert.equal((await stored()).local.settings.enabled, true);
  assert.equal(writes, 2);
  report.master = 'one logo stops/resumes registration and connected agents through the same-origin Nöah bridge';

  assert.deepEqual(errors, []);
  await writeFile(path.join(output, 'extension-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ok: true, report }));
} finally {
  await context.close();
}
