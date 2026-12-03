/**
 * 話から道を出す口（task 148。docs/services/agent-engineering-rules.md の 4・6・10・14 章）。
 *
 * 本人が話した文（声か文字。1 分、1,000 文字まで）から、
 *  1. 自分でやると 1 回何分か・月に何回か・自分でやりたい事、を読み取る（eveParsePainSpeech）。
 *  2. 困りごとが書かれた部品のカード（data/noah-part-cards.json の pain）から、合う物を選ぶ（eveMatchPainCards）。
 *  3. 道が 1 つに決まらない時だけ、選択肢を出して聞く。聞くかどうかは eveNextQuestion が決める（答えで選ぶ道が変わる欄だけを聞く）。
 *  4. 決まった道に eveMvpVerdict を当て、「自分でやると 1 回◯分 → この道だと◯分」を 1 行にする（evePainPlan）。
 *
 * 決まり:
 *  - 同じ入力なら同じ結果を返す。LLM・通信・保存・時計は使わない。
 *  - ここは道を出すだけで、実行・課金・送信・登録を許可しない。頼むのは、本人が詳細の画面で押した時だけ。
 *  - 声や文の中身を、実行の承認にしない。
 *  - 部品のカードの pain が null の物は、並べない（推測で書いた困りごとで選ばない）。
 */

import { eveMvpVerdict, eveNextQuestion, type EveOpenField } from './eve-agent-ecosystem.ts';
import { noahPartCapability, type NoahPartCard } from './noah-part-cards.ts';
import { planRecipes, validateRecipeGoal, type RecipeCapability, type RecipeGoal } from './sky-recipe-planner.ts';

/** 話した文の上限（1 分ほど話した量）。越えた分は読まない。 */
export const EVE_PAIN_MAX_CHARS = 1_000;
/** 並べる候補の数。 */
export const EVE_PAIN_MATCHES = 3;
/** 2 位の点が 1 位のこの割合以上なら、どちらかを本人に聞く。 */
export const EVE_PAIN_AMBIGUOUS = 0.8;

export type EvePainSpeech = {
  /** 読んだ文（NFKC で整え、1,000 文字まで）。 */
  text: string;
  /** 自分でやると 1 回何分か。言っていなければ null。 */
  selfMinutes: number | null;
  /** 月に何回か。言っていなければ null。「今回だけ」は 1。 */
  repeatsPerMonth: number | null;
  /** 本人が自分でやりたいと言った事（40 文字まで、3 つまで）。 */
  keepForSelf: string[];
};

const KANJI_DIGITS: Record<string, number> = { 〇: 0, 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

/** 漢数字（百まで）を、算用数字に直す。「三十」「十五」「二」「百二十」。 */
function kanjiToNumber(value: string): number | null {
  if (!/^[〇零一二三四五六七八九十百]+$/u.test(value)) return null;
  let total = 0;
  let current = 0;
  for (const char of value) {
    if (char === '百') { total += (current || 1) * 100; current = 0; }
    else if (char === '十') { total += (current || 1) * 10; current = 0; }
    else current = KANJI_DIGITS[char] ?? 0;
  }
  return total + current;
}

/** 文の中の漢数字を、後ろに単位がある所だけ算用数字に直す（「三十分」→「30分」）。 */
function normalizeNumbers(text: string): string {
  return text.replace(/([〇零一二三四五六七八九十百]+)(?=\s*(?:分|ふん|ぷん|時間|回|日|週|か月|ヶ月|カ月))/gu, (match) => String(kanjiToNumber(match) ?? match));
}

/** 1 回あたりの分数を読む。「かかる」「使う」などの近くの数を優先し、無ければ最初の数。 */
function readMinutes(text: string): number | null {
  const found: { minutes: number; index: number }[] = [];
  const push = (minutes: number, index: number) => { if (Number.isFinite(minutes) && minutes > 0 && minutes <= 1_440) found.push({ minutes, index }); };
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*(?:時間|hours?\b|hrs?\b)(半)?(?:\s*(\d+)\s*分)?/giu))
    push(Number(m[1]) * 60 + (m[2] ? 30 : 0) + (m[3] ? Number(m[3]) : 0), m.index ?? 0);
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*(?:分|ふん|ぷん|min(?:ute)?s?\b)/giu)) {
    // 「1時間30分」の「30分」は、上で数えた。
    const before = text.slice(Math.max(0, (m.index ?? 0) - 4), m.index ?? 0);
    if (/時間\s*$/u.test(before)) continue;
    push(Number(m[1]), m.index ?? 0);
  }
  if (/半日/u.test(text)) push(240, text.indexOf('半日'));
  if (/丸一日|丸1日|一日がかり|1日がかり|一日中|1日中/u.test(text)) push(480, text.search(/丸一日|丸1日|一日がかり|1日がかり|一日中|1日中/u));
  if (!found.length) return null;
  const effort = /かか|かけ|使っ|使う|費や|take|spend|spent/giu;
  const near = found.filter(({ index }) => {
    const window = text.slice(index, index + 16) + text.slice(Math.max(0, index - 8), index);
    effort.lastIndex = 0;
    return effort.test(window);
  });
  return (near[0] ?? found.sort((a, b) => a.index - b.index)[0]).minutes;
}

/** 月に何回かを読む。言っていなければ null。 */
function readRepeats(text: string): number | null {
  if (/今回だけ|一度だけ|1度だけ|1回だけ|一回だけ|just once|only once|one[- ]off/iu.test(text)) return 1;
  const n = (pattern: RegExp) => { const m = pattern.exec(text); return m ? Number(m[1]) : null; };
  const week = n(/週\s*に?\s*(\d+)\s*回/u) ?? n(/(\d+)\s*times\s+(?:a|per)\s+week/iu);
  if (week !== null) return week * 4;
  const month = n(/月\s*に?\s*(\d+)\s*回/u) ?? n(/(\d+)\s*times\s+(?:a|per)\s+month/iu);
  if (month !== null) return month;
  const year = n(/年\s*に?\s*(\d+)\s*回/u) ?? n(/(\d+)\s*times\s+(?:a|per)\s+year/iu);
  if (year !== null) return Math.round((year / 12) * 100) / 100;
  if (/毎日|毎朝|毎晩|毎夜|every\s*day|daily/iu.test(text)) return 30;
  if (/平日|weekdays/iu.test(text)) return 22;
  if (/隔週|every other week|biweekly/iu.test(text)) return 2;
  if (/毎週|every\s*week|weekly/iu.test(text)) return 4;
  if (/毎月|every\s*month|monthly/iu.test(text)) return 1;
  return null;
}

/** 自分でやりたい事を読む。 */
function readKeepForSelf(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/([^。、,.!?！？\n「」]{1,30}?)(?:は|だけは)\s*(?:自分で|じぶんで)\s*(?:やりたい|したい|やる|する|決めたい|選びたい|考えたい|書きたい)/gu)) out.push(m[1].trim());
  for (const m of text.matchAll(/\bI\s+(?:want|like|prefer)\s+to\s+(?:do|choose|decide|write|pick)\s+([^.,!?]{1,40}?)\s+myself/giu)) out.push(m[1].trim());
  return [...new Set(out.filter(Boolean).map((value) => value.slice(0, 40)))].slice(0, 3);
}

/** 話した文を読む。同じ文なら同じ結果。 */
export function eveParsePainSpeech(raw: string): EvePainSpeech {
  const text = normalizeNumbers(String(raw ?? '').normalize('NFKC').replace(/\s+/gu, ' ').trim().slice(0, EVE_PAIN_MAX_CHARS));
  return { text, selfMinutes: readMinutes(text), repeatsPerMonth: readRepeats(text), keepForSelf: readKeepForSelf(text) };
}

// ---------------------------------------------------------------------------
// 部品のカードから選ぶ
// ---------------------------------------------------------------------------

const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'you', 'are', 'can', 'use', 'any', 'one', 'all', 'how', 'what', 'when',
  'want', 'need', 'have', 'has', 'not', 'but', 'its', 'our', 'out', 'get', 'set', 'per', 'via', 'who', 'into', 'each', 'more', 'also', 'like', 'just', 'than',
  'returns', 'return', 'list', 'lists', 'tool', 'tools', 'call', 'used', 'using', 'only', 'them', 'they', 'their', 'there', 'about', 'which', 'would', 'will']);

/**
 * 日本語の言い方と、相手の英語の説明の語を結ぶ表。左の語が文にあれば、右の語も探す。
 * 困りごとの文（pain）は日本語で書いてあるので、ほとんどは字の並びで当たる。この表は、英語の説明にしか無い語を拾うためだけ。
 */
const BRIDGE: readonly [RegExp, readonly string[]][] = [
  [/税|確定申告|消費税/u, ['tax', 'vat']], [/会社|企業|法人/u, ['company', 'companies', 'business']], [/登記/u, ['register', 'registry', 'commercial']],
  [/求人|仕事を探|転職/u, ['job', 'jobs']], [/ドメイン/u, ['domain', 'domains']], [/送金|振込|入金が/u, ['payment', 'swift', 'gpi']],
  [/保険/u, ['insurance']], [/薬/u, ['drug', 'pharmacy']], [/パン|サワードウ/u, ['bread', 'sourdough', 'dough']], [/天気|気象/u, ['weather']],
  [/星|惑星|ホロスコープ|西洋占星/u, ['planet', 'planets', 'astrology', 'sign']], [/四柱推命|命式/u, ['bazi']], [/夢/u, ['dream', 'dreams']],
  [/住所/u, ['address']], [/郵便|荷物|小包/u, ['usps', 'post', 'package', 'pickup']], [/法律|法令|条文/u, ['law', 'legislation', 'statute']],
  [/規制|官報/u, ['regulatory', 'regulation', 'federal']], [/入札|公共調達/u, ['tender', 'tenders', 'procurement']], [/ホテル|宿/u, ['hotel', 'hotels', 'stay', 'stays']],
  [/物件|不動産|売り家/u, ['property', 'home', 'homes', 'real', 'estate']], [/ミサ|カトリック/u, ['mass', 'catholic']], [/フォント|書体/u, ['font', 'fonts']],
  [/シャツ|サイズ/u, ['shirt', 'size']], [/服|コーデ/u, ['outfit']], [/割引|クーポン/u, ['discount', 'discounts']], [/牛乳|食料品|スーパー/u, ['milk', 'grocery']],
  [/詐欺|怪しい|迷惑/u, ['scam', 'estafa', 'phishing']], [/メール|なりすまし/u, ['email', 'dmarc', 'spf']], [/編みぐるみ|かぎ針|編み図/u, ['crochet', 'amigurumi']],
  [/コレステロール/u, ['cholesterol', 'ldl']], [/血液検査/u, ['blood', 'marker', 'biomarker']], [/旅行|旅/u, ['travel', 'trip']], [/ニュース/u, ['news']],
  [/暗号資産|仮想通貨/u, ['crypto', 'token', 'coin']], [/履歴書|職務経歴/u, ['resume']], [/バーコード|JAN/u, ['gtin', 'barcode']],
  [/植え|種まき|家庭菜園/u, ['plant', 'planting', 'sow']], [/とうもろこし/u, ['maize']], [/福祉|障害/u, ['welfare', 'disability']],
  [/ブラウザ|対応しているか/u, ['browser', 'support']], [/証明写真|パスポート/u, ['passport', 'photo']], [/ミーム/u, ['meme', 'memes']],
  [/グラフ|図表/u, ['chart', 'charts']], [/商標/u, ['trademark']], [/空気|大気/u, ['air', 'quality']], [/水道|飲み水/u, ['water', 'drinking']],
  [/瞑想|緊張|呼吸/u, ['meditation', 'breathwork', 'practice']], [/写真/u, ['photo']], [/動画/u, ['video']], [/解約|返品/u, ['cancel', 'policy']],
];

/** 英語の語の簡単な語幹（複数形の s・ies だけ。ss で終わる語はそのまま）。両側に同じ物を当てるので、合わせるためだけに使う。 */
const stem = (word: string) => (word.endsWith('ies') ? `${word.slice(0, -3)}y` : word.length > 4 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word);

const CJK_RUN = /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー]+/gu;
const HIRAGANA_ONLY = /^[\p{Script=Hiragana}ー]+$/u;

/** 文を、探す語の集まりにする（英語は語、日本語は 2 文字ずつ）。 */
export function evePainTerms(text: string): Set<string> {
  const lower = String(text ?? '').normalize('NFKC').toLowerCase();
  const terms = new Set<string>();
  for (const word of lower.match(/[a-z][a-z0-9]{2,}/gu) ?? []) {
    if (STOP.has(word)) continue;
    terms.add(stem(word));
  }
  for (const run of lower.match(CJK_RUN) ?? []) {
    const chars = Array.from(run);
    if (chars.length === 1 && !HIRAGANA_ONLY.test(run)) terms.add(run);
    for (let i = 0; i + 1 < chars.length; i++) {
      const pair = chars[i] + chars[i + 1];
      if (!HIRAGANA_ONLY.test(pair)) terms.add(pair);
    }
  }
  return terms;
}

/** 本人の文の語に、表で結んだ英語の語を足す。 */
function speechTerms(text: string): Set<string> {
  const terms = evePainTerms(text);
  for (const [pattern, words] of BRIDGE) if (pattern.test(text)) for (const word of words) terms.add(stem(word));
  return terms;
}

/** 困りごとが書かれ、読み取りだけと宣言された部品のカードだけ（並べてよい物）。 */
export function evePainCards(cards: readonly NoahPartCard[]): NoahPartCard[] {
  return cards.filter((card) => card.readOnly && typeof card.pain === 'string' && card.pain.trim().length > 0 && noahPartCapability(card) !== null);
}

/** カードの鍵（相手と道具の組）。 */
export const evePainCardKey = (card: Pick<NoahPartCard, 'server' | 'tool'>) => `${card.server}#${card.tool}`;

export type EvePainMatch = { card: NoahPartCard; score: number; terms: string[] };

/**
 * 合う部品のカードを、点の高い順に返す。点は、本人の文とカードの文（困りごと・説明・名前）に共通する語の、珍しさ（IDF）の合計。
 * 同じ点なら、語の少ないカード（言う事が絞られたカード）、次に鍵の順。点が 0 の物は返さない。
 */
export function eveMatchPainCards(speech: Pick<EvePainSpeech, 'text'>, cards: readonly NoahPartCard[], limit = EVE_PAIN_MATCHES): EvePainMatch[] {
  const pool = evePainCards(cards);
  const docs = pool.map((card) => ({ card, terms: evePainTerms(`${card.pain} ${card.description} ${card.name} ${card.tool}`) }));
  const df = new Map<string, number>();
  for (const doc of docs) for (const term of doc.terms) df.set(term, (df.get(term) ?? 0) + 1);
  const query = speechTerms(speech.text);
  const idf = (term: string) => Math.log((docs.length + 1) / ((df.get(term) ?? 0) + 1)) + 1;
  return docs
    .map(({ card, terms }) => {
      const hit = [...query].filter((term) => terms.has(term)).sort();
      return { card, score: Math.round(hit.reduce((sum, term) => sum + idf(term), 0) * 1000) / 1000, terms: hit, size: terms.size };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.size - b.size || evePainCardKey(a.card).localeCompare(evePainCardKey(b.card)))
    .slice(0, Math.max(0, limit))
    .map(({ card, score, terms }) => ({ card, score, terms }));
}

// ---------------------------------------------------------------------------
// 道を出す
// ---------------------------------------------------------------------------

export type EvePainPlan = {
  speech: EvePainSpeech;
  matches: EvePainMatch[];
  /** 道が 1 つに決まらない時だけ。選ぶと道が変わる。 */
  question: { text: string; options: { label: string; key: string }[] } | null;
  /** 決まった道の部品。決まらない時・合う物が無い時は null。 */
  chosen: NoahPartCard | null;
  /** 聞かずに置いた既定を、本人に言う文。 */
  defaulted: string[];
  /** 「自分でやると 1 回◯分 → この道だと◯分」。分数が分からない時は、言えば出す事を伝える文。 */
  verdictLine: string | null;
  /** 決まった道が得か（分数が分からない時は null）。 */
  mvp: boolean | null;
  /** 決まった部品に入れる物（相手が必須と宣言した入力欄の名前）。 */
  inputs: string[];
};

const round = (value: number) => Math.round(value * 10) / 10;

/** 本人の 1 分の値段が決まっていない間の目標（実費の上限 0、1 分の値段 0。分で比べる）。 */
function painGoal(capability: RecipeCapability, repeats: number): RecipeGoal {
  return validateRecipeGoal({ have: [...capability.consumes], want: capability.produces, budgetMinor: 0, ownerMinuteValueMinor: 0, expectedRepeats: Math.max(1, Math.round(repeats)), keepForSelf: [] });
}

/**
 * 話した文から、道を出す。answerKey は、前に出した選択肢から本人が選んだカードの鍵。
 * 聞くのは、答えで選ぶ道が変わる時だけ（eveNextQuestion）。回数・1 分の値段のように、道を変えない欄は聞かずに既定を置き、置いた事を言う。
 */
export function evePainPlan(raw: string, cards: readonly NoahPartCard[], answerKey: string | null = null): EvePainPlan {
  const speech = eveParsePainSpeech(raw);
  const matches = speech.text ? eveMatchPainCards(speech, cards) : [];
  const empty: EvePainPlan = { speech, matches, question: null, chosen: null, defaulted: [], verdictLine: null, mvp: null, inputs: [] };
  if (!matches.length) return empty;

  const capabilities = matches.map((match) => noahPartCapability(match.card)!);
  const repeats = speech.repeatsPerMonth ?? 1;
  const defaulted: string[] = [];
  if (speech.repeatsPerMonth === null) defaulted.push('回数は聞かずに「今回だけ」として置きました（回数で選ぶ道は変わりません）。');

  let chosen: NoahPartCard | null = matches.find((match) => evePainCardKey(match.card) === answerKey)?.card ?? null;
  let question: EvePainPlan['question'] = null;
  if (!chosen) {
    const close = matches.filter((match) => match.score >= matches[0].score * EVE_PAIN_AMBIGUOUS);
    if (close.length >= 2) {
      // どの部品の成果が欲しいか（want）を、空いた欄として渡す。答えで 1 位の道が変わる時だけ、eveNextQuestion が聞くと決める。
      const open: EveOpenField[] = [{
        field: 'want',
        options: close.map((match) => ({ label: match.card.name.slice(0, 80), patch: { want: noahPartCapability(match.card)!.produces } })),
      }];
      const known = validateRecipeGoal({
        have: [...new Set(capabilities.flatMap((capability) => capability.consumes))].slice(0, 12), want: capabilities[0].produces,
        budgetMinor: 0, ownerMinuteValueMinor: 0, expectedRepeats: Math.max(1, Math.round(repeats)), keepForSelf: [],
      });
      const choice = eveNextQuestion(known, open, capabilities);
      if (choice.ask) question = {
        text: 'どちらの困りごとに近いですか？',
        options: close.map((match) => ({ label: (match.card.pain ?? match.card.name).slice(0, 120), key: evePainCardKey(match.card) })),
      };
      else chosen = close[0].card;
    } else chosen = matches[0].card;
  }
  if (!chosen) return { ...empty, question, defaulted };

  const capability = noahPartCapability(chosen)!;
  const candidate = planRecipes(painGoal(capability, repeats), [capability]).candidates[0] ?? null;
  const inputs = [...chosen.consumes];
  if (!candidate) return { ...empty, question: null, chosen, defaulted, inputs };
  const setup = capability.installed ? 0 : capability.setupOwnerMinutes;
  if (speech.selfMinutes === null) {
    return { ...empty, chosen, defaulted, inputs,
      verdictLine: `この道だと、本人の手間は 1 回 ${round(candidate.unwantedOwnerMinutes)} 分です（最初だけ、つなぐのに ${round(setup)} 分）。自分でやると何分かかるかを言うと、得かどうかを出します。` };
  }
  const verdict = eveMvpVerdict({ goal: painGoal(capability, repeats), selfMinutes: speech.selfMinutes, candidate, evidenceSeen: /^\d{4}-\d{2}-\d{2}$/u.test(chosen.ranAt) });
  const line = `自分でやると 1 回 ${round(speech.selfMinutes)} 分 → この道だと ${round(candidate.unwantedOwnerMinutes)} 分（最初だけ、つなぐのに ${round(setup)} 分）。${verdict.reason}`;
  return { ...empty, chosen, defaulted, inputs, verdictLine: line, mvp: verdict.mvp };
}
