/**
 * どこでも自動入力: ブラウザの画面（DOM）から欄の手がかりを読み、計画どおりに値を入れる。
 * 設計: docs/services/noah-autofill-everywhere.md
 *
 * ブラウザ拡張・Safari の拡張・アプリ内の Web 画面が、この 1 つを使う。
 * 判定と計画は noah-autofill-classify / noah-autofill-plan の純関数が行い、ここは読むことと書くことだけを行う。
 */
import type { AutofillFieldSignals } from './noah-autofill-classify.ts';

export type AutofillElement = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
export type AutofillFormSnapshot = {
  origin: string;
  fields: AutofillFieldSignals[];
  elements: AutofillElement[];
};

const MAX_FIELDS = 200;
const MAX_OPTIONS = 400;
const MAX_TEXT = 80;
/** 本人が入力できる種類の欄（隠し欄を除く）。 */
const ENTRY_CONTROLS = 'input:not([type=hidden]), select, textarea';

// このリポジトリでは Cloudflare Workers の型が全域の Element を上書きするので、DOM の要素は HTMLElement で受ける。
const squash = (text: string | null | undefined): string => (text ?? '').replace(/\s+/g, ' ').trim();
/** ラベルになりうる文字列か。「-」「〒」のような区切りの記号だけの物は、ラベルにしない。 */
const wordy = (text: string): boolean => /[\p{L}]/u.test(text) && text.length <= MAX_TEXT;

/** 要素の文字から、入力欄・選択肢・ボタンの中身を除いた物。 */
function textWithoutControls(node: HTMLElement): string {
  const clone = node.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('input, select, textarea, button, script, style').forEach(child => child.remove());
  return squash(clone.textContent);
}

const hasControls = (node: HTMLElement): boolean => node.matches('input, select, textarea') || !!node.querySelector('input, select, textarea');

function labelOf(element: AutofillElement, doc: Document): string {
  const labelledBy = element.getAttribute('aria-labelledby');
  if (labelledBy) {
    const text = squash(labelledBy.split(/\s+/).map(id => doc.getElementById(id)?.textContent ?? '').join(' '));
    if (text) return text.slice(0, MAX_TEXT);
  }
  const aria = squash(element.getAttribute('aria-label'));
  if (aria) return aria.slice(0, MAX_TEXT);
  const own = Array.from(element.labels ?? []).map(textWithoutControls).filter(Boolean).join(' ');
  if (own) return own.slice(0, MAX_TEXT);
  // 表の行: 見出しのセル。
  const row = element.closest('tr');
  if (row) {
    const head = row.querySelector('th') ?? (Array.from(row.children) as HTMLElement[]).find(cell => !hasControls(cell));
    const text = head ? textWithoutControls(head) : '';
    if (wordy(text)) return text;
  }
  // 定義リスト: dd の前の dt。
  const dd = element.closest('dd');
  const dt = dd?.previousElementSibling as HTMLElement | null | undefined;
  if (dt?.tagName === 'DT') {
    const text = textWithoutControls(dt);
    if (wordy(text)) return text;
  }
  // 行の形（見出しの要素と、欄を入れた要素が並ぶ）: 自分か祖先の、前にある「欄を含まない短い文字」。
  // 祖先は「1 つの行」と言える所まで（中の欄が 3 つ以下）しか上らない。フォーム全体の前書きをラベルと取り違えないため。
  let node: HTMLElement | null = element as HTMLElement;
  for (let depth = 0; node && depth < 4; depth++) {
    if (node.tagName === 'FORM' || node.tagName === 'FIELDSET') break;
    if (node !== element && node.querySelectorAll(ENTRY_CONTROLS).length > 3) break;
    for (let before = node.previousElementSibling as HTMLElement | null; before; before = before.previousElementSibling as HTMLElement | null) {
      if (hasControls(before)) break;
      const text = textWithoutControls(before);
      if (wordy(text)) return text;
    }
    node = node.parentElement;
  }
  return '';
}

function sectionOf(element: AutofillElement, headings: HTMLElement[]): string {
  const legend = element.closest('fieldset')?.querySelector('legend');
  if (legend) return squash(legend.textContent).slice(0, MAX_TEXT);
  let section = '';
  for (const heading of headings) {
    if (heading.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) section = squash(heading.textContent);
    else break;
  }
  return section.slice(0, MAX_TEXT);
}

/** 画面に見えていて、本人が自分で入力できる欄か。見えない欄に値を入れさせて盗む手口を防ぐ。 */
export function autofillVisible(element: AutofillElement): boolean {
  if (element.disabled || ('readOnly' in element && element.readOnly)) return false;
  if (element.closest('[aria-hidden="true"], [hidden], [inert]')) return false;
  if (typeof element.checkVisibility === 'function' && !element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
  const rect = element.getBoundingClientRect();
  if (rect.width < 8 || rect.height < 8) return false;
  const view = element.ownerDocument.defaultView;
  const pageX = rect.left + (view?.scrollX ?? 0);
  const pageY = rect.top + (view?.scrollY ?? 0);
  if (pageX + rect.width <= 0 || pageY + rect.height <= 0) return false;
  for (let node: HTMLElement | null = element as HTMLElement; node; node = node.parentElement) {
    const style = view?.getComputedStyle(node);
    if (style && (style.opacity === '0' || style.visibility === 'hidden' || style.display === 'none')) return false;
  }
  return true;
}

/**
 * 2 つの欄が同じ行にあるか。2 つを含む一番近い入れ物が、欄を 3 つ以下しか含まない小さなまとまりなら同じ行
 * （「電話番号」の 3 つの箱・「生年月日」の 3 つの選択肢）。フォーム全体や別々の行は、同じ行にしない。
 */
function sameRow(previous: HTMLElement, element: HTMLElement): boolean {
  for (let node = previous.parentElement; node; node = node.parentElement) {
    if (node.tagName === 'FORM' || node.tagName === 'FIELDSET' || node.tagName === 'BODY') return false;
    if (node.contains(element)) return node.querySelectorAll(ENTRY_CONTROLS).length <= 3;
  }
  return false;
}

/** フォーカスのある欄から、読む範囲（その欄のフォーム。フォームが無ければ文書全体）を決める。 */
export function autofillRootOf(element: HTMLElement | null, doc: Document = document): HTMLElement {
  return element?.closest('form') ?? doc.body;
}

/** 範囲の中の入力欄を上から順に読む。 */
export function readAutofillForm(root: Document | HTMLElement, doc: Document = document): AutofillFormSnapshot {
  const lang = doc.documentElement.lang || undefined;
  // 文書全体を読む時は、ページの題（h1）を欄のまとまりの見出しにしない。
  const headingSelector = root === doc.body || root === doc ? 'h2, h3, h4, h5, h6' : 'h1, h2, h3, h4, h5, h6';
  const headings = Array.from(root.querySelectorAll(headingSelector)) as HTMLElement[];
  const elements = (Array.from(root.querySelectorAll('input, select, textarea')) as AutofillElement[]).slice(0, MAX_FIELDS);
  const fields = elements.map((element, index): AutofillFieldSignals => {
    const tag = element.tagName.toLowerCase() as AutofillFieldSignals['tag'];
    const maxLength = 'maxLength' in element && element.maxLength > 0 ? element.maxLength : undefined;
    return {
      ...(index > 0 ? { joined: sameRow(elements[index - 1] as HTMLElement, element as HTMLElement) } : {}),
      tag,
      type: tag === 'input' ? (element.getAttribute('type') ?? 'text').toLowerCase() : undefined,
      autocomplete: element.getAttribute('autocomplete') ?? undefined,
      name: element.getAttribute('name') ?? undefined,
      id: element.id || undefined,
      label: labelOf(element, doc) || undefined,
      placeholder: element.getAttribute('placeholder') ?? undefined,
      section: sectionOf(element, headings) || undefined,
      maxLength,
      options: element instanceof HTMLSelectElement ? Array.from(element.options).slice(0, MAX_OPTIONS).map(o => ({ value: o.value, text: squash(o.textContent) })) : undefined,
      lang: element.closest('[lang]')?.getAttribute('lang') || lang,
      visible: autofillVisible(element),
      value: element.value,
    };
  });
  return { origin: doc.defaultView?.location.origin ?? '', fields, elements };
}

/**
 * 計画の値を画面に入れる。読んだ後に本人が値を変えた欄・消えた欄には入れない。
 * React などの画面でも値が伝わるよう、ブラウザ本来の value の設定と input・change の通知を使う。
 * 入れた欄の番号を返す。
 */
export function writeAutofillValues(snapshot: AutofillFormSnapshot, fills: readonly { index: number; value: string }[]): number[] {
  const written: number[] = [];
  for (const fill of fills) {
    const element = snapshot.elements[fill.index];
    const field = snapshot.fields[fill.index];
    if (!element?.isConnected || !field || element.value !== (field.value ?? '') || !autofillVisible(element)) continue;
    const view = element.ownerDocument.defaultView;
    if (!view) continue;
    const prototype =
      element instanceof view.HTMLSelectElement ? view.HTMLSelectElement.prototype
      : element instanceof view.HTMLTextAreaElement ? view.HTMLTextAreaElement.prototype
      : view.HTMLInputElement.prototype;
    // 画面の部品が value を差し替えていても、ブラウザ本来の設定を通す。
    Reflect.set(prototype, 'value', fill.value, element);
    if (element.value !== fill.value) continue;
    element.dispatchEvent(new view.Event('input', { bubbles: true }));
    element.dispatchEvent(new view.Event('change', { bubbles: true }));
    written.push(fill.index);
  }
  return written;
}

/**
 * 本人が自分で触った欄を覚えておく。ブラウザが本物の操作と認めた通知（isTrusted）だけを数えるので、
 * この Agent が入れた値は「本人が打った値」にならない。
 */
export function trackAutofillTouches(root: Document | HTMLElement): { touched(snapshot: AutofillFormSnapshot): number[]; stop(): void } {
  const seen = new WeakSet<EventTarget>();
  const mark = (event: Event) => {
    if (event.isTrusted && event.target) seen.add(event.target);
  };
  root.addEventListener('input', mark, true);
  root.addEventListener('change', mark, true);
  return {
    touched: snapshot => snapshot.elements.flatMap((element, index) => (seen.has(element) ? [index] : [])),
    stop: () => {
      root.removeEventListener('input', mark, true);
      root.removeEventListener('change', mark, true);
    },
  };
}
