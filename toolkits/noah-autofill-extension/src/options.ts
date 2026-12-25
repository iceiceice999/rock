/** 登録情報の画面: 見る・直す・消す、覚え方の設定。 */
import { AUTOFILL_FIELDS, type AutofillKey, autofillTier, countryNames, normalizeAutofillValue } from '../../../lib/noah-autofill-fields.ts';
import { genderChoices, sellerFields, sellerSession, sellerURL, type SellerIntent } from './coconala.ts';
import { parseContactCard } from './contact-card.ts';
import { createAgentManagement, createAgentSwitch, showAgentState } from './agent-switch.ts';
import { chrome } from './chrome.ts';
import manifest from '../manifest.json';
import { readAppleMyCard } from './apple-contacts.ts';
import { describeAgent } from './agent-export.ts';
import { connectCompanion } from './companion.ts';
import { clearEverything, getSettings, getVault, pageAutofillEnabled, putBasicValues, putValue, setSettings, type ExtensionSettings } from './storage.ts';

const app = document.getElementById('app') as HTMLElement;
const HINTS: Partial<Record<AutofillKey, string>> = {
  fullNameKana: 'カタカナ', familyNameKana: 'カタカナ', givenNameKana: 'カタカナ',
  fullNameRoman: 'パスポートと同じつづり', familyNameRoman: 'パスポートと同じつづり', givenNameRoman: 'パスポートと同じつづり',
  phone: '例: 090-1234-5678', postalCode: '例: 100-0001', birthDate: '例: 1990-04-05', address: '1 行で書く時だけ。下の 4 つに分けて書くと、より多くの欄に入ります',
  passportIssueDate: '例: 2020-06-07', passportExpiryDate: '例: 2030-06-07', passportCountry: '例: 日本', nationality: '例: 日本', bankType: '普通・当座・貯蓄',
};
const COUNTRY_KEYS: AutofillKey[] = ['passportCountry', 'nationality'];
const shown = (key: AutofillKey, value: string | undefined): string => (value && COUNTRY_KEYS.includes(key) ? countryNames(value)[1] ?? value : value ?? '');

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) element.setAttribute(name, value);
  for (const child of children) element.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  return element;
}

function sellerRegistration(inputs: Map<AutofillKey, HTMLInputElement>) {
  const gender = el('select', { id: 'seller-gender' }, el('option', { value: '' }, '選択してください'),
    ...genderChoices.map(text => el('option', { value: text }, text)));
  const start = el('button', { type: 'button', id: 'seller-start', class: 'primary' }, 'ココナラに今回だけ登録する');
  const report = el('p', { role: 'status', class: 'muted' });
  start.addEventListener('click', async event => {
    if (!event.isTrusted || start.disabled) return;
    if (!genderChoices.includes(gender.value)) {
      report.textContent = 'ココナラで公開する性別を選んでください。';
      gender.focus();
      return;
    }
    start.disabled = true;
    try {
      const settings = await getSettings();
      if (!pageAutofillEnabled(settings)) {
        report.textContent = 'Nöahのロゴをオンにしてください。';
        return;
      }
      if (settings.companionScope) {
        report.textContent = '相棒にはフリガナと生年月日がありません。連携を解除して、このChromeの登録情報を確認してください。';
        return;
      }
      const v = await getVault();
      for (const [key, input] of inputs) {
        if (!sellerFields.has(key) && key !== 'birthDate') continue;
        const raw = input.value.trim();
        if (raw ? !v[key] || normalizeAutofillValue(key, raw) !== v[key] : !!v[key]) {
          report.textContent = '画面の登録情報と保存内容が異なります。内容を確認してから保存してください。';
          return;
        }
      }
      const missing = [
        !(v.fullName || (v.familyName && v.givenName)) && '氏名',
        !(v.fullNameKana || (v.familyNameKana && v.givenNameKana)) && 'フリガナ',
        !(v.address || (v.prefecture && v.city && v.addressLine1)) && '住所',
        !v.birthDate && '生年月日',
      ].filter(Boolean);
      if (missing.length) {
        report.textContent = '登録情報に' + missing.join('・') + 'を保存してください。';
        return;
      }
      const tab = await chrome.tabs.create({ url: 'about:blank', active: false });
      if (tab.id === undefined) throw Error();
      const intent: SellerIntent = { tabId: tab.id, until: Date.now() + 180000, gender: gender.value, nonce: crypto.randomUUID() };
      await chrome.storage.session.set({ [sellerSession]: intent });
      await chrome.tabs.update(tab.id, { url: sellerURL, active: true });
      report.textContent = '登録画面を開きました。結果や追加の確認はココナラの画面でご確認ください。';
    } catch {
      await chrome.storage.session.remove(sellerSession);
      report.textContent = '登録画面を開けませんでした。';
    } finally { start.disabled = false; }
  });
  return el('section', { class: 'card' }, el('h2', { class: 'flush' }, 'ココナラの出品者情報'),
    el('p', {}, '個人の初回登録専用です。先にココナラのアカウントと、このChromeに保存した氏名、フリガナ、住所、生年月日を確認してください。'),
    el('label', { class: 'field' }, '性別（ココナラで公開されます）', gender),
    el('p', { class: 'muted' }, 'ボタンを押すと登録画面が開き、必要な項目がそろえば3分以内に一度だけ送信します。本人確認、規約への同意、入力済みの情報の変更は行いません。'),
    start, report);
}

async function render(message = ''): Promise<void> {
  const [vault, settings] = await Promise.all([getVault(), getSettings()]);
  const inputs = new Map<AutofillKey, HTMLInputElement>();
  const errors = new Map<AutofillKey, HTMLElement>();
  const group = (tier: 'basic' | 'sensitive') =>
    (Object.keys(AUTOFILL_FIELDS) as AutofillKey[]).filter(key => autofillTier(key) === tier).map(key => {
      const input = el('input', { type: 'text', name: key, value: shown(key, vault[key]), autocomplete: 'off' });
      const error = el('span', { class: 'error', role: 'alert' });
      inputs.set(key, input);
      errors.set(key, error);
      return el('label', { class: 'field' }, AUTOFILL_FIELDS[key].label, input, ...(HINTS[key] ? [el('span', { class: 'muted' }, HINTS[key])] : []), error);
    });

  const status = el('p', { id: 'status', role: 'status' }, message);
  const connection = el('button', { id: 'companion-connection' }, settings.companionScope ? '相棒との連携を解除' : 'Noahの相棒とつなぐ');
  connection.addEventListener('click', () => void (async () => {
    connection.disabled = true;
    try {
      if (settings.companionScope) {
        await setSettings({ companionScope: '' });
        await render('相棒との連携を解除しました。');
      } else {
        const companionScope = await connectCompanion();
        await setSettings({ companionScope });
        await render('相棒とつながりました。拡張機能をONにすると、外部サイトの入力欄で「Noah で入れる」を選べます。');
      }
    } catch {
      status.textContent = '相棒とつながりませんでした。このChromeでNoahを開き、相棒の登録情報と再利用の設定を確認してください。';
    } finally {
      connection.disabled = false;
    }
  })());
  const save = el('button', { class: 'primary', id: 'save' }, '保存する');
  save.addEventListener('click', () => void (async () => {
    let bad = 0;
    for (const [key, input] of inputs) {
      const before = shown(key, vault[key]);
      if (input.value.trim() === before) continue;
      const ok = await putValue(key, input.value);
      input.setAttribute('aria-invalid', String(!ok));
      errors.get(key)!.textContent = ok ? '' : 'この形では保存できません。書き方を確かめてください。';
      if (!ok) bad += 1;
    }
    if (bad) status.textContent = `${bad} 個の項目を保存できませんでした。ほかの項目は保存しました。`;
    else await render('保存しました。');
  })());

  const appleStatus = el('p', { role: 'status' });
  const needsUpdate = chrome.runtime.getManifest().version !== manifest.version;
  const reloadExtension = el('button', { type: 'button' }, 'Nöahの更新を適用');
  reloadExtension.addEventListener('click', () => chrome.runtime.reload());
  const readContacts = el('button', { type: 'button' }, '自分のカードを読み込んで保存');
  readContacts.addEventListener('click', () => void (async () => {
    readContacts.disabled = true;
    appleStatus.textContent = 'Appleの連絡先を読み込んでいます…';
    try {
      const values = await readAppleMyCard();
      await putBasicValues(values);
      for (const [key, value] of Object.entries(values) as [AutofillKey, string][]) {
        vault[key] = value;
        const input = inputs.get(key);
        if (input) {
          input.value = value;
          input.removeAttribute('aria-invalid');
          errors.get(key)!.textContent = '';
        }
      }
      appleStatus.textContent = `自分のカードから ${Object.keys(values).length} 項目を保存しました。`;
    } catch (error) {
      appleStatus.textContent = error instanceof Error ? error.message : 'Appleの連絡先を読み込めませんでした。';
    } finally {
      readContacts.disabled = false;
    }
  })());

  const filePicker = el('input', { type: 'file', accept: '.vcf,text/vcard,text/x-vcard', hidden: '' });
  const pickCard = el('button', { type: 'button' }, '自分のカード（.vcf）を選ぶ');
  const importStatus = el('p', { role: 'status' });
  const saveCard = el('button', { type: 'button', hidden: '' }, '確認した内容を保存');
  saveCard.addEventListener('click', () => save.click());
  pickCard.addEventListener('click', () => filePicker.click());
  filePicker.addEventListener('change', () => void (async () => {
    const file = filePicker.files?.[0];
    filePicker.value = '';
    if (!file) return;
    pickCard.disabled = true;
    try {
      const card = file.size <= 5 * 1024 * 1024 ? parseContactCard(await file.text()) : undefined;
      if (!card) {
        importStatus.textContent = '1人分の連絡先を書き出した .vcf ファイルを選んでください。';
        return;
      }
      for (const [key, value] of Object.entries(card)) {
        const input = inputs.get(key as AutofillKey);
        if (input) {
          input.value = value;
          input.removeAttribute('aria-invalid');
          errors.get(key as AutofillKey)!.textContent = '';
        }
      }
      saveCard.hidden = false;
      importStatus.textContent = '連絡先を下の欄に反映しました。内容を確認して保存すると、自動入力に使えます。';
    } catch {
      importStatus.textContent = 'ファイルを読み取れませんでした。もう一度選んでください。';
    } finally {
      pickCard.disabled = false;
    }
  })());

  const exportAgent = el('button', { type: 'button' }, 'Agent設定を書き出す（JSON）');
  exportAgent.addEventListener('click', () => void (async () => {
    const description = describeAgent(await getSettings());
    const blob = new Blob([JSON.stringify(description, null, 2) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    el('a', { href: url, download: 'noah-agent.json' }).click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  })());

  const learn = el('input', { type: 'checkbox', id: 'learnBasic' });
  learn.checked = settings.learnBasic;
  learn.addEventListener('change', () => void setSettings({ learnBasic: learn.checked }));
  const inline = el('input', { type: 'checkbox', id: 'inlineSuggest' });
  inline.checked = settings.inlineSuggest;
  inline.addEventListener('change', () => void setSettings({ inlineSuggest: inline.checked }));

  const clear = el('button', { id: 'clear' }, '登録情報を全部消す');
  let armed = false;
  clear.addEventListener('click', () => void (async () => {
    if (!armed) {
      armed = true;
      clear.textContent = 'もう一度押すと、全部消します（戻せません）';
      return;
    }
    await clearEverything();
    await render('全部消しました。');
  })());

  const device = el('button', { id: 'cardputer', type: 'button', class: 'switch', role: 'switch',
    'aria-checked': String(!!settings.cardputer) }, settings.cardputer ? '端末確認 ON' : '端末確認 OFF');
  device.addEventListener('click', () => void (async () => {
    const enable = !settings.cardputer;
    if (enable && !await chrome.permissions.request({ permissions: ['nativeMessaging'] })) {
      status.textContent = 'Macとの接続が許可されませんでした。';
      return;
    }
    await setSettings({ cardputer: enable });
    await render(enable ? '端末確認を有効にしました。対象ページを再読み込みしてください。' : '端末確認をオフにしました。');
  })());
  const review = new Set(settings.reviewFields ?? []);
  const checks = (Object.keys(AUTOFILL_FIELDS) as AutofillKey[]).filter(key => autofillTier(key) === 'basic').map(key => {
    const checkbox = el('input', { type:'checkbox', value:key });
    checkbox.checked = review.has(key);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) review.add(key);
      else review.delete(key);
      void setSettings({ reviewFields: [...review] });
    });
    return el('label', {class:'review-item'}, checkbox, AUTOFILL_FIELDS[key].label);
  });
  const agentSwitch = createAgentSwitch(settings);
  agentSwitch.button.hidden = !settings.consented;
  app.replaceChildren(
    el('div', { class: 'bar' }, el('h1', {}, 'Nöahの登録情報'), agentSwitch.button),
    agentSwitch.report,
    sellerRegistration(inputs),
    ...(settings.consented ? [createAgentManagement(settings, () => void render())] : []),
    ...(!settings.globalAutofillConsent && settings.consented ? [el('p', { class: 'muted' }, 'ロゴをオンにすると、対応する外部サイトを開くと氏名・連絡先が入力され、サイトから読み取れるようになります。')] : []),
    ...(needsUpdate ? [
      el('p', { class: 'muted' }, '更新を適用したあと、Nöahの設定を開き直してください。'),
      reloadExtension,
    ] : []),
    el('section', {class:'card', id:'device-review'},
      el('h2', {class:'flush'}, 'マイコンで入力を確認'),
      el('p', {}, '銀行口座・旅券・本人確認欄は必ず確認します。送信先と項目を見て、Enterで今回だけ入力、Bで却下。45秒後は入力しません。'),
      device,
      el('p', {class:'muted'}, 'Macの接続プログラムと登録Agentが必要です。自動入力をオンにすると、対応するフォームで確認を始めます。入力後はサイトが値を読めます。送信や書類提出は行いません。'),
      el('details', {}, el('summary', {}, 'ほかに確認する項目'), ...checks)),
    el('h2', {}, '相棒の登録情報を使う'),
    el('p', { class: 'muted' }, '相棒が覚えた氏名・住所・電話番号・メールを、外部サイトの欄に入れられます。サイトで「Noah で入れる」を押して内容を確認し、送信してください。'),
    el('p', {}, el('a', { href: 'https://avoado.si/aries?from=companion', target: '_blank', rel: 'noopener noreferrer' }, 'Noahで相棒を開く')),
    connection,
    status,
    ...(settings.companionScope ? [
      el('p', { class: 'muted' }, '連携中は相棒の登録情報を使います。このブラウザに保存した項目を使うには、連携を解除してください。'),
    ] : [
      el('section', { class: 'card', 'aria-labelledby': 'apple-card-title' },
        el('h2', { id: 'apple-card-title', class: 'flush' }, 'Appleの連絡先から取り込む'),
        el('p', { class: 'muted' }, 'Macの「連絡先」にある自分のカードの氏名・連絡先・住所を、このChromeの登録情報に反映します。初回はアクセスの許可が必要です。'),
        ...(needsUpdate ? [] : [readContacts]),
        appleStatus,
        el('details', {},
          el('summary', {}, '連絡先ファイルを使う'),
          el('p', { class: 'muted' }, '「連絡先」で自分のカードを選び、「ファイル」→「書き出す」→「vCardを書き出す」で .vcf を保存してください。'),
          pickCard,
          filePicker,
          importStatus,
          saveCard,
        ),
      ),
      el('h2', {}, '普通の項目（このブラウザの中に保存）'),
      ...group('basic'),
      el('h2', {}, '重要な項目（ブラウザを閉じると消えます）'),
      el('p', { class: 'muted' }, '口座とパスポートは、入れる前に毎回、送り先と項目を確かめます。本人の鍵で暗号化する保存先ができるまで、ディスクには書きません。'),
      ...group('sensitive'),
      save,
      el('h2', {}, '覚え方'),
      el('label', { class: 'check' }, learn, '普通の項目の新しい値を、聞かずに覚える（保存済みと違う値と、重要な項目と、送らずに離れたフォームの値は、毎回確かめます）'),
      el('h2', {}, 'このブラウザの登録情報を消す'),
      clear,
    ]),
    el('h2', {}, '入れ方'),
    el('label', { class: 'check' }, inline, '手動で入れるときは、欄の下にNöahの候補を出す'),
    el('h2', {}, 'Agent設定'),
    el('p', { class: 'muted' }, '自動入力の設定をJSONで保存できます。登録情報は含まれません。'),
    exportAgent,
  );
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.settings) return;
  const button = document.querySelector<HTMLButtonElement>('#toggle');
  const settings = changes.settings.newValue as ExtensionSettings | undefined;
  if (button) {
    button.hidden = !settings?.consented;
    if (!settings?.agentPowerScope) showAgentState(button, Boolean(settings && pageAutofillEnabled(settings)));
  }
});

void render();
