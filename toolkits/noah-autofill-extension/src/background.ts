/**
 * 裏で動く部分。ページの側（content script）からの 3 つの頼みを受ける。
 * - noah:state: Agent が ON か、欄の下に候補を出してよいか。
 * - noah:preview / noah:inline-fill: 欄の下の候補。候補には数と項目名だけを返し、値は押された後に、その段の分だけ返す。
 * - noah:learn: 本人が送ったフォーム（または送らずに離れたフォーム）から、覚える候補を作る。
 *   普通の項目の新しい値は保存し、重要な項目と保存済みと違う値は、確かめ待ちに置く（ポップアップで本人が決める）。
 *   送らずに離れたフォームの値は、全部を確かめ待ちに置く（本人が送ると決めた値ではないため）。
 */
import { classifyAutofillForm, type AutofillFieldSignals } from '../../../lib/noah-autofill-classify.ts';
import { autofillNoahOwnOrigin, autofillOriginSecure, planAutofillLearning } from '../../../lib/noah-autofill-plan.ts';
import { type MessageSender, chrome } from './chrome.ts';
import { planForm } from './engine.ts';
import { isPageRegistration } from './page-registration.ts';
import { addPending, getSettings, getVault, pageAutofillEnabled, putValue } from './storage.ts';

type Request =
  | { type: 'noah:state' }
  | { type: 'noah:page-fill'; fields: AutofillFieldSignals[] }
  | { type: 'noah:preview'; fields: AutofillFieldSignals[] }
  | { type: 'noah:inline-fill'; fields: AutofillFieldSignals[]; tier: 'basic' | 'sensitive' }
  | { type: 'noah:learn'; fields: AutofillFieldSignals[]; touched: number[]; trigger?: 'submit' | 'leave' };

const PAGE_FIELDS = new Set([
  'fullName', 'familyName', 'givenName', 'fullNameRoman', 'familyNameRoman', 'givenNameRoman',
  'fullNameKana', 'familyNameKana', 'givenNameKana', 'email', 'phone',
  'postalCode', 'prefecture', 'city', 'addressLine1', 'addressLine2', 'address',
]);
const TAGS = new Set(['input', 'select', 'textarea']);
const validFields = (fields: unknown): fields is AutofillFieldSignals[] =>
  Array.isArray(fields) && fields.length <= 200 && fields.every(f => !!f && typeof f === 'object' && TAGS.has((f as { tag?: string }).tag ?? ''));

function parse(message: unknown): Request | null {
  const m = message as Partial<Request> & { fields?: unknown; touched?: unknown; tier?: unknown; trigger?: unknown } | null;
  if (!m || typeof m !== 'object') return null;
  if (m.type === 'noah:state') return { type: 'noah:state' };
  if (!validFields(m.fields)) return null;
  if (m.type === 'noah:page-fill') return { type: 'noah:page-fill', fields: m.fields };
  if (m.type === 'noah:preview') return { type: 'noah:preview', fields: m.fields };
  if (m.type === 'noah:inline-fill' && (m.tier === 'basic' || m.tier === 'sensitive')) return { type: 'noah:inline-fill', fields: m.fields, tier: m.tier };
  if (m.type === 'noah:learn' && Array.isArray(m.touched) && m.touched.every(n => Number.isInteger(n))) {
    return { type: 'noah:learn', fields: m.fields, touched: m.touched as number[], trigger: m.trigger === 'leave' ? 'leave' : 'submit' };
  }
  return null;
}

/** この拡張の、ページの一番上の画面（content script）から届いた物だけを扱う。 */
const fromOurPage = (sender: MessageSender): sender is MessageSender & { url: string } =>
  sender.id === chrome.runtime.id && !!sender.tab && !!sender.url && (sender.frameId ?? 0) === 0;

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const request = parse(message);
  if (!request || !fromOurPage(sender)) return;
  // 送り先の名前は、ブラウザが付けた送り主の URL から取る。ページが書いた値は使わない。
  void handle(request, new URL(sender.url).origin).then(sendResponse, () => sendResponse(null));
  return true;
});

async function handle(request: Request, origin: string): Promise<unknown> {
  const settings = await getSettings();
  // Noah 自身の画面では、候補を出さない・入れない・覚えない（manifest の exclude_matches で、ページの側もそもそも動かない）。
  const active = settings.consented && settings.enabled && !autofillNoahOwnOrigin(origin);
  const pageAutomatic = !autofillNoahOwnOrigin(origin) && autofillOriginSecure(origin) && pageAutofillEnabled(settings);
  switch (request.type) {
    case 'noah:state':
      return { active, inline: active && settings.inlineSuggest, pageAutomatic };
    case 'noah:page-fill': {
      if (!pageAutomatic || !isPageRegistration(request.fields)) return null;
      const classes = classifyAutofillForm(request.fields);
      const plan = await planForm(origin, request.fields, 'basic');
      const current = await getSettings();
      if (!plan || !pageAutofillEnabled(current) || current.companionScope !== settings.companionScope) return null;
      return plan.fills.filter(fill => {
        const field = classes[fill.index];
        return field?.kind === 'fill' && PAGE_FIELDS.has(field.key);
      });
    }
    case 'noah:preview': {
      if (!active || !settings.inlineSuggest) return { show: false };
      const plan = await planForm(origin, request.fields, 'basic');
      if (!plan || (!plan.fills.length && !plan.waiting.length)) return { show: false };
      return { show: true, host: plan.host, basic: plan.fills.length, waiting: plan.waiting };
    }
    case 'noah:inline-fill': {
      if (!active || !settings.inlineSuggest) return null;
      return planForm(origin, request.fields, request.tier);
    }
    case 'noah:learn': {
      if (!active || settings.companionScope) return { ok: true };
      const learnBasic = settings.learnBasic && request.trigger !== 'leave';
      const plan = planAutofillLearning({ origin, fields: request.fields, touched: request.touched }, await getVault(), { enabled: true, learnBasic });
      for (const item of plan.save) await putValue(item.key, item.value);
      await addPending(plan.ask.map(item => ({ ...item, host: new URL(origin).host })));
      return { ok: true };
    }
  }
}
