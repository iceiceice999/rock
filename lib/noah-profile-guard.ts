/**
 * 登録情報に預からない物（R-noah-registration-agent-02、W-noah-registration-agent-2）: 支払いカードの番号・暗証番号・個人番号・画像（身分証・顔）。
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
/** 画像を入れる欄の名前。書類の種類（identityDocument）は、登録先の項目の印で、登録情報の欄ではない。欄に足すと、同じように tsc が落ちる。 */
type ImageName = `${string}${'image' | 'Image' | 'photo' | 'Photo' | 'picture' | 'Picture' | 'selfie' | 'Selfie' | 'face' | 'Face' | 'portrait' | 'Portrait' | 'scan' | 'Scan' | 'document' | 'Document' | 'File'}${string}`;
export type ProfileFieldImage = Extract<ProfileField, ImageName>;
const noImageField: [ProfileFieldImage] extends [never] ? true : false = true;
void noImageField;

/** 数字の間の横線（「コード」の長音は変えない）。 */
const DASHES = /(?<=[0-9] ?)[\u2010-\u2015\u2212\u30fc\uff70](?= ?[0-9])/gu;
/** つながった数字か、4 けたずつなどの決まった区切りの数字だけを取り出す（住所の番地のような、短い数字の並びはつなげない）。 */
const runs = (text: string, pattern: string) => Array.from(text.matchAll(new RegExp(`(?<![0-9]|[0-9]${S})(?:${pattern})(?!${S}[0-9]|[0-9])`, 'gu')), (m) => m[0].replace(/[^0-9]/gu, ''));
const S = '[ \\-._/・]{1,3}';
/** 4 けたずつの番号のすぐ後ろにあっても「もっと長い番号の一部」と見ない、有効期限の形（MMYY・20YY）。 */
const EXPIRY = '(?:(?:0[1-9]|1[0-2])[2-4][0-9]|20[2-4][0-9])';
/** 区切って書いた番号。同じ区切りで、ちょうど 4 けたの数字が隣に続く時は「もっと長い番号か、数の一覧の一部」と見て外す（後ろの有効期限は除く）。 */
const grouped = (form: string, sep: string) => new RegExp(`(?<![0-9]|(?<![0-9])[0-9]{4}${sep})(?:${form})(?![0-9]|${sep}(?!${EXPIRY}(?!${sep}[0-9]{4}|[0-9]))[0-9]{4}(?![0-9]))`, 'gu');
/** 読点・改行は数の一覧にも使うので、ほかの区切りと混ぜず、4 つとも同じ区切りの時だけ見る。 */
const LIST_SEPARATORS = [' ?[,、] ?', ' ?\\r?\\n ?'];
/** カードの番号の書き方。14〜19 けたがつながった形は、隣に何の数字があっても見る。 */
const CARD_FORMS = [
  /(?<![0-9])[0-9]{14,19}(?![0-9])/gu,
  ...[`[0-9]{4}(?:${S}[0-9]{4}){3}`, `[0-9]{4}(?:${S}[0-9]{4}){3}${S}[0-9]{1,3}`, `[0-9]{4}${S}[0-9]{6}${S}[0-9]{4,5}`].map((form) => grouped(form, S)),
  ...LIST_SEPARATORS.map((sep) => grouped(`[0-9]{4}(?:${sep}[0-9]{4}){3}`, sep)),
];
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
/**
 * 暗証番号は検査の数字を持たないので、「暗証番号: 1234」「暗証番号(4桁): 1234」「暗証番号(1234)」のように、名前と数字が並んだ時だけ見分ける。
 * 「暗証番号 2024年に」「1000人が」「2024/04」のような年や数は止めない（「1234 名前」「1234 社員」などの、数の単位でない続きは止める）。
 */
const PIN_NAMED = /(?:暗証番号|パスコード|セキュリティコード|ピンコード|passcode|security code|\bcvv2?|\bcvc2?)\s*(?:\([^()]{0,6}[0-9] ?(?:桁|けた|ケタ)[^()]{0,6}\)\s*)?(?:は|が|is|[:=→])?\s*[「"'(]?[0-9]{3,8}(?![0-9]| ?(?:[年件桁人]|個(?!人)|行(?!き)|回(?![線答])|名(?!前|義)|社(?!員)|\/ ?[0-9]))/iu;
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
