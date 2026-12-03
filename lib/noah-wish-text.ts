/**
 * 願いの入口（docs/services/noah-wish.md）が使う、言葉の下ごしらえ。通信も保存もしない関数だけ。
 *
 * 本人の指示（2026-12-04）「話すだけで」「テキストで打ってもいい」。声で入った文は、かなと数字の書き方がばらつく。
 * ここで形をそろえてから、願いの型（lib/noah-wish-needs.ts）と、その場で答える Agent（lib/noah-wish-instant.ts）へ渡す。
 * 学習も乱数も使わない（Noah の並びの決まりと同じ）。
 */

const KATAKANA = /[ァ-ヶ]/gu;

/** 比べるための形。全角と半角・大文字と小文字・カタカナとひらがなの違いをなくし、空白と記号を取る。 */
export function noahWishFold(text: string): string {
  return text.normalize('NFKC').toLowerCase()
    .replace(KATAKANA, (char) => String.fromCodePoint(char.codePointAt(0)! - 0x60))
    .replace(/[\s　、。，．,.!！?？「」『』（）()・〜~\-]+/gu, '');
}

/** 文の指紋（FNV-1a 32bit）。同じ文なら同じ数。乱数の代わりに、選ぶ順番を決めるのに使う。 */
export function noahWishHash(text: string): number {
  let hash = 0x811c9dc5;
  for (const char of text) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** その日の印（端末の暦。例 2026-12-04）。同じ日に同じ事を聞いたら、同じ答えにするための材料。 */
export function noahWishDay(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const KANJI_DIGIT: Record<string, number> = { 〇: 0, 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const SMALL_UNIT: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };
const NUMBER_CHARS = '0-9０-９.,，〇零一二三四五六七八九十百千万億';
/** 数の書き方（算用数字・漢数字・万・千の混ざった形）を 1 つ見つける式。 */
export const NOAH_NUMBER_PATTERN = `[${NUMBER_CHARS}]*[0-9０-９〇零一二三四五六七八九十百千][${NUMBER_CHARS}]*`;

/** 万より下の位（千・百・十）を読む。「2千5百」「三千」「1200」「1.2」のどれも読める。 */
function readBelowMan(part: string): number | null {
  if (!part) return 0;
  if (/^[0-9]+(?:\.[0-9]+)?$/u.test(part)) return Number(part);
  let total = 0;
  let digits = '';
  for (const char of part) {
    if (/[0-9]/u.test(char)) { digits += char; continue; }
    if (char in KANJI_DIGIT) { digits += String(KANJI_DIGIT[char]); continue; }
    if (char in SMALL_UNIT) {
      total += (digits ? Number(digits) : 1) * SMALL_UNIT[char];
      digits = '';
      continue;
    }
    return null;
  }
  return total + (digits ? Number(digits) : 0);
}

/** 日本語の数を読む。「1万2千」「１２，０００」「一万五千」「1.2万」「3千」。読めなければ null。 */
export function noahReadNumber(raw: string): number | null {
  const text = raw.normalize('NFKC').replace(/[,，]/gu, '');
  if (!text || !/[0-9〇零一二三四五六七八九十百千]/u.test(text)) return null;
  let total = 0;
  let rest = text;
  for (const [unit, size] of [['億', 100_000_000], ['万', 10_000]] as const) {
    const at = rest.indexOf(unit);
    if (at < 0) continue;
    const head = readBelowMan(rest.slice(0, at));
    if (head === null) return null;
    total += Math.round((head === 0 && at === 0 ? 1 : head) * size);
    rest = rest.slice(at + 1);
  }
  const tail = readBelowMan(rest);
  if (tail === null) return null;
  const value = total + tail;
  return Number.isFinite(value) ? value : null;
}

/** 文の中から、後ろに決まった字（円・人・泊 など）が付く数を拾う。無ければ null。 */
export function noahFindNumber(text: string, suffix: string): number | null {
  const found = new RegExp(`(${NOAH_NUMBER_PATTERN})\\s*(?:${suffix})`, 'u').exec(text.normalize('NFKC'));
  return found ? noahReadNumber(found[1]) : null;
}

const isHiragana = (char: string | undefined) => !!char && /[\u3041-\u3096]/u.test(char);
const isKanji = (char: string | undefined) => !!char && /[\u4e00-\u9fff々]/u.test(char);

/**
 * ひらがなで書く事が多く、中に「か」「と」を含む言葉。区切りと取り違えないよう、分ける前に 1 字の印に置き換える。
 * 全部は載せられない。載っていない言葉は、下の「区切りらしさ」の点で見分ける。
 * 短い言葉（かに・かお・とり・いか）は載せない。「ラーメンかおにぎり」の「かお」のように、区切りと次の言葉の頭をまたいで当たるため。
 */
const WHOLE_WORDS = [
  'とんかつ', 'からあげ', 'かつどん', 'かつ丼', 'かきごおり', 'かき氷', 'おかゆ', 'おかし', 'おかず', 'すいか', 'みかん', 'さかな', 'かぼちゃ',
  'とうふ', 'なっとう', 'とうもろこし', 'やきとり', 'かばん', 'おかね', 'おなか', 'いなか', 'かぞく', 'かいもの', 'かいしゃ', 'かのじょ', 'かれし',
  'ともだち', 'ひとり', 'しごと', 'となり', 'とけい', 'ところ', 'おとな', 'いとこ', 'おとうさん', 'おかあさん', 'おとうと', 'いもうと',
  'あたたかい', 'あったかい', 'やわらかい', 'こまかい', 'みじかい', 'しずか', 'にぎやか', 'かわいい', 'かっこいい', 'たかい', 'ちかい', 'ちかく', 'かるい',
  'かんたん', 'むずかしい', 'ちょっと', 'もっと', 'ずっと', 'きっと', 'やっと', 'ほっと', 'あとで', 'でかける',
].sort((a, b) => b.length - a.length);
const MASK_BASE = 0xe000;

/**
 * 「A か B」「A と B」のように、1 字のかなで区切られた候補を分ける。
 * かなは言葉の中にも出る（「おかし」「とんかつ」「行かない」）。そこで、区切りらしさを点で比べる。
 * 前後がひらがなでない所（漢字・カタカナとの境目）ほど区切りらしい。一番高い点の所で分ける。
 * 全部ひらがなの時は、両側が 2 字以上になる所のうち、真ん中に一番近い 1 か所で分ける。
 */
function splitMasked(text: string, kana: string): string[] {
  const spots: { at: number; score: number }[] = [];
  for (let at = text.indexOf(kana, 1); at > 0 && at < text.length - 1; at = text.indexOf(kana, at + 1)) {
    // 動詞の形（行かない・書かれる・動かす）の「か」は、区切りではない。
    if (kana === 'か' && isKanji(text[at - 1]) && /[なせれさずぬ]/u.test(text[at + 1])) continue;
    spots.push({ at, score: Number(!isHiragana(text[at - 1])) + Number(!isHiragana(text[at + 1])) });
  }
  if (spots.length === 0) return [text];
  const top = Math.max(...spots.map((spot) => spot.score));
  let cuts: number[];
  if (top === 0) {
    const fair = spots.filter((spot) => spot.at >= 2 && text.length - spot.at - 1 >= 2);
    if (fair.length === 0) return [text];
    const middle = (text.length - 1) / 2;
    cuts = [fair.reduce((best, spot) => (Math.abs(spot.at - middle) < Math.abs(best.at - middle) ? spot : best)).at];
  } else cuts = spots.filter((spot) => spot.score === top).map((spot) => spot.at);
  const parts: string[] = [];
  let from = 0;
  for (const at of cuts) { parts.push(text.slice(from, at)); from = at + 1; }
  parts.push(text.slice(from));
  // 境目で分けた後に残った、ひらがなだけの組（「うどんかそば」）も、同じ決まりでもう一度見る。
  return top === 0 ? parts : parts.flatMap((part) => splitMasked(part, kana));
}

function splitByKana(text: string, kana: string): string[] {
  const kept: string[] = [];
  let masked = text;
  for (const word of WHOLE_WORDS) {
    if (!word.includes(kana) || !masked.includes(word)) continue;
    masked = masked.split(word).join(String.fromCodePoint(MASK_BASE + kept.length));
    kept.push(word);
  }
  const unmask = (part: string) => part.replace(/[\ue000-\uf8ff]/gu, (char) => kept[char.codePointAt(0)! - MASK_BASE] ?? '');
  return splitMasked(masked, kana).map(unmask);
}

const CHOICE_TAIL = /(?:の)?(?:どっち|どれ|どちら|なに|何)(?:が|に|を)?(?:いい|良い|よい|しよう|する|すれば|がいい)?(?:かな|だろう|と思う)?[?？]*$/u;
const CHOICE_ASK = /(?:で)?(?:迷って(?:いる|る|ます)?|まよって(?:いる|る|ます)?|決めて(?:ほしい|欲しい|ください)?|きめて(?:ほしい|ください)?|選んで(?:ほしい|ください)?|えらんで)[。.!！?？]*$/u;

/** 迷っている候補を取り出す（「カレーかラーメンかどっち」→ カレー・ラーメン）。2 つに満たなければ空。 */
export function noahWishChoices(raw: string): string[] {
  let text = raw.normalize('NFKC').trim().replace(CHOICE_ASK, '').replace(CHOICE_TAIL, '').replace(CHOICE_ASK, '').trim();
  text = text.replace(/^(?:今日の|きょうの)?(?:お昼|昼ごはん|昼|夜ごはん|晩ごはん|夕飯|ごはん|ランチ|ディナー)(?:は|を)?[、,\s]*/u, '');
  text = text.replace(/[かと]$/u, '');
  const clean = (parts: string[]) => parts.map((part) => part.trim().replace(/^(?:あと|それと|または)/u, '').replace(/[かと]$/u, '').trim())
    .filter((part) => part.length > 0 && part.length <= 30);
  const plain = clean(text.split(/それとも|または|\bor\b|\bvs\b|[、,／/・\n]|\s{1,}/iu));
  if (plain.length >= 2) return [...new Set(plain)].slice(0, 6);
  for (const kana of ['か', 'と']) {
    const parts = clean(splitByKana(text, kana));
    if (parts.length >= 2) return [...new Set(parts)].slice(0, 6);
  }
  return [];
}
