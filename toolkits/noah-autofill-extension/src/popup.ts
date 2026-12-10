/** ポップアップ: ON/OFF、このページに入れる、重要な項目の確かめ、覚える物の確かめ、このページから Nöah へ（奥を見る・これ不便）。 */
import { type AutofillSkip, autofillNoahOwnOrigin } from '../../../lib/noah-autofill-plan.ts';
import { noahPainNote } from '../../../lib/noah-handoff.ts';
import { chrome } from './chrome.ts';
import { type FillResult, fillTab } from './engine.ts';
import { openNoahHandoff } from './handoff.ts';
import { createAgentManagement, createAgentSwitch } from './agent-switch.ts';
import { FIELD_LABELS, getPending, getSettings, pageAutofillEnabled, resolvePending, setSettings } from './storage.ts';

type Child = HTMLElement | string | null | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<Record<string, string>> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) if (value !== undefined) element.setAttribute(name, value);
  add(element as HTMLElement, ...children);
  return element;
}
/** 子を足す。ページから来た値も表示するので、文字は文字としてだけ入れる（HTML として解釈させない）。 */
function add(parent: HTMLElement, ...children: Child[]): void {
  for (const child of children) if (child) parent.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
}

const REASONS: Partial<Record<AutofillSkip, string>> = {
  'no-data': '登録情報に無い',
  'needs-roman': 'ローマ字の氏名・住所の登録が要る',
  'no-option': '選択肢に合う物が無い',
  'format-unknown': '書き方を決められない',
  'too-long': '欄の長さに入らない',
  insecure: '暗号化されていない通信なので入れない',
};
const app = document.getElementById('app') as HTMLElement;
let result: FillResult | null = null;
let confirmed = 0;
let busy = false;

async function targetTab(): Promise<{ id?: number; url?: string; title?: string } | undefined> {
  // 試験の時だけ、対象のタブを URL で指定できる（ポップアップを普通のタブとして開くため）。
  const forced = Number(new URLSearchParams(location.search).get('tabId'));
  if (forced) return chrome.tabs.get(forced);
  return (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
}

async function run(tier: 'basic' | 'sensitive'): Promise<void> {
  const tab = await targetTab();
  if (!tab?.id || busy) return;
  busy = true;
  await render();
  try {
    const next = await fillTab(tab.id, tier);
    if (tier === 'sensitive' && next.ok && result?.ok) {
      // 重要な項目を入れた後は、最初の結果に数を足して、確かめ待ちを消す。
      confirmed = next.written;
      result = { ...result, waiting: [] };
    } else {
      result = next;
      confirmed = 0;
    }
  } finally {
    busy = false;
    await render();
  }
}

function consentView(): HTMLElement[] {
  const start = h('button', { class: 'primary', id: 'consent' }, '同意して使い始める');
  start.addEventListener('click', () => void setSettings({ consented: true, enabled: true, globalAutofillConsent: true }).then(render));
  return [
    h('h1', {}, 'Noah 自動入力（試作）'),
    h('p', {}, '対応する外部サイトの登録欄に、氏名や連絡先を入れます。'),
    h('ul', {},
      h('li', {}, 'ロゴがオンの間は、外部サイトを開くと、そのサイトが読める登録欄へ氏名や連絡先が自動で入ります。'),
      h('li', {}, 'あなたが自分で打って送ったフォームから、氏名・住所・電話などを覚えます。送らずに離れたフォームの値は、覚える前に必ず確かめます。'),
      h('li', {}, 'パスワード・カード番号・認証コード・個人番号は、覚えません。入れません。'),
      h('li', {}, '普通の項目は、このブラウザの中に保存します。口座とパスポートは、ブラウザを閉じると消えます（試作の間）。'),
      h('li', {}, '設定でNoahの相棒とつなぐと、相棒が覚えた氏名・住所・電話番号・メールを使えます。'),
    ),
    start,
  ];
}

function resultView(): HTMLElement | null {
  if (!result) return null;
  if (!result.ok) {
    const text = result.reason === 'off' ? 'OFF の間は入れません。' : result.reason === 'no-form' ? 'このページに、入れられる欄が見つかりません。' : result.reason === 'noah' ? 'Noah の画面では使いません（Noah の外のページで使えます）。' : 'このページでは使えません（https のページで使えます）。ページを開き直すと使える事があります。';
    return h('div', { class: 'card', id: 'result' }, text);
  }
  const box = h('div', { class: 'card', id: 'result' }, h('div', { class: 'value' }, `${result.written + confirmed} 個の欄に入れました。`));
  for (const skip of result.skipped) add(box, h('div', { class: 'muted' }, `${FIELD_LABELS[skip.key]}: ${REASONS[skip.reason] ?? '入れませんでした'}`));
  return box;
}

function waitingView(): HTMLElement | null {
  if (!result?.ok || !result.waiting.length) return null;
  const confirm = h('button', { class: 'primary', id: 'confirm' }, '確かめて入れる');
  confirm.addEventListener('click', () => void run('sensitive'));
  return h('div', { class: 'card warn', id: 'waiting' },
    h('div', {}, '次の項目は、送り先を確かめてから入れます。'),
    h('div', { class: 'value' }, `送り先: ${result.host}`),
    h('div', {}, result.waiting.map(key => FIELD_LABELS[key]).join('・')),
    confirm,
  );
}

async function pendingView(): Promise<HTMLElement | null> {
  const pending = await getPending();
  if (!pending.length) return null;
  const box = h('div', { class: 'card', id: 'pending' }, h('h2', { class: 'flush' }, `覚えるか確かめる物（${pending.length}）`));
  for (const item of pending) {
    const yes = h('button', { class: 'small', 'data-accept': item.key }, '覚える');
    const no = h('button', { class: 'small', 'data-reject': item.key }, '覚えない');
    yes.addEventListener('click', () => void resolvePending(item.key, true).then(render));
    no.addEventListener('click', () => void resolvePending(item.key, false).then(render));
    add(box, h('div', { class: 'item' },
      h('div', {},
        h('div', { class: 'muted' }, `${FIELD_LABELS[item.key]}（${item.host}）`),
        h('div', { class: 'value' }, item.value),
        item.current ? h('div', { class: 'muted' }, `今の登録: ${item.current}`) : null,
      ),
      h('div', { class: 'actions' }, yes, no),
    ));
  }
  return box;
}

/* ---------- このページから Nöah へ（task 260。spec-260 の 7 章） ---------- */

/** 「これ不便」の一言の上限（字）。 */
const PAIN_NOTE_MAX = 200;
/** 書きかけの一言（画面を描き直しても消えないように、ポップアップを開いている間だけ持つ。保存しない）。 */
let painNote = '';
let handing = false;

/** 「奥を見る」: 開いている頁で選んだ文、無ければ頁の題。聞けない頁（拡張が入らない頁）では、タブの題。 */
async function lookDeep(tab: { id?: number; title?: string }): Promise<void> {
  if (handing || !tab.id) return;
  handing = true;
  try {
    const context = (await chrome.tabs.sendMessage(tab.id, { type: 'noah:page-context' }).catch(() => null)) as { title?: unknown; selection?: unknown } | null;
    const selection = typeof context?.selection === 'string' ? context.selection.trim() : '';
    const title = typeof context?.title === 'string' && context.title.trim() ? context.title : tab.title ?? '';
    await openNoahHandoff('deep', selection || title);
  } finally {
    handing = false;
  }
}

/** 「これ不便」: 頁の題（タブの題）と host と、本人が書いた一言を、/noah/pain へ渡す。 */
async function sendPain(tab: { title?: string }, host: string): Promise<void> {
  const text = noahPainNote(tab.title ?? '', host, painNote);
  if (handing || !text) return;
  handing = true;
  try {
    if (await openNoahHandoff('pain', text)) painNote = '';
  } finally {
    handing = false;
  }
}

/** 枠「このページから Nöah へ」。https: の頁だけ。Nöah の頁では出さない。 */
function handoffView(tab: { id?: number; url?: string; title?: string } | undefined): HTMLElement | null {
  let url: URL;
  try { url = new URL(tab?.url ?? ''); } catch { return null; }
  if (!tab?.id || url.protocol !== 'https:' || autofillNoahOwnOrigin(url.origin)) return null;
  const deep = h('button', { class: 'primary', id: 'noah-deep' }, '奥を見る');
  deep.addEventListener('click', () => void lookDeep(tab));
  const note = h('textarea', { id: 'noah-pain-note', maxlength: String(PAIN_NOTE_MAX), rows: '2', placeholder: '例: 予約の画面が毎回ログアウトする' });
  note.value = painNote;
  const send = h('button', { id: 'noah-pain-send' }, '送る');
  const sync = () => { send.disabled = !painNote.trim(); };
  sync();
  note.addEventListener('input', () => { painNote = note.value.slice(0, PAIN_NOTE_MAX); sync(); });
  send.addEventListener('click', () => void sendPain(tab, url.host));
  return h('div', { class: 'card handoff', id: 'noah-handoff' },
    h('h2', { class: 'flush' }, 'このページから Nöah へ'),
    h('p', { class: 'muted' }, '選んだ文と、あなたが書いた一言だけを送ります。ページの中身は読みません。'),
    deep,
    h('label', { class: 'field' }, 'これ不便（200 字まで）', note),
    send,
  );
}

async function render(): Promise<void> {
  const settings = await getSettings();
  if (!settings.consented) return void app.replaceChildren(...consentView());
  const tab = await targetTab();
  let host = '';
  try {
    const url = new URL(tab?.url ?? '');
    host = url.host;
  } catch {
    host = '';
  }
  const toggle = createAgentSwitch(settings, () => { result = null; void render(); });
  const fill = h('button', { class: 'primary', id: 'fill' }, busy ? '入れています' : 'このページに入れる');
  fill.disabled = !settings.enabled || busy;
  fill.addEventListener('click', () => void run('basic'));
  const options = h('button', { id: 'options' }, '登録情報を見る・直す');
  options.addEventListener('click', () => void chrome.runtime.openOptionsPage());
  const live = h('div', { 'aria-live': 'polite' });
  add(live, resultView(), waitingView());
  const pending = await pendingView();
  const handoff = handoffView(tab);
  const wasOpen = app.querySelector<HTMLDetailsElement>('#site-controls')?.open ?? false;
  const siteControls = h('details', { class: 'site-controls', id: 'site-controls' },
    h('summary', {}, '手動入力'),
    h('p', { class: 'muted', id: 'site' }, host ? `このページ: ${host}` : 'ページを開いてから押してください。'),
    fill,
    live,
  );
  siteControls.open = wasOpen || busy || result !== null;
  app.classList.add('connection-popup');
  app.replaceChildren(
    h('h1', { class: 'connection-title' }, 'Nöah'),
    h('div', { class: 'connection-panel' },
      toggle.button,
      h('p', { class: 'connection-state', role: 'status' }, settings.agentPowerScope ? '一括管理' : pageAutofillEnabled(settings) ? 'オン' : 'オフ'),
    ),
    ...(!settings.globalAutofillConsent ? [h('p', { class: 'muted global-autofill-note' }, 'ロゴをオンにすると、対応する外部サイトを開いたときに氏名・連絡先が入力されます。サイトは入力された情報を読み取れます。')] : []),
    toggle.report,
    h('div', { class: 'connection-actions' }, siteControls, options),
    ...(handoff ? [h('div', { class: 'connection-handoff' }, handoff)] : []),
    createAgentManagement(settings, () => void render()),
    ...(pending ? [h('div', { class: 'connection-pending' }, pending)] : []),
  );
}

void render();
