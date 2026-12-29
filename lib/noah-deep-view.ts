/**
 * 奥の入口の画面（/noah/pain#deep）が使う、小さい式（task 260。画面の文の正本は docs/noah/spec-260-deep-bridge.md の 9 章）。
 *
 * 通信も画面も保存も時計もしない。画面の文は spec 9 章の表のまま返し、画面が t() を通して出す
 * （{count} などの差し込みは values で渡す）。試験は tests/noah-deep-view.test.mjs。
 */

import type { NoahDeepPlaceResult } from './noah-deep-run.ts';
import { noahDeepDoorUrl, type NoahDeepPlace, type NoahDeepPlanRow } from './noah-deep-places.ts';
import { noahDeepTermOk, type NoahDeepCandidate, type NoahDeepTerms } from './noah-deep-terms.ts';

/** 画面に出す 1 つの文（t() に渡す元の文と、差し込む値）。 */
export type NoahDeepLine = { text: string; values?: Record<string, string | number> };

/** 結果の欄の、1 つの場所の様子。asking ＝たずねている。needs-terms ＝言葉が足りないので、たずねなかった。 */
export type NoahDeepPlaceState = { state: 'asking' } | { state: 'needs-terms' } | NoahDeepPlaceResult;

/** 失敗の理由ごとの文（spec 9 章）。shape と blocked は同じ文。 */
export const NOAH_DEEP_FAILURE_TEXT = Object.freeze({
  timeout: '返事が遅いので、止めました。少し待ってから、もう一度押してください。',
  network: 'つながりませんでした。通信を確かめてから、もう一度押してください。',
  status: '相手が、今は応えられないと返しました。少し待ってから、もう一度押してください。',
  shape: '返った物の形が変わっていて、読めませんでした。その場所の頁で探してください。',
  blocked: '返った物の形が変わっていて、読めませんでした。その場所の頁で探してください。',
} as const);

/** Eve に写す文（spec 9 章。かっこの中は、本人が Eve の欄で書き換える）。 */
export const NOAH_DEEP_EVE_TEXT = '「（場所の名前）」から「（探したい物）」を探す接続口がほしい。';

/** 「今の姿を保存する」の行き先（Noah は送らない。本人が、開いた頁で決める）。 */
export function noahDeepSaveNowUrl(pageUrl: string): string {
  return `https://web.archive.org/save/${pageUrl}`;
}

/**
 * 場所の今の様子の文（spec 9 章）。
 * needs-terms は、日本語の場所なら「探す言葉が要ります。」、英語の場所なら「英語の言葉が要ります。…」。
 */
export function noahDeepStatusLine(place: Pick<NoahDeepPlace, 'lang'>, value: NoahDeepPlaceState): NoahDeepLine {
  switch (value.state) {
    case 'asking': return { text: 'たずねています…' };
    case 'needs-terms': return { text: place.lang === 'en' ? '英語の言葉が要ります。「言葉を足す」に、英語で入れてください。' : '探す言葉が要ります。' };
    case 'found': return { text: '{count} 件', values: { count: value.records.length } };
    case 'empty': return { text: '見つかりませんでした。言葉を減らすか、短い言葉に替えると、見つかる事があります。' };
    case 'failed': return { text: NOAH_DEEP_FAILURE_TEXT[value.reason] ?? NOAH_DEEP_FAILURE_TEXT.shape };
  }
}

/** 探した言葉の文（場所の名前の下）。たずねた結果（found・empty）の時だけ。narrowed の時は、減らした事を言う文。 */
export function noahDeepUsedLine(value: NoahDeepPlaceState): NoahDeepLine | null {
  if (value.state !== 'found' && value.state !== 'empty') return null;
  const used = value.used.filter((word) => typeof word === 'string' && word);
  if (!used.length) return null;
  return value.narrowed
    ? { text: '全部の言葉では見つからなかったので、「{term}」だけで探しました。', values: { term: used.join('、') } }
    : { text: '探した言葉: {terms}', values: { terms: used.join('、') } };
}

/** 資料の「誰が」の文。Noah が名前の後ろに付けた「 ほか」だけを訳せる形にする。名前は、相手の文のまま。 */
export function noahDeepByLine(by: string | null): NoahDeepLine | null {
  if (!by) return null;
  const name = /^(.+) ほか$/u.exec(by)?.[1];
  return name ? { text: '{name} ほか', values: { name } } : { text: '{name}', values: { name: by } };
}

/** 全部の場所が終わったか（asking が 1 つも無い）。 */
export function noahDeepAllDone(states: Readonly<Record<string, NoahDeepPlaceState>>): boolean {
  return Object.values(states).every((value) => value.state !== 'asking');
}

/** まとめの文。終わっていない間は null。たずねた場所が全部失敗した時は、「見つからなかった」と言わない。 */
export function noahDeepSummaryLine(states: Readonly<Record<string, NoahDeepPlaceState>>): NoahDeepLine | null {
  if (!noahDeepAllDone(states)) return null;
  const count = Object.values(states).reduce((sum, value) => sum + (value.state === 'found' ? value.records.length : 0), 0);
  const values = Object.values(states);
  if (values.some((value) => value.state === 'failed') && !values.some((value) => value.state === 'found' || value.state === 'empty')) {
    return { text: 'たずねた場所の、どこからも結果を受け取れませんでした。少し待ってからもう一度押すか、下の入口から、その場所で探してください。' };
  }
  return count > 0
    ? { text: '検索に出ない所から、{count} 件見つかりました。', values: { count } }
    : { text: 'その場で出せる場所からは、見つかりませんでした。下の入口から、その場所で探せます。' };
}

/**
 * 届き方の答え（noahDeepPlan）を、画面の 3 つの欄に分ける。並びは、もとの並び（種類の順）のまま。
 *  - results: その場で出す場所（届き方が direct の場所と、拡張がある時の extension の場所）。
 *  - doors: その場所で探す（届き方が door の場所と、拡張が無い時の extension の場所）。
 *  - guides: 入口だけ案内する場所。
 */
export function noahDeepSections(plan: readonly NoahDeepPlanRow[], extension: boolean): { results: NoahDeepPlanRow[]; doors: NoahDeepPlanRow[]; guides: NoahDeepPlanRow[] } {
  const results: NoahDeepPlanRow[] = [];
  const doors: NoahDeepPlanRow[] = [];
  const guides: NoahDeepPlanRow[] = [];
  for (const row of plan) {
    const reach = row.place.reach;
    if (reach === 'guide' || row.action === 'guide') guides.push(row);
    else if (reach === 'direct' || (reach === 'extension' && extension)) results.push(row);
    else doors.push(row);
  }
  return { results, doors, guides };
}

/** 結果の欄の、押した直後の様子。ask と ask-extension は「たずねています…」、それ以外は「言葉が要る」。 */
export function noahDeepStartStates(rows: readonly NoahDeepPlanRow[]): Record<string, NoahDeepPlaceState> {
  const states: Record<string, NoahDeepPlaceState> = {};
  for (const row of rows) states[row.place.id] = row.action === 'ask' || row.action === 'ask-extension' ? { state: 'asking' } : { state: 'needs-terms' };
  return states;
}

/** 入口の札（spec 9 章）。next がある場所は「手続きが要ります」、届き方が extension で拡張が無い時は「拡張機能が要ります」。 */
export function noahDeepDoorTags(place: Pick<NoahDeepPlace, 'next' | 'reach'>, extension: boolean): string[] {
  const tags: string[] = [];
  if (place.next) tags.push('手続きが要ります');
  if (place.reach === 'extension' && !extension) tags.push('拡張機能が要ります');
  return tags;
}

/** 失敗の後の「その場所で探す」の行き先。言葉を入れた検索の頁があればそれ、無ければ入口。 */
export function noahDeepSearchHref(place: NoahDeepPlace, terms: NoahDeepTerms): string {
  return noahDeepDoorUrl(place, terms) ?? place.home;
}

const keyOf = (word: string) => word.normalize('NFKC').trim().toLowerCase();

/** 今選ばれている言葉か（大文字と小文字を比べない）。 */
export function noahDeepIsPicked(terms: NoahDeepTerms, word: string): boolean {
  const key = keyOf(word);
  return [...terms.ja, ...terms.latin].some((item) => keyOf(item) === key);
}

/** 「ほかの候補」: 候補（部分の候補も含む）のうち、今選ばれていない物。並びは候補の順。 */
export function noahDeepOthers(candidates: readonly NoahDeepCandidate[], terms: NoahDeepTerms): NoahDeepCandidate[] {
  return candidates.filter((candidate) => !noahDeepIsPicked(terms, candidate.text));
}

/** 本人が言葉を外した後の { removed, added }。足した言葉からは消し、外した言葉に入れる（同じ言葉は 1 回）。 */
export function noahDeepRemoveWord(state: { removed: readonly string[]; added: readonly string[] }, word: string): { removed: string[]; added: string[] } {
  const key = keyOf(word);
  const added = state.added.filter((item) => keyOf(item) !== key);
  const removed = state.removed.some((item) => keyOf(item) === key) ? [...state.removed] : [...state.removed, word];
  return { removed, added };
}

/**
 * 本人が言葉を足した後の { removed, added }。noahDeepTermOk に通らない物は、何も変えない（null）。
 * 外した言葉からは消し、足した言葉の最後に入れる（同じ言葉は 1 回）。
 */
export function noahDeepAddWord(state: { removed: readonly string[]; added: readonly string[] }, word: unknown): { removed: string[]; added: string[] } | null {
  if (!noahDeepTermOk(word)) return null;
  const term = word.normalize('NFKC').trim();
  const key = keyOf(term);
  const removed = state.removed.filter((item) => keyOf(item) !== key);
  const added = state.added.some((item) => keyOf(item) === key) ? [...state.added] : [...state.added, term];
  return { removed, added };
}
