/** ポップアップ: ON/OFF、このページに入れる、重要な項目の確かめ、覚える物の確かめ。 */
import { autofillNoahOwnOrigin, autofillOriginSecure, type AutofillSkip } from '../../../lib/noah-autofill-plan.ts';
import { chrome } from './chrome.ts';
import manifest from '../manifest.json';
import { type FillResult, fillTab } from './engine.ts';
import { createAgentSwitch } from './agent-switch.ts';
import { FIELD_LABELS, getPending, getSettings, resolvePending, setSettings } from './storage.ts';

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

async function targetTab(): Promise<{ id?: number; url?: string } | undefined> {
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
  start.addEventListener('click', () => void setSettings({ consented: true, enabled: true }).then(render));
  return [
    h('h1', {}, 'Noah 自動入力（試作）'),
    h('p', {}, '登録情報を、開いているページの入力欄へ 1 回の操作で入れます。'),
    h('ul', {},
      h('li', {}, 'サイトごとに、ページを開くだけで入力するか、登録欄を選んでから入力するかを設定できます。'),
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

async function render(): Promise<void> {
  const settings = await getSettings();
  if (!settings.consented) return void app.replaceChildren(...consentView());
  const tab = await targetTab();
  let host = '';
  let origin = '';
  try {
    const url = new URL(tab?.url ?? '');
    host = url.host;
    origin = url.origin;
  } catch {
    host = '';
  }
  const toggle = createAgentSwitch(settings, () => { result = null; void render(); });
  const siteMode = (key: 'autoFillOrigins' | 'pageAutoFillOrigins', id: string) => {
    const input = h('input', { type: 'checkbox', id });
    input.checked = !!settings[key]?.includes(origin);
    input.addEventListener('change', async () => {
      input.disabled = true;
      try {
        const current = await getSettings();
        const origins = new Set(current[key] ?? []);
        if (input.checked) origins.add(origin);
        else origins.delete(origin);
        await setSettings({ [key]: [...origins] });
      } catch {
        input.checked = !input.checked;
      } finally {
        input.disabled = false;
      }
    });
    return input;
  };
  const autoFill = siteMode('autoFillOrigins', 'auto-fill-site');
  const pageAutoFill = siteMode('pageAutoFillOrigins', 'page-auto-fill-site');
  const supportsAuto = chrome.runtime.getManifest().version === manifest.version && origin && autofillOriginSecure(origin) && !autofillNoahOwnOrigin(origin);
  const fill = h('button', { class: 'primary', id: 'fill' }, busy ? '入れています' : 'このページに入れる');
  fill.disabled = !settings.enabled || busy;
  fill.addEventListener('click', () => void run('basic'));
  const options = h('button', { id: 'options' }, '登録情報を見る・直す');
  options.addEventListener('click', () => void chrome.runtime.openOptionsPage());
  const live = h('div', { 'aria-live': 'polite' });
  add(live, resultView(), waitingView());
  const pending = await pendingView();
  const wasOpen = app.querySelector<HTMLDetailsElement>('#site-controls')?.open ?? false;
  const siteControls = h('details', { class: 'site-controls', id: 'site-controls' },
    h('summary', {}, 'サイト設定'),
    h('p', { class: 'muted', id: 'site' }, host ? `このページ: ${host}` : 'ページを開いてから押してください。'),
    ...(supportsAuto ? [
      h('label', { class: 'check' }, pageAutoFill, '開くだけで氏名・連絡先を自動入力'),
      h('label', { class: 'check' }, autoFill, '登録欄を選んだときにも自動入力'),
    ] : []),
    fill,
    live,
  );
  siteControls.open = wasOpen || busy || result !== null;
  app.classList.add('connection-popup');
  app.replaceChildren(
    h('h1', { class: 'connection-title' }, 'Nöah'),
    h('div', { class: 'connection-panel' },
      toggle,
      h('p', { class: 'connection-state', role: 'status' }, settings.enabled ? 'オン' : 'オフ'),
    ),
    h('div', { class: 'connection-actions' }, siteControls, options),
    ...(pending ? [h('div', { class: 'connection-pending' }, pending)] : []),
  );
}

void render();
