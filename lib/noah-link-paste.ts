/**
 * リンクのページへ、ほかのページのリンクの並びを貼って移す（W-eve-link-page-7・R-eve-link-page-07）。通信も保存もしない式だけ。
 * 貼った文を、ブラウザーの中で 1 行ずつ読み、同じ順の下書きを作る。住所の先のページは読みに行かない（中身・絵・見た目を写さない）。
 * 読める形: 「題の行の次に住所の行」「1 行に題と住所」「住所だけ」。住所は http・https だけで、今のリンクの決まり（lib/noah-profile-links.ts）を通す。
 */
import { NOAH_PROFILE_LINK_LABEL_LIMIT, NOAH_PROFILE_LINK_LIMIT, parseNoahProfileLinks, type NoahProfileLink } from './noah-profile-links.ts';

/** 貼れる字の数（候補）。12 個のリンクの上限（題 60 字・住所 1,500 字）が入る大きさ。 */
export const NOAH_LINK_PASTE_LIMIT = 20_000;

export type NoahLinkPaste = {
  /** 足す分だけ。貼った順。 */
  added: NoahProfileLink[];
  /** もうある住所・貼った中で 2 回目の住所の数。 */
  repeated: number;
  /** 読めなかった行（使えない住所の行を含む）。画面に、そのまま出す。 */
  unread: string[];
  /** 上限（今のリンクと合わせて 12 個）を超えて、入らなかった分。 */
  over: NoahProfileLink[];
};

// 住所の終わりは、空白・かぎかっこ・日本語の句読点。
const ADDRESS = /https?:\/\/[^\s<>"「」『』、。]+/giu;
/** `javascript:`・`mailto:`・`ftp://` などの、使わない種類の住所。 */
const OTHER_ADDRESS = /(?:^|[\s([<"「])(?:[a-z][a-z0-9+.-]*:\/\/|(?:javascript|vbscript|data|mailto|tel|sms|file|blob|about|intent):)/iu;

/** 住所の後ろに付いた、文の印を取る。閉じかっこは、開きかっこが足りない時だけ取る。 */
function trimAddress(value: string) {
  let address = value;
  for (;;) {
    const last = address.at(-1);
    if (last && ',;\'*|】］'.includes(last)) address = address.slice(0, -1);
    else if (last === ')' && address.split(')').length > address.split('(').length) address = address.slice(0, -1);
    else if (last === ']' && address.split(']').length > address.split('[').length) address = address.slice(0, -1);
    else return address;
  }
}

function label(value: string) {
  let text = value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/gu, ' ')
    .replace(/^(?:[-*•・●▶►]\s+)+/u, '')
    // 題と住所の間の印（`題: 住所`・`題,住所`・`題（住所）`）だけを取る。題の中のかっこは残す。
    .replace(/^[\s,;:：|｜=)）>]+/u, '').replace(/[\s,;:：|｜="「『(（<→⇒–—-]+$/u, '');
  const markdown = /^\[(.*)\]$/u.exec(text);
  if (markdown) text = markdown[1];
  if (text.startsWith('"') && text.indexOf('"', 1) < 0) text = text.slice(1);
  text = text.trim();
  let cut = '';
  for (const char of text) {
    if (cut.length + char.length > NOAH_PROFILE_LINK_LABEL_LIMIT) break;
    cut += char;
  }
  return cut.trim();
}

/** 題が無い住所の名前。行き先のホスト名を使う。 */
function hostLabel(address: string) {
  try { return new URL(address).hostname.replace(/^www\./u, '').slice(0, NOAH_PROFILE_LINK_LABEL_LIMIT); } catch { return ''; }
}

/** 貼った文を読む。current は、もうあるリンク（公開中の物と、今の下書き）。同じ住所は足さない。 */
export function readNoahLinkPaste(text: string, current: readonly NoahProfileLink[]): NoahLinkPaste {
  const seen = new Set(current.map(link => link.url));
  const result: NoahLinkPaste = { added: [], repeated: 0, unread: [], over: [] };
  let title: string | null = null;
  const dropTitle = () => { if (title !== null) result.unread.push(title); title = null; };
  for (const raw of text.slice(0, NOAH_LINK_PASTE_LIMIT).split(/\r\n|[\n\r\u2028\u2029]/u)) {
    const line = raw.trim();
    if (!line) continue;
    const found = [...line.matchAll(ADDRESS)];
    if (!found.length || OTHER_ADDRESS.test(line.replace(ADDRESS, ''))) {
      // 使わない種類の住所の行は、題ごと捨てる（その題を、次の住所に付けない）。
      if (OTHER_ADDRESS.test(line)) { dropTitle(); result.unread.push(line); continue; }
      dropTitle();
      title = line;
      continue;
    }
    let from = 0;
    found.forEach((match, index) => {
      const address = trimAddress(match[0]);
      const before = label(line.slice(from, match.index));
      from = match.index + match[0].length;
      const after = found.length === 1 ? label(line.slice(from)) : '';
      let name = before;
      if (!name && index === 0 && title !== null) { name = label(title); title = null; }
      name ||= after || hostLabel(address);
      const parsed = parseNoahProfileLinks([{ label: name, url: address }]);
      if (!parsed) { result.unread.push(line); return; }
      const [link] = parsed;
      if (seen.has(link.url)) { result.repeated++; return; }
      seen.add(link.url);
      if (current.length + result.added.length >= NOAH_PROFILE_LINK_LIMIT) result.over.push(link);
      else result.added.push(link);
    });
    dropTitle();
  }
  dropTitle();
  return result;
}

/** 公開する並び。今のリンクは消さず、下書きを後ろに足す。12 個を超える時は null（黙って切らない）。 */
export function noahLinkPasteMerge(current: readonly NoahProfileLink[], draft: readonly NoahProfileLink[]): NoahProfileLink[] | null {
  const seen = new Set(current.map(link => link.url));
  return parseNoahProfileLinks([...current, ...draft.filter(link => !seen.has(link.url))]);
}
