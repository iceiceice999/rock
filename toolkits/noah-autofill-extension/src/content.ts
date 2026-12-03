/**
 * ページの側で動く部分。欄を読む・計画の値を入れる・本人が送ったフォームを知らせる、の 3 つだけを行う。
 * 登録情報は持たない。ページの見た目も変えない。
 * 「保存しない欄」（パスワード・カード番号など）の値は、ここから外へ出さない。
 */
import { classifyAutofillForm } from '../../../lib/noah-autofill-classify.ts';
import { type AutofillFormSnapshot, autofillRootOf, autofillVisible, readAutofillForm, trackAutofillTouches, writeAutofillValues } from '../../../lib/noah-autofill-dom.ts';
import { chrome } from './chrome.ts';

const CONTROLS = 'input, select, textarea';
let lastFocus: HTMLElement | null = null;
let current: { token: string; snapshot: AutofillFormSnapshot } | null = null;
let lastLearned = '';
const touches = trackAutofillTouches(document);

document.addEventListener('focusin', event => {
  const target = event.target;
  if (target instanceof HTMLElement && target.matches(CONTROLS)) lastFocus = target;
}, true);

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
function withoutSecrets(snapshot: AutofillFormSnapshot) {
  const classes = classifyAutofillForm(snapshot.fields);
  return snapshot.fields.map((field, index) => (classes[index].kind === 'fill' ? field : { ...field, value: '' }));
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const request = message as { type?: string; token?: string; fills?: { index: number; value: string }[] };
  if (request.type === 'noah:collect') {
    const snapshot = readAutofillForm(pickRoot());
    current = { token: crypto.randomUUID(), snapshot };
    sendResponse({ token: current.token, fields: withoutSecrets(snapshot) });
  } else if (request.type === 'noah:write') {
    const written = current && current.token === request.token && Array.isArray(request.fills) ? writeAutofillValues(current.snapshot, request.fills) : [];
    sendResponse({ written });
  }
});

/** 本人がフォームを送った時に、本人が触った欄だけを知らせる。 */
function learnFrom(root: HTMLElement): void {
  const snapshot = readAutofillForm(root);
  const touched = touches.touched(snapshot);
  if (!touched.length) return;
  const fields = withoutSecrets(snapshot);
  const fingerprint = JSON.stringify(touched.map(index => [index, fields[index].value]));
  if (fingerprint === lastLearned) return;
  lastLearned = fingerprint;
  void chrome.runtime.sendMessage({ type: 'noah:learn', fields, touched }).catch(() => undefined);
}

document.addEventListener('submit', event => {
  if (event.isTrusted && event.target instanceof HTMLElement) learnFrom(event.target);
}, true);
// 送信の通知が出ない画面（ボタンのクリックで送る形）にも対応する。
document.addEventListener('click', event => {
  if (!event.isTrusted || !(event.target instanceof HTMLElement)) return;
  const button = event.target.closest('button:not([type=button]):not([type=reset]), input[type=submit], input[type=image]') as HTMLElement | null;
  if (button) learnFrom(autofillRootOf(button));
}, true);
