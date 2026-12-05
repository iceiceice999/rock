/** どこでも自動入力の中核（項目の判定・入れる計画・覚える計画）。値は全部、作り物。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classifyAutofillField, classifyAutofillForm } from '../lib/noah-autofill-classify.ts';
import { planAutofill, planAutofillLearning, autofillOriginSecure } from '../lib/noah-autofill-plan.ts';
import { AUTOFILL_FIELDS, normalizeAutofillValue, vaultFromProfileFields, fullKanaToHalf, phoneParts, countryCode, parseAutofillDate } from '../lib/noah-autofill-fields.ts';
import { NOAH_PROFILE_FIELDS } from '../lib/noah-profile-contract.ts';

const vectors = JSON.parse(readFileSync(new URL('./fixtures/noah-autofill/field-vectors.json', import.meta.url), 'utf8')).vectors;
const ON = { enabled: true, learnBasic: true };
const SITE = 'https://shop.example.test';

/** 作り物の本人。実在の人・番号ではない。 */
const vault = {
  fullName: '試験 花子', familyName: '試験', givenName: '花子',
  fullNameKana: 'シケン ハナコ', familyNameKana: 'シケン', givenNameKana: 'ハナコ',
  familyNameRoman: 'SHIKEN', givenNameRoman: 'HANAKO',
  email: 'hanako@example.test', phone: '090-0000-1234', postalCode: '1000001',
  prefecture: '東京都', city: '千代田区', addressLine1: '試験町1-2-3', addressLine2: 'テストビル101',
  birthDate: '1990-04-05', organization: '試験商店',
  bankName: '試験銀行', bankBranch: '本店', bankType: '普通', bankNumber: '0000123', bankHolder: 'シケン ハナコ',
  passportNumber: 'TS0000001', passportIssueDate: '2020-06-07', passportExpiryDate: '2030-06-07', passportCountry: 'JP', nationality: 'JP',
};
const input = (label, extra = {}) => ({ tag: 'input', type: 'text', label, visible: true, value: '', lang: 'ja', ...extra });
const select = (label, options, extra = {}) => ({ tag: 'select', label, options, visible: true, value: '', lang: 'ja', ...extra });
const numbers = (from, to, suffix = '') => [{ value: '', text: '選択してください' }, ...Array.from({ length: to - from + 1 }, (_, i) => ({ value: String(from + i), text: `${from + i}${suffix}` }))];
const filled = (plan, fields) => Object.fromEntries(plan.fills.map(f => [fields[f.index].name ?? fields[f.index].label, f.value]));
const reasons = (plan, fields) => Object.fromEntries(plan.skipped.map(s => [fields[s.index].name ?? fields[s.index].label, s.reason]));

void test('field vectors: every signal set classifies as written in the shared table', () => {
  assert.ok(vectors.length >= 80);
  const wrong = [];
  for (const v of vectors) {
    const got = classifyAutofillField(v.signals);
    for (const [k, want] of Object.entries(v.expect)) if (got[k] !== want) wrong.push(`${v.name}: ${k} = ${got[k]}（期待 ${want}）`);
  }
  assert.deepEqual(wrong, []);
});

void test('the bridge covers every Noah profile field that has an autofill meaning', () => {
  const bridged = vaultFromProfileFields({
    name: '試験　花子', nameKana: 'しけん はなこ', email: 'hanako@example.test', phone: '０９０－００００－１２３４',
    address: '東京都千代田区試験町1-2-3 テストビル101', birthDate: '1990-04-05', businessName: '試験商店',
    bankName: '試験銀行', bankBranch: '本店', bankType: '普通預金', bankNumber: '0000123', bankHolder: 'ｼｹﾝ ﾊﾅｺ',
  });
  assert.deepEqual(bridged, {
    fullName: '試験 花子', familyName: '試験', givenName: '花子', fullNameKana: 'シケン ハナコ', familyNameKana: 'シケン', givenNameKana: 'ハナコ',
    email: 'hanako@example.test', phone: '090-0000-1234', address: '東京都千代田区試験町1-2-3 テストビル101', birthDate: '1990-04-05',
    organization: '試験商店', bankName: '試験銀行', bankBranch: '本店', bankType: '普通', bankNumber: '0000123', bankHolder: 'シケン ハナコ',
  });
  // 氏名が 1 語だけの時は、姓と名に分けない（推測で切らない）。
  assert.deepEqual(vaultFromProfileFields({ name: '試験花子' }), { fullName: '試験花子' });
  for (const key of ['name', 'nameKana', 'email', 'phone', 'address', 'birthDate', 'businessName', 'bankName', 'bankBranch', 'bankType', 'bankNumber', 'bankHolder']) {
    assert.ok(Object.hasOwn(NOAH_PROFILE_FIELDS, key), key);
  }
  for (const [key, def] of Object.entries(AUTOFILL_FIELDS)) assert.match(def.tier, /^(basic|sensitive)$/, key);
});

void test('values are saved only in a checked shape', () => {
  assert.equal(normalizeAutofillValue('email', 'not-an-email'), null);
  assert.equal(normalizeAutofillValue('phone', '090'), null);
  assert.equal(normalizeAutofillValue('postalCode', '100-00'), null);
  assert.equal(normalizeAutofillValue('postalCode', '〒１００－０００１'), '1000001');
  assert.equal(normalizeAutofillValue('birthDate', '1990/2/30'), null);
  assert.equal(normalizeAutofillValue('birthDate', '04/05/1990'), null, 'month and day order is unknown');
  assert.equal(parseAutofillDate('19900405'), '1990-04-05');
  assert.equal(normalizeAutofillValue('fullNameKana', '試験'), null);
  assert.equal(normalizeAutofillValue('familyNameRoman', 'shiken'), 'SHIKEN');
  assert.equal(normalizeAutofillValue('familyNameRoman', '試験'), null);
  assert.equal(normalizeAutofillValue('passportNumber', 'ts 0000001'), 'TS0000001');
  assert.equal(normalizeAutofillValue('passportNumber', 'ABCDEFG'), null);
  assert.equal(normalizeAutofillValue('prefecture', '東京'), '東京都');
  assert.equal(normalizeAutofillValue('prefecture', '東京市'), null);
  assert.equal(normalizeAutofillValue('nationality', '日本'), 'JP');
  assert.equal(countryCode('JAPAN (JPN)'), 'JP');
  assert.equal(countryCode('Atlantis'), null);
  assert.equal(fullKanaToHalf('シケン　ハナコ'), 'ｼｹﾝ ﾊﾅｺ');
  assert.deepEqual(phoneParts('03-0000-1234'), ['03', '0000', '1234']);
  assert.equal(phoneParts('0300001234'), null, 'a landline without hyphens cannot be split without guessing');
});

void test('a Japanese sign-up form with split fields is filled part by part', () => {
  const fields = [
    input('お名前', { name: 'sei', placeholder: '山田' }), input('お名前', { name: 'mei', placeholder: '太郎' }),
    input('フリガナ', { name: 'sei_kana', placeholder: 'ヤマダ' }), input('フリガナ', { name: 'mei_kana', placeholder: 'タロウ' }),
    input('郵便番号', { name: 'zip1', maxLength: 3 }), input('', { name: 'zip2', maxLength: 4 }),
    select('都道府県', [{ value: '', text: '選択' }, { value: '12', text: '千葉県' }, { value: '13', text: '東京都' }], { name: 'pref' }),
    input('市区町村', { name: 'city' }), input('番地', { name: 'banchi' }), input('建物名・部屋番号', { name: 'building' }),
    input('電話番号', { name: 'tel1', type: 'tel' }), input('', { name: 'tel2', type: 'tel' }), input('', { name: 'tel3', type: 'tel' }),
    input('メールアドレス', { name: 'email', type: 'email' }), input('メールアドレス（確認用）', { name: 'email2', type: 'email' }),
    select('生年月日', numbers(1950, 2010, '年'), { name: 'by' }), select('', numbers(1, 12, '月'), { name: 'bm' }), select('', numbers(1, 31, '日'), { name: 'bd' }),
    input('パスワード', { name: 'pw', type: 'password' }),
  ];
  const plan = planAutofill({ origin: SITE, fields }, vault, ON);
  assert.deepEqual(filled(plan, fields), {
    sei: '試験', mei: '花子', sei_kana: 'シケン', mei_kana: 'ハナコ', zip1: '100', zip2: '0001', pref: '13',
    city: '千代田区', banchi: '試験町1-2-3', building: 'テストビル101', tel1: '090', tel2: '0000', tel3: '1234',
    email: 'hanako@example.test', email2: 'hanako@example.test', by: '1990', bm: '4', bd: '5',
  });
  assert.deepEqual(reasons(plan, fields), { pw: 'never' });
  assert.equal(plan.needsConfirm, false);
});

void test('a one-field-per-item form follows the written format hints', () => {
  // 1 つの欄だけのフォームとして、欄ごとに書き方を確かめる。
  const one = field => planAutofill({ origin: SITE, fields: [field] }, vault, ON).fills[0]?.value;
  assert.equal(one(input('氏名', { placeholder: '山田　太郎' })), '試験　花子');
  assert.equal(one(input('氏名')), '試験 花子');
  assert.equal(one(input('ふりがな', { placeholder: 'やまだ たろう' })), 'しけん はなこ');
  assert.equal(one(input('ふりがな', { placeholder: 'ヤマダ タロウ' })), 'シケン ハナコ', 'a katakana sample wins over the hiragana label');
  assert.equal(one(input('フリガナ（半角カナ）')), 'ｼｹﾝ ﾊﾅｺ');
  assert.equal(one(input('氏名（ローマ字）')), 'SHIKEN HANAKO');
  assert.equal(one(input('Full name', { lang: 'en' })), 'HANAKO SHIKEN');
  assert.equal(one(input('郵便番号', { placeholder: '123-4567' })), '100-0001');
  assert.equal(one(input('郵便番号', { maxLength: 8 })), '100-0001');
  assert.equal(one(input('郵便番号（ハイフンなし）')), '1000001');
  assert.equal(one(input('住所')), '東京都千代田区試験町1-2-3 テストビル101');
  assert.equal(one(input('住所（全角で入力してください）')), '東京都千代田区試験町１－２－３　テストビル１０１');
  assert.equal(one(input('電話番号（ハイフンなし）')), '09000001234');
  assert.equal(one(input('電話番号', { placeholder: '090-1234-5678' })), '090-0000-1234');
  assert.equal(one(input('生年月日', { placeholder: '1990/01/31' })), '1990/04/05');
  assert.equal(one(input('生年月日', { placeholder: '1990/1/31' })), '1990/4/5');
  assert.equal(one(input('生年月日', { placeholder: 'YYYYMMDD' })), '19900405');
  assert.equal(one(input('生年月日', { placeholder: '例）1990年1月31日' })), '1990年4月5日');
  assert.equal(one(input('生年月日', { type: 'date' })), '1990-04-05');
  assert.equal(one(input('Date of birth', { placeholder: 'MM/DD/YYYY', lang: 'en' })), '04/05/1990');
  assert.equal(one(input('Date of birth', { placeholder: 'DD/MM/YYYY', lang: 'en' })), '05/04/1990');
  assert.equal(one(input('国籍')), '日本');
  assert.equal(one(input('Nationality', { lang: 'en' })), 'Japan');
});

void test('address fields take their role from the other fields in the form', () => {
  const pref = select('都道府県', [{ value: '', text: '-' }, { value: 'tokyo', text: '東京' }], { name: 'pref' });
  const a = [pref, input('住所', { name: 'rest' })];
  assert.deepEqual(filled(planAutofill({ origin: SITE, fields: a }, vault, ON), a), { pref: 'tokyo', rest: '千代田区試験町1-2-3 テストビル101' });
  const b = [input('住所1', { name: 'a1' }), input('住所2', { name: 'a2' })];
  assert.deepEqual(filled(planAutofill({ origin: SITE, fields: b }, vault, ON), b), { a1: '東京都千代田区試験町1-2-3', a2: 'テストビル101' });
  const c = [pref, input('市区町村', { name: 'city' }), input('番地', { name: 'line' })];
  assert.deepEqual(filled(planAutofill({ origin: SITE, fields: c }, vault, ON), c), { pref: 'tokyo', city: '千代田区', line: '試験町1-2-3 テストビル101' });

  // 1 行で保存した住所しか無い時は、切り分けを推測しない。
  const legacy = { address: '東京都千代田区試験町1-2-3 テストビル101' };
  assert.deepEqual(filled(planAutofill({ origin: SITE, fields: a }, legacy, ON), a), { pref: 'tokyo', rest: '千代田区試験町1-2-3 テストビル101' });
  const planC = planAutofill({ origin: SITE, fields: c }, legacy, ON);
  assert.deepEqual(filled(planC, c), { pref: 'tokyo' });
  assert.deepEqual(reasons(planC, c), { city: 'no-data', line: 'no-data' });
});

void test('an English travel form gets passport spelling, and stays empty where the answer is not the person', () => {
  const en = { lang: 'en' };
  const days = numbers(1, 31);
  const months = [{ value: '', text: 'Month' }, ...['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((text, i) => ({ value: String(i + 1).padStart(2, '0'), text }))];
  const years = numbers(1930, 2035);
  const countries = [{ value: '', text: 'Select' }, { value: 'FRA', text: 'FRANCE (FRA)' }, { value: 'JPN', text: 'JAPAN (JPN)' }];
  const fields = [
    input('Family Name', { name: 'family', ...en }), input('First (Given) Name', { name: 'given', ...en }),
    select('Date of Birth', days, { name: 'dob_d', section: 'Applicant', ...en }), select('', months, { name: 'dob_m', ...en }), select('', years, { name: 'dob_y', ...en }),
    input('City of Birth', { name: 'birth_city', ...en }),
    input('Passport Number', { name: 'passport', section: 'Passport Information', ...en }),
    select('Issuing Country', countries, { name: 'issuing', section: 'Passport Information', ...en }),
    select('Issuance Date', days, { name: 'iss_d', section: 'Passport Information', ...en }), select('', months, { name: 'iss_m', ...en }), select('', years, { name: 'iss_y', ...en }),
    select('Expiration Date', days, { name: 'exp_d', section: 'Passport Information', ...en }), select('', months, { name: 'exp_m', ...en }), select('', years, { name: 'exp_y', ...en }),
    select('Country of Citizenship', countries, { name: 'citizen', ...en }),
    input("Father's Family Name", { name: 'father', ...en }),
    input('Address Line 1', { name: 'addr1', ...en }),
    input('Email Address', { name: 'email', type: 'email', ...en }),
    input('Date of Birth', { name: 'dob_text', ...en }),
  ];
  const plan = planAutofill({ origin: 'https://travel.example.test', fields }, vault, ON);
  assert.deepEqual(filled(plan, fields), {
    family: 'SHIKEN', given: 'HANAKO', dob_d: '5', dob_m: '04', dob_y: '1990', passport: 'TS0000001', issuing: 'JPN',
    iss_d: '7', iss_m: '06', iss_y: '2020', exp_d: '7', exp_m: '06', exp_y: '2030', citizen: 'JPN', email: 'hanako@example.test',
  });
  assert.deepEqual(reasons(plan, fields), { birth_city: 'unknown', father: 'unknown', addr1: 'needs-roman', dob_text: 'format-unknown' });
  assert.equal(plan.needsConfirm, true, 'passport items wait for the person');
  assert.deepEqual(plan.fills.filter(f => f.tier === 'sensitive').map(f => f.key).sort(), ['nationality', 'passportCountry', 'passportExpiryDate', 'passportExpiryDate', 'passportExpiryDate', 'passportIssueDate', 'passportIssueDate', 'passportIssueDate', 'passportNumber']);

  // ローマ字の氏名が無い時は、漢字を英語のフォームに入れない。
  const { familyNameRoman: _f, givenNameRoman: _g, ...noRoman } = vault;
  const names = fields.slice(0, 2);
  assert.deepEqual(reasons(planAutofill({ origin: 'https://travel.example.test', fields: names }, noRoman, ON), names), { family: 'needs-roman', given: 'needs-roman' });
});

void test('bank and card fields: bank items wait for the person, card items are never touched', () => {
  const bank = [
    input('銀行名', { name: 'bank' }), input('支店名', { name: 'branch' }),
    select('口座種別', [{ value: '', text: '選択' }, { value: '1', text: '普通預金' }, { value: '2', text: '当座預金' }], { name: 'type' }),
    input('口座番号', { name: 'number' }), input('口座名義（半角カナ）', { name: 'holder' }),
  ];
  const plan = planAutofill({ origin: SITE, fields: bank }, vault, ON);
  assert.deepEqual(filled(plan, bank), { bank: '試験銀行', branch: '本店', type: '1', number: '0000123', holder: 'ｼｹﾝ ﾊﾅｺ' });
  assert.equal(plan.needsConfirm, true);
  assert.ok(plan.fills.every(f => f.tier === 'sensitive'));

  // 「支店」だけでは銀行と決めない（お店の支店かもしれない）。
  const shop = [input('ご希望の支店', { name: 'branch' }), input('お名前', { name: 'name' })];
  assert.deepEqual(filled(planAutofill({ origin: SITE, fields: shop }, vault, ON), shop), { name: '試験 花子' });

  const card = [
    input('カード番号', { name: 'cc' }), input('有効期限', { name: 'exp', autocomplete: 'cc-exp' }), input('セキュリティコード', { name: 'cvc' }),
    input('カード名義', { name: 'holder' }), input('お名前', { name: 'name', section: 'クレジットカード情報' }),
  ];
  const cardPlan = planAutofill({ origin: SITE, fields: card }, vault, ON);
  assert.equal(cardPlan.fills.length, 0);
  assert.deepEqual(cardPlan.skipped.map(s => s.never), ['cardNumber', 'cardExpiry', 'cardCvc', 'cardName', 'cardName']);
});

void test('safety: off, hidden fields, existing values, plain http and too-long values', () => {
  const fields = [
    input('お名前', { name: 'name' }), input('メールアドレス', { name: 'hidden_email', visible: false }),
    input('電話番号', { name: 'tel', value: '03-1111-2222' }), input('パスポート番号', { name: 'passport' }),
    input('住所', { name: 'address', maxLength: 10 }), input('マイナンバー', { name: 'mynumber' }),
    select('都道府県', [{ value: '0', text: '選択' }, { value: '13', text: '東京都' }], { name: 'pref', value: '0' }),
    select('都道府県', [{ value: '0', text: '選択' }, { value: '12', text: '千葉県' }, { value: '13', text: '東京都' }], { name: 'pref_chosen', value: '12' }),
  ];
  const off = planAutofill({ origin: SITE, fields }, vault, { enabled: false, learnBasic: true });
  assert.equal(off.fills.length, 0);
  assert.ok(off.skipped.every(s => s.reason === 'off'));

  const plan = planAutofill({ origin: 'http://shop.example.test', fields }, vault, ON);
  assert.deepEqual(filled(plan, fields), { name: '試験 花子', pref: '13' });
  assert.deepEqual(reasons(plan, fields), { hidden_email: 'hidden', tel: 'has-value', passport: 'insecure', address: 'too-long', mynumber: 'never', pref_chosen: 'has-value' });
  assert.equal(plan.needsConfirm, false);

  assert.equal(autofillOriginSecure('https://a.example.test'), true);
  assert.equal(autofillOriginSecure('app:jp.example.app'), true);
  assert.equal(autofillOriginSecure('http://localhost:3000'), true);
  assert.equal(autofillOriginSecure('http://a.example.test'), false);
  assert.equal(autofillOriginSecure('not a url'), false);
});

void test('ambiguous groups stay empty instead of being guessed', () => {
  // 2 つに分かれた電話番号は、分け方が決まらない。
  const twoPhones = [input('電話番号', { name: 'tel_a' }), input('', { name: 'tel_b' })];
  assert.deepEqual(classifyAutofillForm(twoPhones).map(c => c.kind), ['unknown', 'unknown']);
  // 違うラベルの 2 つの電話番号は、それぞれ 1 つの番号。
  const twoLabels = [input('電話番号', { name: 'tel' }), input('携帯電話番号', { name: 'mobile' })];
  assert.deepEqual(filled(planAutofill({ origin: SITE, fields: twoLabels }, vault, ON), twoLabels), { tel: '09000001234', mobile: '09000001234' });
  // 英語のフォームで、年月日の順が分からない 3 つの欄。
  const mdY = [input('Date of Birth', { name: 'a', lang: 'en' }), input('', { name: 'b', lang: 'en' }), input('', { name: 'c', lang: 'en' })];
  assert.deepEqual(classifyAutofillForm(mdY).map(c => c.kind), ['unknown', 'unknown', 'unknown']);
  // 日本語のフォームの 3 つの欄は、年・月・日の順。
  const ymd = [input('生年月日', { name: 'y' }), input('', { name: 'm' }), input('', { name: 'd' })];
  assert.deepEqual(filled(planAutofill({ origin: SITE, fields: ymd }, vault, ON), ymd), { y: '1990', m: '4', d: '5' });
  // 固定電話でハイフンが無い番号は、3 つに分けられない。
  const three = [input('電話番号', { name: 't1' }), input('', { name: 't2' }), input('', { name: 't3' })];
  assert.deepEqual(reasons(planAutofill({ origin: SITE, fields: three }, { phone: '0300001234' }, ON), three), { t1: 'format-unknown', t2: 'format-unknown', t3: 'format-unknown' });
  // 3 つの箱の 1 つに本人の値がある時は、残りの箱にも入れない（混ぜない）。
  const typedOne = [input('電話番号', { name: 't1', value: '03' }), input('', { name: 't2' }), input('', { name: 't3' })];
  const mixed = planAutofill({ origin: SITE, fields: typedOne }, vault, ON);
  assert.equal(mixed.fills.length, 0);
  assert.deepEqual(reasons(mixed, typedOne), { t1: 'has-value', t2: 'has-value', t3: 'has-value' });
  // 国の選択肢に無い国は、近い物を選ばない。
  const country = [select('国籍', [{ value: '', text: '選択' }, { value: 'US', text: 'アメリカ合衆国' }], { name: 'nat' })];
  assert.deepEqual(reasons(planAutofill({ origin: SITE, fields: country }, vault, ON), country), { nat: 'no-option' });
});

void test('learning: new basic values are saved, changed and sensitive values are asked, secrets are ignored', () => {
  const typed = (label, value, extra = {}) => input(label, { value, ...extra });
  const fields = [
    typed('お名前（姓）', '見本'), typed('お名前（名）', '次郎'), typed('セイ', 'みほん'), typed('メイ', 'ｼﾞﾛｳ'),
    typed('郵便番号', '150', { maxLength: 3 }), typed('', '0001', { maxLength: 4 }),
    select('都道府県', [{ value: '', text: '選択' }, { value: '13', text: '東京都' }], { value: '13' }),
    typed('市区町村', '渋谷区'), typed('番地', '見本町4-5-6'), typed('建物名', 'サンプル荘202'),
    typed('電話番号', '080', { type: 'tel' }), typed('', '1111', { type: 'tel' }), typed('', '2222', { type: 'tel' }),
    typed('メールアドレス', 'jiro@example.test', { type: 'email' }), typed('メールアドレス（確認）', 'jiro@example.test', { type: 'email' }),
    select('生年月日', numbers(1950, 2010, '年'), { value: '1985' }), select('', numbers(1, 12, '月'), { value: '12' }), select('', numbers(1, 31, '日'), { value: '24' }),
    typed('パスポート番号', 'ts1234567'), typed('口座番号', '7654321'),
    typed('パスワード', 'not-a-real-secret', { type: 'password' }), typed('カード番号', '0000 0000 0000 0000'), typed('マイナンバー', '000000000000'),
    typed('緊急連絡先の電話番号', '070-9999-8888'), typed('備考', '午前中に配達してください'),
  ];
  const plan = planAutofillLearning({ origin: SITE, fields }, {}, ON);
  assert.deepEqual(Object.fromEntries(plan.save.map(s => [s.key, s.value])), {
    familyName: '見本', givenName: '次郎', familyNameKana: 'ミホン', givenNameKana: 'ジロウ', postalCode: '1500001', prefecture: '東京都',
    city: '渋谷区', addressLine1: '見本町4-5-6', addressLine2: 'サンプル荘202', phone: '080-1111-2222', email: 'jiro@example.test', birthDate: '1985-12-24',
  });
  assert.deepEqual(plan.ask, [{ key: 'passportNumber', value: 'TS1234567' }, { key: 'bankNumber', value: '7654321' }]);
  assert.equal(plan.ignored, 3);
  assert.doesNotMatch(JSON.stringify(plan), /not-a-real-secret|0000 0000|000000000000|9999|午前中/);

  // 保存済みと同じ値は何もしない。違う値は聞く（贈り物の送り先で自宅を上書きしない）。
  const known = { familyName: '見本', email: 'old@example.test' };
  const again = planAutofillLearning({ origin: SITE, fields: fields.slice(0, 1).concat(fields[13]) }, known, ON);
  assert.deepEqual(again, { save: [], ask: [{ key: 'email', value: 'jiro@example.test', current: 'old@example.test' }], ignored: 0 });

  // 聞かずに覚える設定が OFF なら、全部聞く。Agent が OFF なら、何も覚えない。
  const askAll = planAutofillLearning({ origin: SITE, fields: fields.slice(0, 2) }, {}, { enabled: true, learnBasic: false });
  assert.deepEqual(askAll, { save: [], ask: [{ key: 'familyName', value: '見本' }, { key: 'givenName', value: '次郎' }], ignored: 0 });
  assert.deepEqual(planAutofillLearning({ origin: SITE, fields }, {}, { enabled: false, learnBasic: true }), { save: [], ask: [], ignored: 0 });
});

void test('learning: only what the person typed, in a shape that can be trusted', () => {
  const fields = [
    input('お名前', { value: '試験 花子' }), input('メールアドレス', { value: 'typed@example.test' }),
    select('都道府県', [{ value: '1', text: '北海道' }, { value: '13', text: '東京都' }], { value: '1' }),
    input('', { name: 'tel', value: '090-5555-6666' }), input('生年月日', { value: '04/05/1990' }),
    input('メールアドレス', { value: 'broken@' , name: 'broken' }), input('パスポート番号', { value: 'TS7654321' }),
    input('Family Name', { value: 'Shiken', lang: 'en' }),
  ];
  // Agent が入れた欄（0）と、本人が触っていない欄（2）からは覚えない。
  const plan = planAutofillLearning({ origin: SITE, fields, filled: [0], touched: [0, 1, 3, 4, 5, 6, 7] }, {}, ON);
  assert.deepEqual(plan.save, [{ key: 'email', value: 'typed@example.test' }, { key: 'familyNameRoman', value: 'SHIKEN' }]);
  assert.deepEqual(plan.ask, [{ key: 'passportNumber', value: 'TS7654321' }]);
  // 暗号化されていない通信では、重要な項目を覚えない。
  const http = planAutofillLearning({ origin: 'http://shop.example.test', fields: [fields[6]] }, {}, ON);
  assert.deepEqual(http, { save: [], ask: [], ignored: 0 });
});

void test('split groups are decided one group at a time and never mix two numbers', () => {
  const home = (extra = []) => [input('電話番号', { name: 'h1', ...extra[0] }), input('', { name: 'h2', ...extra[1] }), input('', { name: 'h3', ...extra[2] })];
  const mobile = (extra = []) => [input('携帯電話', { name: 'm1', ...extra[0] }), input('', { name: 'm2', ...extra[1] }), input('', { name: 'm3', ...extra[2] })];
  // 2 つの組は別々。どの箱にも番号の全体を入れない。
  const both = [...home(), ...mobile()];
  assert.deepEqual(classifyAutofillForm(both).map(c => c.part), [0, 1, 2, 0, 1, 2]);
  assert.deepEqual(filled(planAutofill({ origin: SITE, fields: both }, vault, ON), both), { h1: '090', h2: '0000', h3: '1234', m1: '090', m2: '0000', m3: '1234' });
  // 携帯の組に本人の値があっても、自宅の組には入れる。携帯の組は全部そのまま。
  const typedMobile = [...home(), ...mobile([{ value: '080' }])];
  const plan = planAutofill({ origin: SITE, fields: typedMobile }, vault, ON);
  assert.deepEqual(filled(plan, typedMobile), { h1: '090', h2: '0000', h3: '1234' });
  assert.deepEqual(reasons(plan, typedMobile), { m1: 'has-value', m2: 'has-value', m3: 'has-value' });

  // 覚える: 全部の箱が埋まった最初の組だけを使い、2 つの組の箱を混ぜない。
  const typed = values => values.map(value => ({ value }));
  const homeFull = [...home(typed(['03', '1111', '2222'])), ...mobile(typed(['080', '9999', '']))];
  assert.deepEqual(planAutofillLearning({ origin: SITE, fields: homeFull }, {}, ON).save, [{ key: 'phone', value: '03-1111-2222' }]);
  const mobileFull = [...home(typed(['03', '1111', ''])), ...mobile(typed(['080', '9999', '7777']))];
  assert.deepEqual(planAutofillLearning({ origin: SITE, fields: mobileFull }, {}, ON).save, [{ key: 'phone', value: '080-9999-7777' }]);

  // 同じラベルの箱が 4 つ: 分け方が決まらないので、どの箱にも入れない。
  const four = [input('電話番号', { name: 'a' }), input('', { name: 'b' }), input('', { name: 'c' }), input('電話番号', { name: 'd' })];
  assert.deepEqual(classifyAutofillForm(four).map(c => c.kind), ['unknown', 'unknown', 'unknown', 'unknown']);
  // 英語のフォームの「Name」の下の 2 つの箱: 名と姓の順が決まらないので、両方に氏名の全体を入れない。
  const enName = [input('Name', { name: 'n1', lang: 'en' }), input('', { name: 'n2', lang: 'en' })];
  assert.deepEqual(classifyAutofillForm(enName).map(c => c.kind), ['unknown', 'unknown']);
  // 郵便番号: 1 つ目だけ長さで決まる時も、2 つ目は後ろの 4 桁。
  const zip = [input('郵便番号', { name: 'z1', maxLength: 3 }), input('', { name: 'z2' })];
  assert.deepEqual(filled(planAutofill({ origin: SITE, fields: zip }, vault, ON), zip), { z1: '100', z2: '0001' });
});

void test('a field in another row, or one long enough for the whole value, is not taken as the next box', () => {
  // 画面を読む部品が「別の行」と言った欄は、ラベルが無くても電話の続きにしない。電話の欄には番号の全体が入る。
  const otherRow = [input('電話番号', { name: 'tel' }), input('', { name: 'q7', joined: false })];
  assert.deepEqual(classifyAutofillForm(otherRow).map(c => c.kind), ['fill', 'unknown']);
  assert.deepEqual(filled(planAutofill({ origin: SITE, fields: otherRow }, vault, ON), otherRow), { tel: '09000001234' });
  // 同じ行の 3 つの箱は、今までどおり 3 つに分ける。
  const sameRow = [input('電話番号', { name: 't1' }), input('', { name: 't2', joined: true }), input('', { name: 't3', joined: true })];
  assert.deepEqual(filled(planAutofill({ origin: SITE, fields: sameRow }, vault, ON), sameRow), { t1: '090', t2: '0000', t3: '1234' });
  // 番号の全体が入る長さの欄は、分かれた欄の 1 つ目にしない。
  const long = [input('電話番号', { name: 'tel', maxLength: 13 }), input('', { name: 'q8' })];
  assert.deepEqual(filled(planAutofill({ origin: SITE, fields: long }, vault, ON), long), { tel: '09000001234' });
  // 日付を選ぶ欄（type=date）の後のラベルの無い欄は、日付の続きにしない。
  const date = [input('生年月日', { name: 'bday', type: 'date' }), input('', { name: 'q9' })];
  assert.deepEqual(filled(planAutofill({ origin: SITE, fields: date }, vault, ON), date), { bday: '1990-04-05' });
  // 別々の行にある、同じラベルの 2 つの欄は、それぞれ 1 つの番号。
  const twoRows = [input('電話番号', { name: 'p1' }), input('電話番号', { name: 'p2', joined: false })];
  assert.deepEqual(filled(planAutofill({ origin: SITE, fields: twoRows }, vault, ON), twoRows), { p1: '09000001234', p2: '09000001234' });
});

void test('fields under different headings are never one split group', () => {
  // 画面を読む部品が行を渡さない時（Android など）も、見出しが変われば別の組。2 つとも番号の全体が入る。
  const fields = [input('電話番号', { name: 'buyer_tel', section: 'ご注文者' }), input('電話番号', { name: 'ship_tel', section: 'お届け先' })];
  assert.deepEqual(filled(planAutofill({ origin: SITE, fields }, vault, ON), fields), { buyer_tel: '09000001234', ship_tel: '09000001234' });
  // 同じ見出しの下の、同じラベルの 2 つの箱は、今までどおり分け方が決まらないので入れない。
  const same = [input('電話番号', { name: 'a', section: 'ご連絡先' }), input('電話番号', { name: 'b', section: 'ご連絡先' })];
  assert.deepEqual(classifyAutofillForm(same).map(c => c.kind), ['unknown', 'unknown']);
});
