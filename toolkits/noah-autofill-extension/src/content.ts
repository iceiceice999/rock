/**
 * ページの側で動く部分。次の 4 つだけを行う。
 * 1. 欄を読む・計画の値を入れる（ポップアップから頼まれた時）。
 * 2. 入れられる欄を本人が押した時に、欄の下に Noah の候補を出す（inline.ts）。値は、本人が候補を押した後に受け取る。
 * 3. 本人が送ったフォームを知らせる（覚える候補を作るため）。
 * 4. 送らずに画面が切り替わった・離れたフォームを知らせる。この値は、裏で動く部分が全部を確かめ待ちにする。
 * ほかに、ポップアップの「奥を見る」に、頁の題と選んだ文だけを返す（task 260）。
 * 登録情報は持たない。「保存しない欄」（パスワード・カード番号など）の値は、ここから外へ出さない。
 */
import { type AutofillClass, type AutofillFieldSignals, classifyAutofillForm } from '../../../lib/noah-autofill-classify.ts';
import type { AutofillKey } from '../../../lib/noah-autofill-fields.ts';
import { type AutofillFormSnapshot, autofillRootOf, autofillVisible, readAutofillForm, trackAutofillTouches, writeAutofillValues } from '../../../lib/noah-autofill-dom.ts';
import { chrome } from './chrome.ts';
import type { FormPlan } from './engine.ts';
import { isCoconala, isSellerForm, type SellerIntent } from './coconala.ts';
import { sellerSurface, fillSeller } from './coconala-form.ts';
import { InlineChip } from './inline.ts';
import { isPageRegistration } from './page-registration.ts';

const CONTROLS = 'input, select, textarea';
let lastFocus: HTMLElement | null = null;
let current: { token: string; snapshot: AutofillFormSnapshot; root: HTMLElement; target: string } | null = null;
let lastLearned = '';
const touches = trackAutofillTouches(document);
const chip = new InlineChip();
/** 本人が候補を閉じたフォーム。このページを開いている間は、もう候補を出さない。 */
const dismissed = new WeakSet<HTMLElement>();

/* ---------- Agent の状態（ON・候補を出すか） ---------- */

let state = { active: false, inline: false, pageAutomatic: false, device: false };
let stateAt = 0;
async function refreshState(): Promise<void> {
  stateAt = Date.now();
  try {
    const reply = (await chrome.runtime.sendMessage({ type: 'noah:state' })) as typeof state | null;
    if (reply && typeof reply.active === 'boolean') state = { active: reply.active, inline: !!reply.inline, pageAutomatic: !!reply.pageAutomatic, device: !!reply.device };
  } catch {
    state = { active: false, inline: false, pageAutomatic: false, device: false };
  }
}
void refreshState().then(startPageAutofill);
chrome.storage?.onChanged?.addListener((changes, area) => {
  if (area === 'local' && (changes.settings || changes.vault)) void refreshState().then(startPageAutofill);
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void refreshState().then(startPageAutofill);
});

/* ---------- 欄を読む ---------- */

/** 読む範囲: 最後に触った欄のフォーム。無ければ、見える欄が一番多いフォーム。それも無ければ文書全体。 */
function pickRoot(): HTMLElement {
  if (lastFocus?.isConnected) return autofillRootOf(lastFocus);
  let best: HTMLElement | null = null;
  let bestCount = 0;
  for (const form of Array.from(document.forms)) {
    const count = (Array.from(form.querySelectorAll(CONTROLS)) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]).filter(autofillVisible).length;
    if (count > bestCount) {
      best = form;
      bestCount = count;
    }
  }
  return best ?? document.body;
}

/** 判定が「入れる欄」ではない欄の値を空にしてから渡す。 */
function withoutSecrets(snapshot: AutofillFormSnapshot, classes: AutofillClass[] = classifyAutofillForm(snapshot.fields)): AutofillFieldSignals[] {
  return snapshot.fields.map((field, index) => (classes[index].kind === 'fill' ? field : { ...field, value: '' }));
}

/** 文を、上限の字数で切る（字の途中で切らない）。 */
const cutChars = (value: string, max: number) => (value.length <= max ? value : Array.from(value).slice(0, max).join(''));

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const request = message as { type?: string; token?: string; fills?: { index: number; value: string }[] };
  if (request?.type === 'noah:page-context') {
    // ポップアップの「奥を見る」（task 260）。読むのは頁の題と、本人が選んだ文だけ。入力欄の中身は読まない。
    if (sender.id !== chrome.runtime.id) return;
    sendResponse({ title: cutChars(document.title, 200), selection: cutChars(window.getSelection()?.toString() ?? '', 2000) });
  } else if (request.type === 'noah:collect') {
    const root = pickRoot();
    const snapshot = readAutofillForm(root);
    current = { token: crypto.randomUUID(), snapshot, root, target: destination(root) };
    sendResponse({ token: current.token, fields: withoutSecrets(snapshot) });
  } else if (request.type === 'noah:write') {
    const written = current && current.token === request.token && Array.isArray(request.fills) && unchanged(current.root, current.snapshot, current.target) ? writeAutofillValues(current.snapshot, request.fills) : [];
    current = null;
    sendResponse({ written });
  }
});

/* ---------- 欄の下の候補 ---------- */

/** 候補を押した時に、その時の画面を読み直して、その段の値だけを受け取って入れる。 */
function destination(root: HTMLElement): string {
  const form = root.closest('form');
  if (!form) return location.href;
  try {
    return new URL(form.action, location.href).origin === location.origin ? location.href + '\n' + form.action : '';
  } catch { return ''; }
}

function unchanged(root: HTMLElement, snapshot: AutofillFormSnapshot, target: string): boolean {
  if (!target || !root.isConnected || document.hidden || destination(root) !== target) return false;
  const now = readAutofillForm(root);
  return now.elements.every((el,i) => el === snapshot.elements[i]) &&
    JSON.stringify(now.fields) === JSON.stringify(snapshot.fields);
}

async function fillTier(root: HTMLElement, tier: 'basic' | 'sensitive'): Promise<{ written: number; plan: FormPlan } | null> {
  const snapshot = readAutofillForm(root);
  const target = destination(root);
  const plan = (await chrome.runtime.sendMessage({ type: 'noah:inline-fill', tier, fields: withoutSecrets(snapshot) })) as FormPlan | null;
  if (!plan || !Array.isArray(plan.fills) || !unchanged(root,snapshot,target)) return null;
  return { written: writeAutofillValues(snapshot, plan.fills).length, plan };
}

/** 候補は、文字を打つ欄（input）だけに出す。選択肢の欄は、開いた一覧と重なるので出さない。 */
async function offerFor(element: HTMLElement): Promise<void> {
  if (!(element instanceof HTMLInputElement)) return;
  if (Date.now() - stateAt > 1500) await refreshState();
  if (!state.inline || chip.shownFor(element)) return;
  const root = autofillRootOf(element);
  if (dismissed.has(root)) return;
  const snapshot = readAutofillForm(root);
  const index = snapshot.elements.indexOf(element as unknown as (typeof snapshot.elements)[number]);
  if (index < 0) return;
  const classes = classifyAutofillForm(snapshot.fields);
  const field = snapshot.fields[index];
  const focused = classes[index];
  if (focused.kind !== 'fill' || !field.visible || field.value) return;
  const offer = (await chrome.runtime.sendMessage({ type: 'noah:preview', fields: withoutSecrets(snapshot, classes) }).catch(() => null)) as
    | { show: boolean; host?: string; basic?: number; waiting?: AutofillKey[] }
    | null;
  if (!offer?.show || !offer.host) return;
  // 返事を待つ間に、本人が別の欄へ移ったか、自分で打ち始めた時は出さない。
  if ((document.activeElement as unknown) !== element || element.value) return;
  chip.show(element, { host: offer.host, basic: offer.basic ?? 0, waiting: offer.waiting ?? [] }, {
    fillBasic: async () => {
      const result = await fillTier(root, 'basic');
      return result && { written: result.written, waiting: result.plan.waiting, host: result.plan.host };
    },
    fillSensitive: async () => {
      const result = await fillTier(root, 'sensitive');
      return result && { written: result.written };
    },
    dismiss: () => dismissed.add(root),
  });
}

const pageForms = new WeakSet<HTMLFormElement>();
const pageRequests = new WeakSet<HTMLFormElement>();
let pageObserver: MutationObserver | undefined;
let pageTimer = 0;

function startPageAutofill(): void {
  if (!state.pageAutomatic) {
    pageObserver?.disconnect();
    pageObserver = undefined;
    return;
  }
  if (!pageObserver) {
    pageObserver = new MutationObserver(() => {
      window.clearTimeout(pageTimer);
      pageTimer = window.setTimeout(() => void fillPage(), 180);
    });
    pageObserver.observe(document.body, { childList: true, subtree: true,
      ...(isCoconala(new URL(location.href)) ? { attributes: true, attributeFilter: ['hidden','disabled','aria-hidden','style','class'] } : {}) });
  }
  void fillPage();
}

async function fillPage(): Promise<void> {
  if (!state.pageAutomatic || document.hidden) return;
  // Only one visible registration form per pass, never an email-only or sign-in form.
  const coconala = isCoconala(new URL(location.href));
  const match = Array.from(document.forms).flatMap(form => {
    if (coconala) {
      if (!sellerSurface(form)) return [];
      const snapshot = readAutofillForm(form);
      return isSellerForm(snapshot.fields) ? [{ form, snapshot }] : [];
    }
    if (pageForms.has(form) || pageRequests.has(form)) return [];
    const snapshot = readAutofillForm(form);
    return isPageRegistration(snapshot.fields, state.device) ? [{ form, snapshot }] : [];
  });
  if (match.length !== 1) return;
  const { form, snapshot } = match[0];
  if (pageForms.has(form) || pageRequests.has(form)) return;
  const target = destination(form);
  if (!target) return;
  pageRequests.add(form);
  if (state.device && !coconala) pageForms.add(form);
  try {
    const fills = await chrome.runtime.sendMessage({ type: 'noah:page-fill', fields: withoutSecrets(snapshot) }).catch(() => null);
    if (!fills || !state.pageAutomatic || !unchanged(form,snapshot,target)) return;
    if (coconala) {
      if (await fillSeller(form, snapshot, fills as { fills: FormPlan['fills']; grant?: SellerIntent })) pageForms.add(form);
      return;
    }
    if (!Array.isArray(fills)) return;
    if (writeAutofillValues(snapshot, fills).length) pageForms.add(form);
  } finally {
    pageRequests.delete(form);
  }
}

document.addEventListener('focusin', event => {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.matches(CONTROLS)) return;
  lastFocus = target;
  if (event.isTrusted) void offerFor(target);
}, true);
// 欄から離れたら消す。候補の中へ移った時は消さない。
document.addEventListener('focusout', event => {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !chip.shownFor(target) || chip.contains(event.relatedTarget)) return;
  window.setTimeout(() => {
    if (!chip.contains(document.activeElement) && (document.activeElement as unknown) !== target) chip.hide();
  }, 150);
}, true);
document.addEventListener('keydown', event => {
  const target = event.target;
  if (!event.isTrusted || !(target instanceof HTMLElement) || !chip.shownFor(target)) return;
  if (event.key === 'Escape') chip.hide();
  else if (event.key === 'ArrowDown' && !event.altKey && !target.matches('select')) {
    event.preventDefault();
    chip.focus();
  }
}, true);

/* ---------- 覚える ---------- */

/** 本人が打っているフォームの、最後の状態。画面が切り替わって欄が消えた後でも知らせられるよう、少し遅らせて控えておく。 */
type Draft = { root: HTMLElement; fields: AutofillFieldSignals[]; touched: number[]; elements: HTMLElement[] };
let draft: Draft | null = null;
let draftTimer = 0;

function send(fields: AutofillFieldSignals[], touched: number[], trigger: 'submit' | 'leave'): void {
  const fingerprint = JSON.stringify(touched.map(index => [index, fields[index]?.value]));
  if (fingerprint === lastLearned) return;
  lastLearned = fingerprint;
  void chrome.runtime.sendMessage({ type: 'noah:learn', fields, touched, trigger }).catch(() => undefined);
}

/** 本人がフォームを送った時に、本人が触った欄だけを知らせる。 */
function learnFrom(root: HTMLElement): void {
  if (draft?.root === root) draft = null;
  if (draftRoot === root) {
    window.clearTimeout(draftTimer);
    draftTimer = 0;
  }
  const snapshot = readAutofillForm(root);
  const touched = touches.touched(snapshot);
  if (!touched.length) return;
  send(withoutSecrets(snapshot), touched, 'submit');
}

function captureDraft(root: HTMLElement): void {
  if (!state.active || !root.isConnected) return;
  const snapshot = readAutofillForm(root);
  const touched = touches.touched(snapshot);
  const classes = classifyAutofillForm(snapshot.fields);
  // 入れられる種類の欄を 1 つも打っていないフォーム（検索欄など）は、控えない。
  if (!touched.some(index => classes[index].kind === 'fill')) return;
  draft = { root, fields: withoutSecrets(snapshot, classes), touched, elements: touched.map(index => snapshot.elements[index] as unknown as HTMLElement) };
}

/** 送らずに離れたフォームを知らせる。まだ画面にあれば、その時の値で控え直す。 */
function flushDraft(): void {
  const root = draftTimer ? draftRoot : draft?.root;
  window.clearTimeout(draftTimer);
  draftTimer = 0;
  if (root?.isConnected) captureDraft(root);
  if (!draft) return;
  const { fields, touched } = draft;
  draft = null;
  send(fields, touched, 'leave');
}

/** 打っている間は少し遅らせて控える。欄から離れた時（change）は、すぐ控える。 */
let draftRoot: HTMLElement | null = null;
const scheduleDraft = (event: Event) => {
  const target = event.target;
  if (!event.isTrusted || !state.active || !(target instanceof HTMLElement) || !target.matches(CONTROLS)) return;
  if (chip.shownFor(target) && event.type === 'input') chip.hide();
  window.clearTimeout(draftTimer);
  draftTimer = 0;
  draftRoot = autofillRootOf(target);
  if (event.type === 'change') return captureDraft(draftRoot);
  draftTimer = window.setTimeout(() => {
    draftTimer = 0;
    if (draftRoot) captureDraft(draftRoot);
  }, 400);
};
document.addEventListener('input', scheduleDraft, true);
document.addEventListener('change', scheduleDraft, true);

document.addEventListener('submit', event => {
  if (event.isTrusted && event.target instanceof HTMLElement) learnFrom(event.target);
}, true);

/** 送るボタンらしい文字。住所の検索・戻る・消すなどのボタンは、送る操作ではない。 */
const PROGRESS = /送信|登録|確認|次へ|進む|完了|申し?込|購入|注文|保存|続ける|同意して|submit|next|continue|sign ?up|register|save|confirm|complete|apply|order|checkout|create/i;
const NOT_PROGRESS = /検索|住所|郵便|自動入力|戻る|キャンセル|閉じる|削除|クリア|やり直|search|look ?up|find|back|cancel|close|delete|remove|clear|reset/i;

// 送信の通知が出ない画面（ボタンのクリックで送る形）にも対応する。
document.addEventListener('click', event => {
  if (!event.isTrusted || !(event.target instanceof HTMLElement) || chip.contains(event.target)) return;
  const button = event.target.closest('button, input[type=submit], input[type=image], input[type=button], [role=button]') as HTMLElement | null;
  if (!button) return;
  const submits = button.matches('button:not([type=button]):not([type=reset]), input[type=submit], input[type=image]');
  const words = `${button.textContent ?? ''} ${button.getAttribute('value') ?? ''} ${button.getAttribute('aria-label') ?? ''}`.trim();
  if (submits || (PROGRESS.test(words) && !NOT_PROGRESS.test(words))) learnFrom(autofillRootOf(button));
}, true);

// 画面の切り替え（ページの移動・同じページの中での画面の差し替え）で、送らずに離れたフォームを知らせる。
window.addEventListener('pagehide', flushDraft);
const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
navigation?.addEventListener('navigate', flushDraft);
let removalCheck = 0;
new MutationObserver(() => {
  if (!draft || removalCheck) return;
  removalCheck = window.setTimeout(() => {
    removalCheck = 0;
    if (draft && draft.elements.every(element => !element.isConnected)) flushDraft();
  }, 200);
}).observe(document.documentElement, { childList: true, subtree: true });
