/**
 * Pure parts of the Noah "letting go" agent (手放す物を見分ける), shared by
 * the CLI, the local tool for the Sky MCP Connector, and the Noah detail page.
 * No Node.js imports here: this file is bundled into the web page.
 *
 * The questions and the four-way split come from
 * docs/noah/letting-go-philosophy.md. Change that document first.
 */
export const AGENT_ID = 'noah-letting-go';
export const AGENT_VERSION = '1.0.0';
export const REPORT_SCHEMA = 'noah.letting-go-report/1';
export const MANIFEST_SCHEMA = 'noah.letting-go-moves/1';
export const PROFILE_SCHEMA = 'noah.letting-go-profile/1';
/** Bump when the questions, prompt or split rules change, so old answers are not reused. */
export const JUDGE_VERSION = 'letting-go-judge/1';

/** The local tool's app id. The connector lists it as `sdk-` + sha256(APP_ID)[0..24]. */
export const APP_ID = 'si.avoado.noah.letting-go';
export const LOCAL_SERVER_ID = 'sdk-dd7fdc5080d261649d930913';
export const APP_NAME = 'Noah 手放す物を見分ける';
export const TOOL_NAMES = Object.freeze({
  places: 'letting_go_places',
  profile: 'letting_go_profile',
  scan: 'letting_go_scan',
  scanStatus: 'letting_go_scan_status',
  move: 'letting_go_move',
  restore: 'letting_go_restore',
  moves: 'letting_go_list_moves',
});

/**
 * Which on-device model fits this PC (codex/tasks/277 2.2). The largest step
 * whose memory need fits is recommended; the largest installed one is used.
 * Tags and numbers are candidates; task 278 measures them on a real Mac.
 */
export const MODEL_LADDER = Object.freeze([
  Object.freeze({ tag: 'gemma4:26b', minGB: 30, sizeGB: 18 }),
  Object.freeze({ tag: 'gemma4:12b', minGB: 15, sizeGB: 8 }),
  Object.freeze({ tag: 'gemma4:e4b', minGB: 7, sizeGB: 6.6 }),
  Object.freeze({ tag: 'gemma4:e2b', minGB: 0, sizeGB: 4.6 }),
]);

/**
 * @param {{ totalGB: number, installed: string[] }} input  this PC's memory and the names Ollama has
 * @returns {{ use: string|null, recommend: string, better: string|null }}
 */
export function pickModel({ totalGB, installed }) {
  const have = new Set(Array.isArray(installed) ? installed : []);
  const memory = Number.isFinite(totalGB) ? totalGB : 0;
  const fits = MODEL_LADDER.filter((step) => step.minGB <= memory);
  const use = fits.find((step) => have.has(step.tag))?.tag ?? null;
  const recommend = (fits[0] ?? MODEL_LADDER[MODEL_LADDER.length - 1]).tag;
  return { use, recommend, better: use !== recommend ? recommend : null };
}

/** The download size of a ladder tag in GB, or null for another model. */
export function modelSizeGB(tag) {
  return MODEL_LADDER.find((step) => step.tag === tag)?.sizeGB ?? null;
}

/** The folder (inside each searched folder) that holds what the person may let go. */
export const CANDIDATE_DIR = '_手放す候補';
/** Days after which the agent asks the person whether to empty a candidate batch. */
export const ASK_TO_EMPTY_AFTER_DAYS = 30;

export const CATEGORIES = Object.freeze({
  protect: 'protect',
  keep: 'keep',
  letGo: 'let-go',
  unsure: 'unsure',
  unjudged: 'unjudged',
});
export const CATEGORY_LABELS = Object.freeze({
  protect: '守る',
  keep: '残す',
  'let-go': '手放す',
  unsure: '迷う',
  unjudged: '未判定',
});

/**
 * The eight questions (docs/noah/letting-go-philosophy.md, 2 章).
 * q7 is asked only to the person; the agent never answers it.
 */
export const QUESTIONS = Object.freeze({
  q1: 'この物の中に、あなたはいるか（書いた・写っている・選んだ・あなたに宛てられた）',
  q2: 'これは、あなたが生きた道の跡か、選ばなかった道の跡か',
  q3: 'この物は、今あなたが進めている事か、まだ生きている計画に仕えているか',
  q4: 'これは、必要になった時にまた手に入るか',
  q5: 'これを持つ事は、法律・契約・他の人への務めか',
  q6: 'この物は、もう過ぎた日のためだけの物か',
  q7: '残す理由は、今とのつながりか、いつかの不安か',
  q8: 'これが紙になって部屋にあったら、取っておくか',
});

const YES_NO = ['yes', 'no', 'unknown'];
const ANSWER_VALUES = Object.freeze({
  q1: YES_NO,
  q2: ['lived', 'not-taken', 'neither', 'unknown'],
  q3: YES_NO,
  q4: YES_NO,
  q5: YES_NO,
  q6: YES_NO,
  q8: ['keep', 'discard', 'unknown'],
});

// Words that mean the file is an obligation (law, identity, health, other people).
// Matching any of them makes the file 守る, whatever the model says. A false
// match only keeps a file, which is the cheap mistake (philosophy 4 章).
const PROTECT_WORDS = [
  '源泉徴収', '確定申告', '青色申告', '白色申告', '決算', '帳簿', '仕訳', '領収書', '領収証', '請求書', '納品書', '見積書',
  '契約書', '覚書', '合意書', '誓約書', '委任状', '雇用契約', '業務委託', '賃貸借', '重要事項説明',
  '給与明細', '賞与明細', '保険証券', '保険証', '年金', 'マイナンバー', '個人番号', '住民票', '戸籍', '印鑑証明',
  '登記', '定款', '株主名簿', '株主総会', '議事録', 'パスポート', '旅券', '在留カード', 'ビザ', '運転免許',
  '卒業証明', '成績証明', '修了証明', '在学証明', '学位記', '学位授与', '合格通知', '診断書', '処方箋', '検査結果',
  'カルテ', '健康診断', '医療費', '遺言', '相続', '権利証', '登記識別', '固定資産', '納税', '所得税', '住民税',
  '法人税', '消費税申告', '課税証明', '非課税証明', '通帳', '残高証明', 'ローン', '借用書', '口座振替',
  'tax return', 'w-2', '1099', 'invoice', 'receipt', 'contract', 'agreement', 'non-disclosure', 'nda',
  'passport', 'visa', 'driver license', "driver's license", 'diploma', 'transcript', 'certificate of',
  'medical record', 'prescription', 'insurance policy', 'lease', 'deed', 'last will', 'bank statement',
  'pay stub', 'payslip', 'social security',
];
// Hints that a file belongs to a road not taken or an offer for everyone.
// These never decide alone; they are shown to the model and the person.
const NOT_TAKEN_WORDS = [
  '新歓', '新入生歓迎', '新入部員', '部員募集', 'メンバー募集', '会員募集', 'サークル', '入部', '入会案内', '入会のご案内',
  '説明会', '体験会', '見学会', '体験入部', 'オープンキャンパス', 'ご案内', 'のご招待', '参加者募集', '受講生募集',
  'キャンペーン', 'クーポン', 'セール', 'チラシ', 'パンフレット', 'リーフレット', '広告', 'メルマガ',
  'flyer', 'brochure', 'pamphlet', 'leaflet', 'recruiting', 'join us', 'info session', 'open house',
  'newsletter', 'coupon', 'promo', 'sale ends', 'limited time',
];
// File types that can be downloaded again from their maker.
const REOBTAINABLE_EXTENSIONS = ['dmg', 'pkg', 'mpkg', 'msi', 'exe', 'iso', 'apk', 'xip', 'appimage', 'deb', 'rpm'];

export function lower(text) {
  return typeof text === 'string' ? text.normalize('NFKC').toLowerCase() : '';
}

/** Returns the protect words found in the text (name + excerpt), in list order. */
export function protectWordsIn(text) {
  const value = lower(text);
  if (!value) return [];
  return PROTECT_WORDS.filter((word) => matchesWord(value, lower(word)));
}

export function notTakenWordsIn(text) {
  const value = lower(text);
  if (!value) return [];
  return NOT_TAKEN_WORDS.filter((word) => matchesWord(value, lower(word)));
}

// Short ASCII words (nda, visa, lease, deed...) must stand alone, or "agenda"
// would protect a flyer. Japanese words have no spaces, so they match inside.
function matchesWord(haystack, word) {
  if (!/^[a-z0-9' -]+$/.test(word)) return haystack.includes(word);
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(haystack);
}

export function extensionOf(name) {
  const match = /\.([A-Za-z0-9]{1,10})$/.exec(typeof name === 'string' ? name : '');
  return match ? match[1].toLowerCase() : '';
}

export function isReobtainableType(name) {
  return REOBTAINABLE_EXTENSIONS.includes(extensionOf(name));
}

/**
 * Dates written in a text (2019年4月5日, 2019/4/5, 2019-04-05, 2019.4.5),
 * as YYYY-MM-DD strings, sorted and unique. Impossible dates are dropped.
 */
export function datesIn(text) {
  const value = typeof text === 'string' ? text.normalize('NFKC') : '';
  const found = new Set();
  const pattern = /(?<!\d)((?:19|20)\d{2})\s*(?:年|\/|-|\.)\s*(\d{1,2})\s*(?:月|\/|-|\.)\s*(\d{1,2})(?!\d)/g;
  for (const match of value.matchAll(pattern)) {
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) continue;
    found.add(date.toISOString().slice(0, 10));
  }
  return [...found].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** True when the text has dates and every one of them is before `today` (YYYY-MM-DD). */
export function allDatesPast(dates, today) {
  return Array.isArray(dates) && dates.length > 0 && dates.every((date) => date < today);
}

/** Checks and normalises the model's answers. Anything unexpected becomes 'unknown'. */
export function normaliseAnswers(raw) {
  const answers = {};
  for (const [key, allowed] of Object.entries(ANSWER_VALUES)) {
    const value = raw && typeof raw === 'object' ? raw[key] : undefined;
    answers[key] = allowed.includes(value) ? value : 'unknown';
  }
  return answers;
}

export function shortText(text, max = 140) {
  if (typeof text !== 'string') return '';
  const value = text.replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/**
 * The four-way split (philosophy 3 章). The upper rows win. The model only
 * answers questions; this table decides. A model answer that disagrees with
 * the table makes the file 迷う, never 手放す.
 *
 * @param {object} input
 * @param {string[]} [input.protectWords]  words found by the fixed rules
 * @param {string|null} [input.duplicateOf]  path of the copy that is kept
 * @param {object|null} [input.answers]  normalised model answers, or null when no model ran
 * @param {boolean} [input.readable]  false when the content could not be read
 * @param {boolean} [input.reobtainableType]  installer and similar
 * @returns {{category: string, basis: string}}
 */
export function classify({ protectWords = [], duplicateOf = null, answers = null, readable = true, reobtainableType = false }) {
  if (protectWords.length) return { category: CATEGORIES.protect, basis: 'protect-words' };
  if (answers?.q5 === 'yes') return { category: CATEGORIES.protect, basis: 'model-obligation' };
  if (duplicateOf) return { category: CATEGORIES.letGo, basis: 'duplicate' };
  if (!answers) {
    // Without a model only an installer can be judged, and only by its type.
    if (reobtainableType) return { category: CATEGORIES.letGo, basis: 'installer' };
    return { category: CATEGORIES.unjudged, basis: readable ? 'no-model' : 'unreadable' };
  }
  const trace = answers.q1 === 'yes';
  const serves = answers.q3 === 'yes';
  if (trace || serves) {
    if (answers.q8 === 'discard') return { category: CATEGORIES.unsure, basis: 'conflict-keep-vs-discard' };
    return { category: CATEGORIES.keep, basis: trace ? 'trace' : 'serves-now' };
  }
  // An installer holds nothing of the person and can be downloaded again (philosophy 2.3).
  if (reobtainableType) return { category: CATEGORIES.letGo, basis: 'installer' };
  const reason = answers.q2 === 'not-taken' || answers.q6 === 'yes' || answers.q4 === 'yes' || reobtainableType;
  if (answers.q1 === 'no' && answers.q3 === 'no' && reason) {
    // Never let go of something whose content was not read (philosophy 4 章 の 4).
    if (!readable && !reobtainableType) return { category: CATEGORIES.unsure, basis: 'unread' };
    if (answers.q8 === 'keep') return { category: CATEGORIES.unsure, basis: 'conflict-discard-vs-keep' };
    const basis = answers.q2 === 'not-taken' ? 'not-taken' : answers.q6 === 'yes' ? 'expired' : 'reobtainable';
    return { category: CATEGORIES.letGo, basis };
  }
  return { category: CATEGORIES.unsure, basis: 'undecided' };
}

const BASIS_REASONS = Object.freeze({
  'protect-words': (item) => `法律・身分・健康などの書類の言葉（${item.signals.protectWords.slice(0, 3).join('・')}）があるため、守ります。`,
  'model-obligation': () => '持っている務めがある物（法律・契約・他の人の物）と読んだため、守ります。',
  duplicate: (item) => `中身が全く同じ物が「${item.signals.duplicateOf}」にあります。そちらを残します。`,
  installer: () => 'アプリのインストーラーです。必要になれば、作った所からまた手に入ります。',
  'no-model': () => '中身を判断するモデルにつないでいないため、まだ判定していません。',
  'model-failed': () => 'モデルが答えを返さなかったため、まだ判定していません。',
  unreadable: () => '中身を読めなかったため、判定していません。',
  unread: () => '中身を読めていないので、名前だけでは手放す候補にしません。',
  'conflict-keep-vs-discard': () => '残す理由がありますが、紙なら取っておかないとも読めました。本人に聞きます。',
  'conflict-discard-vs-keep': () => '手放す理由がありますが、紙なら取っておくとも読めました。本人に聞きます。',
  undecided: () => '今のあなたとのつながりを、中身から決められませんでした。本人に聞きます。',
});

/** The one-sentence reason shown to the person. The model's own sentence is used when it agrees with the table. */
export function reasonFor(item) {
  const fixed = BASIS_REASONS[item.basis];
  const own = shortText(item.modelReason ?? '', 140);
  const modelBases = ['trace', 'serves-now', 'not-taken', 'expired', 'reobtainable'];
  if (modelBases.includes(item.basis) && own) return own;
  if (fixed) return fixed(item);
  if (item.basis === 'trace') return 'あなたが書いた・写っている・あなたに宛てられた物と読みました。';
  if (item.basis === 'serves-now') return '今進めている事か、まだ生きている計画に仕える物と読みました。';
  if (item.basis === 'not-taken') return '選ばなかった道の資料で、今のあなたとつながっていないと読みました。';
  if (item.basis === 'expired') return '過ぎた日のためだけの物で、今のあなたとつながっていないと読みました。';
  return 'また手に入る物で、今のあなたとつながっていないと読みました。';
}

/** The one question asked for a 迷う item (philosophy 2.6 の問い 7 を添える). */
export function questionFor(item) {
  const own = shortText(item.modelQuestion ?? '', 120);
  const base = own || 'これは、今のあなたにとって何のための物ですか。';
  return `${base} 残したいのは、今のあなたとつながっているからですか。それとも、いつか使うかもしれないからですか。`;
}

/** Normalises the 「今のわたし」 card. Unknown keys are dropped; every list is short text. */
export function normaliseProfile(raw) {
  const list = (value, max = 20) =>
    (Array.isArray(value) ? value : typeof value === 'string' ? value.split(/\n|、|,/) : [])
      .map((item) => shortText(String(item), 80))
      .filter(Boolean)
      .slice(0, max);
  const value = raw && typeof raw === 'object' ? raw : {};
  return {
    schema: PROFILE_SCHEMA,
    name: shortText(String(value.name ?? ''), 40),
    doingNow: list(value.doingNow),
    livePlans: list(value.livePlans),
    people: list(value.people, 30),
    finished: list(value.finished),
    letGoExamples: list(value.letGoExamples),
    keepExamples: list(value.keepExamples),
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt.slice(0, 40) : null,
  };
}

export function profileIsEmpty(profile) {
  const card = normaliseProfile(profile);
  return !card.doingNow.length && !card.livePlans.length && !card.finished.length;
}

/** Counts per category, in display order. */
export function summarise(items) {
  const order = [CATEGORIES.letGo, CATEGORIES.unsure, CATEGORIES.keep, CATEGORIES.protect, CATEGORIES.unjudged];
  return order.map((category) => ({
    category,
    label: CATEGORY_LABELS[category],
    count: items.filter((item) => item.category === category).length,
  }));
}

/** A move needs this exact phrase when more than this many files are moved at once. */
export const BULK_MOVE_THRESHOLD = 50;
export function bulkConfirmation(count) {
  return `move ${count} files`;
}
