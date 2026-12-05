/**
 * どこでも自動入力: 「どの欄に何を入れるか」と「打った値のうち何を覚えるか」を決める。
 * 設計: docs/services/noah-autofill-everywhere.md
 *
 * ここは計画を返すだけで、画面にも保存先にも触らない。画面に入れる・保存する操作は呼ぶ側が行う。
 * 決まり:
 * - Agent が OFF（または契約が有効でない）なら、何も入れない・何も覚えない。
 * - 見えない欄・すでに値がある欄・判定できない欄には入れない。
 * - 重要な項目（口座・パスポート）は、送り先と項目を本人が確かめてから入れる。暗号化されていない通信では入れない。
 * - パスワード・カード番号・認証コード・個人番号は、入れない・覚えない。
 * - 値の書き方を決められない時（月と日の順が分からない、ローマ字が無い など）は、空のままにする。
 */
import {
  type AutofillFieldSignals,
  type AutofillFill,
  type AutofillPart,
  autofillJapaneseContext,
  autofillPartGroups,
  classifyAutofillForm,
  normalizeAutofillLabel,
} from './noah-autofill-classify.ts';
import {
  type AutofillKey,
  type AutofillNever,
  type AutofillTier,
  type AutofillVault,
  PREFECTURES,
  autofillTier,
  containsJapanese,
  countryNames,
  fullKanaToHalf,
  katakanaToHiragana,
  normalizeAutofillValue,
  phoneParts,
  toFullWidthAscii,
} from './noah-autofill-fields.ts';
import { NOAH_PUBLIC_ORIGIN } from './noah-public-origin.ts';

export type AutofillSettings = {
  /** Agent が ON で、契約が有効な時だけ true。 */
  enabled: boolean;
  /** 普通の項目（氏名・住所・電話など）の新しい値を、聞かずに覚えてよいか。 */
  learnBasic: boolean;
};

export type AutofillSkip =
  | 'off'
  | 'hidden'
  | 'unknown'
  | 'never'
  | 'has-value'
  | 'no-data'
  | 'needs-roman'
  | 'no-option'
  | 'format-unknown'
  | 'too-long'
  | 'insecure';

export type AutofillFillPlan = {
  /** 送り先。重要な項目を入れる前に、画面でこの名前を見せる。 */
  origin: string;
  fills: { index: number; key: AutofillKey; tier: AutofillTier; value: string }[];
  /** 重要な項目を含む。画面は送り先と項目を見せ、本人の操作を待ってから入れる。 */
  needsConfirm: boolean;
  skipped: { index: number; reason: AutofillSkip; key?: AutofillKey; never?: AutofillNever }[];
};

/** https・アプリの画面・手元の開発用だけを、安全な送り先として扱う。 */
export function autofillOriginSecure(origin: string): boolean {
  if (origin.startsWith('app:')) return true;
  try {
    const url = new URL(origin);
    if (url.protocol === 'https:') return true;
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Noah 自身の画面（avoado.si と、その下のホスト）か。どこでも自動入力は Noah の外の入力欄のための物なので、
 * Noah の画面では入れない・覚えない。Noah の画面の欄は、保存した情報の再利用・「Appleで続ける」「Google で続ける」・
 * ブラウザの自動入力で埋める（同じ欄に 2 つの自動入力を重ねない。2026-12-05）。
 * 拡張機能の manifest の exclude_matches（https://*.avoado.si/*）と同じ範囲。
 */
export function autofillNoahOwnOrigin(origin: string): boolean {
  const own = new URL(NOAH_PUBLIC_ORIGIN).hostname;
  try {
    const host = new URL(origin).hostname.toLowerCase().replace(/\.$/u, '');
    return host === own || host.endsWith(`.${own}`);
  } catch {
    return false;
  }
}

/* ---------- 値の書き方の手がかり ---------- */

type Hints = {
  raw: string;
  placeholder: string;
  kana: 'katakana' | 'hiragana' | 'half';
  width?: 'full' | 'half';
  hyphen?: 'with' | 'none';
  japanese: boolean;
};

function hintsOf(field: AutofillFieldSignals): Hints {
  const raw = normalizeAutofillLabel(`${field.label ?? ''} ${field.placeholder ?? ''}`);
  const original = `${field.label ?? ''} ${field.placeholder ?? ''}`;
  const placeholder = (field.placeholder ?? '').trim();
  const sample = placeholder.replace(/^例[:：)）]?\s*/, '');
  // 見本がカタカナなら、ラベルが「ふりがな」でもカタカナで入れる。
  const kana: Hints['kana'] = /半角(?:カナ|カタカナ)|ｶﾅ/.test(`${raw} ${original}`)
    ? 'half'
    : /^[ァ-ヶー\s　]+$/.test(sample)
      ? 'katakana'
      : /ひらがな|ふりがな|平仮名/.test(original) || /^[ぁ-ゖー\s　]+$/.test(sample)
        ? 'hiragana'
        : 'katakana';
  const width = /全角/.test(raw) ? 'full' : /半角/.test(raw) ? 'half' : undefined;
  const hyphen: Hints['hyphen'] = /ハイフン\s*(?:なし|無し|不要|抜き|を除|は不要)|without hyphen|no hyphen|数字のみ/.test(raw)
    ? 'none'
    : /ハイフン\s*(?:あり|付き|つき|を入れ|必須|を含)/.test(raw) || /\d-\d/.test(sample.normalize('NFKC'))
      ? 'with'
      : /^\d+$/.test(sample.normalize('NFKC'))
        ? 'none'
        : undefined;
  return { raw, placeholder, kana, width, hyphen, japanese: autofillJapaneseContext(field) };
}

const pad2 = (n: number): string => String(n).padStart(2, '0');
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const optionKey = (text: string): string => text.normalize('NFKC').toUpperCase().replace(/\s+/g, '');
const withoutParens = (text: string): string => text.normalize('NFKC').replace(/\([^)]*\)/g, ' ');

/** 選択肢の中から、候補のどれかと同じ物を探す。部分一致では選ばない。 */
function chooseOption(options: AutofillFieldSignals['options'], candidates: string[]): string | null {
  if (!options?.length) return null;
  const wanted = new Set(candidates.map(optionKey));
  const exact = options.find(o => o.value !== '' && (wanted.has(optionKey(o.text)) || wanted.has(optionKey(o.value))));
  if (exact) return exact.value;
  const loose = options.find(o => o.value !== '' && wanted.has(optionKey(withoutParens(o.text))));
  return loose ? loose.value : null;
}

/** 年・月・日の選択肢を、数の大きさで照らす（「1」「01」「1月」「January」を同じ物として扱う）。 */
function chooseNumberOption(options: AutofillFieldSignals['options'], n: number, part: AutofillPart): string | null {
  if (!options?.length) return null;
  const numberOf = (text: string): number | null => {
    const t = text.normalize('NFKC').trim().toLowerCase();
    const m = /^(\d{1,4})\s*(?:年|月|日)?(?:\s*\(.*\))?$/.exec(t);
    if (m) return +m[1];
    if (part === 'month') {
      const index = MONTHS.findIndex(name => t === name || t === name.slice(0, 3) || t.startsWith(`${name} `));
      if (index >= 0) return index + 1;
    }
    return null;
  };
  const hit = options.find(o => o.value !== '' && (numberOf(o.text) === n || (numberOf(o.text) === null && numberOf(o.value) === n)));
  return hit ? hit.value : null;
}

type Made = { value: string } | { skip: AutofillSkip };
const made = (value: string | undefined | null): Made => (value ? { value } : { skip: 'no-data' });

function prefectureOf(vault: AutofillVault): string | undefined {
  if (vault.prefecture) return vault.prefecture;
  return PREFECTURES.find(p => vault.address?.startsWith(p));
}

function dateValue(iso: string | undefined, c: AutofillFill, field: AutofillFieldSignals, hints: Hints): Made {
  if (!iso) return { skip: 'no-data' };
  const [y, m, d] = iso.split('-').map(Number);
  if (c.part === 'year' || c.part === 'month' || c.part === 'day') {
    const n = c.part === 'year' ? y : c.part === 'month' ? m : d;
    if (field.tag === 'select') {
      const option = chooseNumberOption(field.options, n, c.part);
      return option === null ? { skip: 'no-option' } : { value: option };
    }
    const padded = c.part !== 'year' && (field.maxLength === 2 && /^(?:mm|dd|0\d)$/i.test(hints.placeholder));
    return { value: padded ? pad2(n) : String(n) };
  }
  if (field.tag === 'select') return { skip: 'format-unknown' };
  if ((field.type ?? '').toLowerCase() === 'date') return { value: iso };
  const pattern = hints.placeholder.normalize('NFKC').replace(/^例[:)]?\s*/, '').trim();
  let m1 = /^(?:y{4}|\d{4})([-/.年])(m{1,2}|\d{1,2})([-/.月])(d{1,2}|\d{1,2})(日?)$/i.exec(pattern);
  if (m1) {
    // 見本が数字の時、日の桁数からは 0 埋めが分からないので、月の書き方に合わせる。
    const padMonth = m1[2].length === 2;
    const padDay = /^\d/.test(m1[4]) ? padMonth : m1[4].length === 2;
    return { value: `${y}${m1[1]}${padMonth ? pad2(m) : m}${m1[3]}${padDay ? pad2(d) : d}${m1[5]}` };
  }
  if (/^(?:y{4}m{2}d{2}|\d{8})$/i.test(pattern)) return { value: `${y}${pad2(m)}${pad2(d)}` };
  m1 = /^mm([-/.])dd\1yyyy$/i.exec(pattern);
  if (m1) return { value: `${pad2(m)}${m1[1]}${pad2(d)}${m1[1]}${y}` };
  m1 = /^dd([-/.])mm\1yyyy$/i.exec(pattern);
  if (m1) return { value: `${pad2(d)}${m1[1]}${pad2(m)}${m1[1]}${y}` };
  if (field.maxLength === 8) return { value: `${y}${pad2(m)}${pad2(d)}` };
  // 手がかりが無い時、日本語のフォームでは 年/月/日 と書く。それ以外は月と日の順が決まらないので入れない。
  if (hints.japanese) return { value: `${y}/${pad2(m)}/${pad2(d)}` };
  return { skip: 'format-unknown' };
}

function literalLatinName(value: string | undefined): string | undefined {
  const text = value?.normalize('NFKC').trim();
  if (text && /\p{Script=Latin}/u.test(text) && /^[\p{Script=Latin}\p{M} .'’\-]+$/u.test(text)) return text;
  return undefined;
}

function nameValue(c: AutofillFill, vault: AutofillVault, hints: Hints): Made {
  // 姓と名の間は半角の空白。全角の指定か、全角の空白が入った見本がある時だけ全角にする。
  const sep = hints.width === 'full' || /\S　\S/.test(hints.placeholder) ? '　' : ' ';
  const pair = (family?: string, given?: string, full?: string, order: 'family-first' | 'given-first' = 'family-first'): string | undefined => {
    if (family && given) return order === 'family-first' ? `${family}${sep}${given}` : `${given} ${family}`;
    return full && sep !== ' ' ? full.replace(/ /g, sep) : full;
  };
  const kana = (value: string | undefined): string | undefined => {
    if (!value) return value;
    if (hints.kana === 'hiragana') return katakanaToHiragana(value);
    if (hints.kana === 'half') return fullKanaToHalf(value);
    return value;
  };
  // An explicitly saved spelling takes precedence. A name already written
  // in Latin script can be used directly.
  const roman = !hints.japanese;
  const familyRoman = vault.familyNameRoman ?? literalLatinName(vault.familyName);
  const givenRoman = vault.givenNameRoman ?? literalLatinName(vault.givenName);
  const fullRoman = pair(vault.familyNameRoman, vault.givenNameRoman, vault.fullNameRoman, 'given-first')
    ?? literalLatinName(vault.fullName)
    ?? pair(familyRoman, givenRoman, undefined, 'given-first');
  switch (c.key) {
    case 'familyName':
      return roman ? (familyRoman ? { value: familyRoman } : { skip: 'needs-roman' }) : made(vault.familyName);
    case 'givenName':
      return roman ? (givenRoman ? { value: givenRoman } : { skip: 'needs-roman' }) : made(vault.givenName);
    case 'fullName': {
      if (!roman) return made(pair(vault.familyName, vault.givenName, vault.fullName));
      return fullRoman ? { value: fullRoman } : { skip: 'needs-roman' };
    }
    case 'familyNameKana':
      return made(kana(vault.familyNameKana));
    case 'givenNameKana':
      return made(kana(vault.givenNameKana));
    case 'fullNameKana':
      return made(kana(pair(vault.familyNameKana, vault.givenNameKana, vault.fullNameKana)));
    case 'familyNameRoman':
      return made(vault.familyNameRoman);
    case 'givenNameRoman':
      return made(vault.givenNameRoman);
    case 'fullNameRoman':
      return made(vault.fullNameRoman ?? pair(vault.familyNameRoman, vault.givenNameRoman, undefined, roman ? 'given-first' : 'family-first')?.replace(/　/g, ' '));
    default:
      return { skip: 'no-data' };
  }
}

function addressValue(c: AutofillFill, vault: AutofillVault): Made {
  const from = c.addressFrom ?? 'prefecture';
  const through = c.addressThrough ?? 'line2';
  const prefecture = prefectureOf(vault);
  if (vault.city && vault.addressLine1) {
    const head = from === 'prefecture' ? `${prefecture ?? ''}${vault.city}` : from === 'city' ? vault.city : '';
    const tail = through === 'line2' && vault.addressLine2 ? ` ${vault.addressLine2}` : '';
    return { value: `${head}${vault.addressLine1}${tail}` };
  }
  // 1 行で保存した住所しか無い時は、切り分けを推測しない。都道府県より後ろ、までは確実に取り出せる。
  if (!vault.address || from === 'line1') return { skip: 'no-data' };
  if (from === 'city') return made(prefecture ? vault.address.slice(prefecture.length).trim() : undefined);
  return { value: vault.address };
}

function valueFor(c: AutofillFill, field: AutofillFieldSignals, vault: AutofillVault): Made {
  const hints = hintsOf(field);
  const select = field.tag === 'select';
  const pick = (candidates: (string | undefined)[]): Made => {
    const option = chooseOption(field.options, candidates.filter((x): x is string => !!x));
    return option === null ? { skip: 'no-option' } : { value: option };
  };
  switch (c.key) {
    case 'fullName': case 'familyName': case 'givenName':
    case 'fullNameKana': case 'familyNameKana': case 'givenNameKana':
    case 'fullNameRoman': case 'familyNameRoman': case 'givenNameRoman':
      return select ? { skip: 'no-option' } : nameValue(c, vault, hints);
    case 'phone': {
      if (!vault.phone) return { skip: 'no-data' };
      const parts = phoneParts(vault.phone);
      if (c.part === 0 || c.part === 1 || c.part === 2) return parts ? { value: parts[c.part] } : { skip: 'format-unknown' };
      const national = vault.phone.replace(/^\+81-?/, '0');
      const withHyphen = hints.hyphen === 'with' && parts;
      return { value: withHyphen ? parts.join('-') : national.startsWith('+') ? national.replace(/-/g, '') : national.replace(/\D/g, '') };
    }
    case 'postalCode': {
      const zip = vault.postalCode;
      if (!zip) return { skip: 'no-data' };
      if (c.part === 0) return { value: zip.slice(0, 3) };
      if (c.part === 1) return { value: zip.slice(3) };
      const withHyphen = hints.hyphen === 'with' || (hints.hyphen === undefined && field.maxLength === 8);
      return { value: withHyphen ? `${zip.slice(0, 3)}-${zip.slice(3)}` : zip };
    }
    case 'prefecture': {
      const prefecture = prefectureOf(vault);
      if (!prefecture) return { skip: 'no-data' };
      return select ? pick([prefecture, prefecture === '北海道' ? prefecture : prefecture.slice(0, -1)]) : { value: prefecture };
    }
    case 'city':
      return select ? pick([vault.city]) : made(vault.city);
    case 'addressLine1': {
      if (!vault.addressLine1) return { skip: 'no-data' };
      return { value: c.addressThrough === 'line2' && vault.addressLine2 ? `${vault.addressLine1} ${vault.addressLine2}` : vault.addressLine1 };
    }
    case 'addressLine2':
      return made(vault.addressLine2);
    case 'address':
      return select ? { skip: 'no-option' } : addressValue(c, vault);
    case 'birthDate': case 'passportIssueDate': case 'passportExpiryDate':
      return dateValue(vault[c.key], c, field, hints);
    case 'passportCountry': case 'nationality': {
      const code = vault[c.key];
      if (!code) return { skip: 'no-data' };
      const names = countryNames(code);
      if (select) return pick(names);
      return made(hints.japanese ? names[1] ?? code : names[2] ?? code);
    }
    case 'bankType':
      return select ? pick([vault.bankType, vault.bankType && `${vault.bankType}預金`, vault.bankType && `${vault.bankType}口座`]) : made(vault.bankType);
    case 'bankHolder':
      return made(vault.bankHolder && (hints.kana === 'half' || hints.width === 'half' ? fullKanaToHalf(vault.bankHolder) : vault.bankHolder));
    default:
      return select ? pick([vault[c.key]]) : made(vault[c.key]);
  }
}

/** 幅の指定（全角・半角）に合わせる。数字だけの項目とメールは、全角にしない。 */
function fitWidth(key: AutofillKey, value: string, field: AutofillFieldSignals): string {
  const hints = hintsOf(field);
  const textual: AutofillKey[] = ['address', 'addressLine1', 'addressLine2', 'city'];
  return hints.width === 'full' && textual.includes(key) ? toFullWidthAscii(value) : value;
}

/* ---------- 入れる計画 ---------- */

function fillOrSkip(c: AutofillFill, field: AutofillFieldSignals, vault: AutofillVault, secure: boolean): AutofillSkip | { value: string } {
  if (field.visible === false) return 'hidden';
  const current = (field.value ?? '').trim();
  const untouchedSelect = field.tag === 'select' && (current === '' || current === field.options?.[0]?.value);
  if (current && !untouchedSelect) return 'has-value';
  if (autofillTier(c.key) === 'sensitive' && !secure) return 'insecure';
  const result = valueFor(c, field, vault);
  if ('skip' in result) return result.skip;
  if (field.tag === 'select') return { value: result.value };
  const value = fitWidth(c.key, result.value, field);
  if (!autofillJapaneseContext(field) && containsJapanese(value)) return 'needs-roman';
  if (field.maxLength && field.maxLength > 0 && value.length > field.maxLength) return 'too-long';
  return { value };
}

export function planAutofill(
  form: { origin: string; fields: readonly AutofillFieldSignals[] },
  vault: AutofillVault,
  settings: AutofillSettings,
): AutofillFillPlan {
  const plan: AutofillFillPlan = { origin: form.origin, fills: [], needsConfirm: false, skipped: [] };
  if (!settings.enabled) {
    plan.skipped = form.fields.map((_, index) => ({ index, reason: 'off' as const }));
    return plan;
  }
  const secure = autofillOriginSecure(form.origin);
  const classes = classifyAutofillForm(form.fields);
  for (let index = 0; index < classes.length; index++) {
    const c = classes[index];
    const field = form.fields[index];
    if (c.kind === 'never') {
      plan.skipped.push({ index, reason: 'never', never: c.never });
      continue;
    }
    if (c.kind === 'unknown') {
      plan.skipped.push({ index, reason: 'unknown' });
      continue;
    }
    const result = fillOrSkip(c, field, vault, secure);
    if (typeof result === 'string') {
      plan.skipped.push({ index, reason: result, key: c.key });
      continue;
    }
    plan.fills.push({ index, key: c.key, tier: autofillTier(c.key), value: result.value });
  }
  // 分かれた欄（電話 3 つ・年月日など）は、組ごとに、全部入れられる時だけ入れる。一部だけ入れて、本人が打った値と混ぜない。
  // 組は 1 つずつ見る（携帯の電話の組に本人の値があっても、自宅の電話の組には入れる）。
  for (const members of autofillPartGroups(classes)) {
    const blocked = plan.skipped.find(s => members.includes(s.index));
    if (!blocked) continue;
    for (const fill of plan.fills.filter(f => members.includes(f.index))) plan.skipped.push({ index: fill.index, reason: blocked.reason, key: fill.key });
    plan.fills = plan.fills.filter(f => !members.includes(f.index));
  }
  plan.skipped.sort((a, b) => a.index - b.index);
  plan.needsConfirm = plan.fills.some(f => f.tier === 'sensitive');
  return plan;
}

/* ---------- 覚える計画 ---------- */

export type AutofillLearnPlan = {
  /** 聞かずに覚えてよい値（普通の項目で、まだ保存が無い物）。 */
  save: { key: AutofillKey; value: string }[];
  /** 本人に確かめてから覚える値（重要な項目・保存済みと違う値）。 */
  ask: { key: AutofillKey; value: string; current?: string }[];
  /** 保存しない欄（パスワード・カード番号など）に値があった数。中身は持たない。 */
  ignored: number;
};

const ROMAN_OF: Partial<Record<AutofillKey, AutofillKey>> = {
  fullName: 'fullNameRoman',
  familyName: 'familyNameRoman',
  givenName: 'givenNameRoman',
};

function selectedText(field: AutofillFieldSignals): string {
  const value = field.value ?? '';
  if (field.tag !== 'select') return value;
  const option = field.options?.find(o => o.value === value);
  return option && option.value !== '' ? option.text : '';
}

function partNumber(field: AutofillFieldSignals, part: AutofillPart): number | null {
  const text = selectedText(field).normalize('NFKC').trim().toLowerCase();
  const m = /^(\d{1,4})/.exec(text) ?? /^(\d{1,4})$/.exec((field.value ?? '').trim());
  if (m) return +m[1];
  if (part === 'month') {
    const index = MONTHS.findIndex(name => text.startsWith(name.slice(0, 3)));
    if (index >= 0) return index + 1;
  }
  return null;
}

/**
 * 本人が送ったフォームから、覚える候補を作る。
 * filled には、この Agent が入れてそのままの欄の番号を渡す。本人が打った欄だけから覚える。
 * touched には、本人が触った欄の番号を渡す。
 */
export function planAutofillLearning(
  form: { origin: string; fields: readonly AutofillFieldSignals[]; filled?: readonly number[]; touched?: readonly number[] },
  vault: AutofillVault,
  settings: AutofillSettings,
): AutofillLearnPlan {
  const plan: AutofillLearnPlan = { save: [], ask: [], ignored: 0 };
  if (!settings.enabled) return plan;
  const secure = autofillOriginSecure(form.origin);
  const byAgent = new Set(form.filled ?? []);
  // touched を渡した時は、本人が触った欄だけから覚える（最初から選ばれていた選択肢を覚えないため）。
  const touched = form.touched ? new Set(form.touched) : null;
  const classes = classifyAutofillForm(form.fields);
  const found = new Map<AutofillKey, string>();
  // 分かれた欄は、組ごとに値を集める。2 つの組（自宅の電話と携帯の電話など）の箱を混ぜて 1 つの番号にしない。
  const groupOf = new Map<number, number>();
  autofillPartGroups(classes).forEach((members, group) => members.forEach(index => groupOf.set(index, group)));
  const parts = new Map<number, { key: AutofillKey; values: Map<AutofillPart, string> }>();

  classes.forEach((c, index) => {
    const field = form.fields[index];
    const text = selectedText(field).trim();
    if (c.kind === 'never') {
      if (text) plan.ignored += 1;
      return;
    }
    if (c.kind !== 'fill' || !text || byAgent.has(index) || field.visible === false) return;
    if (touched && !touched.has(index)) return;
    // name・id だけで決めた欄からは覚えない（取り違えた値を保存しないため）。
    if (c.source !== 'autocomplete' && c.source !== 'label') return;
    if (c.part !== undefined) {
      const group = groupOf.get(index) ?? -1;
      const entry = parts.get(group) ?? { key: c.key, values: new Map<AutofillPart, string>() };
      const isDate = c.part === 'year' || c.part === 'month' || c.part === 'day';
      const n = isDate ? partNumber(field, c.part) : null;
      entry.values.set(c.part, isDate ? (n === null ? '' : String(n)) : text.normalize('NFKC'));
      parts.set(group, entry);
      return;
    }
    if (c.key === 'address' && (c.addressFrom !== 'prefecture' || c.addressThrough !== 'line2')) return;
    if (c.key === 'addressLine1' && c.addressThrough === 'line2') return;
    let key = c.key;
    const romanKey = ROMAN_OF[key];
    if (romanKey && /^[A-Za-z .'-]+$/.test(text.normalize('NFKC'))) key = romanKey;
    if (!found.has(key)) found.set(key, text);
  });

  // 上の組から順に見て、全部の箱が埋まった最初の組だけを使う。
  for (const { key, values: group } of parts.values()) {
    if (found.has(key)) continue;
    if (key === 'phone' && [0, 1, 2].every(n => group.get(n as AutofillPart))) {
      found.set(key, [0, 1, 2].map(n => group.get(n as AutofillPart)).join('-'));
    } else if (key === 'postalCode' && group.get(0) && group.get(1)) {
      found.set(key, `${group.get(0)}${group.get(1)}`);
    } else if (group.get('year') && group.get('month') && group.get('day')) {
      found.set(key, `${group.get('year')}-${group.get('month')}-${group.get('day')}`);
    }
  }

  for (const [key, raw] of found) {
    const value = normalizeAutofillValue(key, raw);
    if (!value) continue;
    const current = vault[key];
    if (current === value) continue;
    const tier = autofillTier(key);
    if (tier === 'sensitive') {
      if (secure) plan.ask.push({ key, value, ...(current ? { current } : {}) });
    } else if (!current && settings.learnBasic) {
      plan.save.push({ key, value });
    } else {
      plan.ask.push({ key, value, ...(current ? { current } : {}) });
    }
  }
  return plan;
}
