/**
 * 登録情報に預からない物（R-noah-registration-agent-02、W-noah-registration-agent-2）: カードの番号・暗証番号・個人番号。
 * 欄を作らない事は型で縛り（ProfileFieldNeverStored）、自由に書ける欄に入った物は、保存の前に止める。
 * けたの数と検査の数字で見分けるので、完全ではない。だから止めた時は、どの欄の何かを言う（入れた値は、返事にも記録にも入れない）。
 */
import { NOAH_PROFILE_FIELDS, type ProfileField } from './noah-profile-contract.ts';

export type ProfileNeverStored = 'card' | 'personalNumber' | 'pin';
export const PROFILE_NEVER_STORED_LABELS: Readonly<Record<ProfileNeverStored, string>> = { card: 'カードの番号', personalNumber: '個人番号（マイナンバー）', pin: '暗証番号' };
/** 欄の名前に使わない言葉。足した欄がこれに当たると、下の型が never でなくなり、tsc が落ちる。 */
type NeverStoredName = `${string}${'card' | 'Card' | 'cvv' | 'Cvv' | 'cvc' | 'Cvc' | 'pin' | 'Pin' | 'pass' | 'Pass' | 'secret' | 'Secret' | 'personalNumber' | 'PersonalNumber' | 'myNumber' | 'MyNumber'}${string}`;
export type ProfileFieldNeverStored = Extract<ProfileField, NeverStoredName>;
const noForbiddenField: [ProfileFieldNeverStored] extends [never] ? true : false = true;
void noForbiddenField;

/** 数字の間の横線（「コード」の長音は変えない）。 */
const DASHES = /(?<=[0-9] ?)[\u2010-\u2015\u2212\u30fc\uff70](?= ?[0-9])/gu;
/** つながった数字か、4 けたずつなどの決まった区切りの数字だけを取り出す（住所の番地のような、短い数字の並びはつなげない）。 */
const runs = (text: string, pattern: string) => Array.from(text.matchAll(new RegExp(`(?<![0-9]|[0-9]${S})(?:${pattern})(?!${S}[0-9]|[0-9])`, 'gu')), (m) => m[0].replace(/[^0-9]/gu, ''));
const S = '[ \\-._/・]{1,3}';
/** カードの番号の書き方。後ろに有効期限や 3 けたの数字を続けて書く事が多いので、隣の数字が 4 けた以上の時だけ「もっと長い番号の一部」と見て外す。 */
const CARD_FORMS = ['[0-9]{14,19}', `[0-9]{4}(?:${S}[0-9]{4}){3}`, `[0-9]{4}(?:${S}[0-9]{4}){3}${S}[0-9]{1,3}`, `[0-9]{4}${S}[0-9]{6}${S}[0-9]{4,5}`]
  .map((form) => new RegExp(`(?<![0-9]|[0-9]{4}${S})(?:${form})(?!${S}[0-9]{4}|[0-9])`, 'gu'));
const cardRuns = (text: string) => CARD_FORMS.flatMap((form) => Array.from(text.matchAll(form), (m) => m[0].replace(/[^0-9]/gu, '')));
const PERSONAL_RUNS = `[0-9]{12}|[0-9]{4}${S}[0-9]{4}${S}[0-9]{4}`;
/** カード会社の頭の数字と、けたの数。13 けたは見ない（法人番号と、国の番号から書いた電話番号が 13 けたになり、正しい入力を止めるため）。 */
const CARD_BRAND = /^(?:4(?:\d{15}|\d{18})|5[1-5]\d{14}|2(?:22[1-9]|2[3-9]\d|[3-6]\d{2}|7[01]\d|720)\d{12}|3[47]\d{13}|3(?:0[0-5]|[689]\d)\d{11}|35\d{14}|6\d{15,18})$/u;

/** カードの番号の検査の数字（Luhn）。 */
export function cardNumberLike(digits: string): boolean {
  if (!CARD_BRAND.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const n = Number(digits[digits.length - 1 - i]) * (i % 2 ? 2 : 1);
    sum += n > 9 ? n - 9 : n;
  }
  return sum % 10 === 0;
}
/** 個人番号（12 けた）の検査の数字（番号法の省令の式）。 */
export function personalNumberLike(digits: string): boolean {
  if (!/^\d{12}$/u.test(digits) || /^(\d)\1+$/u.test(digits)) return false;
  let sum = 0;
  for (let n = 1; n <= 11; n++) sum += Number(digits[11 - n]) * (n <= 6 ? n + 1 : n - 5);
  const rest = sum % 11;
  return Number(digits[11]) === (rest <= 1 ? 0 : 11 - rest);
}
/** 暗証番号は検査の数字を持たないので、「暗証番号: 1234」のように、名前と数字が並んだ時だけ見分ける（「暗証番号 2024年に」のような年や数は止めない）。 */
const PIN_NAMED = /(?:暗証番号|パスコード|セキュリティコード|ピンコード|passcode|security code|\bcvv2?|\bcvc2?)\s*(?:は|が|is|[:=→])?\s*[「"']?[0-9]{3,8}(?![0-9]| ?[年件桁個])/iu;
/** 「pin」は別の意味でも使う。「pin 1024」（部品）と「PIN code 560001」（インドの郵便番号）は止めない。 */
const PIN_WORD = /\bpin(?: ?(?:code|number|no\.?) *(?:は|is|[:=])?| *(?:は|is|[:=])) *[0-9]{4}(?![0-9])/iu;

/** その欄の値に、預からない物の形があるか。無ければ null。 */
export function profileNeverStored(field: ProfileField, value: string): ProfileNeverStored | null {
  const text = value.normalize('NFKC').replace(/\t/gu, ' ').replace(DASHES, '-');
  if (cardRuns(text).some(cardNumberLike)) return 'card';
  // 電話番号（国の番号から書くと 12 けた）と口座番号は、個人番号と同じけたの数になるので、個人番号としては見ない。
  if (field !== 'phone' && field !== 'bankNumber' && runs(text, PERSONAL_RUNS).some(personalNumberLike)) return 'personalNumber';
  if (PIN_NAMED.test(text) || PIN_WORD.test(text)) return 'pin';
  return null;
}
export const profileNeverStoredMessage = (field: ProfileField, found: ProfileNeverStored) =>
  `「${NOAH_PROFILE_FIELDS[field].label}」に、${PROFILE_NEVER_STORED_LABELS[found]}の形の数字があります。ここには入れないでください。Noahは${PROFILE_NEVER_STORED_LABELS[found]}を預かりません。違う数字の時は、書き方を変えてください。`;
