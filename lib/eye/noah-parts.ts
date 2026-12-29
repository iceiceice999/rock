/**
 * Eye が Noah の頁で選べる部品（docs/services/noah-eye.md の 3 章）。
 * - ホーム（/noah・/eye）: カード・案内カード・絞り込みのタブ・一覧の設定・並び（見本 2026-12-13 の sites/noah.js と同じ選び方）。
 * - Agent の詳細（/noah/agents/…・/noah/ready/agent・/noah?project=…）: 題名・説明・表紙・主な操作・節。
 * - どの頁でも: 頭の帯（ロゴ・学ぶ・検索・アカウント）と、下の帯。
 * - それ以外: 見出し・リンク・ボタン・画像・カードのようなまとまり・節を、汎用の部品として選べる（行き止まりの頁を作らない）。
 * 部品の鍵（key）は、頁の住所・種類・場所の手がかり（要素の名前・元の文字・同じ物の中の順番）から作る。
 * カードは data-agent-pin-id を使い、どの頁でも同じ鍵になる。Agent の詳細は、頁の名前に Agent の番号を足す（eyePageIn。R-noah-eye-20）。
 */
import { noahShortPageDestination } from '../../services/sky-web/noah-page-routes.mjs';
import { EYE_ALL_DETAILS, EYE_ORIGINAL_ATTRIBUTE, eyeAgentIdValid, eyeAgentUnknown, eyeBasePage, eyeIsDetail, type EyeOpType, type EyeTarget } from './ops.ts';

export type EyeT = (key: string, values?: Record<string, string | number>) => string;
export type EyePartDef = {
  type: string;
  sel: string;
  src: string | ((el: Element) => string);
  name: (el: Element, t: EyeT) => string;
  /** 構造の木での深さ。 */
  d: number;
  /** どの頁でも同じ部品（頭の帯など）。 */
  shared?: boolean;
  title?: (el: Element) => Element[];
  desc?: (el: Element) => Element[];
  movable?: boolean;
  /** 大きなまとまり（並び・帯・節）。中の見出しやボタンを押した時は、中の物を選ぶ。 */
  container?: boolean;
};
export type EyePart = { el: Element; type: string; src: string; d: number; key: string; page: string; movable: boolean; def: EyePartDef | null;
  name: string; title: Element[]; desc: Element[]; lead?: boolean;
  /** Agent の詳細の、名前か説明の所（R-noah-eye-20）。文字の変更は、一覧のカードと同じ鍵（key）で覚える。 */
  agent?: { key: string; type: 'rename' | 'describe' } };

export const EYE_REPO = 'https://github.com/iceiceice999/rock/blob/main/';
/** 部品の鍵を覚えておく印（探し直す時の近道。確かめてから使う）。 */
export const EYE_KEY_ATTRIBUTE = 'data-eye-k';

const textOf = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const first = (el: Element, sel: string) => textOf(el.querySelector(sel));
const all = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel));
const short = (value: string, n = 48) => value.length > n ? value.slice(0, n - 1) + '…' : value;
/** 元の文字（変えた後でも、変える前の文字）。 */
const originalText = (el: Element) => el.getAttribute(EYE_ORIGINAL_ATTRIBUTE) ?? textOf(el);

/** 住所を、操作の頁に直す。/eye と短い住所（/gemini など）は、行き先の頁。 */
export function eyePageOf(pathname: string): string {
  const path = (pathname || '/').split('?')[0].replace(/\/+$/, '') || '/';
  if (path === '/eye' || path === '/eye/preview') return '/noah';
  return (noahShortPageDestination(path)?.split('?')[0] ?? path) || '/';
}

/** Agent の詳細が、出している Agent の番号を書く印。番号は、一覧のカードの data-agent-pin-id と同じ物。 */
export const EYE_AGENT_ATTRIBUTE = 'data-noah-agent-id';
/** 詳細の外枠と、その番号。印が無い・形が合わない・2 つの違う番号がある時は null（どの Agent か分からない）。 */
function agentDetail(doc: Document): { id: string; main: Element } | null {
  const found = Array.from(doc.querySelectorAll(`main[${EYE_AGENT_ATTRIBUTE}]`)), id = found[0]?.getAttribute(EYE_AGENT_ATTRIBUTE) ?? '';
  return eyeAgentIdValid(id) && found.every(main => main.getAttribute(EYE_AGENT_ATTRIBUTE) === id) ? { id, main: found[0] } : null;
}
/** 詳細の、名前の所（最初の h1）と説明の所。パッケージの中の画面（components/noah-package-page.tsx）は、詳細の型とは別の説明の所を持つ。 */
const agentTitle = (main: Element) => Array.from(main.getElementsByTagName('h1')).slice(0, 1);
const agentDesc = (main: Element) => all(main, '[class*="_templateSummary_"], [data-noah-package] > p[class*="_summary_"]').slice(0, 1);
/** 今の画面での、頁の名前。Agent の詳細は、画面の印から読んだ番号を足す（R-noah-eye-20）。番号が読めない時は、住所だけ（公開できない名前）。 */
export function eyePageIn(page: string, doc: Document): string {
  if (page.includes('#')) return page;
  const own = eyeIsDetail(page);
  // ほかの物も出す住所（/noah など）は、詳細の外枠が出ている時だけ、詳細の頁の名前にする。番号が読めない時は `<住所>#`（公開できない名前）。
  if (!own && !(eyeIsDetail(page + '#') && doc.querySelectorAll(`main[${EYE_AGENT_ATTRIBUTE}], main[data-noah-fullscreen-detail]`).length)) return page;
  const detail = agentDetail(doc), name = detail ? `${page}#${detail.id}` : page;
  return own || (detail && eyeIsDetail(name)) ? name : page + '#';
}
/** 今の画面が、番号の分かる詳細の時の、その外枠と番号。 */
function agentOn(page: string, doc: Document) {
  const at = eyePageIn(page, doc);
  return eyeIsDetail(at) && !eyeAgentUnknown(at) ? agentDetail(doc) : null;
}

/** 頁の元のコード（推定）。分かっている頁は決まったファイル、ほかは `≈ ` を付けた推定。 */
export function eyePageSource(name: string): string {
  const page = eyeBasePage(name);
  if (page === '/noah' || page === '/') return 'app/noah/page.tsx';
  if (/^\/noah\/agents\/[^/]+$/.test(page)) return 'app/noah/agents/[id]/page.tsx';
  if (page === '/noah/ready/agent') return 'app/noah/ready/agent/page.tsx';
  if (page === '/noah/discover/agent') return 'app/noah/page.tsx'; // 旧住所の編集記録も現在の実装を指す。
  const segments = page.split('/').filter(Boolean).map(segment => /^[0-9a-f-]{16,}$/i.test(segment) || /^\d+$/.test(segment) || segment.length > 40 ? '[id]' : segment);
  return '≈ app/' + segments.join('/') + '/page.tsx';
}

const CARD = 'li[data-agent-pin-id]';
const cardTitle = (el: Element) => all(el, '[class*="_name_"], [class*="_wideCoverName_"], [class*="_mobileVideoName_"], [class*="_videoTitle_"] > strong:not([data-title-ja]), [class*="_still_"]');
/** カードの表紙（アイコンを重ねる所。components/noah-art-motion.tsx の NoahPinMotion）。 */
export const eyeCardCover = (el: Element) => all(el, '[data-noah-motion="pin"]').slice(0, 1);
const headerSrc = 'components/noah-shell.tsx';
const detailSrc = (el: Element) => el.closest('[data-noah-market-layout]') ? 'components/noah-market-detail.tsx' : 'components/noah-detail-template.tsx';

/** どの頁にもある部品（頭の帯と下の帯）。 */
const SHARED: EyePartDef[] = [
  { type: 'brand', sel: '[class*="_gridBrand_"]', src: headerSrc, name: el => first(el, 'strong') || 'Nöah', d: 2, shared: true, title: el => all(el, 'strong') },
  { type: 'link', sel: '[class*="_publicPrimaryNav_"] a', src: headerSrc, name: el => textOf(el), d: 2, shared: true, title: el => [el] },
  { type: 'button', sel: 'header[data-public-navigation] [class*="_trigger_"]', src: 'components/noah-global-search.tsx', name: (_el, t) => t('n.search'), d: 2, shared: true },
  { type: 'button', sel: '[class*="_feedControlsButton_"]', src: headerSrc, name: (_el, t) => t('n.options'), d: 2, shared: true },
  { type: 'button', sel: '[class*="_accountTrigger_"]', src: 'components/noah-account-menu.tsx', name: (_el, t) => t('n.account'), d: 2, shared: true },
  { type: 'bar', container: true, sel: '[class*="_mobileHomeNav_"]', src: headerSrc, name: (_el, t) => t('n.bar'), d: 1, shared: true },
  { type: 'header', container: true, sel: 'header[data-public-navigation]', src: headerSrc, name: (_el, t) => t('n.header'), d: 1, shared: true },
];

/** ホームの部品（見本の sites/noah.js と同じ選び方）。 */
const HOME: EyePartDef[] = [
  { type: 'card', sel: CARD, src: 'components/noah-agent-pin.tsx', name: el => el.querySelector('article')?.getAttribute('aria-label') || first(el, 'strong'), d: 2,
    title: cardTitle, desc: el => all(el, '[class*="_summary_"]').slice(0, 1), movable: true },
  { type: 'guide', sel: 'li[data-noah-howto]', src: 'components/noah-howto-card.tsx', name: (el, t) => first(el, 'h2') || t('n.howto'), d: 2, title: el => all(el, 'h2').slice(0, 1), movable: true },
  { type: 'tab', sel: '[class*="_timelineTabs_"] > *', src: 'components/noah-pin-home.tsx', name: el => textOf(el), d: 2, title: el => [el], movable: true },
  { type: 'menu', container: true, sel: '[class*="_timelineOptions_"]', src: 'components/noah-pin-home.tsx', name: (_el, t) => t('n.options'), d: 1 },
  { type: 'tabs', container: true, sel: '[class*="_timelineTabs_"]', src: 'components/noah-pin-home.tsx', name: (_el, t) => t('n.tabs'), d: 1 },
  { type: 'grid', container: true, sel: 'ul[data-agent-pin-grid]', src: 'components/noah-agent-pin.tsx', name: (_el, t) => t('n.grid'), d: 1 },
];

/** Agent の詳細の部品（components/noah-detail-template.tsx・components/noah-market-detail.tsx）。 */
const DETAIL: EyePartDef[] = [
  { type: 'title', sel: '[data-noah-fullscreen-detail] h1', src: detailSrc, name: el => textOf(el), d: 2, title: el => [el] },
  { type: 'summary', sel: '[data-noah-fullscreen-detail] [class*="_templateSummary_"]', src: detailSrc, name: el => short(textOf(el), 32), d: 2, desc: el => [el] },
  { type: 'cover', sel: '[data-noah-fullscreen-detail] section[class*="_screen_"]', src: detailSrc, name: (el, t) => el.getAttribute('aria-label') || t('n.cover'), d: 1 },
  { type: 'button', sel: '[class*="_templateAction_"] a, [class*="_templateAction_"] button, [data-noah-market-section="connect"] a, [data-noah-market-section="connect"] button', src: detailSrc, name: el => textOf(el) || el.getAttribute('aria-label') || '', d: 2, title: el => [el] },
  { type: 'section', container: true, sel: '[data-noah-fullscreen-detail] section, [data-noah-fullscreen-detail] details#noah-detail-more, [data-noah-market-section]', src: detailSrc,
    name: (el, t) => first(el, 'h2, h3, summary') || el.getAttribute('aria-label') || t('kind.section'), d: 1 },
  { type: 'detail', container: true, sel: 'main[data-noah-fullscreen-detail]', src: detailSrc, name: (_el, t) => t('n.detail'), d: 0 },
];

/** 汎用の部品（どの頁でも、上の表に無い物）。内側の物が先。 */
const GENERIC: Array<{ type: string; sel: string; d: number; test?: (el: Element) => boolean }> = [
  { type: 'image', sel: 'img, video, picture, canvas, svg[role="img"]', d: 3 },
  { type: 'heading', sel: 'h1, h2, h3, h4', d: 2 },
  { type: 'link', sel: 'a[href]', d: 2 },
  { type: 'button', sel: 'button, summary, [role="button"], [role="tab"], input[type="submit"]', d: 2 },
  { type: 'text', sel: 'p, label, figcaption, blockquote', d: 3 },
  // 2026-12-14: 札・数・名前など、p の外にある短い文字（span・strong・div など）も、文として選んで名前を変えられる。
  // リンク・ボタン・見出し・段落・カードの中の文字は、外側の物（開ける物・見出し）を選ぶので、ここでは取らない。
  { type: 'text', sel: 'span, strong, em, b, i, small, div, dt, dd, td, th, time, code, mark', d: 3, test: ownText },
  { type: 'block', sel: 'article, li, [role="listitem"], figure, form', d: 2 },
  { type: 'section', sel: 'section, details, nav, aside, header, footer, main', d: 1 },
];

export function eyePartDefs(page: string): EyePartDef[] {
  const defs = [...SHARED];
  if (page === '/noah') defs.unshift(...HOME);
  // Agent の詳細は、/noah/agents/…・/noah/ready/agent・/noah?project=… のどれでも同じ型（components/noah-detail-template.tsx）。
  // 選び方は詳細の印（data-noah-fullscreen-detail）の中だけに当たるので、どの頁でも表に入れておく。
  defs.unshift(...DETAIL);
  // カードは、ホームでなくても（検索の結果・保存・詳細の下など）同じ物として選べる。
  if (page !== '/noah') defs.unshift(HOME[0]);
  return defs;
}

/** 部品の鍵の手がかり: 要素の名前・元の文字（60 字まで）・同じ名前と文字の物の中の順番。 */
function locator(el: Element): { tag: string; text: string; n: number } {
  const tag = el.tagName.toLowerCase();
  const text = textKey(el);
  const doc = el.ownerDocument;
  let n = 0;
  for (const other of Array.from(doc.getElementsByTagName(tag))) { if (other === el) break; if (textKey(other) === text) n++; }
  return { tag, text, n };
}
function textKey(el: Element): string {
  if (el.tagName === 'IMG') return 'img:' + ((el as HTMLImageElement).alt || (el.getAttribute('src') ?? '').split('?')[0].split('/').pop() || '');
  return originalText(el).slice(0, KEY_TEXT);
}

// 「学ぶ」の規約は、本文の中も、それを隠せてしまう外側のまとまりも旧規約の保護対象。
const INLINE_TERMS = '[data-learn-guide="compute-sharing"]';
function touchesTerms(el: Element) {
  return !!(el.closest?.(INLINE_TERMS) || el.querySelector?.(INLINE_TERMS));
}

export function eyeKeyOf(el: Element, type: string, page: string, shared: boolean): string {
  if (type === 'card') return 'card:' + (el.getAttribute('data-agent-pin-id') ?? '');
  const { tag, text, n } = locator(el);
  const scope = page === '/noah/learn' && touchesTerms(el) ? '/noah/terms/compute-sharing' : shared ? '*' : page;
  return [scope, type, tag, n, text].join('|');
}

function makePart(el: Element, def: EyePartDef | null, type: string, d: number, page: string, t: EyeT, src: string): EyePart {
  const shared = !!def?.shared || type === 'card';
  const genericTitle = ['heading', 'link', 'button', 'text'].includes(type) ? [el] : [];
  const detail = shared ? null : agentOn(page, el.ownerDocument), at = shared ? page : eyePageIn(page, el.ownerDocument);
  const words = !detail ? null : agentTitle(detail.main).includes(el as HTMLHeadingElement) ? 'rename' : agentDesc(detail.main).includes(el) ? 'describe' : null;
  return {
    ...(detail && words ? { agent: { key: 'card:' + detail.id, type: words } } : {}),
    el, type, d, src, def, page: shared ? '*' : at, key: eyeKeyOf(el, def ? type : 'g:' + type, at, shared), movable: !!def?.movable,
    name: short((def ? def.name(el, t) : genericName(el, type, t)) || t('kind.' + type), 60),
    title: def ? def.title?.(el) ?? [] : genericTitle, desc: def?.desc?.(el) ?? [],
  };
}
function genericName(el: Element, type: string, t: EyeT): string {
  if (type === 'image') return (el as HTMLImageElement).alt || el.getAttribute('aria-label') || t('kind.image');
  if (type === 'section' || type === 'block') return first(el, 'h1, h2, h3, h4, strong, summary') || el.getAttribute('aria-label') || short(textOf(el), 30);
  return el.getAttribute('aria-label') && !textOf(el) ? el.getAttribute('aria-label') ?? '' : short(originalText(el), 40);
}
function genericSource(el: Element, page: string): string {
  if (el.closest('header[data-public-navigation], [class*="_mobileHomeNav_"]')) return headerSrc;
  if (el.closest('[data-noah-fullscreen-detail]')) return detailSrc(el);
  if (el.closest(CARD)) return 'components/noah-agent-pin.tsx';
  if (page === '/noah' && el.closest('ul[data-agent-pin-grid], [class*="_timelineTools_"]')) return 'components/noah-pin-home.tsx';
  return eyePageSource(page);
}

/**
 * 押した所から、部品を決める。Eye 自身の部品（host）の中なら null。何にも当たらなければ頁。
 * 1. 上へたどって、表の小さな部品（カード・タブ・題名など）があれば、それ（カードの中のリンクより、カードが先）。
 * 2. 無ければ、上へたどって、最初に当たった汎用の部品か、表の大きなまとまり（内側が先）。
 */
export function eyePartOf(node: Element | null, page: string, t: EyeT, host: Element | null): EyePart | null {
  const defs = eyePartDefs(page);
  const top = (n: Element) => n === n.ownerDocument.body || n === n.ownerDocument.documentElement;
  for (let n = node; n && !top(n); n = n.parentElement) {
    if (n === host) return null;
    for (const def of defs) if (!def.container && n.matches(def.sel)) return makePart(n, def, def.type, def.d, page, t, typeof def.src === 'string' ? def.src : def.src(n));
  }
  for (let n = node; n && !top(n); n = n.parentElement) {
    for (const def of defs) if (def.container && n.matches(def.sel)) return makePart(n, def, def.type, def.d, page, t, typeof def.src === 'string' ? def.src : def.src(n));
    for (const g of GENERIC) if (n.matches(g.sel) && (!g.test || g.test(n)) && visible(n)) return makePart(n, null, g.type, g.d, page, t, genericSource(n, page));
  }
  return eyePagePart(page, t, node?.ownerDocument ?? document);
}
export function eyePagePart(page: string, t: EyeT, doc: Document): EyePart {
  return { el: doc.body, type: 'page', d: 0, src: eyePageSource(page), def: null, page: eyePageIn(page, doc), key: 'page', movable: false, name: t('n.page'), title: [], desc: [] };
}
/** 自分の直下に文字がある、短い文字の要素か（開ける物・見出し・段落・カードの中は除く）。 */
const OUTER_TEXT = 'a[href], button, summary, [role="button"], [role="tab"], h1, h2, h3, h4, p, label, figcaption, blockquote, li[data-agent-pin-id]';
function ownText(el: Element): boolean {
  if (el.parentElement?.closest(OUTER_TEXT)) return false;
  let text = '';
  for (const child of Array.from(el.childNodes)) if (child.nodeType === 3) text += (child as Text).data;
  text = text.replace(/\s+/g, ' ').trim();
  return text.length > 0 && text.length <= 200 && el.children.length <= 4;
}
function visible(el: Element): boolean {
  const box = el as HTMLElement;
  return box.offsetWidth > 0 || box.offsetHeight > 0 || el.getClientRects().length > 0;
}

/** 鍵から、今の頁の部品を探す（当てる仕組み・EyeApplier の find）。 */
export function eyeFind(key: string, page: string, doc: Document): EyeTarget[] {
  if (key.startsWith('card:')) {
    const id = key.slice(5), detail = agentOn(page, doc);
    const cards: EyeTarget[] = Array.from(doc.querySelectorAll(`${CARD}[data-agent-pin-id="${cssEscape(id)}"]`)).map(el => ({ root: el, title: cardTitle(el), desc: all(el, '[class*="_summary_"]').slice(0, 1), cover: eyeCardCover(el) }));
    // 同じ Agent の詳細を開いている時は、カードで変えた名前と説明が、詳細の題と説明にも出る。
    return detail?.id === id ? [...cards, { root: detail.main, title: agentTitle(detail.main), desc: agentDesc(detail.main), wordsOnly: true }] : cards;
  }
  const [scope, type, tag, nText, ...rest] = key.split('|');
  if (!tag || (scope !== '*' && scope !== eyePageIn(page, doc) && !(scope === EYE_ALL_DETAILS && eyeIsDetail(eyePageIn(page, doc))))) return [];
  const text = rest.join('|'), n = Number(nText);
  const generic = type.startsWith('g:');
  // `*` の鍵で受けるのは、どの頁でも同じ部品だけ。ほかの部品を受けると、全部の Agent の詳細に効いてしまう（R-noah-eye-20）。
  if (generic && scope === '*') return [];
  const def = generic ? null : eyePartDefs(page).filter(candidate => candidate.type === type && (scope !== '*' || candidate.shared));
  if (def && !def.length) return [];
  const fits = (el: Element) => textKey(el) === text && (!def || def.some(candidate => el.matches(candidate.sel)));
  let found: Element | null = null;
  for (const marked of Array.from(doc.querySelectorAll(`[${EYE_KEY_ATTRIBUTE}]`))) if (marked.getAttribute(EYE_KEY_ATTRIBUTE) === key && fits(marked)) { found = marked; break; }
  if (!found) {
    let seen = 0;
    for (const el of Array.from(doc.getElementsByTagName(tag))) { if (textKey(el) !== text) continue; if (seen++ === n) { found = fits(el) ? el : null; break; } }
    if (found) found.setAttribute(EYE_KEY_ATTRIBUTE, key);
  }
  // 以前の「学ぶ」の鍵でも、公開済みの編集や端末内の試し書きを規約に当てない。
  if (!found || (page === '/noah/learn' && touchesTerms(found))) return [];
  const matched = def?.find(candidate => found!.matches(candidate.sel));
  const textual = generic && ['heading', 'link', 'button', 'text'].includes(type.slice(2));
  return [{ root: found, title: matched ? matched.title?.(found) ?? [] : textual ? [found] : [], desc: matched?.desc?.(found) ?? [] }];
}

/* ── 全員の画面へ出せない部品（R-noah-eye-18・docs/services/noah-eye.md の 5.8）。ここを変える時は、コードの変更として出す。 ── */

/** 出せない部品の種類。値は、画面の側の印（EYE_LOCK_ATTRIBUTE）に書く言葉。 */
export const EYE_LOCK_KINDS = ['price', 'destination', 'consent', 'money', 'identity', 'caution', 'signin', 'connect', 'confirm', 'what', 'where'] as const;
export type EyeLockKind = typeof EYE_LOCK_KINDS[number];
/** unknown: 下の表に無い、または中身が分からない部品。種類は分からないが、出さない。 */
export type EyeLock = EyeLockKind | 'unknown';
/** 画面の部品に付ける印（例: data-eye-lock="connect"）。印の付いた要素と、その中の全部が、出せない部品になる。 */
export const EYE_LOCK_ATTRIBUTE = 'data-eye-lock';

/** 部品の鍵に入る、元の文字の長さ（textKey と同じ）。これより長い文字は、鍵からは続きが分からない。 */
const KEY_TEXT = 60;
/**
 * 元の文字から種類を決める表（日本語・英語・中国語・韓国語・スペイン語・アラビア語）。上から順に見る。
 * 鍵の中の文字は、当てる時に本物の部品の文字と照らすので、ごまかした文字の鍵は、どの部品にも当たらない。
 */
const LOCK_WORDS: ReadonlyArray<readonly [EyeLockKind, RegExp]> = [
  ['signin', /サインイン|ログイン|\b(?:sign|log)[ -]?in\b|登录|로그인|inicia(?:r)? sesión|تسجيل الدخول|سجّل الدخول/i],
  ['identity', /本人確認|身分証|\bidentity (?:documents?|verification|check)\b|\bID document\b|verify your identity|身份(?:验证|证明)|본인 확인|documentos? de identidad|الهوية/i],
  ['consent', /同意|規約|利用条件|\b(?:consent|agree|agreement|terms)\b|条款|使用条件|동의|이용 조건|\b(?:acept(?:o|ar)|consentimiento|condiciones)\b|موافق|شروط/i],
  ['destination', /送信先|送り先|宛先|[へに]送(?:信|ら|り|る|っ)|\b(?:(?:sends?|sent|sending) (?:only )?to|destination|recipient)\b|发送[至到给]|发送目标|전송 대상|받는 사람|(?:로|에게?) (?:전송|보내|보냅)|\b(?:destino|destinatario|(?:envía|envían|enviar|enviará|enviarán|enviad[oa]s?) al?)\b|الوجهة|(?:إرسال|يرسل|ترسل|تُرسل|يُرسل|سيُرسل|ستُرسل)[^.]{0,40} إلى/i],
  ['what', /何が届く|届くもの|返る項目|\bwhat (?:you(?:'ll| will)? (?:receive|get)|arrives)\b|\bexample result\b|\breturned fields\b|你会收到|成果示例|返回的字段|받는 것|결과 예시|반환 항목|qué recibirás|ejemplo de resultado|campos devueltos|ما ستستلمه|مثال على النتيجة|الحقول المُعادة/i],
  ['where', /どこに届く|どこへ届く|どこまで届く|受け取る場所|届く(?:所|先|場所)|に届きます|\bwhere (?:to find it|it arrives|you receive)\b|接收位置|받는 곳|dónde lo recibirás|مكان الاستلام/i],
  ['caution', /注意|警告|\b(?:warning|caution)\b|주의|경고|\badvertencia\b|تحذير/i],
  ['price', /[¥￥€£₩]\s*[\d０-９]|\$\s?\d|[\d０-９]\s*円|（円）|\(円\)|値段|価格|料金|手数料|無料|\d\s*(?:yen|JPY|USD)\b|\((?:yen|yenes)\)|\b(?:prices?|pricing|fees?|costs?|free)\b|价格|费用|免费|日元|가격|요금|무료|\b(?:precios?|tarifa|gratis|yenes)\b|السعر|رسوم|مجان/i],
  ['money', /お金|支払|払い|入金|送金|振込|出金|着金|残高|請求|返金|代金|決済|売上|\b(?:pay|pays|paid|payments?|payouts?|money|refunds?|balance|billing|earnings?|revenue)\b|支付|付款|余额|退款|지불|결제|잔액|환불|\b(?:pagas?|pagos?|saldo|reembolso|dinero)\b|تدفع|الدفع|رصيد/i],
];
/** 値だけの文字（数字と通貨だけ・ホスト名や URL やメールの形だけ）。言葉が無いので、値段か送信先かもしれない。種類は決められないので、unknown として断る。 */
const VALUE_ONLY = [
  /^(?=.*[\p{Nd}\p{Sc}])(?:[\p{Nd}\p{Sc}\p{Cf}\s.,٫٬+\-−–~〜/()（）]|JPY?|USD?|EUR|GBP|CNY?|KRW)+$/u,
  /^(?:(?:https?|wss?|mailto):\S+|[^\s@]+@[^\s@]+|(?:[\p{L}\p{Nd}_-]+\.)+\p{L}[\p{L}\p{Nd}-]+\.?(?::\d+)?(?:[/?#]\S*)?|localhost(?::\d+)?(?:\/\S*)?)$/iu,
];
/** ボタンとリンクだけで見る言葉（見出しや文の「接続」は、つなぐボタンではない）。 */
const LOCK_PRESS_WORDS: ReadonlyArray<readonly [EyeLockKind, RegExp]> = [
  ['connect', /つなぐ|つなげる|つなぎ直|接続|連携|\bconnect\b|连接|연결|\bconectar\b|ربط|اتصل/i],
  ['confirm', /確かめる|確認|実行する|送信|送る|頼む|依頼する|申し込|買う|購入|売る|承認|\b(?:confirm|send|submit|buy|sell|order|approve)\b|确认|发送|购买|확인|보내기|구매|\b(?:confirmar|enviar|comprar)\b|تأكيد|إرسال|شراء/i],
];
/** お金・同意・本人確認のための頁。その頁の部品は、文字によらず全部出せない（Eye の「ページ」の 9 頁と Agent の詳細は入れない）。 */
const LOCK_PAGES: ReadonlyArray<readonly [string, EyeLockKind]> = [
  ['/noah/esim', 'price'], ['/noah/billing', 'money'], ['/noah/purchases', 'money'], ['/noah/teikibin', 'money'], ['/noah/first-earning', 'money'],
  ['/noah/market', 'money'], ['/noah/registration', 'consent'], ['/noah/terms', 'consent'],
];
/**
 * 鍵の中の種類ごとの表。ここに無い種類と、合わない要素の名前は、断る。
 * open: 選び方が決まっていて、出せる部品（当てる時に、選び方に合うかをもう一度見る）。text・press: 元の文字で決める。
 * box: まとまり。中の文字が全部分かる時だけ、隠せる。closed: 中に出せない部品がいつもある、隠せないまとまり。
 */
const PART_TABLE = new Map<string, { rule: 'open' | 'text' | 'press' | 'box' | 'closed'; tags?: RegExp }>([
  ['guide', { rule: 'open' }], ['tab', { rule: 'open' }], ['menu', { rule: 'open' }], ['tabs', { rule: 'open' }], ['grid', { rule: 'open' }], ['bar', { rule: 'open' }],
  ['brand', { rule: 'open' }], ['title', { rule: 'open' }], ['summary', { rule: 'open' }], ['cover', { rule: 'open' }],
  ['link', { rule: 'text' }], ['button', { rule: 'text' }], ['section', { rule: 'box' }], ['header', { rule: 'closed' }], ['detail', { rule: 'closed' }],
  ['g:heading', { rule: 'text', tags: /^h[1-4]$/ }], ['g:image', { rule: 'text', tags: /^(?:img|video|picture|canvas|svg)$/ }],
  ['g:link', { rule: 'press', tags: /^a$/ }], ['g:button', { rule: 'press', tags: /^(?:button|summary|input|a|div|span|li)$/ }],
  // 表の値（dt・dd・td・th）は、値段や送信先の値がそのまま入る所で、値だけでは種類が分からない。だから、入れない。
  ['g:text', { rule: 'text', tags: /^(?:p|label|figcaption|blockquote|span|strong|em|b|i|small|div|time|code|mark)$/ }],
  ['g:block', { rule: 'box', tags: /^(?:article|li|div|figure|form)$/ }], ['g:section', { rule: 'box', tags: /^(?:section|details|nav|aside|header|footer|main)$/ }],
]);

/** 元の文字から、出せない種類を引く。press は、ボタンとリンクの時。 */
export function eyeTextLock(text: string, press = false): EyeLock | null {
  for (const [kind, words] of press ? [...LOCK_WORDS, ...LOCK_PRESS_WORDS] : LOCK_WORDS) if (words.test(text)) return kind;
  return VALUE_ONLY.some(form => form.test(text.trim())) ? 'unknown' : null;
}
/** 鍵の中の文字が上限いっぱいで、続きがあるかもしれない時、その文字を返す。そうでない時は null。絵の説明（img の alt）は、切らずに鍵へ入る。 */
export function eyeKeyCut(key: string): string | null {
  const [, part, tag, , ...rest] = key.split('|'), text = rest.join('|'), rule = PART_TABLE.get(part ?? '')?.rule;
  return (rule === 'text' || rule === 'press' || rule === 'box') && tag !== 'img' && text.length >= KEY_TEXT ? text : null;
}
/**
 * 部品の鍵から、全員の画面へ出せない種類を引く（サーバーとブラウザの両方が使う。DOM を使わない）。出せる時は null。
 * 決めるのは鍵の形と、鍵の中の元の文字だけ。ブラウザが送る種類（kind）は見ない。頼み（request）は、画面を変えないので、いつも null。
 */
export function eyeKeyLock(key: string, type: EyeOpType): EyeLock | null {
  if (type === 'request') return null;
  if (key === 'page') return type === 'appearance' ? null : 'unknown';
  if (/^card:./.test(key)) return null;
  const [scope, part, tag, n, ...rest] = key.split('|');
  const row = PART_TABLE.get(part ?? '');
  if (!row || !rest.length || !tag || !/^\d+$/.test(n) || !(scope === '*' || scope.startsWith('/')) || (row.tags && !row.tags.test(tag))) return 'unknown';
  const base = eyeBasePage(scope), page = LOCK_PAGES.find(([path]) => base === path || base.startsWith(path + '/'));
  if (page) return page[1];
  if (row.rule === 'open') return null;
  // 頁の中の「button」は、詳細の主な操作（つなぐ・利用条件）だけ。頭の帯の button は、頁が `*`。
  if (part === 'button' && scope !== '*') return 'connect';
  const text = rest.join('|').replace(/^img:/, ''), lock = eyeTextLock(text, row.rule === 'press');
  // 絵の説明がファイルの名前だけの時は、値ではない。
  if (lock && !(lock === 'unknown' && part === 'g:image')) return lock;
  if (row.rule === 'closed') return type === 'hide' ? 'unknown' : null;
  // 長い文字は、鍵に全部は入らない。続きに値段や送信先があるかもしれないので、隠す操作は断る。文字の無いまとまりも、中が分からないので断る。
  if (type === 'hide' && (eyeKeyCut(key) !== null || (!text && (row.rule === 'box' || tag === 'div')))) return 'unknown';
  // 文字の無いボタンやリンク（絵だけ）は、何のボタンかが分からない。
  if (!text && part.startsWith('g:') && part !== 'g:image' && row.rule !== 'box') return 'unknown';
  return null;
}
const lockAt = (el: Element): EyeLock => { const kind = el.getAttribute(EYE_LOCK_ATTRIBUTE) as EyeLockKind; return EYE_LOCK_KINDS.includes(kind) ? kind : 'unknown'; };
const LOCKED = `[${EYE_LOCK_ATTRIBUTE}]`;
/**
 * 画面の印と、部品の本物の全文から、その部品にその操作を当ててはいけない理由を引く。当ててよい時は null。
 * 全文を見るのは、鍵の表で「文字で決める」部品とまとまりだけ（カード・題名・説明などは、選び方で決まる）。だから、印の付け忘れや、鍵に入り切らない続きでも止まる。
 */
export function eyeTargetLock(target: EyeTarget, type: EyeOpType, key = ''): EyeLock | null {
  if (type === 'request' || type === 'appearance' || (target.wordsOnly && type !== 'rename' && type !== 'describe')) return null;
  if (touchesTerms(target.root)) return 'consent';
  const outer = target.root.closest(LOCKED);
  if (outer) return lockAt(outer);
  // 中に印の付いた部品がある時、隠すと一緒に消え、文字を変えると一緒に書き換わる。カードを隠すのは、Agent を一覧から外す操作なので、別。
  const inside = type === 'hide' ? (target.root.matches(CARD) ? [] : [target.root]) : type === 'rename' ? target.title ?? [] : type === 'describe' ? target.desc ?? [] : [];
  for (const el of inside) { const found = el.closest(LOCKED) ?? el.querySelector(LOCKED); if (found) return lockAt(found); }
  const part = key.split('|')[1] ?? '', rule = PART_TABLE.get(part)?.rule;
  if (part === 'g:image' || (rule !== 'text' && rule !== 'press' && rule !== 'box')) return null;
  // 鍵と同じく、Eye が変える前の元の文字で見る。
  return eyeTextLock(originalText(target.root), rule === 'press');
}
/** Eye で選んだ部品に、その操作をして、全員の画面へ出せるか。出せる時は null（鍵の表と、画面の印の両方を見る）。 */
export function eyePartLock(part: Pick<EyePart, 'el' | 'key' | 'title' | 'desc'>, type: EyeOpType): EyeLock | null {
  return eyeTargetLock({ root: part.el, title: part.title, desc: part.desc }, type, part.key) ?? eyeKeyLock(part.key, type);
}

function cssEscape(value: string) {
  return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : value.replace(/["\\]/g, '\\$&');
}

/** Eye の帯の「ページ」で選べる Noah の頁（2026-12-14。押して進むだけで、ほかの頁へ行けるように）。 */
export const EYE_PAGES: ReadonlyArray<{ href: string; ja: string; en: string }> = [
  { href: '/noah', ja: 'ホーム', en: 'Home' },
  { href: '/noah/learn', ja: '学ぶ', en: 'Learn' },
  { href: '/noah/saved', ja: '保存したもの', en: 'Saved' },
  { href: '/noah/activity', ja: '活動', en: 'Activity' },
  { href: '/noah/learn?guide=help', ja: '使い方', en: 'Help' },
  { href: '/noah/devices', ja: '端末', en: 'Devices' },
  { href: '/noah/network', ja: '接続', en: 'Connections' },
  { href: '/noah/preferences', ja: '設定', en: 'Settings' },
  { href: '/noah/engineering', ja: '作る', en: 'Build' },
];
/** Agent の詳細の頁か（決め方は lib/eye/ops.ts）。 */
export { eyeIsDetail };
/** 頁の短い名前（帯の「ページ」と、変更の一覧に出す）。Agent の詳細は番号も出す。表に無い頁は、住所の最後の部分。 */
export function eyePageName(page: string, lang: 'en' | 'ja'): string {
  const known = EYE_PAGES.find(entry => entry.href === page);
  if (known) return known[lang];
  if (page === EYE_ALL_DETAILS) return lang === 'ja' ? '全部の Agent の詳細' : 'Every Agent detail';
  if (eyeIsDetail(page)) return (lang === 'ja' ? 'Agent の詳細' : 'Agent detail') + (page.includes('#') ? ` · ${short(page.slice(page.indexOf('#') + 1), 32)}` : '');
  const last = page.split('/').filter(Boolean).pop() ?? '';
  return last.length > 24 ? last.slice(0, 23) + '…' : last || (lang === 'ja' ? 'ホーム' : 'Home');
}

/** 構造の木: 頁、表の部品（読む順）、見出しと節。多すぎる時は 240 まで。 */
export function eyeAllParts(page: string, t: EyeT, doc: Document, shown: (el: Element) => boolean): EyePart[] {
  const out: EyePart[] = [eyePagePart(page, t, doc)];
  const defs = eyePartDefs(page);
  const seen = new Set<Element>();
  const selector = [...defs.map(def => def.sel), 'h1, h2, h3, main section'].join(', ');
  const firstCard = doc.querySelector(CARD);
  for (const el of Array.from(doc.querySelectorAll(selector))) {
    if (seen.has(el) || el.closest('#eye-host') || !(shown(el) || el.hasAttribute('data-eye-gone'))) continue;
    seen.add(el);
    const def = defs.find(candidate => el.matches(candidate.sel));
    const part = def ? makePart(el, def, def.type, def.d, page, t, typeof def.src === 'string' ? def.src : def.src(el))
      : makePart(el, null, /^H\d$/.test(el.tagName) ? 'heading' : 'section', /^H\d$/.test(el.tagName) ? 2 : 1, page, t, genericSource(el, page));
    if (part.type === 'card' && el === firstCard) part.lead = true;
    out.push(part);
    if (out.length >= 240) break;
  }
  return out;
}

/** 案内が指す部品（鍵で）。無ければ代わり。 */
const TOUR_KEYS: Record<string, { sel: string; alt?: string }> = {
  howto: { sel: 'li[data-noah-howto]', alt: 'ul[data-agent-pin-grid]' },
  card: { sel: CARD },
  tabs: { sel: '[class*="_timelineTabs_"]', alt: '[class*="_feedControlsButton_"]' },
};
export function eyeTourTarget(key: string, doc: Document, shown: (el: Element) => boolean): Element | null {
  const k = TOUR_KEYS[key];
  if (!k) return null;
  const find = (sel: string) => Array.from(doc.querySelectorAll(sel)).find(shown) ?? null;
  return find(k.sel) ?? (k.alt ? find(k.alt) : null);
}

/** Spider の数（読むだけ）: [合格か, 言葉の鍵, 値, 問題の数]。
 *  問題の数は帯の印に使う。まだ読み込んでいない画像（下の方の遅れて読む物）と、画面に出ていない表紙は、問題に数えない。 */
export function eyeSpider(doc: Document, origin: string): Array<[boolean, string, string | number, number]> {
  const q = (sel: string) => Array.from(doc.querySelectorAll(sel)).filter(el => !el.closest('#eye-host'));
  const cards = q(CARD), covers = q(`${CARD} canvas`) as HTMLCanvasElement[], images = q('img') as HTMLImageElement[], links = q('a[href]') as HTMLAnchorElement[];
  const loaded = images.filter(image => image.complete && image.naturalWidth > 0);
  const safe = links.filter(link => link.href.startsWith(origin) || link.href.startsWith('https://') || link.getAttribute('href')?.startsWith('#') || link.href.startsWith('mailto:'));
  const blank = covers.filter(canvas => !canvas.dataset.painted && canvas.getClientRects().length > 0);
  const broken = images.filter(image => image.complete && image.naturalWidth === 0 && !!image.currentSrc);
  return [
    [true, 'sp.cards', cards.length, 0],
    [covers.every(canvas => canvas.dataset.painted), 'sp.covers', `${covers.filter(canvas => canvas.dataset.painted).length} / ${covers.length}`, blank.length],
    [loaded.length === images.length, 'sp.images', `${loaded.length} / ${images.length}`, broken.length],
    [safe.length === links.length, 'sp.links', `${safe.length} / ${links.length}`, links.length - safe.length],
    [true, 'sp.headings', q('h1, h2, h3').length, 0],
  ];
}

/** 部品の言葉（種類と名前）。 */
export const EYE_PART_STRINGS: Record<'en' | 'ja', Record<string, string>> = {
  en: {
    'kind.card': 'Card', 'kind.guide': 'Guide', 'kind.tab': 'Tab', 'kind.menu': 'Menu', 'kind.brand': 'Brand', 'kind.link': 'Link', 'kind.button': 'Button', 'kind.bar': 'Tab bar',
    'kind.tabs': 'Group', 'kind.grid': 'Grid', 'kind.header': 'Header', 'kind.page': 'Page', 'kind.title': 'Title', 'kind.summary': 'Description', 'kind.cover': 'Cover',
    'kind.section': 'Section', 'kind.detail': 'Detail', 'kind.heading': 'Heading', 'kind.image': 'Image', 'kind.text': 'Text', 'kind.block': 'Block',
    'n.howto': 'New to Noah?', 'n.options': 'List options', 'n.search': 'Search', 'n.account': 'Account', 'n.bar': 'Home, Search, Save', 'n.tabs': 'Filter tabs', 'n.grid': 'Agent grid',
    'n.header': 'Header', 'n.page': 'This page', 'n.cover': 'Cover', 'n.detail': 'Agent detail',
    'op.light': 'Switch to light appearance', 'op.dark': 'Switch to dark appearance', 'op.c4': 'Four columns', 'op.c5': 'Five columns', 'op.c3': 'Three columns', 'op.c0': 'Columns back to automatic',
    'ap.light': 'light', 'ap.dark': 'dark', 'ap.did.light': 'Appearance set to light', 'ap.did.dark': 'Appearance set to dark', 'ap.already.light': 'Already light', 'ap.already.dark': 'Already dark',
    'cols.did': 'Grid set to {n} columns', 'cols.didAuto': 'Grid columns back to automatic', 'cols.n': '{n} columns', 'cols.auto': 'automatic',
    'sp.cards': 'Agent cards on the page', 'sp.covers': 'Covers drawn by the cover painter', 'sp.images': 'Images loaded', 'sp.links': 'Links that stay on this site or use https', 'sp.headings': 'Headings',
  },
  ja: {
    'kind.card': 'カード', 'kind.guide': '案内カード', 'kind.tab': 'タブ', 'kind.menu': 'メニュー', 'kind.brand': 'ロゴ', 'kind.link': 'リンク', 'kind.button': 'ボタン', 'kind.bar': 'タブバー',
    'kind.tabs': 'まとまり', 'kind.grid': '並び', 'kind.header': 'ヘッダー', 'kind.page': 'ページ', 'kind.title': '題名', 'kind.summary': '説明', 'kind.cover': '表紙',
    'kind.section': '節', 'kind.detail': '詳細', 'kind.heading': '見出し', 'kind.image': '画像', 'kind.text': '文', 'kind.block': 'まとまり',
    'n.howto': 'はじめての方へ', 'n.options': '一覧の設定', 'n.search': '検索', 'n.account': 'アカウント', 'n.bar': 'ホーム・検索・保存', 'n.tabs': '絞り込みのタブ', 'n.grid': 'Agent の並び',
    'n.header': 'ヘッダー', 'n.page': 'このページ', 'n.cover': '表紙', 'n.detail': 'Agent の詳細',
    'op.light': '明るい見た目にする', 'op.dark': '暗い見た目にする', 'op.c4': '4 列にする', 'op.c5': '5 列にする', 'op.c3': '3 列にする', 'op.c0': '列の数を自動に戻す',
    'ap.light': '明るい', 'ap.dark': '暗い', 'ap.did.light': '見た目を明るくしました', 'ap.did.dark': '見た目を暗くしました', 'ap.already.light': 'もう明るい見た目です', 'ap.already.dark': 'もう暗い見た目です',
    'cols.did': '並びを {n} 列にしました', 'cols.didAuto': '並びの列の数を自動に戻しました', 'cols.n': '{n} 列', 'cols.auto': '自動',
    'sp.cards': 'ページにある Agent のカード', 'sp.covers': '表紙を描く仕組みが描いた表紙', 'sp.images': '読み込めた画像', 'sp.links': 'このサイトの中か https のリンク', 'sp.headings': '見出し',
  },
};
