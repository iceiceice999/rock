/**
 * どこでも自動入力（登録Agentの端末側）の項目表。
 * 設計: docs/services/noah-autofill-everywhere.md
 *
 * - 保存する値の種類と、その扱い（普通・重要・保存しない）を 1 か所で決める。
 * - ここは DOM にも通信にも触らない純関数だけを置く。ブラウザ拡張・iOS・Android が同じ決まりを使う。
 */

/** 普通: 一度の同意で覚えてよい。重要: 覚える時も入れる時も本人が確かめる。 */
export type AutofillTier = 'basic' | 'sensitive';

export const AUTOFILL_FIELDS = {
  fullName: { label: '氏名', tier: 'basic' },
  familyName: { label: '姓', tier: 'basic' },
  givenName: { label: '名', tier: 'basic' },
  fullNameKana: { label: '氏名（カナ）', tier: 'basic' },
  familyNameKana: { label: '姓（カナ）', tier: 'basic' },
  givenNameKana: { label: '名（カナ）', tier: 'basic' },
  fullNameRoman: { label: '氏名（ローマ字）', tier: 'basic' },
  familyNameRoman: { label: '姓（ローマ字）', tier: 'basic' },
  givenNameRoman: { label: '名（ローマ字）', tier: 'basic' },
  email: { label: 'メール', tier: 'basic' },
  phone: { label: '電話番号', tier: 'basic' },
  postalCode: { label: '郵便番号', tier: 'basic' },
  prefecture: { label: '都道府県', tier: 'basic' },
  city: { label: '市区町村', tier: 'basic' },
  addressLine1: { label: '町名・番地', tier: 'basic' },
  addressLine2: { label: '建物名・部屋番号', tier: 'basic' },
  address: { label: '住所', tier: 'basic' },
  birthDate: { label: '生年月日', tier: 'basic' },
  organization: { label: '会社名・屋号', tier: 'basic' },
  bankName: { label: '銀行名', tier: 'sensitive' },
  bankBranch: { label: '支店名・支店番号', tier: 'sensitive' },
  bankType: { label: '口座種別', tier: 'sensitive' },
  bankNumber: { label: '口座番号', tier: 'sensitive' },
  bankHolder: { label: '口座名義', tier: 'sensitive' },
  passportNumber: { label: 'パスポート番号', tier: 'sensitive' },
  passportIssueDate: { label: 'パスポートの発行日', tier: 'sensitive' },
  passportExpiryDate: { label: 'パスポートの有効期限', tier: 'sensitive' },
  passportCountry: { label: 'パスポートの発行国', tier: 'sensitive' },
  nationality: { label: '国籍', tier: 'sensitive' },
} as const satisfies Record<string, { label: string; tier: AutofillTier }>;

export type AutofillKey = keyof typeof AUTOFILL_FIELDS;
export type AutofillVault = Partial<Record<AutofillKey, string>>;

/**
 * 見つけても、保存しない・入れない欄。
 * myNumber は番号法の収集・保管の制限があるので、法律の確認が済むまでここに置く。
 */
export const AUTOFILL_NEVER = {
  password: 'パスワード',
  oneTimeCode: '認証コード',
  cardNumber: 'カード番号',
  cardExpiry: 'カードの有効期限',
  cardCvc: 'カードのセキュリティコード',
  cardName: 'カードの名義',
  myNumber: '個人番号（マイナンバー）',
  secretAnswer: '秘密の質問の答え',
} as const;
export type AutofillNever = keyof typeof AUTOFILL_NEVER;

export const autofillKey = (value: unknown): value is AutofillKey =>
  typeof value === 'string' && Object.hasOwn(AUTOFILL_FIELDS, value);
export const autofillTier = (key: AutofillKey): AutofillTier =>
  AUTOFILL_FIELDS[key].tier;

export const PREFECTURES = [
  '北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県',
  '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県',
  '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県',
  '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県',
  '奈良県', '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県',
  '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県',
  '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県',
] as const;

/* ---------- 文字の整え方 ---------- */

const HALF_KANA =
  'ｦｧｨｩｪｫｬｭｮｯｰｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ';
const FULL_KANA =
  'ヲァィゥェォャュョッーアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン';
const VOICED: Record<string, string> = {
  ガ: 'ｶﾞ', ギ: 'ｷﾞ', グ: 'ｸﾞ', ゲ: 'ｹﾞ', ゴ: 'ｺﾞ', ザ: 'ｻﾞ', ジ: 'ｼﾞ',
  ズ: 'ｽﾞ', ゼ: 'ｾﾞ', ゾ: 'ｿﾞ', ダ: 'ﾀﾞ', ヂ: 'ﾁﾞ', ヅ: 'ﾂﾞ', デ: 'ﾃﾞ',
  ド: 'ﾄﾞ', バ: 'ﾊﾞ', ビ: 'ﾋﾞ', ブ: 'ﾌﾞ', ベ: 'ﾍﾞ', ボ: 'ﾎﾞ', パ: 'ﾊﾟ',
  ピ: 'ﾋﾟ', プ: 'ﾌﾟ', ペ: 'ﾍﾟ', ポ: 'ﾎﾟ', ヴ: 'ｳﾞ',
};

/** 全角の英数字・記号・空白を半角にする。漢字とかなは変えない。 */
export const toHalfWidthAscii = (text: string): string =>
  text
    .replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/　/g, ' ')
    .replace(/[‐‑‒–—―−]/g, '-');

/** 半角の英数字・記号・空白を全角にする。 */
export const toFullWidthAscii = (text: string): string =>
  text
    .replace(/[!-~]/g, c => String.fromCharCode(c.charCodeAt(0) + 0xfee0))
    .replace(/ /g, '　');

export const hiraganaToKatakana = (text: string): string =>
  text.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
export const katakanaToHiragana = (text: string): string =>
  text.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));

/** 半角カナを全角カナにする（濁点・半濁点を 1 文字にまとめる）。 */
export const halfKanaToFull = (text: string): string =>
  text.replace(/[\uff61-\uff9f]+/g, run => run.normalize('NFKC'));

/** 全角カナを半角カナにする（銀行の口座名義などで求められる）。 */
export function fullKanaToHalf(text: string): string {
  let out = '';
  for (const c of text) {
    const index = FULL_KANA.indexOf(c);
    if (VOICED[c]) out += VOICED[c];
    else if (index >= 0) out += HALF_KANA[index];
    else if (c === '　') out += ' ';
    else out += c;
  }
  return out;
}

const hasJapanese = (text: string): boolean =>
  /[\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f]/.test(text);
export const containsJapanese = hasJapanese;

/* ---------- 保存する前の正規化（形が合わない値は覚えない） ---------- */

const pad = (n: number, width = 2): string => String(n).padStart(width, '0');

function validDate(y: number, m: number, d: number): string | null {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

/** 日付の文字列を YYYY-MM-DD にする。月と日のどちらが先か決められない形は null。 */
export function parseAutofillDate(raw: string): string | null {
  const text = toHalfWidthAscii(raw).trim();
  let m = /^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?$/.exec(text);
  if (m) return validDate(+m[1], +m[2], +m[3]);
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (m) return validDate(+m[1], +m[2], +m[3]);
  return null;
}

let regionNames: Map<string, string> | undefined;
/** 国の名前（日本語・英語）と 2 文字のコードの対応を、実行環境の Intl から作る。 */
function regions(): Map<string, string> {
  if (regionNames) return regionNames;
  const map = new Map<string, string>();
  const ja = new Intl.DisplayNames(['ja'], { type: 'region', fallback: 'none' });
  const en = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
  const A = 65;
  for (let i = 0; i < 26; i++) {
    for (let j = 0; j < 26; j++) {
      const code = String.fromCharCode(A + i, A + j);
      let jaName: string | undefined;
      let enName: string | undefined;
      try {
        jaName = ja.of(code);
        enName = en.of(code);
      } catch {
        continue;
      }
      if (!jaName || !enName) continue;
      map.set(code, code);
      map.set(jaName, code);
      map.set(enName.toUpperCase(), code);
    }
  }
  map.set('USA', 'US').set('UNITED STATES OF AMERICA', 'US').set('アメリカ合衆国', 'US');
  map.set('アメリカ', 'US').set('米国', 'US').set('UK', 'GB').set('イギリス', 'GB');
  map.set('英国', 'GB').set('韓国', 'KR').set('JPN', 'JP').set('日本国', 'JP');
  regionNames = map;
  return map;
}

/** 国の名前かコードを、2 文字のコードにする。分からなければ null。 */
export function countryCode(raw: string): string | null {
  const text = toHalfWidthAscii(raw).trim();
  if (!text) return null;
  // 「JAPAN (JPN)」のような選択肢は、かっこの外と中の両方で照らす。
  const inner = /\(([^)]+)\)/.exec(text)?.[1] ?? '';
  const candidates = [text, text.replace(/\([^)]*\)/g, ' ').trim(), inner.trim()];
  for (const candidate of candidates) {
    const code = candidate && (regions().get(candidate.toUpperCase()) ?? regions().get(candidate));
    if (code) return code;
  }
  return null;
}

/** 国のコードから、選択肢と照らす呼び名（コード・日本語・英語）を返す。 */
export function countryNames(code: string): string[] {
  const names = [code];
  try {
    const ja = new Intl.DisplayNames(['ja'], { type: 'region' }).of(code);
    const en = new Intl.DisplayNames(['en'], { type: 'region' }).of(code);
    if (ja) names.push(ja);
    if (en) names.push(en);
  } catch {
    /* 知らないコードは、コードだけで照らす。 */
  }
  if (code === 'JP') names.push('JPN', '日本国');
  if (code === 'US') names.push('USA', 'United States of America', 'アメリカ', '米国');
  if (code === 'GB') names.push('UK', 'イギリス', '英国');
  return names;
}

export function prefectureName(raw: string): string | null {
  const text = raw.trim();
  return (
    PREFECTURES.find(p => p === text) ??
    PREFECTURES.find(p => p !== '北海道' && p.slice(0, -1) === text) ??
    null
  );
}

const collapse = (text: string): string => text.replace(/[\s　]+/g, ' ').trim();

/**
 * 保存する前に値の形を確かめ、決まった形にそろえる。
 * 形が合わない値（途中までの入力・別の物）は null を返し、覚えない。
 */
export function normalizeAutofillValue(key: AutofillKey, raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const text = collapse(raw);
  if (!text || text.length > 500) return null;
  const half = toHalfWidthAscii(text);
  switch (key) {
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(half) ? half : null;
    case 'phone': {
      const cleaned = half.replace(/[()\s.]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
      if (!/^\+?[\d-]+$/.test(cleaned)) return null;
      const digits = cleaned.replace(/\D/g, '');
      return digits.length >= 10 && digits.length <= 15 ? cleaned : null;
    }
    case 'postalCode': {
      const digits = half.replace(/[-\s〒]/g, '');
      return /^\d{7}$/.test(digits) ? digits : null;
    }
    case 'birthDate':
    case 'passportIssueDate':
    case 'passportExpiryDate':
      return parseAutofillDate(half);
    case 'fullNameKana':
    case 'familyNameKana':
    case 'givenNameKana': {
      const kana = hiraganaToKatakana(halfKanaToFull(text));
      return /^[ァ-ヶー・ ]+$/.test(kana) ? kana : null;
    }
    case 'bankHolder': {
      const kana = hiraganaToKatakana(halfKanaToFull(text));
      return kana.length <= 160 ? kana : null;
    }
    case 'fullNameRoman':
    case 'familyNameRoman':
    case 'givenNameRoman': {
      const upper = half.toUpperCase();
      return /^[A-Z][A-Z .'-]*$/.test(upper) ? upper : null;
    }
    case 'passportNumber': {
      const id = half.replace(/[\s-]/g, '').toUpperCase();
      return /^[A-Z0-9]{6,9}$/.test(id) && /\d/.test(id) ? id : null;
    }
    case 'passportCountry':
    case 'nationality':
      return countryCode(text);
    case 'prefecture':
      return prefectureName(text);
    case 'bankNumber': {
      const digits = half.replace(/[\s-]/g, '');
      return /^\d{4,14}$/.test(digits) ? digits : null;
    }
    case 'bankType':
      return /普通|総合/.test(text) ? '普通' : /当座/.test(text) ? '当座' : /貯蓄/.test(text) ? '貯蓄' : null;
    default:
      return text.length <= 200 ? text : null;
  }
}

/** 電話番号を 3 つに分ける。分け方を決められない番号は null（推測で分けない）。 */
export function phoneParts(phone: string): [string, string, string] | null {
  const pieces = phone.replace(/^\+81-?/, '0').split('-').filter(Boolean);
  if (pieces.length === 3 && pieces.every(p => /^\d+$/.test(p))) {
    return [pieces[0], pieces[1], pieces[2]];
  }
  const digits = phone.replace(/^\+81/, '0').replace(/\D/g, '');
  if (/^0[5789]0\d{8}$/.test(digits)) {
    return [digits.slice(0, 3), digits.slice(3, 7), digits.slice(7)];
  }
  return null;
}

/** Noah の登録情報（既存の 1 行ずつの項目）を、自動入力の保存の形に読み替える。 */
export function vaultFromProfileFields(fields: Readonly<Record<string, string | undefined>>): AutofillVault {
  const vault: AutofillVault = {};
  const put = (key: AutofillKey, raw: string | undefined) => {
    if (!raw) return;
    const value = normalizeAutofillValue(key, raw);
    if (value) vault[key] = value;
  };
  const splitPair = (raw: string | undefined, full: AutofillKey, family: AutofillKey, given: AutofillKey) => {
    if (!raw) return;
    put(full, raw);
    const parts = collapse(raw).split(' ');
    if (parts.length === 2) {
      put(family, parts[0]);
      put(given, parts[1]);
    }
  };
  splitPair(fields.name, 'fullName', 'familyName', 'givenName');
  splitPair(fields.nameKana, 'fullNameKana', 'familyNameKana', 'givenNameKana');
  put('email', fields.email);
  put('phone', fields.phone);
  put('address', fields.address);
  put('birthDate', fields.birthDate);
  put('organization', fields.businessName);
  put('bankName', fields.bankName);
  put('bankBranch', fields.bankBranch);
  put('bankType', fields.bankType);
  put('bankNumber', fields.bankNumber);
  put('bankHolder', fields.bankHolder);
  return vault;
}
