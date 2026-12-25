/**
 * Eye の「操作の並び」と、それを頁に当てる仕組み（docs/services/noah-eye.md の 2 章）。
 *
 * 変えた事は、HTML ではなく、操作の並び（EyeOp[]）として、この端末の localStorage にだけ残す。
 * 頁の部品は React が描き直すので、DOM を直接書き換えるだけでは消える。そこで当てる仕組み（EyeApplier）は、
 * 並びから「その部品のあるべき形」を計算し、描き直しのたびに同じ形を当て直す。取り消すと、覚えておいた元の形に戻す。
 * 書き込みは、毎回「今の形とあるべき形が違う所だけ」なので、自分の書き込みで自分が呼ばれ続ける事はない。
 *
 * この file は DOM の型だけを使い、document や window に直接さわらない（試験で、作り物の部品を渡せるように）。
 * 段 2（本番へ反映する）では、同じ EyeOp をそのまま保存できる形にしてある（id・時刻・頁・鍵・種類・中身・元の値）。
 */

import { eyeIconValid } from './icons.ts';

export const EYE_OPS_STORAGE_KEY = 'noah.eye.ops';
export const EYE_OPS_VERSION = 1;
/** 1 件の文字の上限（docs/services/noah-eye.md の 2 章）。 */
export const EYE_TEXT_LIMIT = 200;
export const EYE_REQUEST_LIMIT = 600;
/** この端末に残す操作の数の上限。古い物から消える。 */
export const EYE_OPS_LIMIT = 300;

export type EyeOpType = 'rename' | 'describe' | 'hide' | 'move' | 'layout' | 'appearance' | 'icon' | 'request';

export type EyeOp = {
  /** この端末の中で一意の番号。 */
  id: string;
  /** 作った時刻（ミリ秒）。 */
  at: number;
  type: EyeOpType;
  /** 部品の鍵（eyeKey）。appearance は頁全体なので `page`。 */
  key: string;
  /** 当てる頁（`/noah` など実際の住所。Agent の詳細は `<住所>#<Agent の番号>`、全部の詳細は EYE_ALL_DETAILS）。`*` はどの頁でも（カード・頭の帯など）。 */
  page: string;
  /** 部品の種類（card・tab・heading…）と、変える前の名前。表示と作業票のため。 */
  kind: string;
  name: string;
  /** 元のコードのファイル（分かる時）。推定の時は先頭に `≈ `。 */
  src: string;
  /** rename・describe: 新しい文字。move: `front` | `end`。layout: 列の数。appearance: `light` | `dark`。icon: 今ある絵の番号（lib/eye/icons.ts）。request: 頼んだ文。 */
  value?: string;
  /** 変える前の値（作業票と段 2 のため。当てる時は使わない）。 */
  before?: string;
  /** 全員の画面へ出せない部品の種類（R-noah-eye-18。この端末で変えた時に、画面の印から決める）。ある時は、公開に入れない。 */
  lock?: string;
};

export type EyeOpInput = Omit<EyeOp, 'id' | 'at'>;

/** 文字を 1 行に整え、上限で切る。HTML として扱わない（当てる時は Text の data に入れる）。 */
export function eyeCleanText(value: string, limit = EYE_TEXT_LIMIT): string {
  const printable = Array.from(value, ch => { const code = ch.charCodeAt(0); return code < 32 || code === 127 ? ' ' : ch; }).join('');
  return printable.replace(/\s+/g, ' ').trim().slice(0, limit);
}

const TYPES: readonly EyeOpType[] = ['rename', 'describe', 'hide', 'move', 'layout', 'appearance', 'icon', 'request'];
function validOp(value: unknown): value is EyeOp {
  if (!value || typeof value !== 'object') return false;
  const op = value as Record<string, unknown>;
  const text = (field: string, limit: number, optional = false) => (optional && op[field] === undefined) || (typeof op[field] === 'string' && (op[field] as string).length <= limit);
  if (!TYPES.includes(op.type as EyeOpType) || !text('id', 80) || typeof op.at !== 'number' || !text('key', 400) || !text('page', 400)
    || !text('kind', 40) || !text('name', 400) || !text('src', 300) || !text('value', EYE_REQUEST_LIMIT, true) || !text('before', 2000, true) || !text('lock', 40, true)) return false;
  if (op.type === 'move') return op.value === 'front' || op.value === 'end';
  if (op.type === 'layout') return /^[0-6]$/.test(String(op.value));
  if (op.type === 'appearance') return op.value === 'light' || op.value === 'dark';
  if (op.type === 'icon') return eyeIconValid(op.value);
  if (op.type === 'rename' || op.type === 'describe') return typeof op.value === 'string' && op.value.length <= EYE_TEXT_LIMIT;
  return true;
}

/** 保存した文字から並びを読む。壊れた行は捨てる。 */
export function parseEyeOps(raw: string | null | undefined): EyeOp[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw) as { v?: number; ops?: unknown[] } | null;
    if (!value || value.v !== EYE_OPS_VERSION || !Array.isArray(value.ops)) return [];
    return value.ops.filter(validOp).slice(-EYE_OPS_LIMIT);
  } catch { return []; }
}
export function serializeEyeOps(ops: readonly EyeOp[]): string {
  return JSON.stringify({ v: EYE_OPS_VERSION, ops: ops.slice(-EYE_OPS_LIMIT) });
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

/** 操作の並び。足す・最後を取り消す・全部消す。変わるたびに保存して、聞いている人に知らせる。 */
export class EyeOpsStore {
  private list: EyeOp[];
  private listeners = new Set<() => void>();
  private count = 0;
  private storage: StorageLike | null;
  private clock: () => number;
  constructor(storage: StorageLike | null, clock: () => number = Date.now) {
    this.storage = storage;
    this.clock = clock;
    let raw: string | null = null;
    try { raw = storage?.getItem(EYE_OPS_STORAGE_KEY) ?? null; } catch { raw = null; }
    this.list = parseEyeOps(raw);
  }
  get ops(): readonly EyeOp[] { return this.list; }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  add(input: EyeOpInput): EyeOp {
    const at = this.clock();
    const op: EyeOp = { ...input, id: `${at.toString(36)}-${(this.count++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`, at };
    if (op.value !== undefined) op.value = eyeCleanText(op.value, op.type === 'request' ? EYE_REQUEST_LIMIT : EYE_TEXT_LIMIT);
    this.list = [...this.list, op].slice(-EYE_OPS_LIMIT);
    this.changed();
    return op;
  }
  undoLast(): EyeOp | null {
    const last = this.list[this.list.length - 1] ?? null;
    if (last) { this.list = this.list.slice(0, -1); this.changed(); }
    return last;
  }
  clear() { if (this.list.length) { this.list = []; this.changed(); } }
  /** 決まった番号の操作だけを外す（段 2 で公開できた物を、この端末の並びから外す）。 */
  removeIds(ids: readonly string[]) {
    const drop = new Set(ids);
    const next = this.list.filter(op => !drop.has(op.id));
    if (next.length !== this.list.length) { this.list = next; this.changed(); }
  }
  private changed() {
    try { this.storage?.setItem(EYE_OPS_STORAGE_KEY, serializeEyeOps(this.list)); } catch { /* 保存できない端末では、この頁の間だけ残る。 */ }
    for (const listener of this.listeners) listener();
  }
}

/** 1 つの部品の、あるべき形。 */
export type EyeEffect = { text?: string; desc?: string; hidden?: boolean; order?: number; columns?: number; icon?: string };
export type EyePlan = { parts: Map<string, EyeEffect>; appearance?: 'light' | 'dark' };

/* ── Agent の詳細の頁の名前（R-noah-eye-20）。`<詳細の住所>#<Agent の番号>`。普通の住所には # が入らないので、番号と混ざらない。/noah/agents の new と verified は、Agent の詳細ではない頁。
   /noah と /noah/engineering は、同じ住所の `?` で詳細も開く。詳細の外枠が出ている時だけ # を付ける（eyePageIn）。/noah/engineering の詳細は本人だけの Agent なので、番号を書かず、「どの Agent か分からない」頁（`<住所>#`）にする。 ── */
const DETAIL_PAGE = /^\/noah\/(?:agents\/(?!(?:new|verified)(?:#|$))[^/#]+|ready\/agent|discover\/agent)(?:#.+)?$|^\/noah#|^\/noah\/engineering#$/;
/** 「全部の Agent の詳細」の頁の名前。運営者だけが公開できる。 */
export const EYE_ALL_DETAILS = '/noah/agents#*';
/** 番号を除いた頁の住所。 */
export const eyeBasePage = (page: string) => page.split('#')[0];
/** Agent の詳細の頁か（番号の有る名前・無い名前・「全部の詳細」）。 */
export const eyeIsDetail = (page: string) => page === EYE_ALL_DETAILS || DETAIL_PAGE.test(page);
/** 詳細の頁なのに、どの Agent か分からない名前か（番号の無い、前の形。または、番号が読めない `<住所>#`）。この名前の変更は、全員の画面に出さない。 */
export const eyeAgentUnknown = (page: string) => eyeIsDetail(page) && !/#./.test(page);
/** Agent の番号として受けてよいか。鍵の区切り（|）・住所の ? と #・空白・制御文字と、「全部」の印（*）は受けない。長さは、頁の名前の上限（200 字）の中に収める。 */
export const eyeAgentIdValid = (id: string) => id !== '*' && /^[^|#?\s\p{Cc}]{1,170}$/u.test(id);

/** 頁の住所が、操作の頁に当たるか。 */
export function eyeOpOnPage(op: Pick<EyeOp, 'page'>, page: string): boolean {
  return op.page === '*' || op.page === page || (op.page === EYE_ALL_DETAILS && eyeIsDetail(page));
}

/**
 * 並びから、今の頁の部品ごとのあるべき形を計算する（後の操作が勝つ）。
 * 先頭へ: 後で動かした物ほど前（CSS の order が小さい）。最後へ: 後で動かした物ほど後。
 * 並べ替えは DOM を動かさず CSS の order で行う（React の持つ並びを壊さない）。
 */
export function planEyeOps(ops: readonly EyeOp[], page: string, preview?: EyeOpInput | null): EyePlan {
  const parts = new Map<string, EyeEffect>();
  const effect = (key: string) => { let value = parts.get(key); if (!value) { value = {}; parts.set(key, value); } return value; };
  let appearance: EyePlan['appearance'];
  let front = 0, end = 0;
  for (const op of preview ? [...ops, { ...preview, id: 'preview', at: 0 }] : ops) {
    if (!eyeOpOnPage(op, page)) continue;
    switch (op.type) {
      case 'rename': effect(op.key).text = op.value ?? ''; break;
      case 'describe': effect(op.key).desc = op.value ?? ''; break;
      case 'hide': effect(op.key).hidden = true; break;
      case 'move': effect(op.key).order = op.value === 'front' ? -1000 - ++front : 100000 + ++end; break;
      case 'layout': { const n = Number(op.value); const target = effect(op.key); if (n > 0) target.columns = n; else delete target.columns; break; }
      case 'appearance': appearance = op.value === 'light' ? 'light' : 'dark'; break;
      case 'icon': if (eyeIconValid(op.value)) effect(op.key).icon = op.value; break;
      case 'request': break;
    }
  }
  for (const [key, value] of parts) if (!Object.keys(value).length) parts.delete(key);
  return { parts, appearance };
}

/**
 * 鍵から見つけた部品。root は部品そのもの。title・desc は文字を変える所（無ければ文字は変えない）。cover はアイコンを重ねる表紙。
 * wordsOnly は、カードの鍵で見つけた Agent の詳細（R-noah-eye-20）。名前と説明だけを当て、隠す・並べるは当てない（詳細の頁が消えないように）。
 */
export type EyeTarget = { root: Element; title?: readonly Element[]; desc?: readonly Element[]; cover?: readonly Element[]; wordsOnly?: boolean };

export type EyeApplierOptions = {
  /** 今の頁の住所（`/noah` など）。 */
  page: () => string;
  /** 鍵から、今の頁にある部品を探す。 */
  find: (key: string) => readonly EyeTarget[];
  /** 頁全体の見た目を当てる・戻す所（html と data-theme の付いた所）。 */
  appearanceTargets?: () => readonly Element[];
  /** 名前を変えたカードの表紙を、サイトの描く仕組みで描き直す（文字を当てた後・戻した後に呼ぶ）。 */
  repaint?: (target: EyeTarget, name: string | null) => void;
  /** アイコンの番号を、CSS の画像の文字にする（lib/eye/icon-image.ts）。まだ描けない時は null（元の絵のまま）。 */
  icon?: (value: string, target: EyeTarget, cover: Element) => string | null;
  /** 要素の中の文字の節（既定は、子孫の Text を全部）。 */
  textNodes?: (element: Element) => Text[];
};

type TextMemo = { original: string; wrote: string };
type StyleMemo = { value: string; priority: string; wrote: string };
type Touch = { texts?: Map<Text, TextMemo>; hidden?: boolean; icon?: boolean; style?: Map<string, StyleMemo>; attribute?: { name: string; original: string | null; wrote: string } };

/** 隠した部品に付ける印。頁の CSS（lib/eye/page-css.ts）が `display:none` にする。 */
export const EYE_HIDDEN_ATTRIBUTE = 'data-eye-gone';
/** アイコンを変えた表紙に付ける印。絵は、表紙の要素を作り直さず、上に重ねた背景（EYE_ICON_CSS）で出す。 */
export const EYE_ICON_ATTRIBUTE = 'data-eye-icon';
const EYE_ICON_PROPERTY = '--eye-icon';
export const EYE_ICON_CSS = `[${EYE_ICON_ATTRIBUTE}]::after{content:"";position:absolute;inset:0;background:var(${EYE_ICON_PROPERTY}) center/cover no-repeat}`;
/** 文字を変えた部品に付ける、元の文字（部品を探し直す時に使う）。 */
export const EYE_ORIGINAL_ATTRIBUTE = 'data-eye-o';

function defaultTextNodes(element: Element): Text[] {
  const out: Text[] = [];
  const walk = (node: Node) => { for (const child of Array.from(node.childNodes)) { if (child.nodeType === 3) out.push(child as Text); else if (child.nodeType === 1) walk(child); } };
  walk(element);
  return out;
}

/**
 * 並びを頁に当てる。apply() を何度呼んでも、結果は同じ（冪等）。
 * - 文字: 要素の中の Text の data を書き換える（要素は作り直さない）。React が文字を描き直したら、それを新しい元の文字として覚え、また当てる。
 * - 隠す: 印（data-eye-gone）を付ける。並べ替え・列の数: style の order・grid-template-columns（!important）。
 * - 取り消し: 並びから消えた分を、覚えておいた元の値に戻す。React が既に別の値にしていたら、その値を残す。
 */
export class EyeApplier {
  private touched = new Map<Element, Touch>();
  private painted = new Map<Element, string>();
  private preview: EyeOpInput | null = null;
  private store: { ops: readonly EyeOp[] };
  private options: EyeApplierOptions;
  constructor(store: { ops: readonly EyeOp[] }, options: EyeApplierOptions) {
    this.store = store;
    this.options = options;
  }

  setPreview(op: EyeOpInput | null) { this.preview = op; }

  apply(): { wrote: number } {
    let wrote = 0;
    const page = this.options.page();
    const plan = planEyeOps(this.store.ops, page, this.preview);
    const textNodes = this.options.textNodes ?? defaultTextNodes;
    type Want = { text?: string; hidden?: boolean; icon?: boolean; style?: Map<string, string> };
    const wanted = new Map<Element, Want>();
    const want = (element: Element) => { let value = wanted.get(element); if (!value) { value = {}; wanted.set(element, value); } return value; };
    const renamed: Array<{ target: EyeTarget; name: string }> = [];
    for (const [key, effect] of plan.parts) {
      for (const target of this.options.find(key)) {
        if (effect.hidden && !target.wordsOnly) want(target.root).hidden = true;
        if (effect.order !== undefined && !target.wordsOnly) (want(target.root).style ??= new Map()).set('order', String(effect.order));
        if (effect.columns !== undefined && !target.wordsOnly) (want(target.root).style ??= new Map()).set('grid-template-columns', `repeat(${effect.columns},minmax(0,1fr))`);
        if (effect.text !== undefined && target.title?.length) { for (const element of target.title) want(element).text = effect.text; if (!target.wordsOnly) renamed.push({ target, name: effect.text }); }
        if (effect.desc !== undefined) for (const element of target.desc ?? []) want(element).text = effect.desc;
        if (effect.icon !== undefined) for (const element of target.cover ?? []) {
          const image = this.options.icon?.(effect.icon, target, element);
          if (image) { const value = want(element); value.icon = true; (value.style ??= new Map()).set(EYE_ICON_PROPERTY, image); }
        }
      }
    }
    if (plan.appearance) for (const element of this.options.appearanceTargets?.() ?? []) {
      want(element);
      if (this.ensureAttribute(element, element === element.ownerDocument?.documentElement ? 'data-noah-appearance' : 'data-theme', plan.appearance)) wrote++;
    }

    // 1. 並びから消えた分・頁から外れた部品を戻す。
    for (const [element, touch] of this.touched) {
      const next = wanted.get(element);
      if (touch.texts && next?.text === undefined) { wrote += this.restoreTexts(touch); delete touch.texts; if (element.isConnected) element.removeAttribute(EYE_ORIGINAL_ATTRIBUTE); }
      if (touch.hidden && !next?.hidden) { if (element.isConnected) { element.removeAttribute(EYE_HIDDEN_ATTRIBUTE); wrote++; } delete touch.hidden; }
      if (touch.icon && !next?.icon) { if (element.isConnected) { element.removeAttribute(EYE_ICON_ATTRIBUTE); wrote++; } delete touch.icon; }
      if (touch.style) for (const [property, memo] of touch.style) if (!next?.style?.has(property)) { wrote += this.restoreStyle(element, property, memo); touch.style.delete(property); }
      if (touch.attribute && !plan.appearance) { wrote += this.restoreAttribute(element, touch.attribute); delete touch.attribute; }
      if (!element.isConnected || (!touch.texts && !touch.hidden && !touch.icon && !touch.style?.size && !touch.attribute)) this.touched.delete(element);
    }
    // 2. あるべき形を当てる。
    for (const [element, next] of wanted) {
      const touch = this.touch(element);
      if (next.text !== undefined) wrote += this.ensureText(element, touch, next.text, textNodes);
      if (next.hidden && !element.hasAttribute(EYE_HIDDEN_ATTRIBUTE)) { element.setAttribute(EYE_HIDDEN_ATTRIBUTE, ''); wrote++; }
      if (next.hidden) touch.hidden = true;
      if (next.icon) { touch.icon = true; if (!element.hasAttribute(EYE_ICON_ATTRIBUTE)) { element.setAttribute(EYE_ICON_ATTRIBUTE, ''); wrote++; } }
      if (next.style) for (const [property, value] of next.style) wrote += this.ensureStyle(element, touch, property, value);
    }
    // 3. 表紙を描き直す（名前が変わった時と、戻した時だけ）。
    const now = new Map<Element, string>();
    for (const { target, name } of renamed) now.set(target.root, name);
    if (this.options.repaint) {
      for (const { target, name } of renamed) if (this.painted.get(target.root) !== name) this.options.repaint(target, name);
      for (const [root] of this.painted) if (!now.has(root) && root.isConnected) this.options.repaint({ root }, null);
    }
    this.painted = now;
    return { wrote };
  }

  /** 表紙を、次の apply() でもう一度描き直す（サイトが自分の名前で描き直した時）。 */
  repaintAgain(root: Element) { this.painted.delete(root); }

  /** 全部を元に戻す（Eye を出る時）。並びは消さない。 */
  dispose() {
    for (const [element, touch] of this.touched) {
      if (touch.texts) { this.restoreTexts(touch); if (element.isConnected) element.removeAttribute(EYE_ORIGINAL_ATTRIBUTE); }
      if (touch.hidden && element.isConnected) element.removeAttribute(EYE_HIDDEN_ATTRIBUTE);
      if (touch.icon && element.isConnected) element.removeAttribute(EYE_ICON_ATTRIBUTE);
      for (const [property, memo] of touch.style ?? []) this.restoreStyle(element, property, memo);
      if (touch.attribute) this.restoreAttribute(element, touch.attribute);
    }
    if (this.options.repaint) for (const [root] of this.painted) if (root.isConnected) this.options.repaint({ root }, null);
    this.touched.clear();
    this.painted.clear();
  }

  private touch(element: Element): Touch { let value = this.touched.get(element); if (!value) { value = {}; this.touched.set(element, value); } return value; }

  private ensureText(element: Element, touch: Touch, text: string, textNodes: (element: Element) => Text[]): number {
    let wrote = 0;
    const memo = touch.texts ??= new Map();
    const nodes = textNodes(element);
    for (const node of memo.keys()) if (!nodes.includes(node)) memo.delete(node);
    // 文字の入っている最初の節に新しい文字を入れ、ほかの節は空にする（Text だけを書き換える。要素は作り直さない）。
    const first = nodes.find(node => node.data.trim()) ?? nodes[0];
    if (!first) return 0;
    for (const node of nodes) {
      const value = node === first ? text : '';
      const known = memo.get(node);
      if (!known) memo.set(node, { original: node.data, wrote: value });
      else if (node.data !== known.wrote) { known.original = node.data; known.wrote = value; }
      else known.wrote = value;
      if (node.data !== value) { node.data = value; wrote++; }
    }
    const original = nodes.map(node => memo.get(node)?.original ?? '').join('').replace(/\s+/g, ' ').trim();
    if (element.getAttribute(EYE_ORIGINAL_ATTRIBUTE) !== original) element.setAttribute(EYE_ORIGINAL_ATTRIBUTE, original);
    return wrote;
  }
  private restoreTexts(touch: Touch): number {
    let wrote = 0;
    for (const [node, memo] of touch.texts ?? []) if (node.isConnected && node.data === memo.wrote && node.data !== memo.original) { node.data = memo.original; wrote++; }
    return wrote;
  }
  private ensureStyle(element: Element, touch: Touch, property: string, value: string): number {
    const style = (element as HTMLElement).style;
    if (!style) return 0;
    const memo = touch.style ??= new Map();
    const known = memo.get(property);
    const current = style.getPropertyValue(property);
    if (!known) memo.set(property, { value: current, priority: style.getPropertyPriority(property), wrote: value });
    else if (current !== known.wrote) { known.value = current; known.priority = style.getPropertyPriority(property); known.wrote = value; }
    else known.wrote = value;
    if (current === value && style.getPropertyPriority(property) === 'important') return 0;
    style.setProperty(property, value, 'important');
    return 1;
  }
  private restoreStyle(element: Element, property: string, memo: StyleMemo): number {
    const style = (element as HTMLElement).style;
    if (!style || !element.isConnected || style.getPropertyValue(property) !== memo.wrote) return 0;
    if (memo.value) style.setProperty(property, memo.value, memo.priority); else style.removeProperty(property);
    return 1;
  }
  private ensureAttribute(element: Element, name: string, value: string): boolean {
    const touch = this.touch(element);
    const current = element.getAttribute(name);
    if (!touch.attribute) touch.attribute = { name, original: current, wrote: value };
    else if (current !== touch.attribute.wrote) { touch.attribute.original = current; touch.attribute.wrote = value; }
    if (current === value) return false;
    element.setAttribute(name, value);
    return true;
  }
  private restoreAttribute(element: Element, memo: NonNullable<Touch['attribute']>): number {
    if (!element.isConnected || element.getAttribute(memo.name) !== memo.wrote || memo.original === memo.wrote) return 0;
    if (memo.original === null) element.removeAttribute(memo.name); else element.setAttribute(memo.name, memo.original);
    return 1;
  }
}
