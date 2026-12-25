// 登録情報に預からない物（R-noah-registration-agent-02、W-noah-registration-agent-2）。番号は、どれも試験用に作った物。
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOAH_PROFILE_FIELDS } from '../lib/noah-profile-contract.ts';
import { validateProfileFields } from '../lib/noah-profile-store.ts';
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

void test('カードの番号・暗証番号・個人番号の欄が無い', () => {
  for (const [key, field] of Object.entries(NOAH_PROFILE_FIELDS)) {
    assert.doesNotMatch(key, /card|cvv|cvc|pin|pass|secret|my_?number|personalNumber/i, key);
    assert.doesNotMatch(field.label, /カード|暗証|パスワード|パスコード|個人番号|マイナンバー|セキュリティコード/, key);
  }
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
