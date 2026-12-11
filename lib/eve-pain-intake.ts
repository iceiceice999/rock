/**
 * 話から道を出す口（task 153。docs/services/agent-engineering-rules.md の 4・6・10・14 章）。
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
import { noahCardLanguages, noahRegions } from './noah-need-concepts.ts';
import { noahPartCapability, type NoahPartCard } from './noah-part-cards.ts';
import { planRecipes, validateRecipeGoal, type RecipeCapability, type RecipeGoal } from './sky-recipe-planner.ts';

/** 話した文の上限（1 分ほど話した量）。越えた分は読まない。 */
export const EVE_PAIN_MAX_CHARS = 1_000;
/**
 * 検索が 0 件の画面（components/noah-search-empty.tsx）から、困りごとの入力欄へ文を渡す、ブラウザの中の鍵（sessionStorage）。
 * URL には載せない。困りごとの画面が開いた時に 1 回読み、読んだら消す。
 */
export const NOAH_PAIN_DRAFT_KEY = 'noah-pain-draft-v1';
/** 渡す文の上限。 */
export const NOAH_PAIN_DRAFT_MAX_CHARS = 400;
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
  'returns', 'return', 'list', 'lists', 'tool', 'tools', 'call', 'used', 'using', 'only', 'them', 'they', 'their', 'there', 'about', 'which', 'would', 'will',
  // 回数と分数の語。話から別に読む（eveParsePainSpeech）ので、道を選ぶ語にしない。
  'minute', 'minutes', 'min', 'mins', 'hour', 'hours', 'hrs', 'time', 'times', 'day', 'days', 'week', 'weeks', 'month', 'months', 'year', 'years',
  'daily', 'weekly', 'monthly', 'every', 'once', 'twice', 'take', 'takes', 'spend', 'spent']);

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
  [/読み上げ|音声で読/u, ['screen', 'reader', 'tagged']], [/ホームページ|ウェブサイト/u, ['website', 'page']], [/ウェブ/u, ['web']],
];

/** 英語の語の簡単な語幹（複数形の s・ies だけ。ss で終わる語はそのまま）。両側に同じ物を当てるので、合わせるためだけに使う。 */
const stem = (word: string) => (word.endsWith('ies') ? `${word.slice(0, -3)}y` : word.length > 4 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word);

const HAN_RUN = /\p{Script=Han}+/gu;
const KATAKANA_RUN = /[\p{Script=Katakana}ー]{2,}/gu;
const HIRAGANA = /\p{Script=Hiragana}/u;
/** 漢字 1 字の後にこの字が来れば、その字を語として数える（「星の」「水と」）。「分か」「確か」の「か」のような送り仮名は入れない。 */
const PARTICLE_AFTER_ONE = /[のをがはとやにでもへ]/u;
/** 漢字の続きの後にこの字が来れば、最後の漢字は動詞・形容詞の頭（「毎朝見てる」の「見」、「手続き」の「続」）。受け止めた割合には数えない。 */
const OKURIGANA_START = /[るくいってたられめけきちりみびぎんわうえおげごろじぐむぶつぬず]/u;
/**
 * 回数・分数・数の言い方（「月に3回」「15分」「1時間半」「3社」）。道を選ぶ語にしない（回数と分数は eveParsePainSpeech が別に読む）。
 * 同じ長さの空白に置き換えて、字の位置を変えない。
 */
const QUANTITY = /(?:週|月|年|日)\s*に?\s*\d+(?:\.\d+)?\s*(?:回|度)|\d+(?:[.,]\d+)?\s*(?:時間半?|分|秒|回|日|週間?|か月|ヶ月|カ月|ヵ月|年|円|件|個|人|枚|冊|台|社|歳|度|割|倍|行|文字|字|通|%)/gu;
/**
 * どの困りごとにも出る、場面を決めない語（探す・調べる・情報・毎日・面倒 など）。これだけで道を選ばず、受け止めた割合にも数えない。
 * 回数と分数の語は、話から別に読む（eveParsePainSpeech）ので、ここでは数えない。気持ちの語（面倒・不安）は、困っている事は言うが、場面は決めない。
 */
const GENERIC = new Set(['検索', '情報', '一覧', '全部', '確認', '問題', '方法', '場合', '今日', '自分', '毎日', '毎朝', '毎晩', '毎回', '毎週', '毎月',
  '時間', '今回', '一度', '本当', '簡単', '世界', '様子', '整理', '全体', '最新', '手間', '人の', '知識', '利用', '使用', '仕事', '作業',
  '面倒', '大変', '不安', '心配', '不便', '苦手', '必要', '大切', '大事', '便利', '無理', '困難', '普通', '結局', '最近', '一番', '色々', '様々', '全然',
  '正確', '確実', '手動', '自動', '作成', '対応', '実行', '結果', '内容', '毎年', '毎度', '半日', '一日', '丸一', '今週', '今月', '今年', '来週', '来月', '先週', '先月', '去年',
  '前', '物', '今', '事', '方', '時', '日', '人', '中', '後', '先', '次', '他', '全', '本', '何', '誰', '所', '為', '気', '楽', '嫌', '好']);

/** 探す語 1 つと、文の中の位置（[from, to)。文字ではなく、JavaScript の文字列の位置）。 */
type PainPart = { term: string; from: number; to: number };
/**
 * 本人の言葉の 1 つ（英語の語・カタカナの続き・漢字の続き・漢字 1 字）。parts は探す語、chars は受け止めた割合に数える字の位置。
 * 漢字の続きは、そのまま（6 字まで）と 2 字ずつを探す語にし、場面を決めない部分（「毎回計算」の「毎回」）と送り仮名の前の字は、割合に数えない。
 */
type PainUnit = { parts: PainPart[]; chars: number[]; single: boolean };

/**
 * 1 つの語として読む言い方。左のどれかが文にあれば、右の 1 語にする（そこは、字ごとには分けない）。
 *  - 送り仮名の入った名詞（「読み上げ」「手続き」「支払い」）。字ごとに分けると「読」「上」が送り仮名の前の字になって消えるので、漢字だけの形にする。
 *    漢字だけの書き方（「売上」「割引」）は、漢字の続きの 2 字ずつに同じ語が出るので、ここには書かない。
 *  - 国の呼び方（「アメリカ」と「米国」）。カードの困りごとは「米国」「英国」で書いてある。
 */
const WORDS: readonly [RegExp, string][] = [
  [/読み上げ|読上げ/gu, '読上'], [/手続き/gu, '手続'], [/申し込み|申込み|申し込/gu, '申込'], [/問い合わせ|問合せ|問い合せ|問合わせ/gu, '問合'],
  [/見積もり|見積り/gu, '見積'], [/振り込み|振込み/gu, '振込'], [/締め切り|締切り/gu, '締切'], [/引き落とし|引落し/gu, '引落'], [/乗り換え|乗換え/gu, '乗換'],
  [/払い戻し|払戻し/gu, '払戻'], [/取り消し|取消し/gu, '取消'], [/売り上げ|売上げ/gu, '売上'], [/受け取り|受取り/gu, '受取'], [/割り引き|割引き/gu, '割引'],
  [/書き起こし|書起こし/gu, '書起'], [/聞き取り/gu, '聞取'], [/読み取り|読取り/gu, '読取'], [/打ち合わせ|打合せ|打ち合せ/gu, '打合'], [/貸し出し|貸出し/gu, '貸出'],
  [/下書き/gu, '下書'], [/手書き/gu, '手書'], [/落とし物|落し物/gu, '落物'], [/支払い/gu, '支払'], [/引っ越し|引越し/gu, '引越'], [/立て替え|立替え/gu, '立替'],
  [/書き込み|書込み/gu, '書込'], [/届け出/gu, '届出'], [/申し立て/gu, '申立'],
  [/アメリカ合衆国|アメリカ|合衆国/gu, '米国'], [/イギリス/gu, '英国'],
];
/** 「.ai」「.com」のような、ドメインの終わり（英字の後ろでない点から始まる物）。 */
const TOP_LEVEL_DOMAIN = /(?<![a-z0-9])\.[a-z]{2,6}(?![a-z0-9])/gu;

/** 字の位置を変えずに整える（NFKC、英字だけ小文字、数の言い方を空白に）。 */
const preparePainText = (text: string) =>
  String(text ?? '').normalize('NFKC').replace(/[A-Z]/gu, (char) => char.toLowerCase()).replace(QUANTITY, (found) => ' '.repeat(found.length));

/** 文を、本人の言葉の集まりにする。 */
function painUnits(text: string): PainUnit[] {
  let prepared = preparePainText(text);
  const units: PainUnit[] = [];
  const push = (parts: PainPart[], chars: number[], single = false) => {
    const kept = parts.filter((part) => !GENERIC.has(part.term) && chars.some((at) => at >= part.from && at < part.to));
    if (kept.length) units.push({ parts: kept, chars, single });
  };
  // 1 つの語として読む言い方と、ドメインの終わりを先に取り、その所は空白にして、字ごとに分ける所で二度数えない。
  const whole = (pattern: RegExp, term: (found: string) => string) => {
    for (const match of prepared.matchAll(pattern)) {
      const from = match.index ?? 0;
      push([{ term: term(match[0]), from, to: from + match[0].length }], [from]);
    }
    prepared = prepared.replace(pattern, (found) => ' '.repeat(found.length));
  };
  for (const [pattern, term] of WORDS) whole(pattern, () => term);
  whole(TOP_LEVEL_DOMAIN, (found) => found);
  for (const match of prepared.matchAll(/[a-z][a-z0-9]{2,}/gu)) {
    if (STOP.has(match[0])) continue;
    const from = match.index ?? 0;
    push([{ term: stem(match[0]), from, to: from + match[0].length }], [from]);
  }
  for (const match of prepared.matchAll(HAN_RUN)) {
    const from = match.index ?? 0;
    const chars = Array.from(match[0]);
    const at: number[] = [];
    let end = from;
    for (const char of chars) { at.push(end); end += char.length; }
    const next = prepared.slice(end, end + 1);
    if (chars.length === 1) {
      // 漢字 1 字は、後ろが助詞か区切りの時だけ（「星の」「水と」）。送り仮名が続く時（「見たい」「調べ」「知り」「分から」）は動詞の頭なので数えない。
      if (!HIRAGANA.test(next) || PARTICLE_AFTER_ONE.test(next)) push([{ term: chars[0], from, to: end }], [from], true);
      continue;
    }
    const parts: PainPart[] = chars.length <= 6 ? [{ term: match[0], from, to: end }] : [];
    for (let i = 0; i + 1 < chars.length; i++) parts.push({ term: chars[i] + chars[i + 1], from: at[i], to: at[i + 1] + chars[i + 1].length });
    const skipped = new Set<number>();
    for (const part of parts) if (GENERIC.has(part.term)) for (const position of at) if (position >= part.from && position < part.to) skipped.add(position);
    if (HIRAGANA.test(next) && OKURIGANA_START.test(next)) skipped.add(at[at.length - 1]);
    push(parts, at.filter((position) => !skipped.has(position)));
  }
  for (const match of prepared.matchAll(KATAKANA_RUN)) {
    const from = match.index ?? 0;
    push([{ term: match[0], from, to: from + match[0].length }], [from]);
  }
  return units;
}

/**
 * 文を、探す語の集まりにする。英語は語。日本語は、漢字の続き（2〜6 字はそのままと 2 字ずつ、1 字は助詞が続く時だけ）と、カタカナの続き（そのまま）。
 * ひらがなを含む 2 字（「を検」「索し」のような、助詞をまたぐ字の組）は作らない。場面を決めない語（GENERIC）と、回数・分数の言い方は数えない。
 */
export function evePainTerms(text: string): Set<string> {
  return new Set(painUnits(text).flatMap((unit) => unit.parts.map((part) => part.term)));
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

/**
 * 合った語の珍しさの合計（score）と、本人の文の語のうち、どれだけをこのカードが受け止めたか（coverage、0〜1）。
 * firm は、漢字 1 字ではない言葉（「鉄道」「サワードウ」「sms」）を 1 つ以上受け止めたか。漢字 1 字（「鍵」「星」）だけで合った物は、意味が割れるので、自分では選ばない。
 */
export type EvePainMatch = { card: NoahPartCard; score: number; terms: string[]; coverage: number; firm: boolean };
/** 1 位の coverage がこれより小さい時（または firm でない時）は、自分では選ばず、候補と「どれも違う」を出して聞く。 */
export const EVE_PAIN_MIN_COVERAGE = 0.5;
/** 自分で選んでよい物か（本人の言葉の半分以上を受け止め、漢字 1 字だけで合ったのでない）。 */
const firmEnough = (match: EvePainMatch) => match.firm && match.coverage >= EVE_PAIN_MIN_COVERAGE;

/**
 * 合う部品のカードを、点の高い順に返す。点は、本人の文とカードの文（困りごと・説明・名前）に共通する語の、珍しさ（IDF）の合計。
 * 同じ点なら、語の少ないカード（言う事が絞られたカード）、次に鍵の順。点が 0 の物は返さない。
 *
 * 受け止めた割合（coverage）は、本人の言葉 1 つずつについて「カードの語で覆えた字の割合」を、その言葉の珍しさで重み付けして平均した物。
 * 表で足した英語の語は、点には入れるが、割合には入れない（「天気」と言って、説明の片隅に weather とあるだけのカードを、受け止めたとは言わない）。
 * どのカードにも無い言葉は、一番珍しい言葉として重く数える（「鉄道の切符」と言われて、鉄道の部品が無ければ、割合は下がる）。
 */
export function eveMatchPainCards(speech: Pick<EvePainSpeech, 'text'>, cards: readonly NoahPartCard[], limit = EVE_PAIN_MATCHES): EvePainMatch[] {
  const pool = evePainCards(cards);
  const docs = pool.map((card) => ({ card, terms: evePainTerms(`${card.pain} ${card.description} ${card.name} ${card.tool}`) }));
  const df = new Map<string, number>();
  for (const doc of docs) for (const term of doc.terms) df.set(term, (df.get(term) ?? 0) + 1);
  const units = painUnits(speech.text);
  const bridged = speechTerms(speech.text);
  const idf = (term: string) => Math.log((docs.length + 1) / ((df.get(term) ?? 0) + 1)) + 1;
  const weights = units.map((unit) => Math.max(...unit.parts.map((part) => idf(part.term))));
  const whole = weights.reduce((sum, weight) => sum + weight, 0);
  const shares = (terms: ReadonlySet<string>) => units.map((unit) => {
    const hits = unit.parts.filter((part) => terms.has(part.term));
    return unit.chars.filter((at) => hits.some((part) => at >= part.from && at < part.to)).length / unit.chars.length;
  });
  return docs
    .map(({ card, terms }) => {
      const hit = [...bridged].filter((term) => terms.has(term)).sort();
      const share = shares(terms);
      const covered = share.reduce((sum, value, index) => sum + weights[index] * value, 0);
      const coverage = whole > 0 ? Math.min(1, Math.round((covered / whole) * 1000) / 1000) : 0;
      const firm = units.some((unit, index) => !unit.single && share[index] > 0);
      return { card, score: Math.round(hit.reduce((sum, term) => sum + idf(term), 0) * 1000) / 1000, terms: hit, coverage, firm, size: terms.size };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.size - b.size || evePainCardKey(a.card).localeCompare(evePainCardKey(b.card)))
    // 同じ困りごとの文のカード（同じ相手の別の入口に、同じ道具がある時）は、本人には見分けられないので、先の 1 枚だけを残す。
    .filter((row, index, rows) => rows.findIndex((other) => other.card.pain === row.card.pain) === index)
    .slice(0, Math.max(0, limit))
    .map(({ card, score, terms, coverage, firm }) => ({ card, score, terms, coverage, firm }));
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
  /** 本人が「どれも違う」を選んだ。合う部品が無いので、Eve に作ってもらう候補になる。 */
  declined: boolean;
};

/**
 * 本人の国と言葉（仕様書 250 の 3.3）。渡した時だけ、合わない国・言葉の人に向けた道具を、候補から外す。渡さない時は、今までと同じ。
 *  - region: カードの国（困りごとと名前から読む。lib/noah-need-route.ts と同じ決まり）が 1 つ以上あり、その中に region も、
 *    困りごとの文に出てくる国も無い時に外す。国が読めないカードは残す。
 *  - language: カードの言葉（noahCardLanguages）が 1 つ以上あり、その中に language も英語も無い時に外す。
 * 外した物は戻さない。全部外れた時は、合う物が無い（Eve への相談）になる。
 */
export type EvePainScope = { region?: string; language?: string };

/** 本人の国と言葉に合わないカードを外す。 */
export function evePainScopedCards(raw: string, cards: readonly NoahPartCard[], scope: EvePainScope = {}): NoahPartCard[] {
  if (!scope.region && !scope.language) return [...cards];
  const allowed = new Set([...(scope.region ? [scope.region] : []), ...noahRegions(raw)]);
  return cards.filter((card) => {
    if (scope.region) {
      const regions = [...new Set([...noahRegions(card.pain ?? ''), ...noahRegions(card.name)])];
      if (regions.length && !regions.some((region) => allowed.has(region))) return false;
    }
    if (scope.language) {
      const languages = noahCardLanguages(`${card.pain ?? ''} ${card.name} ${card.description} ${card.tool} ${card.consumes.join(' ')}`);
      if (languages.length && !languages.includes(scope.language) && !languages.includes('en')) return false;
    }
    return true;
  });
}

/** 「どれも違う」の選択肢の鍵。 */
export const EVE_PAIN_NONE = 'none';

const round = (value: number) => Math.round(value * 10) / 10;

/** 本人の 1 分の値段が決まっていない間の目標（実費の上限 0、1 分の値段 0。分で比べる）。 */
function painGoal(capability: RecipeCapability, repeats: number): RecipeGoal {
  return validateRecipeGoal({ have: [...capability.consumes], want: capability.produces, budgetMinor: 0, ownerMinuteValueMinor: 0, expectedRepeats: Math.max(1, Math.round(repeats)), keepForSelf: [] });
}

/**
 * 話した文から、道を出す。answerKey は、前に出した選択肢から本人が選んだカードの鍵。
 * 聞くのは、答えで選ぶ道が変わる時だけ（eveNextQuestion）。回数・1 分の値段のように、道を変えない欄は聞かずに既定を置き、置いた事を言う。
 * scope は本人の国と言葉（EvePainScope）。3 つ目の引数に直接渡してもよい（`evePainPlan(文, cards, { region: 'jp', language: 'ja' })`）。
 */
export function evePainPlan(raw: string, cards: readonly NoahPartCard[], answer: string | null | EvePainScope = null, scope: EvePainScope = {}): EvePainPlan {
  const answerKey = typeof answer === 'string' ? answer : null;
  const reach = answer !== null && typeof answer === 'object' ? answer : scope;
  const speech = eveParsePainSpeech(raw);
  const matches = speech.text ? eveMatchPainCards(speech, evePainScopedCards(speech.text, cards, reach)) : [];
  const empty: EvePainPlan = { speech, matches, question: null, chosen: null, defaulted: [], verdictLine: null, mvp: null, inputs: [], declined: false };
  if (!matches.length) return empty;
  if (answerKey === EVE_PAIN_NONE) return { ...empty, declined: true };

  const capabilities = matches.map((match) => noahPartCapability(match.card)!);
  const repeats = speech.repeatsPerMonth ?? 1;
  const defaulted: string[] = [];
  if (speech.repeatsPerMonth === null) defaulted.push('回数は聞かずに「今回だけ」として置きました（回数で選ぶ道は変わりません）。');

  let chosen: NoahPartCard | null = matches.find((match) => evePainCardKey(match.card) === answerKey)?.card ?? null;
  let question: EvePainPlan['question'] = null;
  // 聞く時は、いつも最後に「どれも違う」を置く（候補のどれでもない時に、無理に選ばせない）。
  const options = (list: readonly EvePainMatch[]) => [
    ...list.map((match) => ({ label: (match.card.pain ?? match.card.name).slice(0, 120), key: evePainCardKey(match.card) })),
    { label: 'どれも違う', key: EVE_PAIN_NONE },
  ];
  if (!chosen && !firmEnough(matches[0])) {
    // 本人の言葉の半分も受け止められない時（漢字 1 字だけで合った時も）は、自分では選ばない。近いかもしれない物と「どれも違う」を出す（答えで道が変わる）。
    return { ...empty, defaulted, question: { text: '近い物はありますか？ どれも違う時は、Eve に作ってもらう候補にします。', options: options(matches) } };
  }
  if (!chosen) {
    // 競う相手は、点が近く、しかも本人の言葉の半分以上を受け止めた物だけ（「ポーランドの会社」に、スイスの登記の部品は並べない）。
    const close = matches.filter((match) => match.score >= matches[0].score * EVE_PAIN_AMBIGUOUS && firmEnough(match));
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
      if (choice.ask) question = { text: close.length === 2 ? 'どちらの困りごとに近いですか？' : 'どの困りごとに近いですか？', options: options(close) };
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
