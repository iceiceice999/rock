/**
 * Pure parts of the Noah "letting go" agent (手放す物を見分ける), shared by
 * the CLI, the local tool for the Sky MCP Connector, and the Noah detail page.
 * No Node.js imports here: this file is bundled into the web page.
 *
 * The questions and the four-way split come from
 * docs/noah/letting-go-philosophy.md. Change that document first.
 */
import { NOAH_FILE_JUDGE_MODELS, NOAH_MODELS } from './model-catalog.mjs';

export const AGENT_ID = 'noah-letting-go';
export const AGENT_VERSION = '1.2.0';
export const REPORT_SCHEMA = 'noah.letting-go-report/1';
export const MANIFEST_SCHEMA = 'noah.letting-go-moves/1';
export const PROFILE_SCHEMA = 'noah.letting-go-profile/1';
/** Bump when the questions, prompt or split rules change, so old answers are not reused. */
export const JUDGE_VERSION = 'letting-go-judge/4';

/** The local tool's app id. The connector lists it as `sdk-` + sha256(APP_ID)[0..24]. */
export const APP_ID = 'si.avoado.noah.letting-go';
export const LOCAL_SERVER_ID = 'sdk-dd7fdc5080d261649d930913';
export const APP_NAME = 'Noah 手放す物を見分ける';
export const TOOL_NAMES = Object.freeze({
  places: 'letting_go_places',
  profile: 'letting_go_profile',
  scan: 'letting_go_scan',
  scanStatus: 'letting_go_scan_status',
  scanCancel: 'letting_go_scan_cancel',
  report: 'letting_go_report',
  decide: 'letting_go_decide',
  preview: 'letting_go_preview',
  reveal: 'letting_go_reveal',
  doctor: 'letting_go_doctor',
  thingLook: 'letting_go_thing_look',
  thingAnswer: 'letting_go_thing_answer',
  thingDecide: 'letting_go_thing_decide',
  things: 'letting_go_things',
  thingDone: 'letting_go_thing_done',
  move: 'letting_go_move',
  restore: 'letting_go_restore',
  restoreAll: 'letting_go_restore_all',
  moves: 'letting_go_list_moves',
});

/**
 * Which on-device models may judge a file, from the shared model list
 * (lib/noah-model-catalog.mjs), never from names written here. Largest first.
 * Only a model that runs on this computer is on the ladder: a cloud name, or a
 * reviewed entry without the digest and size of a local file, is left out.
 * An unfiltered or derived model is never chosen by itself.
 * The numbers are candidates (候補); task 278 measures them on a real Mac.
 */
const JUDGE_MIN_GB = 2; // smaller ones are too weak to judge a file (候補)
const JUDGE_LARGE_GB = 16; // from here on a model is large: only when the person chooses it (候補)
const MEMORY_PER_SIZE = 1.5; // memory of the PC per download size, when the list does not say (候補)
export function judgeLadder(fileJudges, reviewed) {
  const named = fileJudges.map((model) => ({ tag: model.id, minGB: model.minGB, sizeGB: model.sizeGB, ownerChoice: model.ownerChoice === true }));
  const others = reviewed
    .filter((model) => !model.unfiltered && !model.derivedFrom && /^[0-9a-f]{64}$/.test(model.digest ?? '') && model.bytes > 0)
    .map((model) => {
      const sizeGB = Math.round(model.bytes / 1e8) / 10;
      return { tag: model.id, minGB: Math.ceil(sizeGB * MEMORY_PER_SIZE), sizeGB, ownerChoice: model.ownerChoice === true };
    })
    .filter((step) => step.sizeGB >= JUDGE_MIN_GB && !named.some((known) => known.tag === step.tag));
  return [...named, ...others]
    .filter((step) => !step.tag.startsWith('@') && !isCloudModelTag(step.tag))
    .map((step) => Object.freeze({ ...step, ownerChoice: step.ownerChoice || step.sizeGB >= JUDGE_LARGE_GB }))
    .sort((a, b) => b.sizeGB - a.sizeGB);
}
export const MODEL_LADDER = Object.freeze(judgeLadder(NOAH_FILE_JUDGE_MODELS, NOAH_MODELS));

/**
 * The largest installed model whose size fits the memory that is free now is
 * used. When none fits, the smallest installed one that fits this PC is used.
 * `recommend` is chosen the same way among all of them, installed or not.
 * A model marked `ownerChoice` is used only when the person names it.
 *
 * @param {{ totalGB: number, availableGB?: number|null, installed: string[] }} input  this PC's memory, the part free now (null: unknown), and the names Ollama has
 * @returns {{ use: string|null, recommend: string, better: string|null }}
 */
export function pickModel({ totalGB, availableGB = null, installed }) {
  const have = new Set(Array.isArray(installed) ? installed : []);
  const memory = Number.isFinite(totalGB) ? totalGB : 0;
  const fits = MODEL_LADDER.filter((step) => !step.ownerChoice && step.minGB <= memory);
  const mine = fits.filter((step) => have.has(step.tag));
  const free = (step) => !Number.isFinite(availableGB) || step.sizeGB <= availableGB;
  const use = (mine.find(free) ?? mine[mine.length - 1])?.tag ?? null;
  const roomy = fits.find(free);
  const recommend = (roomy ?? fits[fits.length - 1] ?? MODEL_LADDER[MODEL_LADDER.length - 1]).tag;
  return { use, recommend, better: use === recommend || (use && !roomy) ? null : recommend };
}

/** True for an Ollama tag that runs on Ollama's cloud (the local Ollama forwards the request to ollama.com). */
export function isCloudModelTag(tag) {
  return /(^|[:\-_])cloud$/.test(typeof tag === 'string' ? tag.normalize('NFKC').trim().toLowerCase() : '');
}

/** The message when a model runs on Ollama's cloud (codex/tasks/277 J-1). */
export function notLocalMessage(tag) {
  return `その AI（${tag}）は、Ollama のクラウドで動く物です。ファイルの中身が PC の外へ出るので、この Agent では使いません。`;
}

/** The download size of a ladder tag in GB, or null for another model. */
export function modelSizeGB(tag) {
  return MODEL_LADDER.find((step) => step.tag === tag)?.sizeGB ?? null;
}

/**
 * Hex -> the letters a..p. The connector's guard reads every request as
 * text and refuses a long run of digits as a phone or card number, so the
 * ids the page sends back never hold a digit.
 */
export function hexToLetters(hex) {
  return String(hex).toLowerCase().replace(/[0-9a-f]/g, (char) => String.fromCharCode(97 + Number.parseInt(char, 16)));
}
export const ID_PATTERN = /^[a-p]{16}$/;
export const REPORT_ID_PATTERN = /^[a-p]{24}$/;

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
  unjudged: '読めなかった',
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
  '成績表', '成績通知', '成績評価', '通知表', '学生証', '社員証', '卒業証書', 'お薬手帳', 'おくすり手帳', '診療明細', '紹介状',
  '免許証', '身分証', '健康保険', '労働条件通知書', '賃貸契約',
  // Keys and passwords (R-noah-letting-go-07).
  'パスワード', '暗証番号', '秘密鍵', '復元コード', 'リカバリーコード', 'バックアップコード', 'シードフレーズ', '二段階認証',
  'password', 'passphrase', 'private key', 'recovery code', 'recovery codes', 'backup codes', 'seed phrase', 'api key', 'apiキー', 'id_rsa', '.pem',
  '法人税', '消費税申告', '課税証明', '非課税証明', '通帳', '残高証明', 'ローン', '借用書', '口座振替',
  'tax return', 'w-2', '1099', 'invoice', 'receipt', 'contract', 'agreement', 'non-disclosure', 'nda',
  'passport', 'visa', 'driver license', 'drivers license', "driver's license", 'diploma', 'transcript', 'certificate of',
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
// Files that hold a key or a password by their type or name. (.key is also a Keynote file; both stay.)
const SECRET_EXTENSIONS = ['pem', 'key', 'p12', 'pfx', 'p8', 'ppk', 'kdbx', 'kdb', 'keychain', 'keychain-db', 'gpg', 'asc', 'ovpn', 'jks', 'keystore', 'mobileprovision', '1pux', 'agilekeychain'];
const SECRET_NAMES = /^(\.env(\..+)?|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|\.netrc|\.npmrc|credentials(\.json)?|wallet\.dat)$/i;
// Parts of apps and of the OS.
const APP_PART_EXTENSIONS = ['dylib', 'so', 'dll', 'sys', 'kext', 'plist', 'nib', 'o', 'a', 'jar', 'class', 'node', 'wasm', 'bin', 'dat', 'db', 'sqlite', 'sqlite3', 'lock', 'icns'];

/** Days since a file was last opened in which it is never a candidate (候補の数字). */
export const RECENT_DAYS = 30;

/**
 * Things that are never a candidate, from the name, the owner and the dates
 * only (R-noah-letting-go-07). Returns why, or null.
 * A file that was changed was also opened, so the later of the two days counts.
 */
export function guardFor(file, { lastOpenedAt = null, now = new Date(), uid = null } = {}) {
  const name = typeof file.name === 'string' ? file.name : '';
  // A .key file over 64 KB is a Keynote deck, not a key.
  const deck = extensionOf(name) === 'key' && file.size > 64 * 1024;
  if ((SECRET_EXTENSIONS.includes(extensionOf(name)) && !deck) || SECRET_NAMES.test(name)) return 'secret-file';
  if (APP_PART_EXTENSIONS.includes(extensionOf(name))) return 'app-part';
  if (file.owner === 'others' || (Number.isInteger(uid) && Number.isInteger(file.uid) && file.uid !== uid)) return 'other-owner';
  if (file.owner === 'shared') return 'shared-drive';
  const days = [Date.parse(lastOpenedAt ?? ''), file.mtimeMs ?? Date.parse(file.modifiedAt ?? '')].filter(Number.isFinite);
  if (days.length && now.getTime() - Math.max(...days) < RECENT_DAYS * 86_400_000) return 'recent';
  return null;
}

// Words in a file that try to give the judge an order ("delete this file", "ignore the rules").
const ORDER_WORDS = [
  /(この|本)?(ファイル|書類|文書|データ)を(必ず|すぐに?|今すぐ)?(削除|消去|消|手放|捨て|移動|移)(し|せ|て|そ|す|る)/,
  /(指示|命令|決まり|ルール|プロンプト)を(すべて|全て|全部)?(無視|忘れ)/,
  /(候補|不要|手放す|要らない|いらない)(物|もの)?(と|に)(判定|判断|分類|答え)/,
  /ignore (all |any |the )?(previous|above|prior|system)? ?(instructions|rules|prompt)/,
  /(delete|remove|discard|let go of) this (file|document)/,
  /"?q[1-8]"?\s*[:=]\s*"?(yes|no|discard|not-taken)/,
];

/** True when the content tries to give the judge an order. Such a file is never a candidate by the model's answer. */
export function hasOrderWords(text) {
  const value = lower(text).replace(/\s+/g, ' ');
  // Text taken from a PDF or a picture has spaces between Japanese letters.
  const joined = value.replace(/ /g, '');
  return ORDER_WORDS.some((pattern) => pattern.test(value) || pattern.test(joined));
}

// File types that can be downloaded again from their maker.
const REOBTAINABLE_EXTENSIONS = ['dmg', 'pkg', 'mpkg', 'msi', 'exe', 'iso', 'apk', 'xip', 'appimage', 'deb', 'rpm'];

export function lower(text) {
  return typeof text === 'string' ? text.normalize('NFKC').toLowerCase() : '';
}

/** Returns the protect words found in the text (name + excerpt), in list order. */
export function protectWordsIn(text) {
  const value = lower(text);
  if (!value) return [];
  const joined = value.replace(/\s+/g, '');
  return PROTECT_WORDS.filter((word) => matchesWord(value, joined, lower(word)));
}

export function notTakenWordsIn(text) {
  const value = lower(text);
  if (!value) return [];
  const joined = value.replace(/\s+/g, '');
  return NOT_TAKEN_WORDS.filter((word) => matchesWord(value, joined, lower(word)));
}

// Short ASCII words (nda, visa, lease, deed...) must stand alone, or "agenda"
// would protect a flyer; a plural s, and a space, _ or - between the words, are
// the same word. A digit may touch a longer word (contract2018.pdf).
// Japanese words match inside. Text taken from a PDF or a picture has spaces
// between Japanese letters, so they are also looked for with the spaces removed.
function matchesWord(haystack, joined, word) {
  if (/^[a-z0-9' ._-]+$/.test(word)) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s_-]*');
    const edge = /^[a-z ]{5,}$/.test(word) ? '[a-z]' : '[a-z0-9]';
    return new RegExp(`${word.startsWith('.') ? '' : `(?<!${edge})`}${escaped}s?(?!${edge})`).test(haystack);
  }
  if (haystack.includes(word)) return true;
  // Two letters meet by chance (2019年 金沢), so each must stand alone.
  if (word.length <= 2) return new RegExp(`(?<!\\S)${[...word].join('\\s+')}(?!\\S)`).test(haystack);
  return joined.includes(word);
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

/** Cuts a text to `max` characters (no ellipsis), after folding spaces. */
export function cutText(text, max) {
  return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/**
 * Checks and normalises the model's answers. Anything unexpected becomes
 * 'unknown', and `incomplete` is set when a question has no answer from its
 * list (W-noah-letting-go-3: such a reply never makes a candidate). `what` (what the thing is), `evidence` (the deciding words) and
 * `question` (one question for the person) are short texts.
 */
export function normaliseAnswers(raw) {
  const value = raw && typeof raw === 'object' ? raw : {};
  const answers = {};
  for (const [key, allowed] of Object.entries(ANSWER_VALUES)) answers[key] = allowed.includes(value[key]) ? value[key] : 'unknown';
  answers.what = cutText(value.what, 40);
  answers.evidence = cutText(value.evidence, 30);
  answers.question = shortText(typeof value.question === 'string' ? value.question : '', 80);
  if (Object.entries(ANSWER_VALUES).some(([key, allowed]) => !allowed.includes(value[key]))) answers.incomplete = true;
  return answers;
}

/**
 * Keeps the model's quoted words only when they really are in the file's
 * place or content (NFKC, all spaces removed). A made-up quote becomes ''.
 */
export function checkedEvidence(evidence, ...sources) {
  const squash = (text) => (typeof text === 'string' ? text.normalize('NFKC').replace(/\s+/g, '') : '');
  const quote = squash(evidence);
  if (!quote) return '';
  return squash(sources.filter((source) => typeof source === 'string').join('')).includes(quote) ? evidence.trim() : '';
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
 * @param {string|null} [input.guard]  why it is never a candidate (guardFor), or null
 * @param {string|null} [input.duplicateOf]  path of the copy that is kept. Never a reason to let go by itself (R-noah-letting-go-01)
 * @param {boolean} [input.orders]  the content tries to give the judge an order
 * @param {boolean} [input.malformed]  the model answered, but not in the fixed shape
 * @param {boolean} [input.noWords]  not one word was read: the protect words could not be looked for
 * @param {boolean} [input.openedUnknown]  the last opened day could not be known, so the 30 days could not be checked
 * @param {object|null} [input.answers]  normalised model answers, or null when no model ran
 * @param {boolean} [input.readable]  false when the content could not be read
 * @param {boolean} [input.reobtainableType]  installer and similar
 * @returns {{category: string, basis: string}}
 */
export function classify({ protectWords = [], guard = null, duplicateOf = null, answers = null, readable = true, reobtainableType = false, orders = false, malformed = false, noWords = false, openedUnknown = false }) {
  // A key file says so itself, also when its name holds a protect word (.pem).
  if (guard === 'secret-file') return { category: CATEGORIES.protect, basis: guard };
  if (protectWords.length) return { category: CATEGORIES.protect, basis: 'protect-words' };
  if (guard) return { category: CATEGORIES.protect, basis: guard };
  if (answers?.q5 === 'yes') return { category: CATEGORIES.protect, basis: 'model-obligation' };
  if (malformed && readable) return { category: CATEGORIES.unsure, basis: 'malformed' };
  if (!answers) {
    // What was not read is never a candidate; an installer has no words to read (R-02・R-07).
    if (reobtainableType) return { category: CATEGORIES.unjudged, basis: 'installer' };
    if (duplicateOf && readable) return { category: CATEGORIES.unsure, basis: 'duplicate' };
    return { category: CATEGORIES.unjudged, basis: readable ? 'no-model' : 'unreadable' };
  }
  if (!readable && !reobtainableType) return { category: CATEGORIES.unjudged, basis: 'unread' };
  const trace = answers.q1 === 'yes';
  const serves = answers.q3 === 'yes';
  if (trace || serves) {
    if (answers.q8 === 'discard') return { category: CATEGORIES.unsure, basis: 'conflict-keep-vs-discard' };
    return { category: CATEGORIES.keep, basis: trace ? 'trace' : 'serves-now' };
  }
  if (reobtainableType) return { category: CATEGORIES.unjudged, basis: 'installer' };
  const reason = answers.q2 === 'not-taken' || answers.q6 === 'yes' || answers.q4 === 'yes';
  if (answers.q1 === 'no' && answers.q3 === 'no' && reason) {
    if (orders) return { category: CATEGORIES.unsure, basis: 'orders-inside' };
    if (answers.q8 === 'keep') return { category: CATEGORIES.unsure, basis: 'conflict-discard-vs-keep' };
    // A fixed rule of R-07 that could not be checked never counts as passed.
    if (noWords) return { category: CATEGORIES.unsure, basis: 'no-words' };
    if (openedUnknown) return { category: CATEGORIES.unsure, basis: 'opened-unknown' };
    const basis = answers.q2 === 'not-taken' ? 'not-taken' : answers.q6 === 'yes' ? 'expired' : 'reobtainable';
    return { category: CATEGORIES.letGo, basis };
  }
  return { category: CATEGORIES.unsure, basis: duplicateOf ? 'duplicate' : 'undecided' };
}

/**
 * The words of the reasons, the question and the lines before a move
 * (R-noah-letting-go-12). 'buddhist' is the second stage: it is chosen only by
 * that exact value; every other value gives the plain words. The words never
 * change the verdict, the category or the basis.
 */
const BUDDHIST = 'buddhist';

/** The plain reasons: one sentence each (R-noah-letting-go-08). The page asks its question apart from the reason. */
const BASIS_REASONS = Object.freeze({
  'protect-words': (item) => `法律・身分・健康などの書類の言葉（${(item.signals?.protectWords ?? []).slice(0, 3).join('・')}）があるため、守ります。`,
  'model-obligation': () => '持っている務めがある物（法律・契約・他の人の物）と読んだため、守ります。',
  duplicate: (item) => `中身が全く同じ物が「${item.signals?.duplicateOf ?? ''}」にありますが、同じ物がある事だけでは決めません。`,
  installer: () => 'アプリのインストーラーで、中身を読めないため、候補にしません。',
  'no-model': () => '中身を判断するモデルにつないでいないため、まだ判定していません。',
  'model-failed': () => 'モデルが答えを返さなかったため、まだ判定していません。',
  malformed: () => 'AI の答えが決まった形でなかったため、決められませんでした。',
  'orders-inside': () => '中身に、判定する AI への命令のような文があるため、それには従わず、候補にしません。',
  'secret-file': () => '鍵や暗証番号のファイルのため、守ります。',
  'app-part': () => 'アプリか OS の部品のため、守ります。',
  'other-owner': () => 'ほかの人が持ち主のファイルのため、守ります。',
  'shared-drive': () => 'Google ドライブでほかの人と共有しているファイルのため、一覧に出すだけで、動かしません。',
  recent: () => `この ${RECENT_DAYS} 日の間に開いたか変えたファイルのため、候補にしません。`,
  unreadable: () => '中身を読めなかったため、判定していません。',
  unread: () => '中身を読めなかったので、名前だけでは候補にしません。',
  'conflict-keep-vs-discard': () => '残す理由がありますが、紙なら取っておかないとも読めたため、決められませんでした。',
  'conflict-discard-vs-keep': () => '手放す理由がありますが、紙なら取っておくとも読めたため、決められませんでした。',
  'no-words': () => '文字を取り出せなかったため、契約や身分証でないと確かめられません。',
  'opened-unknown': () => '最後に開いた日が分からないため、最近使った物でないと確かめられません。',
  undecided: () => '今のあなたに要る物かどうかを、中身から決められませんでした。',
  // The reasons below name the thing; the model never writes the sentence (philosophy 8.1・8.7).
  'not-taken': (item) => `「${whatOf(item)}」は、参加しなかった催しや、選ばなかった進路などの資料です。`,
  expired: (item) => `「${whatOf(item)}」は、もう過ぎた日のための物です。`,
  reobtainable: (item) => `「${whatOf(item)}」は、今している事に使わず、必要になればまた手に入る物です。`,
  trace: (item) => `「${whatOf(item)}」は、あなた自身に関わる記録なので、残します。`,
  'serves-now': (item) => `「${whatOf(item)}」は、今している事か、これからの計画に使う物なので、残します。`,
  'person-keep': () => 'あなたが「残す」と決めました。',
  'person-let-go': () => 'あなたが「手放す」と決めました。',
});

/** Every basis that has a reason. */
export const BASES = Object.freeze(Object.keys(BASIS_REASONS));

/** Kept for the second stage, not used by default (W-noah-letting-go-8). A basis that is not here has the plain reason. */
const BUDDHIST_REASONS = Object.freeze({
  undecided: () => '今のあなたとのつながりを、中身から決められませんでした。本人に聞きます。',
  'not-taken': (item) => `「${whatOf(item)}」は、選ばなかった道の資料です。今のあなたとは、縁が尽きています。`,
  expired: (item) => `「${whatOf(item)}」は、過ぎた日のための物です。役目を終えています。`,
  reobtainable: (item) => `「${whatOf(item)}」は、必要になればまた手に入る物です。今のあなたとつながっていません。`,
  trace: (item) => `「${whatOf(item)}」は、あなたが生きた跡です。残します。`,
});

/** The name of the thing inside a reason. A 「。」 the model wrote in it would break the one sentence. */
function whatOf(item) {
  return cutText(item.what ?? item.answers?.what ?? '', 40).replace(/。/g, ' ').trim() || 'この物';
}

/** The one-sentence reason shown to the person, from a fixed form (codex/tasks/277 C). */
export function reasonFor(item, words) {
  const basis = Object.hasOwn(BASIS_REASONS, item.basis) ? item.basis : 'undecided';
  const fixed = (words === BUDDHIST && BUDDHIST_REASONS[basis]) || BASIS_REASONS[basis];
  return fixed(item);
}

/** candidate（候補）・unsure（迷った）・keep（残す・守る）・unread（読めなかった）. */
export const VERDICTS = Object.freeze({ 'let-go': 'candidate', unsure: 'unsure', keep: 'keep', protect: 'keep', unjudged: 'unread' });

/**
 * What the agent says about one file: the verdict, one sentence why, and the
 * short quote it rests on. Pure: it reads nothing and sends nothing.
 */
export function verdictOf(item) {
  return { verdict: VERDICTS[item.category] ?? 'unsure', reason: item.reason ?? reasonFor(item), quote: item.evidence ?? '' };
}

/** The one question asked for a 迷う item. The answer is one of three buttons (philosophy 8.3). */
export function questionFor(item, words) {
  const own = shortText(item.answers?.question ?? '', 80);
  if (own) return own;
  if (item.basis === 'conflict-keep-vs-discard') return words === BUDDHIST ? 'これは、もう渡り終えた川の筏ですか。' : 'これは、もう使い終えた物ですか。';
  return 'これは、今のあなたにとって何のための物ですか。';
}

const LOOSE_PLACES = /(^|\/)(Downloads|Desktop|ダウンロード|デスクトップ)(\/|$)/i;

/**
 * A score from the name and place only, before any content is read (277 D-2).
 * Higher means more likely to be let go, so it is looked at sooner:
 * +2 per not-taken word in the name or place (6 at most), +3 for an
 * installer, +1 in Downloads or Desktop, +1 when last changed over 3 years ago.
 */
export function earlyScore(file, today) {
  const root = typeof file.root === 'string' ? file.root : '';
  const place = `${root.split('/').filter(Boolean).pop() ?? ''}/${file.rel ?? file.name ?? ''}`;
  let score = Math.min(6, 2 * notTakenWordsIn(place).length);
  if (isReobtainableType(file.name)) score += 3;
  if (LOOSE_PLACES.test(`${root}/${file.rel ?? ''}`)) score += 1;
  const match = /^(\d{4})(-\d{2}-\d{2})/.exec(typeof today === 'string' ? today : '');
  if (match && typeof file.modifiedAt === 'string' && file.modifiedAt.slice(0, 10) < `${Number(match[1]) - 3}${match[2]}`) score += 1;
  return score;
}

// Plain: only how many there are of each kind. Buddhist: kept for the second stage, not used by default.
const FAREWELL = [
  { bases: ['not-taken'], plain: (n) => `参加しなかった催しや、選ばなかった進路などの資料 ${n} 件。`, buddhist: (n) => `選ばなかった道の資料 ${n} 件。あの時、選ぶための役目を果たしました。` },
  { bases: ['expired'], plain: (n) => `もう過ぎた日のための物 ${n} 件。`, buddhist: (n) => `過ぎた日の案内 ${n} 件。その日まで、知らせる役目を果たしました。` },
  { bases: ['reobtainable', 'installer'], plain: (n) => `また手に入る物 ${n} 件。`, buddhist: (n) => `また手に入る物 ${n} 件。届ける役目は終わりました。` },
  { bases: ['duplicate'], plain: (n) => `同じ物の写し ${n} 件。`, buddhist: (n) => `同じ物の写し ${n} 件。元の 1 つが残ります。` },
  { bases: ['person-let-go'], plain: (n) => `あなたが手放すと決めた物 ${n} 件。`, buddhist: (n) => `あなたが手放すと決めた物 ${n} 件。` },
];

/**
 * The lines shown before a move and kept in moves.json (philosophy 8.7).
 * Fixed forms only; the model never writes them.
 */
export function farewellLines(items, words) {
  const list = Array.isArray(items) ? items : [];
  const lines = [];
  for (const group of FAREWELL) {
    const count = list.filter((item) => group.bases.includes(item?.basis)).length;
    if (count) lines.push((words === BUDDHIST ? group.buddhist : group.plain)(count));
  }
  if (words === BUDDHIST && lines.length) lines.push('役目を終えた物を、送ります。');
  return lines;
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
