/**
 * どこでも自動入力を、本物の Chrome の画面で確かめる。
 * 画面は tests/fixtures/noah-autofill の試験用フォーム（作り物）。外へは通信しない。値は全部、作り物。
 *
 *   NOAH_PLAYWRIGHT_PACKAGE=<playwright-core の絶対パス> NOAH_CHROME_PATH=<Chrome> \
 *   NOAH_TEST_OUTPUT=<Git の外の出力先> node scripts/test-noah-autofill-browser.mjs
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.NOAH_PLAYWRIGHT_PACKAGE || '../toolkits/noah-coconala/node_modules/playwright-core');
const esbuild = require('esbuild');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = process.env.NOAH_TEST_OUTPUT;
if (!output) throw Error('NOAH_TEST_OUTPUT is required');
await mkdir(output, { recursive: true });

const bundle = (await esbuild.build({
  stdin: {
    contents: "export * from './lib/noah-autofill-dom.ts'; export * from './lib/noah-autofill-plan.ts'; export * from './lib/noah-autofill-classify.ts';",
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true, format: 'iife', globalName: 'NoahAutofill', write: false, target: 'es2022',
})).outputFiles[0].text;

const fixtures = { '/signup': 'signup-ja.html', '/travel': 'travel-en.html', '/groups': 'groups-ja.html' };
/** 作り物の本人。実在の人・番号ではない。 */
const vault = {
  fullName: '試験 花子', familyName: '試験', givenName: '花子', fullNameKana: 'シケン ハナコ', familyNameKana: 'シケン', givenNameKana: 'ハナコ',
  familyNameRoman: 'SHIKEN', givenNameRoman: 'HANAKO', email: 'hanako@example.test', phone: '090-0000-1234', postalCode: '1000001',
  prefecture: '東京都', city: '千代田区', addressLine1: '試験町1-2-3', addressLine2: 'テストビル101', birthDate: '1990-04-05',
  passportNumber: 'TS0000001', passportIssueDate: '2020-06-07', passportExpiryDate: '2030-06-07', passportCountry: 'JP', nationality: 'JP',
};
const ON = { enabled: true, learnBasic: true };

const browser = await chromium.launch({ executablePath: process.env.NOAH_CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const report = [];

async function open(context, url) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url);
  await page.addScriptTag({ content: bundle });
  return { page, errors };
}
const values = page => page.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('input, select')).map(e => [e.name, e.type === 'checkbox' ? e.checked : e.value])));
/** 画面を読み、計画を作り、tier を指定した時はその段だけを入れる。 */
const fill = (page, settings, tier) => page.evaluate(([vault, settings, tier]) => {
  const snapshot = NoahAutofill.readAutofillForm(document.querySelector('form'));
  const plan = NoahAutofill.planAutofill({ origin: snapshot.origin, fields: snapshot.fields }, vault, settings);
  const fills = tier ? plan.fills.filter(f => f.tier === tier) : plan.fills;
  const written = NoahAutofill.writeAutofillValues(snapshot, fills);
  const names = snapshot.fields.map(f => f.name);
  return {
    origin: snapshot.origin, needsConfirm: plan.needsConfirm, written: written.map(i => names[i]),
    skipped: Object.fromEntries(plan.skipped.map(s => [names[s.index], s.never ?? s.reason])),
    labels: Object.fromEntries(snapshot.fields.map(f => [f.name, f.label ?? ''])),
    sections: Object.fromEntries(snapshot.fields.map(f => [f.name, f.section ?? ''])),
  };
}, [vault, settings, tier ?? null]);

try {
  for (const width of [390, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ja-JP' });
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      const file = fixtures[url.pathname];
      if (!file || !url.hostname.endsWith('.example.test')) return route.abort();
      await route.fulfill({ contentType: 'text/html; charset=utf-8', body: await readFile(path.join(root, 'tests/fixtures/noah-autofill', file)) });
    });

    // 1. 日本語の会員登録: 分かれた欄・選択肢・React 風の欄に入り、見えない欄とパスワードには入らない。
    {
      const { page, errors } = await open(context, 'https://forms.example.test/signup');
      const result = await fill(page, ON);
      const got = await values(page);
      assert.deepEqual(result.labels.tel2, '電話番号');
      assert.deepEqual(result.labels.zip2, '郵便番号');
      assert.deepEqual(result.labels.bm, '生年月日');
      assert.deepEqual(result.labels.mei, 'お名前 必須');
      assert.deepEqual(result.sections.tel1, 'ご連絡先');
      assert.equal(result.needsConfirm, false);
      assert.deepEqual(got, {
        sei: '試験', mei: '花子', sei_kana: 'シケン', mei_kana: 'ハナコ', zip1: '100', zip2: '0001', pref: '13', city: '千代田区',
        banchi: '試験町1-2-3', building: 'テストビル101', tel1: '090', tel2: '0000', tel3: '1234', email: 'hanako@example.test',
        email2: 'hanako@example.test', by: '1990', bm: '4', bd: '5', pw: '', mail_magazine: false,
        trap_display_none: '', trap_opacity: '', trap_offscreen: '', trap_tiny: '', trap_aria_hidden: '',
      });
      assert.equal(await page.evaluate(() => window.appState.email), 'hanako@example.test', 'the app state must see the filled value');
      assert.equal(result.skipped.pw, 'password');
      for (const trap of ['trap_display_none', 'trap_opacity', 'trap_offscreen', 'trap_tiny', 'trap_aria_hidden']) assert.equal(result.skipped[trap], 'hidden', trap);
      assert.deepEqual(errors, []);
      await page.screenshot({ path: path.join(output, `signup-filled-${width}.png`), fullPage: true });

      // もう一度押しても、入っている値を上書きしない。
      const again = await fill(page, ON);
      assert.deepEqual(again.written, []);
      report.push({ width, case: 'signup', written: result.written.length, skipped: result.skipped, errors: errors.length });
      await page.close();
    }

    // 2. 本人が先に打った値は残す。分かれた欄は、1 つでも本人の値があれば全部そのまま。Agent が OFF なら何も入れない。
    {
      const { page } = await open(context, 'https://forms.example.test/signup');
      const off = await fill(page, { enabled: false, learnBasic: true });
      assert.deepEqual(off.written, []);
      await page.locator('[name=tel1]').pressSequentially('03');
      await page.locator('[name=city]').pressSequentially('みほん市');
      const result = await fill(page, ON);
      const got = await values(page);
      assert.deepEqual([got.tel1, got.tel2, got.tel3, got.city], ['03', '', '', 'みほん市']);
      assert.equal(got.sei, '試験');
      report.push({ width, case: 'keep-typed', written: result.written.length });
      await page.close();
    }

    // 3. 英語の渡航フォーム: まず普通の項目だけ。パスポートは本人が確かめた後に入れる。親・出生地・カードには入れない。
    {
      const { page, errors } = await open(context, 'https://forms.example.test/travel');
      const basic = await fill(page, ON, 'basic');
      assert.equal(basic.needsConfirm, true);
      let got = await values(page);
      assert.deepEqual([got.family, got.given, got.dob_day, got.dob_month, got.dob_year, got.mail], ['SHIKEN', 'HANAKO', '5', '04', '1990', 'hanako@example.test']);
      assert.deepEqual([got.pp_no, got.pp_issuing, got.iss_year, got.exp_year, got.citizen], ['', '', '', '', ''], 'passport items wait for the person');
      await page.screenshot({ path: path.join(output, `travel-before-confirm-${width}.png`), fullPage: true });
      const sensitive = await fill(page, ON, 'sensitive');
      got = await values(page);
      assert.deepEqual(
        [got.pp_no, got.pp_issuing, got.iss_day, got.iss_month, got.iss_year, got.exp_day, got.exp_month, got.exp_year, got.citizen],
        ['TS0000001', 'JPN', '7', '06', '2020', '7', '06', '2030', 'JPN'],
      );
      assert.deepEqual([got.birth_city, got.p1_family, got.p2_family, got.addr1, got.cc, got.cc_exp, got.cc_name], ['', '', '', '', '', '', '']);
      assert.deepEqual(
        [basic.skipped.birth_city, basic.skipped.p1_family, basic.skipped.addr1, basic.skipped.cc, basic.skipped.cc_exp, basic.skipped.cc_name],
        ['unknown', 'unknown', 'needs-roman', 'cardNumber', 'cardExpiry', 'cardName'],
      );
      assert.equal(basic.sections.pp_no, 'Passport Information');
      assert.deepEqual(errors, []);
      await page.screenshot({ path: path.join(output, `travel-filled-${width}.png`), fullPage: true });
      report.push({ width, case: 'travel', basic: basic.written.length, sensitive: sensitive.written.length, skipped: basic.skipped });
      await page.close();
    }

    // 4. 暗号化されていない通信（http）では、パスポートを入れない。
    {
      const { page } = await open(context, 'http://plain.example.test/travel');
      const result = await fill(page, ON);
      const got = await values(page);
      assert.equal(result.origin, 'http://plain.example.test');
      assert.deepEqual([got.family, got.pp_no, got.citizen], ['SHIKEN', '', '']);
      assert.equal(result.skipped.pp_no, 'insecure');
      report.push({ width, case: 'http', written: result.written.length });
      await page.close();
    }

    // 5. 覚える: 本人がキーボードで打った欄だけから覚える。パスワードは数だけ数えて、中身を持たない。
    {
      const { page } = await open(context, 'https://forms.example.test/signup');
      await page.evaluate(() => { window.touches = NoahAutofill.trackAutofillTouches(document); });
      const type = async (name, text) => page.locator(`[name=${name}]`).pressSequentially(text);
      await type('sei', '見本'); await type('mei', '次郎'); await type('sei_kana', 'ミホン'); await type('mei_kana', 'ジロウ');
      await type('zip1', '150'); await type('zip2', '0001'); await type('city', '渋谷区'); await type('banchi', '見本町4-5-6');
      await type('tel1', '080'); await type('tel2', '1111'); await type('tel3', '2222');
      await type('email', 'jiro@example.test'); await type('pw', 'not-a-real-secret');
      // キーボードで選んだ選択肢は覚える。スクリプトが変えた選択肢（本人の操作ではない）は覚えない。
      await page.locator('[name=pref]').focus();
      for (let i = 0; i < 13; i++) await page.keyboard.press('ArrowDown');
      await page.locator('[name=by]').selectOption('1985');
      const learned = await page.evaluate(([settings]) => {
        const snapshot = NoahAutofill.readAutofillForm(document.querySelector('form'));
        const touched = window.touches.touched(snapshot);
        return { plan: NoahAutofill.planAutofillLearning({ origin: snapshot.origin, fields: snapshot.fields, touched }, {}, settings), pref: document.querySelector('[name=pref]').value };
      }, [ON]);
      assert.equal(learned.pref, '13');
      assert.deepEqual(Object.fromEntries(learned.plan.save.map(s => [s.key, s.value])), {
        familyName: '見本', givenName: '次郎', familyNameKana: 'ミホン', givenNameKana: 'ジロウ', postalCode: '1500001', prefecture: '東京都',
        city: '渋谷区', addressLine1: '見本町4-5-6', phone: '080-1111-2222', email: 'jiro@example.test',
      });
      assert.deepEqual(learned.plan.ask, []);
      assert.equal(learned.plan.ignored, 1);
      assert.doesNotMatch(JSON.stringify(learned.plan), /not-a-real-secret/);
      report.push({ width, case: 'learn', saved: learned.plan.save.length, ignored: learned.plan.ignored });
      await page.close();
    }

    // 6. Agent が入れた値は「本人が打った値」ではないので、そこからは覚えない。
    {
      const { page } = await open(context, 'https://forms.example.test/signup');
      await page.evaluate(() => { window.touches = NoahAutofill.trackAutofillTouches(document); });
      await fill(page, ON);
      const plan = await page.evaluate(([settings]) => {
        const snapshot = NoahAutofill.readAutofillForm(document.querySelector('form'));
        return NoahAutofill.planAutofillLearning({ origin: snapshot.origin, fields: snapshot.fields, touched: window.touches.touched(snapshot) }, {}, settings);
      }, [ON]);
      assert.deepEqual(plan, { save: [], ask: [], ignored: 0 });
      report.push({ width, case: 'no-self-learning' });
      await page.close();
    }

    // 7. 電話の組が 2 つ（自宅・携帯）。どちらも箱ごとに分けて入れ、どの箱にも番号の全体を入れない。
    //    1 つで全部が入る欄の次の行にある、ラベルの無い欄は、電話の続きにしない（電話の欄には番号の全体が入る）。
    {
      const { page, errors } = await open(context, 'https://forms.example.test/groups');
      const read = await page.evaluate(() => {
        const snapshot = NoahAutofill.readAutofillForm(document.querySelector('form'));
        return Object.fromEntries(snapshot.fields.map(f => [f.name, { label: f.label ?? '', joined: f.joined }]));
      });
      assert.deepEqual(Object.fromEntries(Object.entries(read).map(([name, f]) => [name, f.joined])), {
        h1: undefined, h2: true, h3: true, m1: false, m2: true, m3: true, c_0: false, q_7: false, mail: false,
      });
      assert.deepEqual([read.h2.label, read.m3.label, read.q_7.label], ['電話番号', '携帯電話', '']);
      const result = await fill(page, ON);
      const got = await values(page);
      assert.deepEqual(got, { h1: '090', h2: '0000', h3: '1234', m1: '090', m2: '0000', m3: '1234', c_0: '09000001234', q_7: '', mail: 'hanako@example.test' });
      assert.equal(result.skipped.q_7, 'unknown');
      assert.deepEqual(errors, []);
      await page.screenshot({ path: path.join(output, `groups-filled-${width}.png`), fullPage: true });
      report.push({ width, case: 'phone-groups', written: result.written.length });
      await page.close();
    }
    await context.close();
  }
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ok: true, cases: report.length, output }));
} finally {
  await browser.close();
}
