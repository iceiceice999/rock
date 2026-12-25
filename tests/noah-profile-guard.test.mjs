// 登録情報に預からない物（R-noah-registration-agent-02、W-noah-registration-agent-2）。番号は、どれも試験用に作った物。
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOAH_PROFILE_DOCUMENTS_CLOSED, NOAH_PROFILE_FIELDS, PROFILE_CONSENT_VERSION, profileField } from '../lib/noah-profile-contract.ts';
import { createNoahProfileStore, validateProfileFields } from '../lib/noah-profile-store.ts';
import { createNoahProfileApi } from '../lib/noah-profile-api.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { cardNumberLike, personalNumberLike, profileNeverStored } from '../lib/noah-profile-guard.ts';

const CARDS = ['4111 1111 1111 1111', '4111111111111111', '５５５５−５５５５−５５５５−４４４４', '3782 822463 10005', '3530-1113-3330-0000', '6011111111111117'];
const PERSONAL = ['123456789018', '1234 5678 9018', '１２３４−５６７８−９０１８'];
const PINS = ['暗証番号: 1234', '暗証番号は0000です', 'セキュリティコード 123', 'PIN: 4821', 'PIN code 4821', 'passcode is 123456', 'CVV 123'];
const TEXT_FIELDS = Object.keys(NOAH_PROFILE_FIELDS).filter((k) => !['email', 'birthDate', 'identityExpiry'].includes(k));
const refused = (key, value, label) => assert.throws(() => validateProfileFields({ [key]: value }), (e) => {
  assert.equal(e.status, 400);
  assert.match(e.message, /ここには入れないでください/);
  assert.ok(e.message.includes(label) && e.message.includes(NOAH_PROFILE_FIELDS[key].label), e.message);
  assert.ok(!e.message.includes(value), '入れた値を返さない');
  return true;
}, `${key}: ${value}`);

const forbiddenFields = (fields) => Object.entries(fields).filter(([key, field]) =>
  /card|cvv|cvc|pin|pass|secret|my_?number|personalNumber/i.test(key) || /カード|暗証|パスワード|パスコード|個人番号|マイナンバー|セキュリティコード/.test(field.label)).map(([key]) => key);

void test('カードの番号・暗証番号・個人番号の欄が無い', () => {
  assert.deepEqual(forbiddenFields(NOAH_PROFILE_FIELDS), []);
  // この試験が、欄を足した時に落ちる事: 名前だけ、見出しだけでも見つける。
  const added = { cardNumber: { label: '番号' }, pinCode: { label: '番号' }, myNumber: { label: '番号' }, a: { label: 'カード番号' }, b: { label: '暗証番号' }, c: { label: '個人番号' } };
  assert.deepEqual(forbiddenFields({ ...NOAH_PROFILE_FIELDS, ...added }), Object.keys(added));
});

const imageFields = (fields) => Object.entries(fields).filter(([key, field]) =>
  /image|photo|picture|selfie|face|portrait|scan|document|file/i.test(key) || /画像|写真|撮影|顔|スキャン|の書類$/.test(field.label)).map(([key]) => key);

void test('身分証の画像・顔の画像の欄が無い。書類の種類は登録先の項目の印で、登録情報の欄ではない', () => {
  assert.deepEqual(imageFields(NOAH_PROFILE_FIELDS), []);
  const added = { identityImage: { label: '本人' }, facePhoto: { label: '本人' }, identityDocument: { label: '本人' }, a: { label: '身分証の画像' }, b: { label: '顔写真' }, c: { label: '本人確認の書類' } };
  assert.deepEqual(imageFields({ ...NOAH_PROFILE_FIELDS, ...added }), Object.keys(added));
  // 欄は、文字の長さを持つ文字の欄だけ。画像の種類や大きさを持つ欄は無い。
  for (const [key, field] of Object.entries(NOAH_PROFILE_FIELDS)) assert.deepEqual(new Set(Object.keys(field)), new Set(['label', 'group', 'max', 'autocomplete']), key);
  assert.equal(profileField('identityDocument'), false);
  const image = 'data:image/png;base64,iVBORw0KGgo=';
  for (const key of ['identityDocument', 'identityImage', 'faceImage']) assert.throws(() => validateProfileFields({ [key]: image }), (e) => e.status === 400 && !e.message.includes(image), key);
});

void test('画像の新しい保存は、入口で止まる。1 バイトも保存しない', async () => {
  let puts = 0; let held = null;
  const bucket = { async get() { return held; }, async put(_key, text) { puts++; held = { size: text.length, etag: String(puts), text: async () => text }; return held; }, async delete() {} };
  const store = createNoahProfileStore(bucket, { active: 'v1', keys: { v1: 'ab'.repeat(32) } });
  const api = createNoahProfileApi({ store, authenticate: async () => 'alice' });
  await store.companion('alice', true);
  const before = puts;
  const response = await api.documents(new Request('https://noah.test/api/noah/profile/documents', { method: 'POST', body: new Uint8Array([137, 80, 78, 71]),
    headers: { Origin: 'https://noah.test', 'Content-Type': 'image/png', [OWNER_SCOPE_HEADER]: await ownerScopeFor('alice') } }));
  const text = await response.text();
  assert.equal(response.status, 410, text);
  assert.ok(text.includes(NOAH_PROFILE_DOCUMENTS_CLOSED));
  // 前の書類は、見る事と消す事だけ。箱へ移す道は無いので、移せるとも、箱が書類を預かるとも言わない。
  assert.match(text, /画像は預かりません/u); assert.match(text, /見る事と消す事だけ/u); assert.doesNotMatch(text, /移せ|移す|箱/u);
  assert.equal(puts, before, '保存していない');
});

void test('自由に書ける欄に 3 つの種類の番号を入れると、保存の前に、理由を言って止まる', () => {
  for (const value of CARDS) for (const key of ['bio', 'skills', 'address']) refused(key, `連絡用 ${value} です`, 'カードの番号');
  for (const value of PERSONAL) for (const key of ['bio', 'skills', 'address']) refused(key, `番号${value}。`, '個人番号');
  for (const value of PINS) for (const key of ['bio', 'skills', 'address']) refused(key, `メモ ${value}`, '暗証番号');
  // 長さが許す欄の全部で、カードの番号が止まる（電話番号・口座番号の欄に間違えて入れた時も）。
  for (const key of TEXT_FIELDS) refused(key, '4111111111111111', 'カードの番号');
});

void test('ふつうの登録情報は止めない（電話・口座・住所・郵便番号・年・URL・法人番号・検査の数字が合わない番号）', () => {
  const ok = {
    name: '見本 太郎', phone: '+81 90-1234-5678', bankNumber: '1234567', bankBranch: '本店 001', bankType: '普通',
    address: '〒150-0001 東京都渋谷区神宮前1-2-3 4110号室', businessName: '見本商店 法人番号 1234567890123',
    bio: '2019-2024 年に 1200 件。https://example.com/123456789012 PIN 1024 の基板。PIN code 560001。暗証番号の仕組みを作りました。',
    skills: '1,234,567 行の CSV、4111 1111 1111 1112、123456789012', birthDate: '1990-01-02', email: 'mihon@example.test',
  };
  assert.deepEqual(validateProfileFields(ok), ok);
  assert.equal(profileNeverStored('phone', '123456789018'), null, '国の番号から書いた電話は 12 けた');
  assert.equal(profileNeverStored('bankNumber', '123456789018'), null);
});

void test('検査の数字: 1 けた変えると、番号の形と見ない', () => {
  assert.equal(cardNumberLike('4111111111111111'), true);
  assert.equal(cardNumberLike('4111111111111112'), false);
  assert.equal(cardNumberLike('9111111111111111'), false);
  assert.equal(personalNumberLike('123456789018'), true);
  for (const d of '012345679') assert.equal(personalNumberLike(`12345678901${d}`), false, d);
  assert.equal(personalNumberLike('000000000000'), false);
});

void test('カードの番号の前後に、有効期限や 3 けたの数字があっても止まる', () => {
  for (const value of ['4111 1111 1111 1111 12/29', '4111111111111111 12/29 123', '4111-1111-1111-1111 123', '3782 822463 10005 12/29', '1. 4111 1111 1111 1111', '4111\t1111\t1111\t1111'])
    refused('bio', value, 'カードの番号');
  refused('bio', '暗証番号\n1234', '暗証番号');
});

void test('13 けたの正しい番号（法人番号・国の番号から書いた電話番号）と、年や数の文は止めない', () => {
  // 頭が 4 で、カードの検査の数字（Luhn）にも偶然合う 13 けた。
  for (const [key, value] of [['businessName', '見本商店 法人番号 4000000000006'], ['businessName', 'T4000000000006'], ['phone', '+4915100000004'], ['phone', '4915100000004']])
    assert.deepEqual(validateProfileFields({ [key]: value }), { [key]: value });
  for (const value of ['暗証番号 2024年に仕組みを刷新', 'セキュリティコード 1000件を点検', '4111 1111 1111 1111 1111 1111'])
    assert.equal(profileNeverStored('bio', value), null, value);
  // 日本の受取口座（7 けた）と、ゆうちょの記号と番号は、どの書き方でも止めない。
  for (const value of ['0000000', '1234567', '10000-12345671', '1000012345671']) assert.equal(profileNeverStored('bankNumber', value), null, value);
});

void test('カードの番号: 隣に 4 けた以上の数字があっても、読点や改行で区切っても止まる', () => {
  for (const value of ['4111111111111111 1229', '4111 1111 1111 1111 2029', '4111 1111 1111 1111 1229 123', '09012345678 4111111111111111', '09012345678 4111 1111 1111 1111', '4111 1111 1111 1111 09012345678',
    '4111,1111,1111,1111', '4111、1111、1111、1111', '4111・1111・1111・1111', '4111\n1111\n1111\n1111', '4111\r\n1111\r\n1111\r\n1111', '2024\n4111 1111 1111 1111\n1500'])
    assert.equal(profileNeverStored('bio', value), 'card', JSON.stringify(value));
  // もっと長い番号と、4 つより多い数の一覧は止めない。
  for (const value of ['4111 1111 1111 1111 1111', '1111 4111 1111 1111 1111', '4111,1111,1111,1111,1111,1111', '4111\n1111\n1111\n1111\n1111\n1111', '4111, 1111\n1111, 1111', '2019、2020、2021、2022'])
    assert.equal(profileNeverStored('bio', value), null, JSON.stringify(value));
});

void test('暗証番号: 括弧やけたの数があっても止まり、人数・行数・年月の文は止めない', () => {
  for (const value of ['暗証番号（1234）', '暗証番号(4桁): 1234', '暗証番号（4桁の数字）は 1234', '暗証番号（4〜6桁）1234', '暗証番号 1234 名前 見本', '暗証番号 1234 社員証', '暗証番号 1234 回答用', '暗証番号: 1234 / 予備'])
    refused('bio', value, '暗証番号');
  for (const value of ['暗証番号 1000人が利用', 'セキュリティコード 3000行', 'パスコード 2024/04 に導入', '暗証番号 500回の試験', '暗証番号 1200名', 'パスコード 300社が採用', '暗証番号（4桁）の仕組み', '暗証番号（1000件）'])
    assert.equal(profileNeverStored('bio', value), null, value);
});

void test('登録情報を保存する 3 つの操作は、どれも保存の前に止まる。返事に理由があり、入れた番号は返事にも記録にも出ない', async (t) => {
  let puts = 0; let held = null;
  const bucket = { async get() { return held; }, async put(_key, text) { puts++; held = { size: text.length, etag: String(puts), text: async () => text }; return held; }, async delete() {} };
  const store = createNoahProfileStore(bucket, { active: 'v1', keys: { v1: 'ab'.repeat(32) } });
  const api = createNoahProfileApi({ store, authenticate: async () => 'alice' });
  await store.companion('alice', true);
  const before = puts;
  const logs = []; for (const method of ['log', 'info', 'warn', 'error', 'debug']) t.mock.method(console, method, (...args) => logs.push(args));
  const card = '4111111111111111';
  for (const body of [
    { action: 'fields', consentVersion: PROFILE_CONSENT_VERSION, reuse: true, fields: { bio: card } },
    { action: 'appearance', displayName: card },
    { action: 'displayName', value: card, consentVersion: PROFILE_CONSENT_VERSION },
  ]) {
    const response = await api.collection(new Request('https://noah.test/api/noah/profile', { method: 'POST', body: JSON.stringify({ revision: 1, ...body }),
      headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor('alice') } }));
    const text = await response.text();
    assert.equal(response.status, 400, text);
    assert.match(text, /カードの番号の形の数字があります。ここには入れないでください/, body.action);
    assert.ok(!text.includes(card), body.action);
  }
  assert.equal(puts, before, '保存していない');
  assert.deepEqual(logs, []);
});

void test('リンクの名前にカードの番号を入れると、保存の前に止まる。入れた番号は返事に出ない', async () => {
  let puts = 0; let held = null;
  const bucket = { async get() { return held; }, async put(_key, text) { puts++; held = { size: text.length, etag: String(puts), text: async () => text }; return held; }, async delete() {} };
  const store = createNoahProfileStore(bucket, { active: 'v1', keys: { v1: 'ab'.repeat(32) } });
  const api = createNoahProfileApi({ store, authenticate: async () => 'alice' });
  await store.companion('alice', true);
  puts = 0;
  const card = '4111111111111111';
  const post = async (label) => api.collection(new Request('https://noah.test/api/noah/profile', { method: 'POST',
    body: JSON.stringify({ revision: 1, action: 'appearance', displayName: '見本', links: [{ label, url: 'https://example.com/' }] }),
    headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor('alice') } }));
  const response = await post(card);
  const text = await response.text();
  assert.equal(response.status, 400, text);
  assert.match(text, /「リンクの名前」に、カードの番号の形の数字があります。ここには入れないでください/);
  assert.ok(!text.includes(card));
  assert.equal(puts, 0, '保存していない');
  // 同じ形の依頼でも、ふつうの名前なら保存できる（別の理由で止まっているのではない）。
  const fine = await post('見本のサイト');
  assert.equal(fine.status, 200, await fine.text());
  assert.equal(puts, 1);
});
