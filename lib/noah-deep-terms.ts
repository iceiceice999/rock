/**
 * 奥の入口の「探す言葉」（task 260。式・数の正本は docs/noah/spec-260-deep-bridge.md の 2 章）。
 *
 * 本人が貼った文から、検索に出ない正規の場所（国会会議録・法令・論文など）へ送る言葉を取り出す。
 * 日本語の言葉と英語の言葉を分けて持つ。日本語の場所には日本語を、英語の場所には英語を送るため。
 *
 * 流れ:
 *  1. 整える（noahDeepClean）: NFKC・制御文字・空白・2,000 字。
 *  2. URL を抜く: 3 つまで urls に入れ、文からは消す（URL の中の語を言葉にしない）。
 *  3. 宛名（@name）を消し、# は記号だけを消す。
 *  4. かぎかっこと引用符の中を、先に候補にする。
 *  5. 日本語の語: 文の全体を語に分け、漢字の語が続く所（漢字の並び）と、かな混じりの語（「賃上げ」）を取る。
 *     並びは 2〜10 字ならそのまま、5〜10 字は並びの中の語を部分の候補にも、11 字以上は並びの中の語を候補にする。
 *     分ける関数が使えない時は、漢字の続きを並びにし、送りがなの前の 1 字を外す。
 *  6〜7. 続けて書いたカタカナと漢字の並びを 10 字までつなぎ、独立したカタカナと英語も候補にする。
 *  9. 数えない言葉（日本・問題・the など）と、ひらがなだけの語は候補にしない。
 *  10. 並べる: かぎかっこの中 → 普通の候補（出た回数の多い順 → 先に出た順）→ 部分の候補。12 個まで。
 *  11. 選ぶ（noahDeepPick）: 本人が足した言葉を先に、外した言葉は入れない。日本語 3 つ・英語 4 つまで。
 *
 * 決まり:
 *  - 通信も保存も時計もしない。同じ文からは、同じ言葉が出る（乱数も学習も使わない）。
 *  - 語に分ける関数（Intl.Segmenter）は端末ごとに違いうるので、呼ぶ側が渡せる。試験では渡して違いを消す。
 */

/** 入力の字数（コードポイントで数える）。 */
export const NOAH_DEEP_TEXT_MAX = 2000;
/** 選ぶ日本語の言葉の数。 */
export const NOAH_DEEP_JA_TERMS = 3;
/** 選ぶ英語の言葉の数。 */
export const NOAH_DEEP_LATIN_TERMS = 4;
/** 画面に出す候補の数。 */
export const NOAH_DEEP_CHIPS = 12;
/** 1 つの言葉の長さ（字）。 */
export const NOAH_DEEP_TERM_MAX = 40;

/** 文から取り出した言葉の候補。 */
export type NoahDeepCandidate = {
  text: string;
  /** ja ＝漢字かなを含む言葉。latin ＝英語の言葉。 */
  script: 'ja' | 'latin';
  /** かぎかっこ・引用符の中にあったか。 */
  quoted: boolean;
  /** 5〜10 字の漢字の並びの中の語か（部分の候補）。自動では選ばない。本人が押した時だけ足す。 */
  part: boolean;
  /** 文の中に出た回数。 */
  count: number;
  /** 最初に出た位置（URL と宛名を抜いた後の文での位置）。並びを決めるためだけに使う。 */
  at: number;
};

/** 場所へ送る言葉。日本語と英語を分けて持つ。 */
export type NoahDeepTerms = { ja: string[]; latin: string[] };

/** noahDeepRead の答え。 */
export type NoahDeepReading = {
  /** 整えた文（1 の答え）。 */
  text: string;
  /** 文の中にあった URL（3 つまで。# より後ろは落とした物）。 */
  urls: string[];
  candidates: NoahDeepCandidate[];
  /** 本人が外す・足す前の、選んだ言葉。 */
  terms: NoahDeepTerms;
};

/** 語に分ける関数。文の全体を受け取り、つなげると元の文に戻る語の配列を返す。分けられなければ null を返してよい。 */
export type NoahDeepSegment = (text: string) => readonly string[] | null;

/** 数えない日本語の言葉（NOAH_DEEP_STOP_JA）。どの話にも出てきて、場所で探す役に立たない言葉。 */
export const NOAH_DEEP_STOP_JA: readonly string[] = Object.freeze([
  '日本', '今日', '明日', '昨日', '今年', '去年', '来年', '最近', '年々', '本当', '自分', '人間', '世界', '問題', '場合', '必要', '可能', '以上', '以下',
  '時間', '情報', '結果', '理由', '意味', '方法', '関係', '状況', '全部', '一部', '一番', '普通', '簡単', '大事', '大変', '最高', '最悪', '絶対', '意見',
  '記事', '投稿', '動画', '画像', '写真', '拡散', '話題', '速報', '衝撃', '悲報', '朗報', '草', '笑',
  '政府', '国民', '発表', '判明', '指摘', '懸念', '議論', '検討', '方針', '対応', '影響', '現在', '今後', '今回', '事実', '真実', '実際', '当然',
  '結局', '無理', '未満', '以内', '以降', '以前', '程度', '前後', 'ニュース', 'ツイート', 'マジ', 'デマ',
  // 立場の言葉。立場の言葉で探すと、片方の立場の資料だけが集まるので、話題の言葉だけで探す。
  '賛成', '反対', '支持', '擁護', '批判',
]);

/** 数えない英語の言葉（NOAH_DEEP_STOP_LATIN。小文字で比べる）。 */
export const NOAH_DEEP_STOP_LATIN: readonly string[] = Object.freeze([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'you', 'your', 'not', 'but', 'have', 'has', 'had', 'will', 'can', 'its',
  "it's", 'they', 'them', 'their', 'what', 'when', 'where', 'which', 'who', 'how', 'why', 'about', 'into', 'than', 'then', 'there', 'here', 'just',
  'more', 'most', 'some', 'any', 'all', 'our', 'out', 'over', 'also', 'been', 'being', 'http', 'https', 'www', 'com', 'jp', 'org', 'net', 'html',
  'is', 'to', 'of', 'in', 'on', 'at', 'by', 'as', 'an', 'or', 'if', 'it', 'be', 'do', 'no', 'so', 'we', 'he', 'she', 'his', 'her', 'him', 'my', 'me',
  'us', 'am', 'would', 'could', 'should', 'does', 'did', 'these', 'those', 'such', 'very', 'only', 'other', 'may', 'might', 'must', 'shall', 'each',
  'both', 'between', 'after', 'before', 'under', 'because', 'while', 'during', 'without', 'within', 'against', 'through', 'up', 'down', 'off', 'too',
  'own', 'same', 'few', 'nor', 'yet', 'via', 'per', 'according',
]);

/** 1 字で語になりにくく、前の語に付く字（「少子」＋「化」→「少子化」）。 */
const SUFFIX_CHARS = new Set('率化性法者税費額数量制権庁省局党案論学力病症薬業界国県市区町村料金式型用感観会層人員所品書機器値');

const STOP_JA = new Set(NOAH_DEEP_STOP_JA);
const STOP_LATIN = new Set(NOAH_DEEP_STOP_LATIN);

/** 字（コードポイント）の数。 */
const size = (value: string) => Array.from(value).length;
/** 字（コードポイント）で max までに切る。 */
const cut = (value: string, max: number) => (value.length <= max ? value : Array.from(value).slice(0, max).join(''));
/** 漢字・ひらがな・カタカナを含むか。 */
const hasJa = (value: string) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々]/u.test(value);
/** ひらがな（と長音）だけの語か。 */
const hiraganaOnly = (value: string) => /^[\p{Script=Hiragana}ー]+$/u.test(value);
/** 比べるための鍵。大文字と小文字の違いは同じ語として扱う。 */
const keyOf = (value: string) => value.toLowerCase();

/**
 * 1. 文を整える。文字列でなければ空。NFKC（半角カタカナは全角に、全角英数は半角になる）。
 * 制御文字（改行も）は空白にし、続く空白を 1 つにし、前後の空白を取り、2,000 字までに切る。
 */
export function noahDeepClean(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const text = raw.normalize('NFKC').replace(/\p{Cc}/gu, ' ').replace(/\s+/gu, ' ').trim();
  return cut(text, NOAH_DEEP_TEXT_MAX);
}

/**
 * 12. 本人が足す言葉として受けてよいか。NFKC して前後の空白を取った後、1〜40 字。
 * 改行・制御文字・「://」（URL）を含まない（URL を場所へ送らないため）。
 */
export function noahDeepTermOk(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const term = value.normalize('NFKC').trim();
  const length = size(term);
  return length >= 1 && length <= NOAH_DEEP_TERM_MAX && !/\p{Cc}/u.test(term) && !term.includes('://');
}

/**
 * 8. 端末の語に分ける関数。Intl.Segmenter があれば、文の全体を日本語の語に分ける関数を返す。無ければ null。
 * 端末によって分け方が少し違うので、試験では使わず、決まった関数を渡す。
 */
export function noahDeepSegmenter(): NoahDeepSegment | null {
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') return null;
  const segmenter = new Intl.Segmenter('ja', { granularity: 'word' });
  return (text: string) => Array.from(segmenter.segment(text)).map((part) => part.segment);
}

/** URL の末尾に付きやすい句読点（URL の一部ではない）。 */
const URL_TAIL = /[。、,.!?;:…・]+$/u;
/** URL の続き。空白・かぎかっこ・丸かっこ・引用符・「、」「。」の手前まで。 */
const URL_PATTERN = /https?:\/\/[^\s「」『』()（）"'“”‘’、。]+/giu;

/** 2. 文から URL を取り出す。読めない物・名前やパスワードが入った物は捨てる。# より後ろは落とす。同じ URL は 1 回。 */
function takeUrls(text: string): { rest: string; urls: string[] } {
  const urls: string[] = [];
  const rest = text.replace(URL_PATTERN, (found) => {
    const trimmed = found.replace(URL_TAIL, '');
    let parsed: URL | null = null;
    try { parsed = new URL(trimmed); } catch { parsed = null; }
    if (parsed && (parsed.protocol === 'http:' || parsed.protocol === 'https:') && !parsed.username && !parsed.password) {
      parsed.hash = '';
      if (urls.length < 3 && !urls.includes(parsed.href)) urls.push(parsed.href);
    }
    // 句読点も含めて、文からは消す（URL の中の語を言葉にしないため）。
    return ' ';
  });
  return { rest, urls };
}

/**
 * 語に分ける関数を、文の全体で安全に呼ぶ。投げた・配列でない・文字列でない物や空の文字列がある・
 * つなげても元の文に戻らない時は null（「使えない時」のやり方にする）。
 */
function segmentSafely(segment: NoahDeepSegment, text: string): string[] | null {
  let parts: unknown;
  try { parts = segment(text); } catch { return null; }
  if (!Array.isArray(parts) || parts.some((part) => typeof part !== 'string' || part.length === 0)) return null;
  const words = parts as string[];
  return words.join('') === text ? words : null;
}

/** 漢字の並び 1 つ。words は並びの中の語（分ける関数が使えない時は null）。at は文の中の位置。 */
type HanRun = { text: string; at: number; words: { text: string; at: number }[] | null };
/** 日本語の語を取り出した答え。runs ＝漢字の並び。mixed ＝かな混じりの語（そのまま普通の候補）。 */
type JaWords = { runs: HanRun[]; mixed: { text: string; at: number }[] };

const HAN_ONLY = /^[\p{Script=Han}々]+$/u;
const HAN_CHAR = /[\p{Script=Han}々]/gu;
/** かな混じりの語か。漢字で始まり、漢字が 2 字以上、ひらがなを含み、ほかの字を含まない、3〜10 字（「賃上げ」「子育て」「見直し」）。 */
const isMixed = (word: string) =>
  /^[\p{Script=Han}々][\p{Script=Han}々\p{Script=Hiragana}]+$/u.test(word) && /\p{Script=Hiragana}/u.test(word)
  && (word.match(HAN_CHAR)?.length ?? 0) >= 2 && size(word) >= 3 && size(word) <= 10;

/** 送りがなの始まりの字（分ける関数が使えない時、漢字の並びの最後の 1 字が動詞の頭かを見るため）。 */
const OKURIGANA = new Set('るくいってたられめけきちりみびぎんわうえおげごろじぐむぶつぬず');
/** 「が」の後ろにこれが来る時も、送りがなの始まり（「上がる」「下がり」「広がって」）。 */
const AFTER_GA = new Set('るりっられろ');

/** 数字だけの語か（0〜9 で始まり、数字と . , だけ）。 */
const NUMBER_WORD = /^[0-9][0-9.,]*$/u;
/** 数字のすぐ後ろに付いて、数を数える字（「10万円」「2024年度」「30代」）。数字の後ろでは、言葉の頭から外す。 */
const COUNTER_CHARS = new Set('万億兆千百十円年月日時分秒人件個本枚回歳才代割倍台点度間前後目位号条項名社校票週世紀期次類種級等型生');
/** 数える字だけでできた語か。 */
const countersOnly = (word: string) => Array.from(word).every((char) => COUNTER_CHARS.has(char));

/** 送りがなの語か（ひらがな 1 字で、送りがなの始まりの字）。 */
const okuriganaWord = (word: string | undefined) => word !== undefined && size(word) === 1 && OKURIGANA.has(word);

/** 「税収上振れ」のような名詞の末尾を残す。「上振れる」「上振れた」の活用は対象外。 */
const nominalUpswing = (before: string, after: string) => before.endsWith('上振') && /^れ(?![るた])/u.test(after);

/**
 * 5. 分ける関数が使える時: 文の全体を語に分け、漢字の語が続く所を並びにし、かな混じりの語を取る。
 *  - 並びの最後の語が漢字 1 字で、後ろに付く字でなく、すぐ後ろの語が送りがなの時は、その 1 字を外す（動詞の頭の字のため）。
 *    送りがな ＝ ひらがな 1 字の送りがなの始まりの語、または「が」の後ろに「るりっられろ」の 1 字の語。
 *    助詞（「の」「って」など）の前では外さない（「保険証の」「最高裁が判断」）。外すのは 1 回だけ。
 *  - 並びのすぐ前の語が数字の時は、並びの頭から、数える字だけの語を外す（「2024」「年度」「予算」→「予算」）。
 *    かな混じりの語も、すぐ前の語が数字で頭の字が数える字なら、候補にしない（「1」「人当たり」）。
 */
function jaWordsSegmented(parts: readonly string[]): JaWords {
  const runs: HanRun[] = [];
  const mixed: { text: string; at: number }[] = [];
  let current: { text: string; at: number }[] = [];
  let before: string | undefined;
  const close = (index: number) => {
    const words = current;
    current = [];
    const next = parts[index];
    const last = words[words.length - 1];
    const noun = next === 'れ' && nominalUpswing(words.slice(-2).map((word) => word.text).join(''), next + (parts[index + 1] ?? ''));
    const verb = okuriganaWord(next) || (next === 'が' && size(parts[index + 1] ?? '') === 1 && AFTER_GA.has(parts[index + 1] ?? ''));
    if (noun && last) last.text += 'れ';
    else if (last && size(last.text) === 1 && !SUFFIX_CHARS.has(last.text) && verb) words.pop();
    if (before !== undefined && NUMBER_WORD.test(before)) while (words.length && countersOnly(words[0].text)) words.shift();
    if (words.length) runs.push({ text: words.map((word) => word.text).join(''), at: words[0].at, words });
  };
  let at = 0;
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    if (HAN_ONLY.test(part)) {
      if (!current.length) before = parts[index - 1];
      current.push({ text: part, at });
    } else {
      if (current.length) close(index);
      const afterNumber = index > 0 && NUMBER_WORD.test(parts[index - 1]) && COUNTER_CHARS.has(Array.from(part)[0]);
      if (isMixed(part) && !afterNumber) mixed.push({ text: part, at });
    }
    at += part.length;
  }
  if (current.length) close(parts.length);
  return { runs, mixed };
}

/**
 * 5. 分ける関数が使えない時: 漢字が 2 字以上続く所を並びにする。
 *  - 並びのすぐ前の字が数字（0〜9）なら、先に、並びの頭から数える字を 1 字ずつ外す（「2024年度予算」→「予算」）。
 *  - その後、並びが 3 字以上で、すぐ後ろが送りがなの始まりなら、最後の 1 字を外す（「人口減少続く」→「人口減少」）。
 *  - 外した後に 2 字に足りない並びは、候補にしない。かな混じりの語と部分の候補は作らない。
 */
function jaWordsPlain(body: string): JaWords {
  const runs: HanRun[] = [];
  for (const match of body.matchAll(/[\p{Script=Han}々]{2,}/gu)) {
    const start = match.index ?? 0;
    let chars = Array.from(match[0]);
    let at = start;
    if (/[0-9]$/u.test(body.slice(0, start))) {
      while (chars.length && COUNTER_CHARS.has(chars[0])) { at += chars[0].length; chars = chars.slice(1); }
    }
    const after = body.slice(start + match[0].length);
    const [next, second] = Array.from(after.slice(0, 2));
    const verb = next !== undefined && (OKURIGANA.has(next) || (next === 'が' && second !== undefined && AFTER_GA.has(second)));
    if (nominalUpswing(chars.join(''), after)) chars.push('れ');
    else if (chars.length >= 3 && verb) chars = chars.slice(0, -1);
    if (chars.length >= 2) runs.push({ text: chars.join(''), at, words: null });
  }
  return { runs, mixed: [] };
}

/**
 * 5. 漢字の並び 1 つを、候補にする。whole は普通の候補、parts は部分の候補。
 *  - 2〜10 字: そのまま 1 つの候補（「個人情報保護委員会」のような名前は、分けると別の物が当たるため）。
 *    5〜10 字で語に分けられた時は、並びの中の語を部分の候補にもする。
 *  - 11 字以上: そのままでは候補にしない。並びの中の語を普通の候補にする（分けられなければ 4 字ずつ）。
 */
function runCandidates(run: HanRun): { whole: { text: string; at: number }[]; parts: { text: string; at: number }[] } {
  const length = size(run.text);
  if (length < 2) return { whole: [], parts: [] };
  const joined = run.words ? joinWordsWithSuffix(run.words) : null;
  if (length <= 10) return { whole: [{ text: run.text, at: run.at }], parts: length >= 5 && joined ? joined : [] };
  if (joined) return { whole: joined, parts: [] };
  // 11 字以上で分けられない時は、前から 4 字ずつ。最後が 1 字なら、前の語に付ける。
  const chars = Array.from(run.text);
  const chunks: { text: string; at: number }[] = [];
  let at = run.at;
  for (let index = 0; index < chars.length; index += 4) {
    const text = chars.slice(index, index + 4).join('');
    chunks.push({ text, at });
    at += text.length;
  }
  if (chunks.length > 1 && size(chunks[chunks.length - 1].text) === 1) chunks[chunks.length - 2].text += (chunks.pop() as { text: string }).text;
  return { whole: chunks, parts: [] };
}

/** 位置つきの語に、後ろに付く字を付ける。 */
function joinWordsWithSuffix(words: readonly { text: string; at: number }[]): { text: string; at: number }[] {
  const joined: { text: string; at: number }[] = [];
  for (const word of words) {
    if (size(word.text) === 1 && SUFFIX_CHARS.has(word.text) && joined.length) joined[joined.length - 1].text += word.text;
    else joined.push({ ...word });
  }
  return joined;
}

/** 候補にしてよい日本語の語か（2〜40 字・ひらがなだけでない・数えない言葉でない）。 */
const jaWordOk = (word: string) => size(word) >= 2 && size(word) <= NOAH_DEEP_TERM_MAX && !hiraganaOnly(word) && !STOP_JA.has(word);
/** 候補にしてよい英語の語か（2〜40 字・数えない言葉でない。ただし全部が大文字の語は通す）。 */
/** 全部が大文字の語（WHO・IT・US）。略語なので、数えない言葉に当たっても候補にする。 */
const ACRONYM = /^[A-Z][A-Z0-9-]+$/u;
const latinWordOk = (word: string) => size(word) >= 2 && size(word) <= NOAH_DEEP_TERM_MAX && (ACRONYM.test(word) || !STOP_LATIN.has(keyOf(word)));

/** 引用符の中の英語の句（英字で始まる語を、空白 1 つずつでつないだ物）。 */
const LATIN_PHRASE = /^[A-Za-z][A-Za-z0-9]*(?:[-+.'][A-Za-z0-9]+)*(?: [A-Za-z0-9]+(?:[-+.'][A-Za-z0-9]+)*)*$/u;
/** 英語の語。英字で始まり、間に - + . ' を含んでよい。前が英数字の所からは始めない。 */
const LATIN_WORD = /(?<![A-Za-z0-9])[A-Za-z][A-Za-z0-9]*(?:[-+.'][A-Za-z0-9]+)*/gu;
/** かぎかっこと引用符。中は日本語 20 字・英語 40 字まで（長さは後で確かめる）。 */
const QUOTED = /「([^「」]{2,40})」|『([^『』]{2,40})』|"([^"]{2,40})"|“([^“”]{2,40})”/gu;

/**
 * 文を読み、言葉の候補と、選んだ言葉を返す。
 * options.segment が undefined の時だけ、端末の語に分ける関数（noahDeepSegmenter）を使う。null を渡すと、分けない。
 */
export function noahDeepRead(raw: unknown, options: { segment?: NoahDeepSegment | null } = {}): NoahDeepReading {
  const text = noahDeepClean(raw);
  const segment = options.segment === undefined ? noahDeepSegmenter() : options.segment;
  const { rest, urls } = takeUrls(text);
  // 3. 宛名は消す（人の名前を場所へ送らない）。# は記号だけを消し、言葉は残す。
  const body = rest.replace(/@[A-Za-z0-9_]+/gu, ' ').replace(/[#＃]/gu, '');

  const found = new Map<string, { text: string; script: 'ja' | 'latin'; quoted: boolean; part: boolean; quotedAt: number; at: number; positions: Set<number> }>();
  // part ＝部分の候補として出たか。同じ言葉が別の所に普通の候補としてあれば、普通の候補だけを残す（part を false にする）。
  const add = (word: string, script: 'ja' | 'latin', at: number, quoted: boolean, part = false) => {
    const key = keyOf(word);
    const before = found.get(key);
    if (before) {
      before.positions.add(at);
      before.at = Math.min(before.at, at);
      if (!part) before.part = false;
      if (quoted && !before.quoted) { before.quoted = true; before.quotedAt = at; }
      return;
    }
    found.set(key, { text: word, script, quoted, part, quotedAt: quoted ? at : Infinity, at, positions: new Set([at]) });
  };

  // 4. かぎかっこ・引用符の中。日本語は空白を含まない 2〜20 字、英語は 2〜40 字の句。
  for (const match of body.matchAll(QUOTED)) {
    const inner = (match[1] ?? match[2] ?? match[3] ?? match[4] ?? '').trim();
    const at = (match.index ?? 0) + 1;
    if (hasJa(inner)) {
      if (size(inner) <= 20 && !/\s/u.test(inner) && jaWordOk(inner)) add(inner, 'ja', at, true);
    } else if (LATIN_PHRASE.test(inner) && latinWordOk(inner)) add(inner, 'latin', at, true);
  }
  // 5. 日本語の語（漢字の並びと、かな混じりの語）。分ける関数には、文の全体を渡す。
  const segments = segment && body ? segmentSafely(segment, body) : null;
  const ja = segments ? jaWordsSegmented(segments) : jaWordsPlain(body);
  for (const word of ja.mixed) if (jaWordOk(word.text)) add(word.text, 'ja', word.at, false);
  // 続けて書いたカタカナと漢字が 10 字以内なら、一つの候補にする。
  const runsByStart = new Map(ja.runs.map((run) => [run.at, run]));
  const joinedRuns = new Set<number>();
  for (const match of body.matchAll(/[\p{Script=Katakana}ー]+/gu)) {
    const at = match.index ?? 0;
    const prefix = match[0];
    if (size(prefix) < 2 || !/\p{Script=Katakana}/u.test(prefix)) continue;
    const run = runsByStart.get(at + prefix.length);
    const compound = run ? prefix + run.text : '';
    if (run && size(compound) <= 10 && jaWordOk(compound)) {
      add(compound, 'ja', at, false);
      joinedRuns.add(run.at);
    } else if (jaWordOk(prefix)) {
      add(prefix, 'ja', at, false);
    }
  }
  for (const run of ja.runs) {
    if (joinedRuns.has(run.at)) continue;
    const { whole, parts: pieces } = runCandidates(run);
    for (const word of whole) if (jaWordOk(word.text)) add(word.text, 'ja', word.at, false);
    for (const word of pieces) if (jaWordOk(word.text)) add(word.text, 'ja', word.at, false, true);
  }
  // 7. 英語の語。
  for (const match of body.matchAll(LATIN_WORD)) {
    if (latinWordOk(match[0])) add(match[0], 'latin', match.index ?? 0, false);
  }

  // 10. かぎかっこの中を先に（出た順）。その後は、普通の候補を出た回数の多い順（同じなら先に出た順）。最後に部分の候補（出た順）。
  const rows = Array.from(found.values());
  for (const row of rows) if (row.quoted) row.part = false;
  const quoted = rows.filter((row) => row.quoted).sort((a, b) => a.quotedAt - b.quotedAt);
  const plain = rows.filter((row) => !row.quoted && !row.part).sort((a, b) => b.positions.size - a.positions.size || a.at - b.at);
  const parts = rows.filter((row) => !row.quoted && row.part).sort((a, b) => a.at - b.at);
  const candidates: NoahDeepCandidate[] = [...quoted, ...plain, ...parts]
    .slice(0, NOAH_DEEP_CHIPS)
    .map((row) => ({ text: row.text, script: row.script, quoted: row.quoted, part: row.part, count: row.positions.size, at: row.at }));
  return { text, urls, candidates, terms: noahDeepPick(candidates, [], []) };
}

/**
 * 11. 送る言葉を選ぶ。本人が足した言葉（noahDeepTermOk に通った物）を先に、その後に、部分の候補でない候補を並び順に入れる。
 * 本人が外した言葉は入れない。同じ言葉は 1 回。日本語は 3 つまで、英語は 4 つまで。
 * 足した言葉は、漢字・かなを含めば日本語、そうでなければ英語。
 */
export function noahDeepPick(candidates: readonly NoahDeepCandidate[], removed: readonly string[] = [], added: readonly string[] = []): NoahDeepTerms {
  const out: NoahDeepTerms = { ja: [], latin: [] };
  const removedKeys = new Set((Array.isArray(removed) ? removed : []).filter((word) => typeof word === 'string').map((word) => keyOf(word.normalize('NFKC').trim())));
  const seen = new Set<string>();
  const push = (word: string, script: 'ja' | 'latin') => {
    const key = keyOf(word);
    if (seen.has(key) || removedKeys.has(key)) return;
    const list = script === 'ja' ? out.ja : out.latin;
    if (list.length >= (script === 'ja' ? NOAH_DEEP_JA_TERMS : NOAH_DEEP_LATIN_TERMS)) return;
    seen.add(key);
    list.push(word);
  };
  for (const word of Array.isArray(added) ? added : []) {
    if (!noahDeepTermOk(word)) continue;
    const term = word.normalize('NFKC').trim();
    push(term, hasJa(term) ? 'ja' : 'latin');
  }
  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    // 部分の候補は、自動では選ばない（本人が added に入れた時だけ）。
    if (!candidate || candidate.part === true || typeof candidate.text !== 'string' || !noahDeepTermOk(candidate.text)) continue;
    push(candidate.text, candidate.script === 'ja' ? 'ja' : 'latin');
  }
  return out;
}
