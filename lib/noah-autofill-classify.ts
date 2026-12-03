/**
 * どこでも自動入力: 入力欄が「何を求めているか」を判定する。
 * 設計: docs/services/noah-autofill-everywhere.md
 *
 * 入力は欄の手がかり（autocomplete・ラベル・name など）だけ。DOM にも保存した値にも触らない。
 * 決められない欄は unknown を返す。推測で埋めるより、空のまま本人に渡す。
 */
import type { AutofillKey, AutofillNever } from './noah-autofill-fields.ts';

export type AutofillFieldSignals = {
  tag: 'input' | 'select' | 'textarea';
  /** input の type。 */
  type?: string;
  autocomplete?: string;
  name?: string;
  id?: string;
  /** label 要素・aria-label・表の見出しなど、その欄の名前。 */
  label?: string;
  placeholder?: string;
  /** 欄のまとまりの見出し（fieldset の legend・直前の見出し）。 */
  section?: string;
  maxLength?: number;
  /** select の選択肢。 */
  options?: readonly { value: string; text: string }[];
  /** 文書の言語（html の lang）。 */
  lang?: string;
  /** 画面に見えているか。見えない欄には入れない。 */
  visible?: boolean;
  /** 今入っている値。 */
  value?: string;
  /**
   * 1 つ前の欄と同じ行（同じ小さな入れ物）にあるか。画面を読む部品が決める。
   * false の時は、ラベルの無い欄でも、前の欄の続き（分かれた欄の 2 つ目・3 つ目）として扱わない。
   * 分からない時は書かない。書かない時は、今までどおり続きとして扱いうる。
   */
  joined?: boolean;
};

export type AutofillPart = 0 | 1 | 2 | 'year' | 'month' | 'day';
export type AutofillSource = 'autocomplete' | 'label' | 'placeholder' | 'attr';
export type AutofillFill = {
  kind: 'fill';
  key: AutofillKey;
  /** high: autocomplete かラベルで決まった。medium: placeholder・name・並び順から決めた。 */
  confidence: 'high' | 'medium';
  source: AutofillSource;
  part?: AutofillPart;
  /** 住所を 1 つの欄に入れる時、どこから（都道府県・市区町村・番地）どこまで入れるか。 */
  addressFrom?: 'prefecture' | 'city' | 'line1';
  addressThrough?: 'line1' | 'line2';
};
export type AutofillClass =
  | AutofillFill
  | { kind: 'never'; never: AutofillNever }
  | { kind: 'unknown' };

const UNKNOWN: AutofillClass = { kind: 'unknown' };

/* ---------- 手がかりの正規化 ---------- */

/** 全角と半角・大文字と小文字・空白の違いをなくす。書き方の注記（かっこの中）は残す。 */
export const normalizeAutofillLabel = (text: string | undefined): string =>
  (text ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

const NOTE = /してください|下さい|入力|例|まで|を含|も可|please|e\.g|example|format/;
/**
 * 判定に使うラベル。書き方の注記は判定を誤らせるので外す。
 * 「住所（建物名まで入力してください）」は住所、「住所（建物名）」は建物名、と分けるため、
 * 注記らしいかっこだけを外し、短い言い分け（姓・名・カナ・年など）は残す。
 */
const classLabel = (text: string | undefined): string =>
  normalizeAutofillLabel(text)
    .replace(/※.*$/, ' ')
    .replace(/[(【]([^)】]*)[)】]/g, (all: string, inner: string) => (NOTE.test(inner) ? ' ' : all))
    .replace(/[*:]|必須|任意|\(required\)|\(optional\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const normalizeAutofillAttr = (text: string | undefined): string =>
  (text ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

const japanese = (text: string): boolean => /[\u3040-\u30ff\u3400-\u9fff]/.test(text);

/** フォームが日本語の文脈か。値の書き方（姓名の順・日付の順）を決める時に使う。 */
export function autofillJapaneseContext(field: AutofillFieldSignals): boolean {
  if (japanese(`${field.label ?? ''}${field.placeholder ?? ''}${field.section ?? ''}`)) return true;
  return (field.lang ?? '').toLowerCase().startsWith('ja');
}

/* ---------- autocomplete ---------- */

const AUTO_FILL: Record<string, Partial<AutofillFill> & { key: AutofillKey }> = {
  name: { key: 'fullName' },
  'given-name': { key: 'givenName' },
  'family-name': { key: 'familyName' },
  email: { key: 'email' },
  tel: { key: 'phone' },
  'tel-national': { key: 'phone' },
  'tel-area-code': { key: 'phone', part: 0 },
  'tel-local-prefix': { key: 'phone', part: 1 },
  'tel-local-suffix': { key: 'phone', part: 2 },
  'postal-code': { key: 'postalCode' },
  'address-level1': { key: 'prefecture' },
  'address-level2': { key: 'city' },
  'address-line1': { key: 'addressLine1' },
  'address-line2': { key: 'addressLine2' },
  'street-address': { key: 'address' },
  bday: { key: 'birthDate' },
  'bday-year': { key: 'birthDate', part: 'year' },
  'bday-month': { key: 'birthDate', part: 'month' },
  'bday-day': { key: 'birthDate', part: 'day' },
  organization: { key: 'organization' },
};
const AUTO_NEVER: Record<string, AutofillNever> = {
  'new-password': 'password',
  'current-password': 'password',
  'one-time-code': 'oneTimeCode',
  'cc-number': 'cardNumber',
  'cc-exp': 'cardExpiry',
  'cc-exp-month': 'cardExpiry',
  'cc-exp-year': 'cardExpiry',
  'cc-csc': 'cardCvc',
  'cc-name': 'cardName',
  'cc-given-name': 'cardName',
  'cc-family-name': 'cardName',
  'cc-additional-name': 'cardName',
  'cc-type': 'cardName',
};
/** より細かい判定をラベルに任せてよい、広い意味の autocomplete。 */
const AUTO_GENERIC = new Set<AutofillKey>(['fullName', 'address', 'phone', 'birthDate']);

function fromAutocomplete(raw: string | undefined): AutofillClass | null {
  const tokens = (raw ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return null;
  // 勤務先・FAX などの連絡先は、本人の自宅の値ではないので入れない。
  if (tokens.some(t => t === 'work' || t === 'fax' || t === 'pager')) return UNKNOWN;
  const token = tokens.filter(t => !t.startsWith('section-') && !['shipping', 'billing', 'home', 'mobile', 'webauthn'].includes(t)).pop();
  if (!token || token === 'on' || token === 'off') return null;
  if (AUTO_NEVER[token]) return { kind: 'never', never: AUTO_NEVER[token] };
  const hit = AUTO_FILL[token];
  if (hit) return { kind: 'fill', confidence: 'high', source: 'autocomplete', ...hit };
  return null;
}

/* ---------- ラベル・name の決まり（上から順に試す） ---------- */

type Rule = {
  key?: AutofillKey;
  never?: AutofillNever;
  /** ラベルだけで決まる形。 */
  label?: RegExp;
  /** ラベルに加えて、context がラベルか見出しに無いと決めない形。 */
  bare?: RegExp;
  context?: RegExp;
  /** name・id の形。 */
  attr?: RegExp;
  deny?: RegExp;
  hint?: Pick<AutofillFill, 'addressFrom' | 'addressThrough'>;
};

const PASSPORT = /パスポート|旅券|passport/;
const BANK = /銀行|口座|金融機関|振込|受取|bank|payout/;
/** 本人ではない人・場所の欄。本人の値を入れない。 */
const OTHER_PERSON =
  /緊急連絡|保護者|配偶者|家族|同行者|同伴者|紹介者|推薦者|代理人|保証人|父親|母親|父の|母の|父母|お子様|子供|子ども|旧姓|\b(?:father|mother|parent|spouse|emergency|guardian|referr|companion|beneficiary|maiden|middle)/;
const WORKPLACE = /勤務先|職場|学校|会社の|\b(?:work|office|company|business|school) (?:phone|tel|address|e-?mail)/;
const NOT_RESIDENCE = /出生|本籍|出身|\bbirth/;

const NEVER_RULES: Rule[] = [
  { never: 'password', label: /パスワード|暗証|password|passcode|passphrase|\bpin\b/, attr: /(?:^|_)(?:pass(?:word|wd)?|pwd|passcode|pin)\d?(?:_|$)/ },
  { never: 'oneTimeCode', label: /認証コード|確認コード|認証番号|ワンタイム|verification code|one[- ]time|\botp\b|2段階|二段階/, attr: /(?:^|_)(?:otp|totp|one_time_code|verification_code|auth_code|sms_code|mfa_code)(?:_|$)/ },
  { never: 'cardCvc', label: /セキュリティコード|カード確認番号|\bcv[cv]2?\b|\bcsc\b/, attr: /(?:^|_)(?:cvc|cvv|cvv2|csc|cvn|security_code)(?:_|$)/ },
  { never: 'cardNumber', label: /カード番号|card ?(?:number|no\b)|クレジットカード/, attr: /(?:^|_)(?:cc_?num(?:ber)?|card_?num(?:ber)?|card_?no|ccnumber|ccno)(?:_|$)/ },
  { never: 'cardExpiry', label: /カード.{0,8}有効期限|card.{0,12}expir/, attr: /(?:^|_)(?:cc_?exp[a-z_]*|card_?exp[a-z_]*|exp_?(?:month|year|mm|yy|date))(?:_|$)/ },
  { never: 'cardName', label: /カード名義|name on card|card ?holder/, attr: /(?:^|_)(?:cc_?name|card_?holder(?:_?name)?|card_?name)(?:_|$)/ },
  { never: 'myNumber', label: /マイナンバー|個人番号|my ?number|individual number/, attr: /(?:^|_)(?:my_?number|kojin_?bango[a-z]*|individual_?number)(?:_|$)/ },
  { never: 'secretAnswer', label: /秘密の質問|合言葉|(?:security|secret) (?:question|answer)/, attr: /(?:^|_)(?:secret|security)_?(?:answer|question)(?:_|$)/ },
];

const FILL_RULES: Rule[] = [
  // 重要な項目。日付と発行国を番号より先に試す（name が passport_ で始まる欄を番号と取り違えない）。
  { key: 'passportIssueDate', label: /(?:パスポート|旅券).{0,10}(?:発行|交付)(?:年月日|日)|passport.{0,14}(?:issue|issuance)/, bare: /^(?:発行|交付)(?:年月日|日)|\bissue date|date of issue|issuance date/, context: PASSPORT, attr: /(?:^|_)passport_?(?:issue[a-z]*|issued)(?:_|$)/ },
  { key: 'passportExpiryDate', label: /(?:パスポート|旅券).{0,10}(?:有効期[限間]|満了)|passport.{0,16}expir/, bare: /^有効期[限間]|expiration date|expiry date|date of expir/, context: PASSPORT, attr: /(?:^|_)passport_?(?:expir[a-z]*|exp)(?:_|$)/ },
  { key: 'passportCountry', label: /(?:パスポート|旅券).{0,8}発行(?:国|地)|passport.{0,12}country/, bare: /^発行国|issuing country|country of (?:issue|issuance)/, context: PASSPORT, attr: /(?:^|_)(?:passport_?(?:issuing_?)?country|issuing_?country|country_?of_?issue)(?:_|$)/ },
  { key: 'passportNumber', label: /(?:パスポート|旅券).{0,8}(?:番号|no\b|ナンバー)|passport.{0,10}(?:number|no\b|#|num\b)/, attr: /(?:^|_)passport(?:_?(?:number|num|no|id))?$/ },
  { key: 'nationality', label: /国籍|nationality|citizenship/, attr: /(?:^|_)(?:nationality|citizenship|kokuseki)(?:_|$)/ },
  { key: 'bankHolder', label: /口座名義|名義人|account holder/, attr: /(?:^|_)(?:account_?holder(?:_?name)?|kou?za_?meigi|meigi(?:nin)?)(?:_|$)/ },
  { key: 'bankNumber', label: /口座番号|account (?:number|no\b)/, attr: /(?:^|_)(?:(?:bank_?)?account_?(?:number|num|no)|kou?za_?(?:bango[a-z]*|no|number))(?:_|$)/ },
  { key: 'bankType', label: /口座種[別類目]|預金種[別目類]|account type/, attr: /(?:^|_)(?:account_?type|kou?za_?(?:shubetsu|type)|deposit_?type)(?:_|$)/ },
  { key: 'bankBranch', label: /支店|\bbranch/, attr: /(?:^|_)(?:branch|shiten)(?:_?(?:name|code|no|number))?(?:_|$)/ },
  { key: 'bankName', label: /銀行名|金融機関|bank name|^銀行$/, attr: /(?:^|_)(?:bank(?:_?name)?|ginkou?(?:_?mei)?)(?:_|$)/ },
  // 普通の項目。
  { key: 'email', label: /メール|e[- ]?mail/, attr: /(?:^|_)(?:e_?mail|mail)(?:_?(?:address|addr))?\d?(?:_|$)/ },
  { key: 'organization', label: /会社名|法人名|屋号|団体名|勤務先(?:名|名称)?$|\bcompany(?: name)?$|organi[sz]ation|\bemployer(?: name)?$/, attr: /(?:^|_)(?:company(?:_?name)?|organi[sz]ation|org_?name|kaisha(?:_?mei)?|yago)(?:_|$)/ },
  { key: 'postalCode', label: /郵便番号|〒|postal ?code|post ?code|\bzip\b/, attr: /(?:^|_)(?:zip(?:_?code)?|postal(?:_?code)?|post_?code|postcode|yubin(?:_?bango[a-z]*)?)\d?(?:_|$)/, deny: NOT_RESIDENCE },
  { key: 'address', label: /市区町村.{0,4}(?:番地|町名|以降)|市区町村以下/, hint: { addressFrom: 'city' }, deny: NOT_RESIDENCE },
  { key: 'prefecture', label: /都道府県|prefecture|\bstate\b|province/, attr: /(?:^|_)(?:pref(?:ecture)?(?:_?(?:name|code|id))?|todou?fuken|state|province|address_?level_?1)(?:_|$)/, deny: NOT_RESIDENCE },
  { key: 'city', label: /市区町村|市町村|区市町村|市区郡|郡市区|\bcity\b|\btown\b|locality/, attr: /(?:^|_)(?:city|shikuchou?son|locality|address_?level_?2)(?:_|$)/, deny: NOT_RESIDENCE },
  { key: 'addressLine2', label: /建物|マンション|アパート|部屋番号|号室|ビル名|address line ?2|apartment|\bapt\b|\bsuite\b|building/, attr: /(?:^|_)(?:address_?line_?2|building|tatemono|apartment|room(?:_?(?:no|number))?)(?:_|$)/ },
  { key: 'addressLine1', label: /番地|丁目|町名|町域|以降の住所|address line ?1|\bstreet\b/, attr: /(?:^|_)(?:address_?line_?1|street(?:_?address)?|banchi|chou?me)(?:_|$)/, deny: NOT_RESIDENCE },
  { key: 'address', label: /住所|所在地|\baddress\b/, attr: /(?:^|_)(?:address|addr|juu?sho|jyusho)(?:_|$)/, deny: /メール|e[- ]?mail|\bip\b|url|\bweb\b|\bmac\b|wallet|ウォレット|出生|本籍|出身|\bbirth/ },
  { key: 'phone', label: /電話|携帯|\btel\b|telephone|phone|\bmobile\b|連絡先番号/, attr: /(?:^|_)(?:tel|phone|mobile|keitai|denwa|telephone)(?:_?(?:number|num|no))?\d?(?:_|$)/, deny: /fax|ファックス|ファクス|キャリア|carrier|機種|メーカー|\bmodel\b/ },
  { key: 'birthDate', label: /生年月日|誕生日|date of birth|birth ?date|birthday|\bdob\b/, attr: /(?:^|_)(?:birth(?:_?(?:date|day))?|bday|dob|birthday|seinengappi)(?:_?(?:y(?:ear|yyy)?|m(?:onth|m)?|d(?:ay|d)?))?(?:_|$)/ },
];

/* ---------- 氏名（漢字・カナ・ローマ字、姓・名） ---------- */

const NAME_WORD =
  /氏名|名前|姓名|フルネーム|芳名|^姓|^名(?:$|[ (])|^氏$|\(姓\)|\(名\)|セイ|メイ|苗字|名字|フリガナ|ふりがな|よみがな|^name\b|\bsurname\b|\bforename\b|\b(?:first|last|family|given|full|your|legal)\b.*\bname\b/;
/** カードの名義は、氏名と書き方が違う（ローマ字）ので、氏名を入れない。 */
const CARD_SECTION = /クレジット|カード情報|お支払い?情報|credit card|card (?:details|information)|payment (?:details|information)/;
const NOT_PERSON_NAME =
  /会社|法人|屋号|団体|建物|ビル|マンション|アパート|銀行|支店|口座|名義|商品|件名|ユーザー|ログイン|ニックネーム|表示名|ハンドル|アカウント|ペット|学校|店舗|店名|部署|駅|カード|ファイル|プロジェクト|サイト|ドメイン|user ?name|login|nick|display|screen name|company|business|\bcard\b|bank|account|file|\bpet\b|school|domain|project|product|store|shop|entity/;
const KANA_WORD = /フリガナ|ふりがな|カナ(?!ダ)|かな|kana|よみがな|ヨミ|読み|セイ|メイ/;
const ROMAN_WORD = /ローマ字|romaji|roman|英字|アルファベット|alphabet|パスポート(?:表記|記載)|半角英/;

function nameKey(script: 'kanji' | 'kana' | 'roman', part: 'full' | 'family' | 'given'): AutofillKey {
  const table = {
    kanji: { full: 'fullName', family: 'familyName', given: 'givenName' },
    kana: { full: 'fullNameKana', family: 'familyNameKana', given: 'givenNameKana' },
    roman: { full: 'fullNameRoman', family: 'familyNameRoman', given: 'givenNameRoman' },
  } as const;
  return table[script][part];
}

function nameFromLabel(label: string): AutofillKey | null {
  if (!NAME_WORD.test(label) || NOT_PERSON_NAME.test(label)) return null;
  const script = ROMAN_WORD.test(label) ? 'roman' : KANA_WORD.test(label) ? 'kana' : 'kanji';
  const rest = label.replace(/氏名|お名前|名前|姓名|フルネーム|ご芳名|芳名|フリガナ|ふりがな|よみがな|ローマ字/g, ' ');
  const family = /姓|セイ|苗字|名字|氏|\blast|family|surname/.test(rest);
  const given = /名(?!字)|メイ|\bfirst|given|forename/.test(rest.replace(/苗字|名字/g, ' '));
  const part = family === given ? 'full' : family ? 'family' : 'given';
  return nameKey(script, part);
}

/** user_name・display_name のように、name の直前の語が人の氏名ではないことを示す形。user[last_name] は氏名なので外さない。 */
const ATTR_NOT_PERSON = /(?:^|_)(?:user|login|nick|display|screen|company|corp|org|bank|branch|card|cc|file|product|item|pet|school|shop|store|account|domain|project|building|tatemono|city|pref|town|kaisha|host|site|event|group|team)_?name(?:_|$)/;
/** name・id が、本人ではない人・場所の欄だと示す語。 */
const ATTR_OTHER = /(?:^|_)(?:emergency|kinkyu|father|mother|parent|spouse|guardian|work|office|kinmusaki|fax|referrer|referral|friend|recipient|gift|maiden|middle)(?:_|$)/;

function nameFromAttr(attr: string): AutofillKey | null {
  if (!attr || ATTR_NOT_PERSON.test(attr)) return null;
  const kana = /(?:^|_)(?:kana|furigana|hurigana|yomi(?:gana)?|ruby)(?:_|$)/.test(attr);
  const roman = /(?:^|_)(?:roman|romaji|alphabet)(?:_|$)/.test(attr);
  const family = /(?:^|_)(?:last_?name|family_?name|surname|sei|lname|myou?ji)(?:_|$)/.test(attr);
  const given = /(?:^|_)(?:first_?name|given_?name|forename|mei|fname)(?:_|$)/.test(attr);
  const full = /(?:^|_)(?:name|full_?name|shimei|simei|namae|your_?name)(?:_|$)/.test(attr);
  if (!family && !given && !full && !kana) return null;
  const script = roman ? 'roman' : kana ? 'kana' : 'kanji';
  return nameKey(script, family === given ? 'full' : family ? 'family' : 'given');
}

/* ---------- 1 つの欄の判定 ---------- */

type TextHit = { result: AutofillClass; rule?: Rule };

function matchLabel(label: string, context: string, source: 'label' | 'placeholder'): TextHit | null {
  if (!label) return null;
  for (const rule of NEVER_RULES) {
    if (rule.label?.test(label)) return { result: { kind: 'never', never: rule.never! } };
  }
  const confidence = source === 'label' ? 'high' : 'medium';
  const tryRules = (rules: Rule[]): TextHit | null => {
    for (const rule of rules) {
      const direct = rule.label?.test(label);
      const withContext = !direct && rule.bare?.test(label) && rule.context?.test(context);
      if (!direct && !withContext) continue;
      if (rule.deny?.test(context)) return { result: UNKNOWN };
      return { result: { kind: 'fill', key: rule.key!, confidence, source, ...rule.hint }, rule };
    }
    return null;
  };
  // 「会社名」「銀行名」「町名」などを氏名より先に決めるため、決まりの表を氏名より前に試す。
  const byRule = tryRules(FILL_RULES);
  if (byRule) return byRule;
  const name = nameFromLabel(label);
  if (name) return { result: { kind: 'fill', key: name, confidence, source } };
  return null;
}

function matchAttr(attr: string): TextHit | null {
  if (!attr) return null;
  for (const rule of NEVER_RULES) {
    if (rule.attr?.test(attr)) return { result: { kind: 'never', never: rule.never! } };
  }
  if (ATTR_OTHER.test(attr)) return { result: UNKNOWN };
  for (const rule of FILL_RULES) {
    if (rule.attr?.test(attr)) {
      return { result: { kind: 'fill', key: rule.key!, confidence: 'medium', source: 'attr', ...rule.hint }, rule };
    }
  }
  const name = nameFromAttr(attr);
  if (name) return { result: { kind: 'fill', key: name, confidence: 'medium', source: 'attr' } };
  return null;
}

const IGNORED_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'image', 'file', 'checkbox', 'radio', 'range', 'color', 'search']);
const DATE_KEYS = new Set<AutofillKey>(['birthDate', 'passportIssueDate', 'passportExpiryDate']);
const FAMILY: Partial<Record<AutofillKey, string>> = {
  fullName: 'name', familyName: 'name', givenName: 'name',
  fullNameKana: 'name', familyNameKana: 'name', givenNameKana: 'name',
  fullNameRoman: 'name', familyNameRoman: 'name', givenNameRoman: 'name',
  address: 'address', prefecture: 'address', city: 'address', addressLine1: 'address', addressLine2: 'address',
  phone: 'phone', birthDate: 'birth',
};
const isDateKey = (key: AutofillKey): boolean => DATE_KEYS.has(key);

function datePartFromOptions(options: AutofillFieldSignals['options']): AutofillPart | undefined {
  if (!options?.length) return undefined;
  const numbers = options
    .map(o => /^\s*(\d{1,4})\s*[年月日]?\s*$/.exec(o.text.normalize('NFKC')) ?? /^(\d{1,4})$/.exec(o.value))
    .filter((m): m is RegExpExecArray => !!m)
    .map(m => +m[1]);
  if (options.some(o => /^(?:jan|january|1月)/i.test(o.text.trim())) && options.length <= 14) return 'month';
  if (numbers.length < Math.min(options.length - 1, 12)) return undefined;
  const max = Math.max(...numbers);
  if (max > 1900) return 'year';
  if (max === 12) return 'month';
  if (max >= 28 && max <= 31) return 'day';
  return undefined;
}

function ownDatePart(field: AutofillFieldSignals, label: string, attr: string): AutofillPart | undefined {
  const placeholder = classLabel(field.placeholder);
  const text = `${label} ${placeholder}`;
  const year = /\((?:年|西暦)\)|(?:^| )(?:年|西暦|yyyy|year)(?: |$)|\byear\b/.test(text) || /(?:^|_)(?:year|yyyy|yy|nen|y)$/.test(attr);
  const month = /\(月\)|(?:^| )(?:月|mm|month)(?: |$)|\bmonth\b/.test(text) || /(?:^|_)(?:month|mm|tsuki|gatsu|m)$/.test(attr);
  const day = /\(日\)|(?:^| )(?:日|dd|day)(?: |$)|\bday\b/.test(text) || /(?:^|_)(?:day|dd|nichi|d)$/.test(attr);
  if (+year + +month + +day === 1) return year ? 'year' : month ? 'month' : 'day';
  return datePartFromOptions(field.options);
}

/** 1 つの欄だけを見て判定する。並び順が要る判定（3 つに分かれた電話番号など）は classifyAutofillForm が行う。 */
export function classifyAutofillField(field: AutofillFieldSignals): AutofillClass {
  return classifyDetailed(field).result;
}

/** 自分の手がかりから、分かれた欄の何番目かを決める（年月日の選択肢・郵便番号の桁数）。 */
function withOwnPart(result: AutofillFill, field: AutofillFieldSignals): AutofillFill {
  const type = (field.type ?? '').toLowerCase();
  if (isDateKey(result.key) && result.part === undefined && type !== 'date') {
    const part = ownDatePart(field, classLabel(field.label), normalizeAutofillAttr(field.name) || normalizeAutofillAttr(field.id));
    if (part !== undefined) return { ...result, part };
  }
  if (result.key === 'postalCode' && result.part === undefined) {
    if (field.maxLength === 3) return { ...result, part: 0 };
    if (field.maxLength === 4) return { ...result, part: 1 };
  }
  return result;
}

/**
 * decided: どれかの決まりがこの欄を決めた（「入れない」と決めた場合も含む）。
 * 手がかりが何も無い欄だけが、直前の欄と同じまとまりとして扱われる。
 */
function classifyDetailed(field: AutofillFieldSignals): { result: AutofillClass; decided: boolean } {
  const result = classifyOwn(field);
  if (result !== NO_SIGNAL) return { result, decided: true };
  return { result: UNKNOWN, decided: false };
}

const NO_SIGNAL: AutofillClass = { kind: 'unknown' };

function classifyOwn(field: AutofillFieldSignals): AutofillClass {
  const type = (field.type ?? '').toLowerCase();
  if (field.tag === 'input' && IGNORED_TYPES.has(type)) return UNKNOWN;
  if (type === 'password') return { kind: 'never', never: 'password' };

  const label = classLabel(field.label);
  const placeholder = classLabel(field.placeholder);
  const section = normalizeAutofillLabel(field.section);
  const context = `${label} ${section}`;
  const name = normalizeAutofillAttr(field.name);
  const id = normalizeAutofillAttr(field.id);

  const auto = fromAutocomplete(field.autocomplete);
  const text =
    matchLabel(label, context, 'label') ??
    matchLabel(placeholder, `${placeholder} ${context}`, 'placeholder') ??
    matchAttr(name) ??
    matchAttr(id);

  // 「保存しない欄」は、どの手がかりで見つけても最優先にする。
  if (auto?.kind === 'never') return auto;
  if (text?.result.kind === 'never') return text.result;
  // 安全側: ラベルが unknown と決めた欄（別の人の欄など）は、autocomplete があっても入れない。
  if (text?.result.kind === 'unknown') return UNKNOWN;

  let result: AutofillClass | undefined;
  if (auto?.kind === 'fill') {
    const refined = text?.result;
    const sameFamily = refined?.kind === 'fill' && FAMILY[refined.key] && FAMILY[refined.key] === FAMILY[auto.key];
    // 氏名は、autocomplete が「姓」でもラベルが「セイ（カナ）」のことが多い。同じ仲間ならラベルを採る。
    const preferLabel = sameFamily && (AUTO_GENERIC.has(auto.key) || FAMILY[auto.key] === 'name');
    result = preferLabel ? { ...refined, confidence: 'high' } : auto;
  } else if (auto?.kind === 'unknown') {
    return UNKNOWN;
  } else {
    result = text?.result;
  }
  // type=email は、ほかに手がかりが無くてもメールの欄。type=tel は郵便番号や認証コードにも使われるので、決め手にしない。
  if (!result && type === 'email') result = { kind: 'fill', key: 'email', confidence: 'medium', source: 'attr' };
  if (!result) return !auto && !text ? NO_SIGNAL : UNKNOWN;
  if (result.kind !== 'fill') return UNKNOWN;

  if (OTHER_PERSON.test(context)) return UNKNOWN;
  if (FAMILY[result.key] === 'name' && CARD_SECTION.test(context)) return { kind: 'never', never: 'cardName' };
  if (result.key !== 'organization' && WORKPLACE.test(context)) return UNKNOWN;
  if (type === 'email' && result.key !== 'email') return UNKNOWN;
  if (result.key === 'email' && (field.tag === 'select' || type === 'tel' || type === 'date')) return UNKNOWN;
  if ((type === 'date' || type === 'month') && !isDateKey(result.key)) return UNKNOWN;

  return withOwnPart(result, field);
}

/* ---------- フォーム全体での判定（並び順と文脈） ---------- */

/** 1 つの見出しの下に、いくつの欄が並びうるか。ここにある項目だけが、分かれた欄になりうる。 */
const GROUP_LIMIT: Partial<Record<AutofillKey, number>> = {
  phone: 3, postalCode: 2, birthDate: 3, passportIssueDate: 3, passportExpiryDate: 3,
  fullName: 2, fullNameKana: 2, fullNameRoman: 2,
};

/**
 * 分かれた欄の 1 つの箱に入る長さの上限（電話は市外局番の 5 桁、郵便番号は後ろの 4 桁、日付は年の 4 桁）。
 * maxLength がこれより長い欄と、日付を選ぶ欄（type=date）は、1 つで全部が入る欄なので、分かれた欄の一部にしない。
 */
const PART_MAX: Partial<Record<AutofillKey, number>> = { phone: 5, postalCode: 4, birthDate: 4, passportIssueDate: 4, passportExpiryDate: 4 };

function fitsPart(key: AutofillKey, field: AutofillFieldSignals): boolean {
  const type = (field.type ?? '').toLowerCase();
  if (isDateKey(key) && (type === 'date' || type === 'month')) return false;
  const max = PART_MAX[key];
  return !max || !field.maxLength || field.maxLength <= max;
}

const sameGroup = (first: AutofillFieldSignals, other: AutofillFieldSignals): boolean => {
  const a = classLabel(first.label);
  const b = classLabel(other.label);
  return !b || a === b;
};

/**
 * 同じ項目の欄が続く所を、組に分ける。2 つ目からの欄は、ラベルが無いか最初の欄と同じラベルで、
 * 前の欄と同じ見出しの下・同じ行にある時だけ、同じ組に入る。「電話番号」の 3 つの箱と「携帯電話」の 3 つの箱は、別の組になる。
 */
function clustersOf(classes: AutofillClass[], fields: readonly AutofillFieldSignals[], test: (c: AutofillFill) => boolean): [number, number][] {
  const clusters: [number, number][] = [];
  let start = -1;
  for (let i = 0; i <= classes.length; i++) {
    const c = classes[i];
    const fill = c?.kind === 'fill' && test(c) ? c : undefined;
    const head = start >= 0 ? (classes[start] as AutofillFill) : undefined;
    const sameSection = !!fill && (!fields[i].section || fields[i].section === fields[i - 1]?.section);
    const joins = !!fill && !!head && fill.key === head.key && sameGroup(fields[start], fields[i]) && sameSection && fields[i].joined !== false;
    if (head && !joins) {
      clusters.push([start, i]);
      start = -1;
    }
    if (fill && start < 0) start = i;
  }
  return clusters;
}

/** 組の中の欄の役割（何番目か）が、決めたい並び（[0, 1, 2] など）と食い違わないか。 */
const compatible = (parts: (AutofillPart | undefined)[], wanted: readonly AutofillPart[]): boolean =>
  parts.length === wanted.length && parts.every((p, n) => p === undefined || p === wanted[n]);

/**
 * 分かれた欄の組（電話の 3 つの箱・年月日など）を、上から順に分ける。
 * 同じ項目でも、役割（何番目か）がもう一度出てきたら、別の組（自宅の電話と携帯の電話など）。
 */
export function autofillPartGroups(classes: readonly AutofillClass[]): number[][] {
  const groups: number[][] = [];
  let current: { key: AutofillKey; parts: Set<AutofillPart>; members: number[] } | null = null;
  classes.forEach((c, index) => {
    if (c.kind !== 'fill' || c.part === undefined) return;
    if (!current || current.key !== c.key || current.parts.has(c.part)) {
      current = { key: c.key, parts: new Set(), members: [] };
      groups.push(current.members);
    }
    current.parts.add(c.part);
    current.members.push(index);
  });
  return groups;
}

/**
 * フォームの欄を上から順に渡して、全部の欄を判定する。
 * 分かれた欄（電話 3 つ・郵便番号 2 つ・年月日・姓名）と、住所の欄の役割を、並びと他の欄から決める。
 */
export function classifyAutofillForm(fields: readonly AutofillFieldSignals[]): AutofillClass[] {
  const detailed = fields.map(classifyDetailed);
  const out = detailed.map(d => d.result);

  // ラベルも手がかりも無い欄は、直前の欄と同じまとまりの 2 つ目・3 つ目として扱う
  // （「電話番号」の下に並ぶ 3 つの箱、「生年月日」の下に並ぶ 3 つの選択肢など）。
  // 前の欄と別の行にある欄と、1 つで全部が入る長さの欄は、続きにしない。
  let size = 1;
  for (let i = 1; i < fields.length; i++) {
    const head = out[i - 1];
    const limit = head.kind === 'fill' ? GROUP_LIMIT[head.key] : undefined;
    const field = fields[i];
    const sameSection = !field.section || field.section === fields[i - 1].section;
    const textLike = field.tag !== 'textarea' && !IGNORED_TYPES.has((field.type ?? '').toLowerCase());
    const continues =
      head.kind === 'fill' && !!limit && size < limit && field.joined !== false &&
      fitsPart(head.key, fields[i - 1]) && fitsPart(head.key, field) &&
      !detailed[i].decided && !classLabel(field.label) && sameSection && textLike;
    if (continues && head.kind === 'fill') {
      const { part: _part, ...rest } = head;
      out[i] = withOwnPart(rest, field);
      size += 1;
    } else {
      size = 1;
    }
  }
  const set = (i: number, patch: Partial<AutofillFill>) => {
    const c = out[i];
    if (c.kind === 'fill') out[i] = { ...c, ...patch };
  };

  // 分かれた欄: 同じ組の欄の役割（何番目か）を決める。役割を決められない組は、組の全部の欄に入れない。
  // 1 つの値の全体を、小さな箱の 1 つずつに入れない（「090-0000-1234」を 3 つの箱の全部に入れない）。
  for (const [a, b] of clustersOf(out, fields, c => GROUP_LIMIT[c.key] !== undefined)) {
    if (b - a < 2) continue;
    const members = Array.from({ length: b - a }, (_, n) => a + n);
    const key = (out[a] as AutofillFill).key;
    const parts = members.map(i => (out[i] as AutofillFill).part);
    if (FAMILY[key] === 'name') {
      // 姓名: 「お名前」の下に欄が 2 つ並ぶ形。日本語のフォームでは姓・名の順。ほかの形は順が決まらない。
      if (b - a === 2 && autofillJapaneseContext(fields[a])) {
        const [family, given]: [AutofillKey, AutofillKey] =
          key === 'fullNameKana' ? ['familyNameKana', 'givenNameKana'] : key === 'fullNameRoman' ? ['familyNameRoman', 'givenNameRoman'] : ['familyName', 'givenName'];
        set(a, { key: family, confidence: 'medium' });
        set(a + 1, { key: given, confidence: 'medium' });
      } else {
        members.forEach(i => (out[i] = UNKNOWN));
      }
      continue;
    }
    if (key === 'phone' && compatible(parts, [0, 1, 2])) {
      // 電話番号: 同じ組の 3 つの欄は、3 つに分けて入れる。
      members.forEach((i, n) => set(i, { part: n as AutofillPart }));
    } else if (key === 'postalCode' && compatible(parts, [0, 1])) {
      // 郵便番号: 同じ組の 2 つの欄は、前 3 桁と後ろ 4 桁。
      members.forEach((i, n) => set(i, { part: n as AutofillPart }));
    } else if (isDateKey(key) && b - a === 3 && !(parts.every(p => p !== undefined) && new Set(parts).size === 3)) {
      // 年月日: 自分の手がかりで決まらない時は、桁数か日本語の並び（年・月・日）で決める。
      const lengths = members.map(i => fields[i].maxLength);
      const yearFirst = lengths[0] === 4 || (lengths.every(l => l === undefined) && autofillJapaneseContext(fields[a]));
      if (yearFirst && lengths[2] !== 4 && compatible(parts, ['year', 'month', 'day'])) {
        (['year', 'month', 'day'] as const).forEach((part, n) => set(a + n, { part }));
      } else {
        members.forEach(i => (out[i] = UNKNOWN));
      }
    }
    // 役割が決まらない欄が 1 つでも残ったら、組の全部に入れない。
    if (members.some(i => out[i].kind !== 'fill' || (out[i] as AutofillFill).part === undefined)) {
      members.forEach(i => (out[i] = UNKNOWN));
    }
  }

  // 住所: 「住所」とだけ書いた欄が、どこからどこまでを求めているかを、他の欄から決める。
  const has = (key: AutofillKey) => out.some(c => c.kind === 'fill' && c.key === key);
  const generic = out.flatMap((c, i) => (c.kind === 'fill' && c.key === 'address' ? [i] : []));
  if (generic.length > 2) {
    generic.forEach(i => (out[i] = UNKNOWN));
  } else if (generic.length === 2) {
    // 「住所1」「住所2」: 2 つ目は建物名。
    out[generic[1]] = { ...(out[generic[1]] as AutofillFill), key: 'addressLine2' };
  }
  const line2 = has('addressLine2');
  for (const i of generic) {
    const c = out[i];
    if (c.kind !== 'fill' || c.key !== 'address') continue;
    const from = c.addressFrom ?? (has('city') ? 'line1' : has('prefecture') ? 'city' : 'prefecture');
    out[i] = { ...c, addressFrom: from, addressThrough: line2 ? 'line1' : 'line2' };
  }
  // 「番地」の欄しか無く、建物名の欄が無いフォームでは、番地の欄に建物名まで入れる。
  out.forEach((c, i) => {
    if (c.kind === 'fill' && c.key === 'addressLine1') out[i] = { ...c, addressThrough: line2 ? 'line1' : 'line2' };
  });

  // 銀行: 「支店」「account number」だけでは別の物かもしれない。銀行の文脈がある時だけ残す。
  const bankKeys = new Set<AutofillKey>(['bankName', 'bankBranch', 'bankType', 'bankNumber', 'bankHolder']);
  const bankContext = fields.some((f, i) => {
    const c = out[i];
    return c.kind === 'fill' && bankKeys.has(c.key) && BANK.test(normalizeAutofillLabel(`${f.label ?? ''} ${f.section ?? ''}`));
  });
  if (!bankContext) {
    out.forEach((c, i) => {
      if (c.kind === 'fill' && bankKeys.has(c.key)) out[i] = UNKNOWN;
    });
  }
  return out;
}
