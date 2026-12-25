import { classifyAutofillForm } from '../../../lib/noah-autofill-classify.ts';
import { autofillVisible, readAutofillForm, writeAutofillValues, type AutofillFormSnapshot } from '../../../lib/noah-autofill-dom.ts';
import { chrome } from './chrome.ts';
import { isSellerForm, sellerURL, type SellerIntent } from './coconala.ts';
import type { FormPlan } from './engine.ts';

export function sellerSurface(form: HTMLFormElement): boolean {
  return location.href === sellerURL && window === window.top && form.isConnected &&
    form.action === sellerURL && !form.querySelector('[formaction], [formtarget], [formmethod]') &&
    !document.querySelector('iframe[src*="captcha" i], [data-sitekey], input[type=password], input[autocomplete=one-time-code]') &&
    !/本人確認書類|認証コード|本人確認を行う|ログインするには|ロボットではありません/.test(form.innerText);
}

let interrupted = false;
if (location.href === sellerURL) {
  for (const type of ['submit', 'pagehide', 'pointerdown', 'keydown', 'input', 'change']) {
    window.addEventListener(type, event => {
      if (event.isTrusted || type === 'submit') interrupted = true;
    }, true);
  }
}

function submitButton(form: HTMLFormElement, initial = false) {
  if (!sellerSurface(form) || document.hidden || form.method !== 'post' || form.noValidate ||
      (form.target && form.target !== '_self') || document.querySelector('base[target]') ||
      !/出品者情報/.test(document.title + form.innerText + (document.querySelector('h1')?.textContent ?? '')) ||
      /利用規約|同意|契約|申込|請求|支払|購入|本人確認|口座|有料|料金|データを変更/.test(form.innerText) ||
      form.querySelector('[formnovalidate], [contenteditable], [aria-invalid=true], [role=alert]') ||
      Array.from(form.elements).some(el => !form.contains(el))) return;
  const buttons = Array.from(form.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input[type=submit]'));
  if (buttons.length !== 1) return;
  const button = buttons[0];
  const label = button instanceof HTMLButtonElement ? button.innerText : button.value;
  if (button.type !== 'submit' || (!initial && (button.disabled || button.matches(':disabled'))) ||
      !button.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || !button.getClientRects().length ||
      !/^(出品者情報を)?登録(する)?$/.test(label.trim())) return;
  return button;
}

// Register only a complete, initially empty personal profile. No default public choice or legal assent.
function initialProfile(snapshot: AutofillFormSnapshot, fills: FormPlan['fills'], gender: string) {
  const { elements, fields } = snapshot;
  const classes = classifyAutofillForm(fields);
  const keys = new Set<string>();
  let choice: HTMLInputElement | HTMLSelectElement | undefined;
  let radioName: string | undefined;
  const radioValues = new Set<string>();
  const planned = [...fills];
  for (const [index, el] of elements.entries()) {
    if (!el.name || el.matches(':disabled') || el.hasAttribute('form')) return;
    if (el.type === 'hidden') {
      if (!/^(?:_csrf(?:Token)?|authenticity_token|csrf_token|_token|data\[_Token\]\[(?:key|fields|unlocked)\])$/i.test(el.name)) return;
      continue;
    }
    if (el.type === 'submit') continue;
    const field = fields[index];
    if (!autofillVisible(el)) return;
    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      if (el.checked || el.required || !/^個人事業主として出品する$/.test(field.label ?? '')) return;
      continue;
    }
    if (el instanceof HTMLInputElement && el.type === 'radio') {
      if (el.checked || !/gender|sex/i.test(el.name) || !el.value || (radioName && radioName !== el.name)) return;
      if (choice instanceof HTMLSelectElement || radioValues.has(el.value)) return;
      radioValues.add(el.value);
      radioName = el.name;
      if (field.label === gender) {
        if (choice) return;
        choice = el;
      }
      continue;
    }
    if (el.value) return;
    if (el instanceof HTMLSelectElement && /性別/.test(field.label ?? '')) {
      if (choice || radioName || el.multiple) return;
      const options = Array.from(el.options).filter(o => o.text.trim() === gender && o.value && !o.matches(':disabled'));
      if (options.length !== 1 || Array.from(el.options).filter(o => o.value === options[0].value).length !== 1) return;
      planned.push({ index, value: options[0].value });
      choice = el;
      continue;
    }
    const c = classes[index];
    if (c.kind !== 'fill' || c.confidence !== 'high') return;
    if (c.key === 'addressLine2' && !el.required && !fills.some(f => f.index === index)) continue;
    if (!fills.some(f => f.index === index && f.value)) return;
    keys.add(c.key);
  }
  if (!choice || !keys.has('birthDate') ||
      !(keys.has('fullNameKana') || (keys.has('familyNameKana') && keys.has('givenNameKana'))) ||
      !(keys.has('address') || (keys.has('prefecture') && keys.has('city') && keys.has('addressLine1')))) return;
  return { choice, planned };
}

export async function fillSeller(form: HTMLFormElement, snapshot: AutofillFormSnapshot, reply: { fills: FormPlan['fills']; grant?: SellerIntent }) {
  if (!sellerSurface(form) || document.hidden || !Array.isArray(reply?.fills) ||
      snapshot.elements.some(el => el.form !== form) || form.querySelectorAll('input, select, textarea').length !== snapshot.elements.length) return;
  const { grant, fills } = reply;
  if (!grant) {
    writeAutofillValues(snapshot, fills);
    return true;
  }
  if (interrupted) return true;
  const button = submitButton(form, true);
  const profile = button && initialProfile(snapshot, fills, grant.gender);
  // No partial write for a grant. DOM mutations can complete a not-yet-ready form.
  if (!button || !profile) return false;
  const { planned } = profile;
  const written = writeAutofillValues(snapshot, planned);
  if (!written.length || written.length !== planned.length) return true;
  const radio = profile.choice instanceof HTMLInputElement ? profile.choice : null;
  if (radio && radio.isConnected && radio.form === form && !radio.checked && autofillVisible(radio)) {
    radio.checked = true;
    radio.dispatchEvent(new Event('input', { bubbles: true }));
    radio.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const expected = snapshot.fields.map((field, i) => ({ ...field, value: planned.find(f => f.index === i)?.value ?? field.value }));
  const ready = () => {
    if (interrupted || (profile.choice instanceof HTMLSelectElement && profile.choice.selectedOptions[0]?.text.trim() !== grant.gender) ||
        submitButton(form) !== button || !form.matches(':valid') || Date.now() >= grant.until ||
        form.querySelector('input[type=checkbox]:checked') || (radio && !radio.checked) ||
        Array.from(document.forms).filter(f => isSellerForm(readAutofillForm(f).fields)).length !== 1) return false;
    const now = readAutofillForm(form);
    return now.elements.length === snapshot.elements.length &&
      now.elements.every((el, i) => el === snapshot.elements[i] && el.form === form) &&
      JSON.stringify(now.fields) === JSON.stringify(expected);
  };
  // Let page validation and framework re-renders finish before spending the one-time permission.
  await new Promise(resolve => window.setTimeout(resolve, 400));
  if (!ready()) return true;
  const approved = await chrome.runtime.sendMessage({ type: 'noah:seller-consume', nonce: grant.nonce });
  if (approved === true && ready()) HTMLFormElement.prototype.requestSubmit.call(form, button);
  return true;
}
