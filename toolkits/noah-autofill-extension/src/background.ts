/**
 * 裏で動く部分。ページの側（content script）からの 3 つの頼みを受ける。
 * - noah:state: Agent が ON か、欄の下に候補を出してよいか。
 * - noah:preview / noah:inline-fill: 欄の下の候補。候補には数と項目名だけを返し、値は押された後に、その段の分だけ返す。
 * - noah:learn: 本人が送ったフォーム（または送らずに離れたフォーム）から、覚える候補を作る。
 *   普通の項目の新しい値は保存し、重要な項目と保存済みと違う値は、確かめ待ちに置く（ポップアップで本人が決める）。
 *   送らずに離れたフォームの値は、全部を確かめ待ちに置く（本人が送ると決めた値ではないため）。
 *
 * 奥の入口（task 260。決まりの正本は docs/noah/spec-260-deep-bridge.md の 7 章）:
 * - 右クリック「Nöah で奥を見る」: 選んだ文を一時の置き場に置き、https://avoado.si/noah/pain#deep を開く（文は URL に載せない）。
 * - noah:handoff-take: Nöah の /noah/pain#deep・/noah/pain の頁に入った橋（deep-bridge.js）が、渡された文を 1 回だけ受け取る。読む前に消す。
 * - noah:deep-ask: /noah/pain#deep の橋が、届き方が extension の場所（arXiv）へのたずねを頼む。受け取るのは場所の id と言葉だけで、
 *   頁から URL は受け取らない。URL は接続口の式（lib/noah-deep-connectors.ts）が作る。
 */
import { type AutofillFieldSignals } from '../../../lib/noah-autofill-classify.ts';
import { autofillNoahOwnOrigin, autofillOriginSecure, planAutofillLearning } from '../../../lib/noah-autofill-plan.ts';
import { noahDeepPlace } from '../../../lib/noah-deep-places.ts';
import { type NoahDeepPlaceResult, noahDeepRunner, noahDeepSleep } from '../../../lib/noah-deep-run.ts';
import type { NoahDeepTerms } from '../../../lib/noah-deep-terms.ts';
import { NOAH_HANDOFF_KEY, type NoahHandoffKind, noahBridgeTerms, noahHandoffKindOfPath, noahHandoffParse } from '../../../lib/noah-handoff.ts';
import { NOAH_PUBLIC_ORIGIN } from '../../../lib/noah-public-origin.ts';
import { type MessageSender, chrome } from './chrome.ts';
import { isCoconala, isSellerForm, sellerFields, sellerSession, sellerURL, genderChoices, type SellerIntent } from './coconala.ts';
import { planForm } from './engine.ts';
import { openNoahHandoff } from './handoff.ts';
import { isPageRegistration } from './page-registration.ts';
import { addPending, getSettings, getVault, pageAutofillEnabled, putValue } from './storage.ts';

type Request =
  | { type: 'noah:state' }
  | { type: 'noah:seller-consume'; nonce: string }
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
  if (m.type === 'noah:seller-consume' && typeof m.nonce === 'string') return { type: m.type, nonce: m.nonce };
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

/* ---------- 奥の入口（右クリックと、Nöah の頁に入った橋） ---------- */

const DEEP_MENU = 'noah-deep';

// 右クリックの項目は、入れた時・更新した時に作る（ブラウザが覚えている）。もうある時の誤り（同じ id）は無視する。
chrome.runtime.onInstalled?.addListener(() => {
  chrome.contextMenus?.create({ id: DEEP_MENU, title: 'Nöah で奥を見る', contexts: ['selection'] }, () => void chrome.runtime.lastError);
});
chrome.contextMenus?.onClicked.addListener((info) => {
  if (info.menuItemId === DEEP_MENU && typeof info.selectionText === 'string') void openNoahHandoff('deep', info.selectionText);
});

/** 橋からの 2 つの頼み。今ある頼み（parse）とは別の分かれ道で受ける。 */
type BridgeRequest =
  | { type: 'noah:handoff-take'; kind: NoahHandoffKind }
  | { type: 'noah:deep-ask'; place: string; terms: NoahDeepTerms };

function parseBridge(message: unknown): BridgeRequest | null {
  if (!message || typeof message !== 'object') return null;
  const m = message as { type?: unknown; kind?: unknown; place?: unknown; terms?: unknown };
  if (m.type === 'noah:handoff-take') return m.kind === 'deep' || m.kind === 'pain' ? { type: 'noah:handoff-take', kind: m.kind } : null;
  if (m.type === 'noah:deep-ask') {
    if (typeof m.place !== 'string' || m.place.length > 64) return null;
    const terms = noahBridgeTerms(m.terms);
    return terms ? { type: 'noah:deep-ask', place: m.place, terms } : null;
  }
  return null;
}

/**
 * 送り主の頁の種類。この拡張の、一番上の画面で、ブラウザが付けた URL が Nöah の /noah/pain#deep か /noah/pain の時だけ。
 * それ以外（ほかのサイト・似た path・枠の中）は null。
 */
function bridgeKindOf(sender: MessageSender): NoahHandoffKind | null {
  if (!fromOurPage(sender)) return null;
  let url: URL;
  try { url = new URL(sender.url); } catch { return null; }
  return url.origin === NOAH_PUBLIC_ORIGIN ? noahHandoffKindOfPath(url.pathname, url.hash) : null;
}

/** たずね役は、裏側に 1 つだけ作る（同じ場所への間隔と、10 分の記憶を、全部のタブで分け合うため）。 */
const deepRunner = noahDeepRunner({ fetch: (input, init) => fetch(input, init), now: () => Date.now(), sleep: noahDeepSleep });

async function answerBridge(request: BridgeRequest, kind: NoahHandoffKind): Promise<string | NoahDeepPlaceResult | null> {
  if (request.type === 'noah:handoff-take') {
    // 頁の種類と違う渡しは、読まない（読むと消えて、合う頁が受け取れなくなるため）。
    if (request.kind !== kind) return null;
    const stored = await chrome.storage.session.get(NOAH_HANDOFF_KEY);
    // 先に消してから確かめる（確かめに通らない物も、置き場に残さない）。
    await chrome.storage.session.remove(NOAH_HANDOFF_KEY);
    return noahHandoffParse(stored[NOAH_HANDOFF_KEY], request.kind, Date.now());
  }
  // たずねるのは /noah/pain#deep の頁の橋からだけ。届き方が extension の場所だけ。
  if (kind !== 'deep') return null;
  if (noahDeepPlace(request.place)?.reach !== 'extension') return { place: request.place, state: 'failed', reason: 'blocked' };
  return deepRunner.ask(request.place, request.terms);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const bridge = parseBridge(message);
  if (bridge) {
    const kind = bridgeKindOf(sender);
    if (!kind) return;
    void answerBridge(bridge, kind).then(sendResponse, () => sendResponse(null));
    return true;
  }
  const request = parse(message);
  if (!request || !fromOurPage(sender)) return;
  // 送り先の名前は、ブラウザが付けた送り主の URL から取る。ページが書いた値は使わない。
  void handle(request, new URL(sender.url), sender.tab?.id, sender.documentId).then(sendResponse, () => sendResponse(null));
  return true;
});

async function sellerIntent(tabId: number | undefined): Promise<SellerIntent | undefined> {
  const intent = (await chrome.storage.session.get(sellerSession))[sellerSession] as SellerIntent | undefined;
  if (tabId !== undefined && intent?.tabId === tabId && intent.until > Date.now() && genderChoices.includes(intent.gender)) return intent;
}

// The first document in the newly opened tab spends the launch ticket, even on a login redirect.
// A refresh, another document or a worker restart cannot recover a pending submission.
let claimed: { documentId: string; intent: SellerIntent } | undefined;
let claiming = false;
async function bindSeller(tabId: number, documentId: string, url: URL) {
  if (claimed?.intent.tabId === tabId && (claimed.documentId !== documentId || url.href !== sellerURL)) claimed = undefined;
  if (claiming) return;
  claiming = true;
  try {
    const intent = await sellerIntent(tabId);
    if (!intent) return;
    await chrome.storage.session.remove(sellerSession);
    if (url.href === sellerURL) claimed = { documentId, intent };
  } finally { claiming = false; }
}
function currentGrant(tabId?: number, documentId?: string) {
  if (claimed && claimed.documentId === documentId && claimed.intent.tabId === tabId &&
      claimed.intent.until > Date.now()) return claimed.intent;
}
chrome.storage.onChanged?.addListener((changes, area) => {
  if (area === 'local' && (changes.settings || changes.vault)) {
    claimed = undefined;
    void chrome.storage.session.remove(sellerSession);
  }
  if (area === 'session' && changes[sellerSession]?.newValue) claimed = undefined;
});
function cancelTab(tabId: number) {
  if (claimed?.intent.tabId === tabId) claimed = undefined;
  void sellerIntent(tabId).then(intent => { if (intent) return chrome.storage.session.remove(sellerSession); });
}
chrome.tabs?.onRemoved?.addListener(cancelTab);
chrome.tabs?.onUpdated?.addListener((tabId, change) => {
  if (change.url && change.url !== 'about:blank' && change.url !== sellerURL) cancelTab(tabId);
});

async function handle(request: Request, url: URL, tabId?: number, documentId?: string): Promise<unknown> {
  const { origin } = url;
  const settings = await getSettings();
  // Noah 自身の画面では、候補を出さない・入れない・覚えない（manifest の exclude_matches で、ページの側もそもそも動かない）。
  const active = settings.consented && settings.enabled && !autofillNoahOwnOrigin(origin);
  const pageAutomatic = !autofillNoahOwnOrigin(origin) && autofillOriginSecure(origin) && pageAutofillEnabled(settings);
  switch (request.type) {
    case 'noah:state':
      if (tabId !== undefined && documentId && isCoconala(url)) await bindSeller(tabId, documentId, url);
      return { active, inline: active && settings.inlineSuggest, pageAutomatic, ...(settings.cardputer && pageAutomatic ? {device: true} : {}) };
    case 'noah:seller-consume':
      if (!pageAutomatic || url.href !== sellerURL || currentGrant(tabId, documentId)?.nonce !== request.nonce) return false;
      claimed = undefined;
      return !settings.companionScope;
    case 'noah:page-fill': {
      if (isCoconala(url)) {
        if (!pageAutomatic || url.href !== sellerURL || !isSellerForm(request.fields)) return null;
        const intent = currentGrant(tabId, documentId);
        const grant = intent && intent.scope === settings.companionScope ? intent : undefined;
        const allowed = grant ? new Set([...sellerFields, 'birthDate']) : sellerFields;
        const plan = await planForm(origin, request.fields, 'basic', 'auto', allowed, true);
        if (!plan || JSON.stringify(settings) !== JSON.stringify(await getSettings())) return null;
        if (grant && currentGrant(tabId, documentId)?.nonce !== grant.nonce) return null;
        return { fills: plan.fills, grant };
      }
      if (!pageAutomatic || !isPageRegistration(request.fields, settings.cardputer)) return null;
      const plan = await planForm(origin, request.fields, 'basic', 'auto', PAGE_FIELDS);
      const current = await getSettings();
      if (!plan || !pageAutofillEnabled(current) || current.companionScope !== settings.companionScope) return null;
      return plan.fills;
    }
    case 'noah:preview': {
      if (!active || !settings.inlineSuggest) return { show: false };
      const plan = await planForm(origin, request.fields, 'basic', 'preview');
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
