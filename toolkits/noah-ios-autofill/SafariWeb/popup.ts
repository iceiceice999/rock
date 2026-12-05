import type { AutofillFieldSignals } from '../../../lib/noah-autofill-classify.ts';
import { vaultFromProfileFields } from '../../../lib/noah-autofill-fields.ts';
import { autofillNoahOwnOrigin, planAutofill } from '../../../lib/noah-autofill-plan.ts';
import { companionPage, noahOrigin, webExtension } from './web-extension.ts';

const power = document.querySelector<HTMLButtonElement>('#power')!;
const button = document.querySelector<HTMLButtonElement>('#primary')!;
const disconnect = document.querySelector<HTMLButtonElement>('#disconnect')!;
const status = document.querySelector<HTMLElement>('#status')!;
const guide = document.querySelector<HTMLElement>('#guide')!;

type NativeReply = { ok?: boolean; connected?: boolean; fields?: Record<string, string> };
const tab = (await webExtension.tabs.query({ active: true, currentWindow: true }))[0];
const url = tab?.url ? new URL(tab.url) : null;
const atNoah = url?.origin === noahOrigin;
const external = url?.protocol === 'https:' && !autofillNoahOwnOrigin(url.origin);
let connected = false;
if (atNoah) {
  document.querySelector('main')!.classList.add('power-sheet');
  document.querySelector<HTMLElement>('#title')!.hidden = guide.hidden = button.hidden = true;
  power.hidden = false;
}
const native = (type: string, payload: object = {}) =>
  webExtension.runtime.sendNativeMessage('si.avoado.noah.autofill', { type, ...payload }) as Promise<NativeReply>;

function render() {
  if (atNoah) {
    power.setAttribute('aria-checked', String(connected));
    power.disabled = false;
    return;
  }
  if (connected && external) {
    guide.textContent = `${url?.hostname} の登録フォームに、相棒の登録情報を入力します。`;
    button.textContent = 'Noahで入れる';
  } else {
    guide.textContent = connected ? 'HTTPSの外部サイトで登録フォームを開き、Safariの拡張機能からNoahを選びます。' : 'Noahで相棒を開き、もう一度Safariの拡張機能からNoahを選びます。';
    button.textContent = 'Noahで相棒を開く';
  }
  button.disabled = false;
  disconnect.hidden = !connected;
}

async function pair(tabId: number) {
  await webExtension.scripting.executeScript({ target: { tabId }, files: ['pair.js'] });
  const issued = await webExtension.tabs.sendMessage(tabId, 'noah:pair-iphone') as { token?: string; expiresAt?: number } | null;
  if (typeof issued?.token !== 'string' || typeof issued.expiresAt !== 'number') {
    status.textContent = '相棒の登録情報を保存して、再利用をオンにしてください。';
    return;
  }
  const saved = await native('connect', { token: issued.token, expiresAt: issued.expiresAt });
  if (!saved?.ok) throw Error('connection');
  connected = true;
}

async function fill(tabId: number, origin: string) {
  await webExtension.scripting.executeScript({ target: { tabId }, files: ['form.js'] });
  const form = await webExtension.tabs.sendMessage(tabId, { type: 'noah:safari-collect' }) as
    { token: string; fields: AutofillFieldSignals[] } | null;
  if (!form) {
    status.textContent = '入力したい欄を選んで、もう一度Noahを開いてください。';
    return;
  }
  const reply = await native('read');
  if (!reply?.ok || !reply.fields) {
    status.textContent = '相棒の登録情報を開けません。再利用の設定と連携を確認してください。';
    return;
  }
  const plan = planAutofill({ origin, fields: form.fields }, vaultFromProfileFields(reply.fields), { enabled: true, learnBasic: false });
  const fills = plan.fills.filter(item => item.tier === 'basic').map(({ index, value }) => ({ index, value }));
  const result = fills.length ? await webExtension.tabs.sendMessage(tabId, { type: 'noah:safari-write', token: form.token, fills }) as
    { count: number } | null : null;
  status.textContent = result?.count ? `${result.count}項目を入力しました。送信前に内容を確認してください。` : '入力できる空欄がありません。';
}

button.addEventListener('click', async () => {
  button.disabled = disconnect.disabled = true;
  status.textContent = '';
  try {
    if (connected && external && tab?.id !== undefined && url) await fill(tab.id, url.origin);
    else await webExtension.tabs.create({ url: companionPage });
  } catch {
    status.textContent = '操作を完了できませんでした。Safariでこのサイトへのアクセスを確認してください。';
  } finally {
    disconnect.disabled = false;
    render();
  }
});

async function disconnectDevice() {
  if (!(await native('disconnect'))?.ok) throw Error('disconnect');
  connected = false;
}

power.addEventListener('click', async () => {
  const turningOff = connected;
  power.disabled = true;
  power.setAttribute('aria-busy', 'true');
  status.textContent = '';
  try {
    if (turningOff) await disconnectDevice();
    else if (tab?.id !== undefined) await pair(tab.id);
    else throw Error('tab');
  } catch {
    status.textContent = turningOff ? '連携を解除できませんでした。もう一度お試しください。'
      : '相棒とつながりませんでした。SafariでNoahへのアクセスを確認してください。';
  } finally {
    power.removeAttribute('aria-busy');
    render();
  }
});

disconnect.addEventListener('click', async () => {
  button.disabled = disconnect.disabled = true;
  try {
    await disconnectDevice();
    status.textContent = 'このiPhoneの連携を解除しました。';
  } catch {
    status.textContent = '連携を解除できませんでした。もう一度お試しください。';
  } finally {
    disconnect.disabled = false;
    render();
  }
});

try {
  connected = (await native('status'))?.connected === true;
  render();
} catch {
  status.textContent = 'Safari拡張を開き直してください。';
}
