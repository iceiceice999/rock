export type BenefitAnswers = {
  born: { year: number; month: number } | null;
  city: string | null;
  household: 'alone' | 'couple' | 'with-family' | 'other' | null;
  pension: 'old-age' | 'disability' | 'survivor' | 'none' | null;
  taxExempt: boolean | null;
  housing: 'own' | 'rent' | 'facility' | null;
  careCertified: boolean | null;
  highMedicalCost: boolean | null;
  pensionerDied5y: boolean | null;
};

export const BENEFIT_EMPTY_ANSWERS: Readonly<BenefitAnswers> = {
  born: null, city: null, household: null, pension: null, taxExempt: null, housing: null,
  careCertified: null, highMedicalCost: null, pensionerDied5y: null,
};

const choices = {
  household: { alone: 'ひとり', couple: '夫婦', 'with-family': '子や孫と同居', other: 'その他' },
  pension: { 'old-age': '老齢年金', disability: '障害年金', survivor: '遺族年金', none: '受け取っていない' },
  housing: { own: '持ち家', rent: '賃貸', facility: '施設' },
} as const;

export const BENEFIT_QUESTIONS = [
  { key: 'born', text: '生まれた年と月を教えてください' },
  { key: 'city', text: '住んでいる市区町村を教えてください' },
  { key: 'household', text: 'いっしょに住んでいる人はいますか', options: choices.household },
  { key: 'pension', text: '年金を受け取っていますか', options: choices.pension },
  { key: 'taxExempt', text: '住民税がかからない世帯ですか' },
  { key: 'housing', text: 'どのような住まいですか', options: choices.housing },
  { key: 'careCertified', text: '要介護・要支援の認定がありますか' },
  { key: 'highMedicalCost', text: 'この 1 年で、医療や介護に多くお金がかかりましたか' },
  { key: 'pensionerDied5y', text: 'この 5 年で、年金を受け取っていた家族が亡くなりましたか' },
] as const;

export type BenefitField = 'ageYears' | Exclude<keyof BenefitAnswers, 'born'>;
type Value = string | number | boolean;
type Condition = { field: BenefitField; op: '>=' | '<=' | '==' | 'in'; value: Value | Value[]; sourceText: string };
export type BenefitItem = {
  id: string; name: string; kind: string; cadence: string; office: string;
  sourceUrl: string; sourceCheckedOn: string; conditions: Condition[];
  needsOfficeCheck?: boolean; amountNote: string | null; bring: string[]; deadlineNote: string | null;
};
export type BenefitCatalog = { schema: 'noah-benefits/1'; country: 'JP'; items: BenefitItem[] };
export type BenefitMatch = { id: string; status: 'likely' | 'ask' | 'no'; met: BenefitField[]; unknown: BenefitField[]; failed: BenefitField[]; stale: boolean };

const dayMillis = 86_400_000;
const fields = { ageYears: true, city: true, household: true, pension: true, taxExempt: true,
  housing: true, careCertified: true, highMedicalCost: true, pensionerDied5y: true };
const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim();
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const nullableText = (value: unknown) => value === null || text(value);
const dateMillis = (date: string) => Date.parse(date + 'T00:00:00Z');
function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const time = dateMillis(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}
function officialUrl(value: unknown) {
  if (typeof value !== 'string' || !value.startsWith('https://')) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password && !url.port
      && /(?:^|\.)(?:go\.jp|lg\.jp|kyoukaikenpo\.or\.jp)$/u.test(url.hostname);
  } catch { return false; }
}
function fieldValue(field: BenefitField, value: unknown): boolean {
  if (field === 'ageYears') return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 150;
  if (field === 'city') return typeof value === 'string' && /^[\p{L}\p{M} .・-]{1,80}$/u.test(value.trim());
  if (field === 'household' || field === 'pension' || field === 'housing') return typeof value === 'string' && Object.hasOwn(choices[field], value);
  return typeof value === 'boolean';
}

export function parseBenefitCatalog(value: unknown): BenefitCatalog {
  if (!isObject(value) || value.schema !== 'noah-benefits/1' || value.country !== 'JP' || !Array.isArray(value.items)) {
    throw new Error('noah-benefits: schema, country, items');
  }
  const identifiers = new Set<string>();
  for (const [index, item] of value.items.entries()) {
    const fail = (field: string): never => { throw new Error(`noah-benefits: ${String(item?.id ?? index)}.${field}`); };
    if (!isObject(item) || typeof item.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/u.test(item.id) || identifiers.has(item.id)) fail('id');
    identifiers.add(item.id);
    for (const field of ['name', 'kind', 'cadence', 'office']) if (!text(item[field])) fail(field);
    if (!officialUrl(item.sourceUrl)) fail('sourceUrl');
    if (!validDate(item.sourceCheckedOn)) fail('sourceCheckedOn');
    for (const field of ['amountNote', 'deadlineNote']) if (!nullableText(item[field])) fail(field);
    if (!Array.isArray(item.bring) || !item.bring.every(text)) fail('bring');
    if (item.needsOfficeCheck !== undefined && typeof item.needsOfficeCheck !== 'boolean') fail('needsOfficeCheck');
    if (!Array.isArray(item.conditions) || (!item.conditions.length && item.needsOfficeCheck !== true)) fail('conditions');
    for (const [conditionIndex, condition] of item.conditions.entries()) {
      const label = `conditions[${conditionIndex}]`;
      if (!isObject(condition) || typeof condition.field !== 'string' || !Object.hasOwn(fields, condition.field)) fail(label + '.field');
      const field = condition.field as BenefitField;
      if (condition.op !== '>=' && condition.op !== '<=' && condition.op !== '==' && condition.op !== 'in') fail(label + '.op');
      if ((condition.op === '>=' || condition.op === '<=') && field !== 'ageYears') fail(label + '.op');
      if (condition.op === 'in'
        ? !Array.isArray(condition.value) || !condition.value.length || !condition.value.every((value: unknown) => fieldValue(field, value))
        : !fieldValue(field, condition.value)) fail(label + '.value');
      if (!text(condition.sourceText) || Array.from(condition.sourceText).length > 40) fail(label + '.sourceText');
    }
  }
  return value as unknown as BenefitCatalog;
}

export function mergeBenefitCatalogs(national: BenefitCatalog, local: BenefitCatalog): BenefitCatalog {
  const combined = parseBenefitCatalog({ ...national, items: [...national.items, ...local.items] });
  for (const item of local.items) {
    if (!new URL(item.sourceUrl).hostname.endsWith('.lg.jp') || !item.conditions.some(condition => condition.field === 'city')) {
      throw new Error(`noah-benefits: ${item.id}.city`);
    }
  }
  return combined;
}

export function benefitAge(born: BenefitAnswers['born'], today: string): number | null {
  if (!born || !validDate(today) || !Number.isInteger(born.year) || !Number.isInteger(born.month) || born.month < 1 || born.month > 12) return null;
  const [year, month] = today.split('-').map(Number);
  if (born.year > year || (born.year === year && born.month > month)
    || born.year < year - 150 || (born.year === year - 150 && born.month < month)) return null;
  return Math.max(0, year - born.year - Number(month <= born.month));
}

function matchesCondition(value: Value, condition: Condition): boolean {
  if (condition.field === 'city') {
    const city = (name: Value) => String(name).normalize('NFKC').replace(/\s+/gu, '');
    return (Array.isArray(condition.value) ? condition.value : [condition.value]).some(name => city(name) === city(value));
  }
  switch (condition.op) {
    case '>=': return Number(value) >= Number(condition.value);
    case '<=': return Number(value) <= Number(condition.value);
    case '==': return value === condition.value;
    case 'in': return (condition.value as Value[]).includes(value);
  }
}

export function findBenefits(answers: BenefitAnswers, catalog: BenefitCatalog, today: string): BenefitMatch[] {
  const values = { ...answers, ageYears: benefitAge(answers.born, today) };
  const rank = { likely: 0, ask: 1, no: 2 };
  return catalog.items.map((item): BenefitMatch => {
    const result: BenefitMatch = { id: item.id, status: 'likely', met: [], unknown: [], failed: [],
      stale: dateMillis(today) - dateMillis(item.sourceCheckedOn) > 180 * dayMillis };
    for (const condition of item.conditions) {
      const value = values[condition.field];
      const target = value === null ? result.unknown : matchesCondition(value, condition) ? result.met : result.failed;
      if (!target.includes(condition.field)) target.push(condition.field);
    }
    result.status = result.failed.length ? 'no' : result.unknown.length || item.needsOfficeCheck ? 'ask' : 'likely';
    return result;
  }).sort((a, b) => rank[a.status] - rank[b.status]);
}

export function benefitQuestionText(field: BenefitField) {
  return BENEFIT_QUESTIONS.find(question => question.key === (field === 'ageYears' ? 'born' : field))!.text;
}

export function benefitMemo(answers: BenefitAnswers, matches: readonly BenefitMatch[], catalog: BenefitCatalog, today: string, t: (text: string) => string = text => text): string[] {
  const answerLines = BENEFIT_QUESTIONS.map(question => {
    const value = answers[question.key];
    const shown = value === null ? t('わからない')
      : typeof value === 'boolean' ? t(value ? 'はい' : 'いいえ')
      : typeof value === 'object' ? `${value.year}/${String(value.month).padStart(2, '0')}`
      : 'options' in question ? t((question.options as Record<string, string>)[value]) : value;
    return `${t(question.text)}　${shown}`;
  });
  const items = new Map(catalog.items.map(item => [item.id, item]));
  const candidates = matches.filter(match => match.status !== 'no').flatMap(match => {
    const item = items.get(match.id);
    if (!item) return [];
    return [`${t(item.name)}　${t(item.office)}`, ...item.bring.map(t), item.sourceUrl];
  });
  return [t('窓口に持って行くメモ'), today, '', ...answerLines, '', t('相談の候補'), ...candidates];
}

/** 本人の記録。確かめた入金だけを数に入れる（確かめた物だけが金額を持てる）。 */
export type BenefitReceipt = { id: string; date: string; confirmed: boolean; amount: number | null };

const receiptAmount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;

/**
 * 同じ給付は 1 件にまとめる。確かめた記録は、後から「まだ確かめていない」と入れても消えない。
 * 確かめた記録に金額を空で入れ直した時は、前の金額を残す。消したい時は「答えを消す」。
 */
export function recordBenefitReceipt(records: readonly BenefitReceipt[], receipt: BenefitReceipt): BenefitReceipt[] {
  const previous = records.findLast(record => record.id === receipt.id);
  if (previous?.confirmed === true && !receipt.confirmed) return [...records.filter(record => record.id !== receipt.id), previous];
  const amount = !receipt.confirmed ? null
    : receiptAmount(receipt.amount) ? receipt.amount
    : previous?.confirmed === true && receiptAmount(previous.amount) ? previous.amount : null;
  return [...records.filter(record => record.id !== receipt.id), { id: receipt.id, date: receipt.date, confirmed: receipt.confirmed === true, amount }];
}

/** 端末に残した記録を読む。確かめたと書いていない古い記録は、確かめていない物として扱う。 */
export function parseBenefitReceipts(value: unknown, catalog: BenefitCatalog): BenefitReceipt[] {
  if (!Array.isArray(value)) return [];
  const identifiers = new Set(catalog.items.map(item => item.id));
  let records: BenefitReceipt[] = [];
  for (const item of value) {
    if (!isObject(item) || typeof item.id !== 'string' || !identifiers.has(item.id) || !validDate(item.date)) continue;
    const amount = item.amount ?? null;
    if (amount !== null && !receiptAmount(amount)) continue;
    records = recordBenefitReceipt(records, { id: item.id, date: item.date, confirmed: item.confirmed === true, amount });
  }
  return records;
}

/** 入金の件数は、本人が通帳や通知で確かめた給付の数。同じ給付は 1 件。 */
export function countBenefitReceipts(records: readonly BenefitReceipt[]): { confirmed: number; unconfirmed: number } {
  const latest = new Map(records.map(record => [record.id, record.confirmed === true]));
  const confirmed = [...latest.values()].filter(Boolean).length;
  return { confirmed, unconfirmed: latest.size - confirmed };
}

export function benefitOpen(value: unknown): boolean {
  return value === 'on';
}
