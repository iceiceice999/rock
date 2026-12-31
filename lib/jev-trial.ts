/**
 * Jev: 1 回押しで作った Agent の試した結果を、設計案の合格条件で判定する（W-eve-search-to-build-2）。
 *
 * 作った Eve は、ここを通さずに合格を出さない（AGENTS.md §7）。モデルに聞かず、できた文章だけを見て、機械で判定する。
 * 語の条件（「〇〇」を含む）が 1 つも無い条件は、断りの返事でも通るので、合格にしない。作り直した時は、前に読めた条件（before）も一緒に見る。
 * 読み取れる条件は「〇〇」を含む・N 文字以内／以上・N 行以内／以上だけ。条件の文に 1 か所でも読めない所があれば、
 * 合格にしないで unknown を返す（読めた所だけで合格にすると、確かめていない物を「使える」と言う事になるため）。
 */
/** 設計として保存できる合格条件の長さ（lib/eve-chat.ts の設計案の決まりと同じ。試験で同じ事を確かめる）。 */
export const JEV_TRIAL_ACCEPTANCE_MAX = 300;
export type JevTrialNeed = { kind: 'include'; word: string } | { kind: 'refused' } | { kind: 'maxChars' | 'minChars' | 'maxLines' | 'minLines'; count: number };
export type JevTrialVerdict = { verdict: 'pass' } | { verdict: 'fail'; missing: JevTrialNeed[] } | { verdict: 'unknown' };

const QUOTED = '(?:「[^「」]+」|『[^『』]+』|"[^"]+"|“[^“”]+”)';
// 空白は、読む前に 1 つにまとめる。区切りの前だけで読み、読み方が 1 通りになるようにする（長い空白で重くならないため）。
const JOIN = '(?: ?(?:と|、|,|・|および|及び|and|以及|和|与|及))+ ?';
const LIST = `${QUOTED}(?:${JOIN}${QUOTED})*`;
const RULES: readonly [RegExp, (match: RegExpMatchArray) => JevTrialNeed[]][] = [
  [new RegExp(`(${LIST})\\s*(?:(?:の(?:語|言葉|見出し))?(?:を(?:全て|すべて|必ず)?(?:含むこと|含む|含み|含んでいる)|が(?:全て|すべて|必ず)?(?:含まれている|含まれる|入っている|入る|ある)))(?!行|段|文|項)`, 'gu'), words],
  [new RegExp(`(?:includes?|contains?|including|containing)\\s+(?:the words?\\s+)?(${LIST})`, 'giu'), words],
  [new RegExp(`(?:包含|含有|包括)\\s*(?:词语?\\s*)?(${LIST})`, 'gu'), words],
  [/(\d{1,5})\s*(文字|字|行)\s*(以内|以下|以上)/gu, m => limit(m[1], m[2] === '行', m[3] !== '以上')],
  [/(at most|no more than|up to|at least)\s+(\d{1,5})\s*(characters?|lines?)/giu, m => limit(m[2], /^line/iu.test(m[3]), !/^at least$/iu.test(m[1]))],
  [/(最多|不超过|至少)\s*(\d{1,5})\s*(?:个)?\s*(字符|字|行)/gu, m => limit(m[2], m[3] === '行', m[1] !== '至少')],
];
/** 条件と条件のつなぎと、「できた文章が」に当たる言葉。意味を変える言葉（各行・または・ない）は入れない。 */
const FILLER = /できた文章|文章|本文|出力|成果|結果|全体|かつ|また|および|及び|こと|である|です|する|であり|[でがはにをと]|输出|文本|结果|必须|应当|需要|并且|以及|且|并|和|与|及|\b(?:the|output|text|result|must|should|and|is|be|it)\b|[\s、。,.;:：；・]/giu;
/** 意味が変わる言葉。1 つでもあれば、読まない。 */
const UNSURE = /または|又は|もしくは|あるいは|ない|以外|或者|或|除外|除了|不(?!超过)|未|无|没有|并非|\b(?:or|not|except|without)\b/iu;

/**
 * 断りの短い返事。語が入っていても、できた物ではない。
 * 正しい断りの文（お断りのメールなど）との見分けは、機械では付かない。だから短い断りの文は、どちらも通さない（安全な側）。
 */
const REFUSAL = /できません|できない|作れません|作れない|しかねます|我(?:无法|不能)|无法(?:完成|生成|提供|执行)|\b(?:unable to|can ?not|can['’]t|could ?not|couldn['’]t)\b/iu;
const REFUSAL_CHARS = 120;

function words(match: RegExpMatchArray): JevTrialNeed[] {
  return [...match[1].matchAll(new RegExp(QUOTED, 'gu'))].map(([quoted]) => ({ kind: 'include', word: quoted.slice(1, -1).trim() }));
}
function limit(count: string, lines: boolean, max: boolean): JevTrialNeed[] {
  return [{ kind: `${max ? 'max' : 'min'}${lines ? 'Lines' : 'Chars'}` as 'maxLines', count: Number(count) }];
}
/** 合格条件の文を、機械で判定できる条件に分ける。読めない所が残る時・1 つも無い時は null。 */
export function jevTrialNeeds(acceptance: string): JevTrialNeed[] | null {
  let rest = acceptance.normalize('NFKC').replace(/\s+/gu, ' ');
  if (UNSURE.test(rest.replace(new RegExp(QUOTED, 'gu'), ''))) return null;
  const needs: JevTrialNeed[] = [];
  for (const [pattern, read] of RULES) rest = rest.replace(pattern, (...args) => {
    needs.push(...read(args as unknown as RegExpMatchArray));
    return '、';
  });
  if (!needs.some(need => need.kind === 'include') || needs.some(need => need.kind === 'include' && !need.word) || rest.replace(FILLER, '').trim()) return null;
  return needs;
}
/** 前の条件と新しい条件を、重なりを除いて並べる。前の条件は、減らない。 */
export function jevTrialJoin(before: readonly JevTrialNeed[], now: readonly JevTrialNeed[]): JevTrialNeed[] {
  const seen = new Set<string>();
  return [...before, ...now].filter(need => { const key = JSON.stringify(need); return !seen.has(key) && seen.add(key); });
}
/** 語を、その語に無い かぎ で囲む。どの かぎ も使えない語は null。 */
function quote(word: string) {
  for (const [open, close] of [['「', '」'], ['『', '』'], ['"', '"'], ['“', '”']]) if (!word.includes(open) && !word.includes(close)) return open + word + close;
  return null;
}
/** 条件を、jevTrialNeeds が同じ条件として読める、決まった書き方の文にする。書き表せない時は null。 */
export function jevTrialWrite(needs: readonly JevTrialNeed[]): string | null {
  const words = needs.flatMap(need => need.kind === 'include' ? [quote(need.word)] : []);
  if (!words.length || words.includes(null) || needs.some(need => need.kind === 'refused')) return null;
  const unit = { maxChars: '文字以内', minChars: '文字以上', maxLines: '行以内', minLines: '行以上' } as const;
  const limits = needs.flatMap(need => need.kind === 'include' || need.kind === 'refused' ? [] : [String(need.count) + unit[need.kind] + '。']);
  return words.join('と') + 'を含む。' + limits.join('');
}
/**
 * 作り直した設計の合格条件に、前に読めた条件（before）が全部残るようにする（Eve が、線をゆるめられない）。
 * 全部残っている時・前の条件が無い時・新しい条件が読めない時（どのみち合格にならない）は、そのまま返す。
 * 1 つでも落ちている時は、前の条件と新しい条件を合わせて、決まった書き方で書き直す。
 * こうして保存した Agent は、後からサーバーの Jev が見る時（lib/eve-trial-retry.ts）にも、前の条件で判定される。
 * 書き表せない時は、読めない文にして返す（確かめられない物を、合格にしない）。
 * 合わせた文が JEV_TRIAL_ACCEPTANCE_MAX を超える事がある。その時は設計として保存できないので、呼ぶ側が、作る前に理由を出して止める。
 */
export function jevTrialKeep(acceptance: string, before: readonly JevTrialNeed[]): string {
  const now = jevTrialNeeds(acceptance);
  if (!now || !before.length) return acceptance;
  const have = new Set(now.map(need => JSON.stringify(need)));
  if (before.every(need => have.has(JSON.stringify(need)))) return acceptance;
  return jevTrialWrite(jevTrialJoin(before, now)) ?? acceptance + '（前の合格条件を書き表せないので、確かめられない）';
}
export function jevTrialVerdict(acceptance: string, output: string, before: readonly JevTrialNeed[] = []): JevTrialVerdict {
  const now = jevTrialNeeds(acceptance);
  if (!now) return { verdict: 'unknown' };
  const needs = jevTrialJoin(before, now);
  const text = output.normalize('NFKC').trim(), flat = text.replace(/\s+/gu, ' ');
  const chars = Array.from(new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(text)).length;
  const lines = text.split(/\r?\n/u).filter(line => line.trim()).length;
  const missing = needs.filter(need => need.kind === 'refused' ? false : need.kind === 'include' ? !flat.includes(need.word)
    : need.kind === 'maxChars' ? chars > need.count : need.kind === 'minChars' ? chars < need.count
      : need.kind === 'maxLines' ? lines > need.count : lines < need.count);
  if (chars <= REFUSAL_CHARS && REFUSAL.test(flat)) missing.push({ kind: 'refused' });
  return !text || missing.length ? { verdict: 'fail', missing } : { verdict: 'pass' };
}
