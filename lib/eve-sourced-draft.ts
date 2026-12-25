/**
 * Eve や Agent が作った文に、使った資料の出どころを付ける（R-noah-deep-08、W-noah-deep-9）。
 *
 * 資料は、本人が渡した文（相談・試す入力）の中に、元の頁の URL がある物だけ。Agent は外の頁を開かないので、
 * 渡していない URL は、出どころとして扱わない。無い出どころを作らない。
 * 通信も保存もしない。外へ送らない。文の形は、奥の入口と同じ noahDeepDraft を使う。
 */

import { noahDeepDraft, noahDeepRecordKey, type NoahDeepDraftSource } from './noah-deep-cite.ts';
import { NOAH_DEEP_PLACES } from './noah-deep-places.ts';

export type EveSourcedDraft = {
  /** Agent の文。渡していない URL だけを外してある。 */
  text: string;
  /** 渡した資料（渡した順。同じ頁は 1 回）。 */
  sources: NoahDeepDraftSource[];
  /** Agent の文から外した、渡していない URL の数。 */
  removed: number;
};

const TITLE_MAX = 160;
// 行き先は、空白・引用符・山括弧・ASCII でない文字（全角の括弧や句読点）の手前まで（lib/noah-ask-view.ts と同じ）。
// i の旗は付けない（u と合わせると、s と k が、範囲の中の似た字と同じ扱いになり、そこで切れる）。
const URLS = /(?:[Hh][Tt]{2}[Pp][Ss]?:\/\/|\b[Ww]{3}\.)[^\s<>"'`\u0080-\uffff]+/gu;

/** 文の終わりの記号を外す。閉じかっこは、開きかっこより多い分だけ外す（URL の中の (…) は残す）。 */
function trimEnd(raw: string): string {
  let url = raw;
  for (;;) {
    const last = url.at(-1) ?? '';
    const open = last === ')' ? '(' : last === ']' ? '[' : null;
    if (/[.,;:!?*|]/u.test(last) || (open && url.split(last).length > url.split(open).length)) url = url.slice(0, -1);
    else return url;
  }
}

/** 同じ頁かを比べる形。読めない物は null。 */
function pageKey(url: string): string | null {
  try {
    const parsed = new URL(/^www\./iu.test(url) ? `https://${url}` : url);
    return `${parsed.host}${parsed.pathname.replace(/\/$/u, '')}${parsed.search}${parsed.hash}`;
  } catch { return null; }
}

function found(text: string) {
  return [...text.matchAll(URLS)].flatMap((match) => {
    const url = trimEnd(match[0]);
    const key = pageKey(url);
    if (!key) return [];
    const at = match.index;
    // 「https://a.example/資料」のように、日本語の path が続く形は、途中で切れた URL になる。
    const cut = /[/=_-]$/u.test(url) && url.length === match[0].length && /^\p{L}/u.test(text.slice(at + url.length));
    return [{ url, key, at, end: at + url.length, cut }];
  });
}

const placeOf = (label: string, host: string): string => {
  const name = label.replace(/（[^（）]*）$/u, '').trim();
  return NOAH_DEEP_PLACES.find((place) => place.name === name)?.id ?? host;
};
const cleanTitle = (value: string) => Array.from(value
  .replace(/^\s*(?:[-*・•#>]+|\d{1,3}[.)．、:])\s*/u, '')
  .replace(/!?\[([^\]]*)\]\(\s*$/u, '$1')
  .replace(/[\s（(<「『[:：|｜、,-]+$/u, '')
  .replace(/\s+/gu, ' ').trim()).slice(0, TITLE_MAX).join('');

/**
 * 本人が渡した文から、元の頁のある資料を取り出す。
 * 奥の入口の「引用として写す」と「自分の文を書く」の形なら、題と場所の名前も読む。ほかの形は、URL の前の文を題、host を場所にする。
 */
export function eveHandedSources(handed: string): NoahDeepDraftSource[] {
  const lines = handed.split(/\r?\n/u);
  const seen = new Set<string>();
  const out: NoahDeepDraftSource[] = [];
  for (const [index, line] of lines.entries()) {
    let from = 0;
    for (const { url, at, end, cut } of found(line)) {
      const before = line.slice(from, at);
      from = end;
      if (cut || !/^https?:/iu.test(url)) continue;
      const parsed = new URL(url);
      // 名前とパスワードが入った URL は、外へ出す文に写さない。
      if (parsed.username || parsed.password) continue;
      const label = /^\s*出どころ[:：]\s*(.+?)\s*$/u.exec(before)?.[1];
      let title = '';
      let place = parsed.host;
      if (label) {
        const slash = label.lastIndexOf('／');
        // 「題／場所」（自分の文を書く）と、「場所」だけで題が前の行にある形（引用として写す）。
        place = placeOf(slash < 0 ? label : label.slice(slash + 1), parsed.host);
        title = slash < 0 ? cleanTitle((lines[index - 1] ?? '').split('／')[0]) : cleanTitle(label.slice(0, slash));
      } else title = cleanTitle(before) || cleanTitle(found(lines[index - 1] ?? '').length ? '' : lines[index - 1] ?? '');
      const source = { place, title, url };
      const key = noahDeepRecordKey(source);
      if (!seen.has(key)) { seen.add(key); out.push(source); }
    }
  }
  return out;
}

/** Agent の文と、本人が渡した文から、出どころを付ける用意をする。本文は、渡していない URL を外すほかは変えない。 */
export function eveSourcedDraft(answer: string, handed: string): EveSourcedDraft {
  const known = new Set(found(handed).map((item) => item.key));
  let text = '';
  let last = 0;
  let removed = 0;
  for (const { key, at, end } of found(answer)) {
    if (known.has(key)) continue;
    removed += 1;
    // [題](URL) は題だけを残す。<URL>・(URL)・（URL）は、かっこごと外す。
    const before = answer.slice(last, at);
    const mark = /!?\[([^\]]*)\]\($/u.exec(before);
    if (mark && answer[end] === ')') { text += before.slice(0, mark.index) + mark[1]; last = end + 1; }
    else if (/[<(（]$/u.test(before) && /^[>)）]/u.test(answer.slice(end))) { text += before.slice(0, -1); last = end + 1; }
    else { text += before; last = end; }
  }
  return { text: text + answer.slice(last), sources: eveHandedSources(handed), removed };
}

/** 外へ出す文。off は、本人が外した資料の url。取得日は書かない（Agent は頁を開いていない）。 */
export function eveSourcedText(draft: EveSourcedDraft, off: readonly string[] = []): string {
  return noahDeepDraft(draft.text, draft.sources.filter((source) => !off.includes(source.url)), '');
}
