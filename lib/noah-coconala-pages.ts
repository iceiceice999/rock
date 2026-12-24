/**
 * ココナラの公開募集の頁（一覧と 1 件）を、HTML から読む。営業の Agent（docs/services/noah-work-share.md）が使う。
 *
 * - 読む項目と class 名は、PR #11 の読み取り専用の探索（toolkits/noah-coconala/anicca/read_only.py）と同じ。
 *   2026-12-04 に公開の一覧と 1 件の頁を 1 回ずつ読み、class 名がまだ同じ事を確かめた。
 * - ここは通信しない。頁を取るのは呼ぶ側（運営の操作で 1 回ずつ読む経路・本人の Mac の探索・保存した模擬の頁）。
 * - 募集者の欄（本人確認・機密保持契約(NDA) の認証状況）は読まない。そこを本文に混ぜると、
 *   どの募集も「NDA がある」と読めてしまい、会社の外へ出せない仕事に見えるため。
 * - 項目の読み方（予算・日付・人数）は、今ある parseCoconalaPosting（lib/sky-gig-desk.ts）に任せる。
 */
import { parseCoconalaPosting, type GigPosting } from './sky-gig-desk.ts';

/** 1 頁の上限。PR #11 の探索と同じ 3,000,000 文字。 */
export const COCONALA_PAGE_LIMIT = 3_000_000;
export const COCONALA_BOARD_URL = 'https://coconala.com/requests';

const requestUrlPattern = /^https:\/\/coconala\.com\/requests\/([1-9][0-9]{0,11})(?:[?#].*)?$/u;
const hrefPattern = /^(?:https:\/\/coconala\.com)?\/requests\/([1-9][0-9]{0,11})\/?$/u;

export class CoconalaPageError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

type HtmlNode = { tag: string; classes: readonly string[]; attrs: ReadonlyMap<string, string>; children: (HtmlNode | string)[] };

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style']);
const NAMED: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text: string) {
  return text.replace(/&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]{2,8});/gu, (whole, code: string) => {
    if (code[0] !== '#') return NAMED[code.toLowerCase()] ?? whole;
    const value = code[1] === 'x' || code[1] === 'X' ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
    if (!Number.isInteger(value) || value <= 0 || value > 0x10ffff || (value >= 0xd800 && value <= 0xdfff)) return '�';
    return String.fromCodePoint(value);
  });
}

function readAttributes(source: string) {
  const attrs = new Map<string, string>();
  // 属性は「名前」「名前=値」「名前="値"」「名前='値'」。入れ子の繰り返しが無いので、長い入力でも線形に読む。
  for (const match of source.matchAll(/([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu)) {
    const name = match[1].toLowerCase();
    if (!attrs.has(name)) attrs.set(name, decodeEntities(match[2] ?? match[3] ?? match[4] ?? ''));
  }
  return attrs;
}

/**
 * 寛容な HTML の読み手。class と文字だけを取り出す。script・style の中身は捨てる。
 * 閉じ忘れは、同じ名前の開いた要素まで戻って閉じる（見つからない閉じタグは捨てる）。
 */
export function readHtml(html: string): HtmlNode {
  if (typeof html !== 'string' || html.length > COCONALA_PAGE_LIMIT)
    throw new CoconalaPageError('PAGE_SIZE', '公開ページが読み取り上限を超えています。');
  const lower = html.toLowerCase();
  const root: HtmlNode = { tag: '#root', classes: [], attrs: new Map(), children: [] };
  const stack: HtmlNode[] = [root];
  const text = (value: string) => {
    if (value) stack[stack.length - 1].children.push(decodeEntities(value));
  };
  let index = 0;
  while (index < html.length) {
    const open = html.indexOf('<', index);
    if (open < 0) {
      text(html.slice(index));
      break;
    }
    if (open > index) text(html.slice(index, open));
    if (html.startsWith('<!--', open)) {
      const end = html.indexOf('-->', open + 4);
      index = end < 0 ? html.length : end + 3;
      continue;
    }
    const next = html[open + 1];
    if (next === '!' || next === '?') {
      const end = html.indexOf('>', open);
      index = end < 0 ? html.length : end + 1;
      continue;
    }
    if (next === '/') {
      const end = html.indexOf('>', open);
      const name = /^[a-zA-Z][a-zA-Z0-9-]*/u.exec(html.slice(open + 2, end < 0 ? html.length : end))?.[0].toLowerCase();
      if (name) {
        for (let depth = stack.length - 1; depth > 0; depth--) {
          if (stack[depth].tag === name) {
            stack.length = depth;
            break;
          }
        }
      }
      index = end < 0 ? html.length : end + 1;
      continue;
    }
    // 開きタグの終わりを探す。引用符の中の「>」では終わらない。
    let cursor = open + 1, quote = '';
    while (cursor < html.length) {
      const char = html[cursor];
      if (quote) {
        if (char === quote) quote = '';
      } else if (char === '"' || char === "'") quote = char;
      else if (char === '>') break;
      cursor++;
    }
    const inner = html.slice(open + 1, cursor);
    const name = /^[a-zA-Z][a-zA-Z0-9-]*/u.exec(inner)?.[0].toLowerCase();
    if (!name) {
      text('<');
      index = open + 1;
      continue;
    }
    index = cursor + 1;
    if (RAW.has(name)) {
      const close = lower.indexOf(`</${name}`, index);
      const end = close < 0 ? -1 : html.indexOf('>', close);
      index = end < 0 ? html.length : end + 1;
      continue;
    }
    const attrs = readAttributes(inner.slice(name.length));
    const node: HtmlNode = {
      tag: name,
      classes: (attrs.get('class') ?? '').split(/\s+/u).filter(Boolean),
      attrs,
      children: [],
    };
    stack[stack.length - 1].children.push(node);
    if (!VOID.has(name) && !inner.trimEnd().endsWith('/')) stack.push(node);
  }
  return root;
}

/** 深い入れ子でも積み上げで回す（再帰で底を抜かない）。順番は文書の順。 */
function* walk(root: HtmlNode): Generator<HtmlNode> {
  const pending: HtmlNode[] = [root];
  while (pending.length) {
    const node = pending.pop()!;
    yield node;
    for (let i = node.children.length - 1; i >= 0; i--) {
      const child = node.children[i];
      if (typeof child !== 'string') pending.push(child);
    }
  }
}

function textOf(node: HtmlNode | undefined) {
  if (!node) return '';
  const parts: string[] = [];
  const pending: (HtmlNode | string)[] = [node];
  while (pending.length) {
    const item = pending.pop()!;
    if (typeof item === 'string') {
      parts.push(item);
      continue;
    }
    if (item.tag === 'br') {
      parts.push('\n');
      continue;
    }
    for (let i = item.children.length - 1; i >= 0; i--) pending.push(item.children[i]);
  }
  return parts
    .join(' ')
    .replace(/[^\S\n]+/gu, ' ')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim();
}

export const htmlText = textOf;
export const findHtml = (root: HtmlNode, test: (node: HtmlNode) => boolean) => { for (const node of walk(root)) if (test(node)) return node; return undefined; };

/** 題名・分野・予算のような短い項目は 1 行にする（頁の中の改行や子要素の区切りを空白 1 つに）。 */
const oneLine = (text: string) => text.replace(/\s+/gu, ' ').trim();
const hasClass = (node: HtmlNode, name: string) => node.classes.includes(name);
const first = (root: HtmlNode, name: string) => {
  for (const node of walk(root)) if (hasClass(node, name)) return node;
  return undefined;
};
const all = (root: HtmlNode, name: string) => [...walk(root)].filter((node) => hasClass(node, name));

export type CoconalaBoardCard = {
  requestId: string;
  url: string;
  title: string;
  category: string;
  budgetText: string;
  applicants: number | null;
  /** 一覧で「あと N 日」が出ている（まだ受け付けている）。 */
  open: boolean;
};

/** 公開の一覧（https://coconala.com/requests）のカードを読む。同じ募集は最初の 1 枚だけ。 */
export function readCoconalaBoard(html: string): CoconalaBoardCard[] {
  const page = readHtml(html);
  const cards = new Map<string, CoconalaBoardCard>();
  for (const card of all(page, 'c-searchItem')) {
    const titleNode = first(card, 'c-itemInfo_title');
    if (!titleNode) continue;
    const link = [...walk(titleNode)].find((node) => node.tag === 'a' && hrefPattern.test(node.attrs.get('href') ?? ''));
    const requestId = link ? hrefPattern.exec(link.attrs.get('href') ?? '')?.[1] : undefined;
    if (!requestId || cards.has(requestId)) continue;
    const applicants = /^(\d{1,5})$/u.exec(textOf(first(card, 'c-itemTileLine_emphasis-proposalCount')))?.[1];
    cards.set(requestId, {
      requestId,
      url: `${COCONALA_BOARD_URL}/${requestId}`,
      title: oneLine(textOf(titleNode)).slice(0, 200),
      category: oneLine(textOf(first(card, 'c-itemInfo_category'))).slice(0, 100),
      budgetText: oneLine(textOf(first(card, 'c-itemTileContent_inner-budget') ?? first(card, 'd-requestBudget_emphasis'))).slice(0, 100),
      applicants: applicants === undefined ? null : Number(applicants),
      open: /あと\s*\d+/u.test(textOf(first(card, 'c-itemTileContent_inner-remainingDays'))),
    });
  }
  return [...cards.values()];
}

export type CoconalaRequestPage = {
  requestId: string;
  url: string;
  title: string;
  category: string;
  budgetText: string;
  deliveryText: string;
  /** 締切日（例「2026年12月17日」）。読めなければ空。 */
  closesText: string;
  applicants: number | null;
  /** 頁に「あと N 日」が出ている（まだ受け付けている）。 */
  open: boolean;
  brief: string;
  remarks: string[];
  /** 募集者の発注率（%）。条件の判断には使わず、見せるだけ。 */
  orderRate: number | null;
};

/** 1 件の公開募集の頁を読む。URL は https://coconala.com/requests/<番号> だけを受ける。 */
export function readCoconalaRequest(html: string, url: string): CoconalaRequestPage {
  const requestId = requestUrlPattern.exec(url ?? '')?.[1];
  if (!requestId) throw new CoconalaPageError('PAGE_URL', 'ココナラの公開募集のURL（https://coconala.com/requests/番号）を指定してください。');
  const page = readHtml(html);
  const titleNode = first(page, 'c-requestTitle_heading') ?? [...walk(page)].find((node) => node.tag === 'h1');
  const title = oneLine(textOf(titleNode)).slice(0, 200);
  if (title.length < 2) throw new CoconalaPageError('PAGE_TITLE', '募集の題名を読み取れませんでした。頁の形が変わった可能性があります。');
  const rows = new Map<string, string>();
  for (const row of all(page, 'c-requestOutlineRow')) {
    const heading = oneLine(textOf(first(row, 'c-requestOutlineRow_heading')));
    if (!heading || rows.has(heading)) continue;
    const content = first(row, 'c-requestOutlineRow_content');
    rows.set(heading, oneLine(content ? textOf(content) : textOf(row).replace(heading, '')));
  }
  const deadline = rows.get('募集期限') ?? '';
  const status = rows.get('応募状況') ?? '';
  const brief = textOf(first(page, 'c-detailRowContentText')).slice(0, 12_000);
  if (!brief) throw new CoconalaPageError('PAGE_BRIEF', '募集内容を読み取れませんでした。頁の形が変わった可能性があります。');
  let orderRate: number | null = null;
  for (const column of all(page, 'c-infoRequesterTableColumn')) {
    if (textOf(first(column, 'c-infoRequesterTableColumn_heading')) !== '発注率') continue;
    const rate = /^(\d{1,3}(?:\.\d+)?)\s*%$/u.exec(textOf(first(column, 'c-infoRequesterTableColumn_body')));
    if (rate && Number(rate[1]) <= 100) orderRate = Number(rate[1]);
    break;
  }
  const applicants = /応募人数\s*(\d{1,5})/u.exec(status)?.[1];
  return {
    requestId,
    url: `${COCONALA_BOARD_URL}/${requestId}`,
    title,
    category: oneLine(textOf(first(page, 'c-requestTitle_category'))).slice(0, 100),
    budgetText: (rows.get('予算') ?? '').slice(0, 100),
    deliveryText: (rows.get('納品希望日') ?? '').slice(0, 100),
    closesText: /締切日\s*(\d{4}年\s*\d{1,2}月\s*\d{1,2}日)/u.exec(deadline)?.[1] ?? '',
    applicants: applicants === undefined ? null : Number(applicants),
    open: /あと\s*\d+/u.test(deadline),
    brief,
    remarks: all(page, 'c-detailRowContentRemark').map((node) => oneLine(textOf(node))).filter(Boolean).slice(0, 20),
    orderRate,
  };
}

/**
 * 読んだ頁を、判定に使う形（GigPosting）へ直す。項目の書き方は parseCoconalaPosting が読む「ラベル: 値」にそろえる。
 * 特記事項は本文の最後の 1 行に足す（AI の可否・分けてよいかの判断に入れるため）。
 */
export function postingFromCoconalaPage(page: CoconalaRequestPage): GigPosting {
  const lines = [`タイトル: ${page.title}`];
  if (page.category) lines.push(`カテゴリ: ${page.category}`);
  if (page.budgetText) lines.push(`予算: ${page.budgetText}`);
  if (page.deliveryText) lines.push(`納品希望日: ${page.deliveryText}`);
  if (page.closesText) lines.push(`締切日: ${page.closesText}`);
  if (page.applicants !== null) lines.push(`応募人数: ${page.applicants}`);
  lines.push('募集内容', page.brief);
  if (page.remarks.length) lines.push(`（特記事項）${page.remarks.join('・')}`);
  return parseCoconalaPosting({ id: `coconala_${page.requestId}`, text: lines.join('\n'), url: page.url });
}

/**
 * 公開の募集の頁を 1 回だけ読む（運営が「探す」を押した時。PR #11 の探索と同じく、ログインせず、公開の頁だけ）。
 * 読める URL は一覧と 1 件の頁だけ。リダイレクトは追わない。HTML 以外・上限を超える物は読まない。
 */
export async function readCoconalaPublicPage(url: string, fetcher: typeof fetch = fetch) {
  if (!/^https:\/\/coconala\.com\/requests(?:\/[1-9][0-9]{0,11})?$/u.test(url))
    throw new CoconalaPageError('PAGE_URL', 'ココナラの公開募集の一覧か、1 件の頁だけを読めます。');
  return readPublicGigHtml(url, 'ココナラ', fetcher);
}
/** 公開の頁を 1 回だけ GET する（URL の確かめは、呼ぶ側がする）。 */
export async function readPublicGigHtml(url: string, site: string, fetcher: typeof fetch = fetch) {
  const response = await fetcher(url, {
    method: 'GET',
    redirect: 'manual',
    headers: { Accept: 'text/html', 'User-Agent': 'Noah-ReadOnly/1.0' },
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status !== 200 || !(response.headers.get('content-type') ?? '').toLowerCase().startsWith('text/html'))
    throw new CoconalaPageError('PAGE_READ', `${site}の公開募集を読めませんでした。少し待つか、頁の文面を貼り付けてください。`);
  const reader = response.body?.getReader();
  if (!reader) throw new CoconalaPageError('PAGE_READ', `${site}の公開募集を読めませんでした。`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > COCONALA_PAGE_LIMIT) {
      await reader.cancel();
      throw new CoconalaPageError('PAGE_SIZE', '公開ページが読み取り上限を超えています。');
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of chunks) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  return new TextDecoder('utf-8').decode(bytes);
}

/**
 * 本人が開いた募集の頁から、文字をコピーして貼った物を読む。
 * 「募集内容についての質問」と「募集者情報」から下は捨てる（認証状況の「機密保持契約(NDA)」を、募集の条件と読まないため）。
 */
export function postingFromCoconalaText(input: { text: string; url: string }): GigPosting {
  const requestId = requestUrlPattern.exec(input?.url ?? '')?.[1];
  if (!requestId) throw new CoconalaPageError('PAGE_URL', 'ココナラの公開募集のURL（https://coconala.com/requests/番号）を指定してください。');
  if (typeof input.text !== 'string') throw new CoconalaPageError('PAGE_TEXT', '募集の文面を貼り付けてください。');
  const lines = input.text.split(/\r?\n/u);
  const stop = lines.findIndex((line) => /^\s*(?:募集内容についての質問|募集者情報)\s*$/u.test(line));
  const text = (stop < 0 ? lines : lines.slice(0, stop)).join('\n');
  return parseCoconalaPosting({ id: `coconala_${requestId}`, text, url: `${COCONALA_BOARD_URL}/${requestId}` });
}
