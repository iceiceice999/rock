/**
 * Jev: 1 回押しで作った Agent の試した結果を、設計案の合格条件で判定する（W-eve-search-to-build-2）。
 *
 * 作った Eve は、ここを通さずに合格を出さない（AGENTS.md §7）。モデルに聞かず、できた文章だけを見て、機械で判定する。
 * 読み取れる条件は「〇〇」を含む・N 文字以内／以上・N 行以内／以上だけ。条件の文に 1 か所でも読めない所があれば、
 * 合格にしないで unknown を返す（読めた所だけで合格にすると、確かめていない物を「使える」と言う事になるため）。
 */
export type JevTrialNeed = { kind: 'include'; word: string } | { kind: 'maxChars' | 'minChars' | 'maxLines' | 'minLines'; count: number };
export type JevTrialVerdict = { verdict: 'pass' } | { verdict: 'fail'; missing: JevTrialNeed[] } | { verdict: 'unknown' };

const QUOTED = '(?:「[^「」]+」|『[^『』]+』|"[^"]+"|“[^“”]+”)';
const JOIN = '(?:\\s*(?:と|、|,|・|および|及び|and)\\s*)+';
const LIST = `${QUOTED}(?:${JOIN}${QUOTED})*`;
const RULES: readonly [RegExp, (match: RegExpMatchArray) => JevTrialNeed[]][] = [
  [new RegExp(`(${LIST})\\s*(?:(?:の(?:語|言葉|見出し))?(?:を(?:全て|すべて|必ず)?(?:含むこと|含む|含み|含んでいる)|が(?:全て|すべて|必ず)?(?:含まれている|含まれる|入っている|入る|ある)))(?!行|段|文|項)`, 'gu'), words],
  [new RegExp(`(?:includes?|contains?|including|containing)\\s+(?:the words?\\s+)?(${LIST})`, 'giu'), words],
  [/(\d{1,5})\s*(文字|字|行)\s*(以内|以下|以上)/gu, m => limit(m[1], m[2] === '行', m[3] !== '以上')],
  [/(at most|no more than|up to|at least)\s+(\d{1,5})\s*(characters?|lines?)/giu, m => limit(m[2], /^line/iu.test(m[3]), !/^at least$/iu.test(m[1]))],
];
/** 条件と条件のつなぎと、「できた文章が」に当たる言葉。意味を変える言葉（各行・または・ない）は入れない。 */
const FILLER = /できた文章|文章|本文|出力|成果|結果|全体|かつ|また|および|及び|こと|である|です|する|であり|[でがはにをと]|\b(?:the|output|text|result|must|should|and|is|be|it)\b|[\s、。,.;:：；・]/giu;
/** 意味が変わる言葉。1 つでもあれば、読まない。 */
const UNSURE = /または|又は|もしくは|あるいは|ない|以外|\b(?:or|not|except|without)\b/iu;

function words(match: RegExpMatchArray): JevTrialNeed[] {
  return [...match[1].matchAll(new RegExp(QUOTED, 'gu'))].map(([quoted]) => ({ kind: 'include', word: quoted.slice(1, -1).trim() }));
}
function limit(count: string, lines: boolean, max: boolean): JevTrialNeed[] {
  return [{ kind: `${max ? 'max' : 'min'}${lines ? 'Lines' : 'Chars'}` as 'maxLines', count: Number(count) }];
}
/** 合格条件の文を、機械で判定できる条件に分ける。読めない所が残る時・1 つも無い時は null。 */
export function jevTrialNeeds(acceptance: string): JevTrialNeed[] | null {
  let rest = acceptance.normalize('NFKC');
  if (UNSURE.test(rest.replace(new RegExp(QUOTED, 'gu'), ''))) return null;
  const needs: JevTrialNeed[] = [];
  for (const [pattern, read] of RULES) rest = rest.replace(pattern, (...args) => {
    needs.push(...read(args as unknown as RegExpMatchArray));
    return '、';
  });
  if (!needs.length || needs.some(need => need.kind === 'include' && !need.word) || rest.replace(FILLER, '').trim()) return null;
  return needs;
}
export function jevTrialVerdict(acceptance: string, output: string): JevTrialVerdict {
  const needs = jevTrialNeeds(acceptance);
  if (!needs) return { verdict: 'unknown' };
  const text = output.normalize('NFKC').trim();
  const chars = Array.from(new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(text)).length;
  const lines = text.split(/\r?\n/u).filter(line => line.trim()).length;
  const missing = needs.filter(need => need.kind === 'include' ? !text.includes(need.word)
    : need.kind === 'maxChars' ? chars > need.count : need.kind === 'minChars' ? chars < need.count
      : need.kind === 'maxLines' ? lines > need.count : lines < need.count);
  return !text || missing.length ? { verdict: 'fail', missing } : { verdict: 'pass' };
}
