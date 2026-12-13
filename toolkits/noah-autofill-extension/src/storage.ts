/**
 * 拡張機能の保存先。試作の間の決まり:
 * - 普通の項目は、このブラウザの中（chrome.storage.local）に置く。
 * - 重要な項目（口座・パスポート）は、メモリだけ（chrome.storage.session）に置く。ブラウザを閉じると消える。
 *   本人の鍵で暗号化する保存先（task 104）ができるまで、ディスクに書かない。
 * - Noah に接続する場合は、保存先の識別子だけを残す。
 */
import { AUTOFILL_FIELDS, type AutofillKey, type AutofillVault, autofillKey, autofillTier, normalizeAutofillValue } from '../../../lib/noah-autofill-fields.ts';
import { chrome } from './chrome.ts';

export type ExtensionSettings = {
  agentPowerScope?: string;
  cardputer?: boolean;
  reviewFields?: AutofillKey[];
  /** 最初の説明を読んで、使い始める事に同意した。 */
  consented: boolean;
  /** Agent の ON / OFF。 */
  enabled: boolean;
  /** 普通の項目の新しい値を、聞かずに覚える。 */
  learnBasic: boolean;
  /** 入れられる欄を押した時に、欄の下に Noah の候補を出す。 */
  inlineSuggest: boolean;
  globalAutofillConsent?: boolean;
  companionScope?: string;
};
export const pageAutofillEnabled = (settings: ExtensionSettings): boolean =>
  settings.consented && settings.enabled && settings.globalAutofillConsent === true;

export type PendingItem = { key: AutofillKey; value: string; current?: string; host: string; at: number };

const DEFAULT_SETTINGS: ExtensionSettings = { consented: false, enabled: false, learnBasic: true, inlineSuggest: true };
const area = (key: AutofillKey) => (autofillTier(key) === 'sensitive' ? chrome.storage.session : chrome.storage.local);

export async function getSettings(): Promise<ExtensionSettings> {
  const stored = (await chrome.storage.local.get('settings')).settings as Partial<ExtensionSettings> | undefined;
  return { ...DEFAULT_SETTINGS, ...stored };
}
export async function setSettings(patch: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
  const settings = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ settings });
  return settings;
}

function clean(raw: unknown): AutofillVault {
  const vault: AutofillVault = {};
  if (!raw || typeof raw !== 'object') return vault;
  for (const [key, value] of Object.entries(raw)) {
    if (autofillKey(key) && typeof value === 'string' && value) vault[key] = value;
  }
  return vault;
}

export async function getVault(): Promise<AutofillVault> {
  const [local, session] = await Promise.all([chrome.storage.local.get('vault'), chrome.storage.session.get('vault')]);
  return { ...clean(local.vault), ...clean(session.vault) };
}

/** 形を確かめてから保存する。形が合わない値は保存せず false を返す。空の値は、その項目を消す。 */
export async function putValue(key: AutofillKey, raw: string): Promise<boolean> {
  const store = area(key);
  const vault = clean((await store.get('vault')).vault);
  if (!raw.trim()) {
    delete vault[key];
  } else {
    const value = normalizeAutofillValue(key, raw);
    if (!value) return false;
    vault[key] = value;
  }
  // 段が合う項目だけを、その保存先に置く。
  const sameTier = Object.fromEntries(Object.entries(vault).filter(([k]) => autofillKey(k) && area(k) === store));
  await store.set({ vault: sameTier });
  return true;
}

/** Apply a set of validated ordinary values in one Chrome storage write. */
export async function putBasicValues(values: AutofillVault): Promise<void> {
  const store = chrome.storage.local;
  const vault = clean((await store.get('vault')).vault);
  const basic = Object.fromEntries(Object.entries(vault).filter(([key]) => autofillKey(key) && autofillTier(key) === 'basic'));
  const updates = Object.fromEntries(Object.entries(values).filter(([key]) => autofillKey(key) && autofillTier(key) === 'basic'));
  await store.set({ vault: { ...basic, ...updates } });
}

export async function getPending(): Promise<PendingItem[]> {
  const [local, session] = await Promise.all([chrome.storage.local.get('pending'), chrome.storage.session.get('pending')]);
  const list = [...((local.pending as PendingItem[] | undefined) ?? []), ...((session.pending as PendingItem[] | undefined) ?? [])];
  return list.filter(item => autofillKey(item.key) && typeof item.value === 'string').sort((a, b) => a.at - b.at);
}

async function writePending(list: PendingItem[]): Promise<void> {
  await Promise.all([
    chrome.storage.local.set({ pending: list.filter(item => autofillTier(item.key) === 'basic') }),
    chrome.storage.session.set({ pending: list.filter(item => autofillTier(item.key) === 'sensitive') }),
  ]);
  await chrome.action.setBadgeBackgroundColor({ color: '#a14206' });
  await chrome.action.setBadgeText({ text: list.length ? String(list.length) : '' });
}

/** 確かめ待ちに足す。同じ項目の待ちは、新しい値で置き換える（最大 30 件）。 */
export async function addPending(items: Omit<PendingItem, 'at'>[]): Promise<void> {
  if (!items.length) return;
  let list = await getPending();
  for (const item of items) {
    list = list.filter(old => old.key !== item.key);
    list.push({ ...item, at: Date.now() });
  }
  await writePending(list.slice(-30));
}

/** 確かめ待ちの 1 件を、覚える（accept）か捨てる。 */
export async function resolvePending(key: AutofillKey, accept: boolean): Promise<void> {
  const list = await getPending();
  const item = list.find(p => p.key === key);
  if (item && accept) await putValue(item.key, item.value);
  await writePending(list.filter(p => p.key !== key));
}

export async function clearEverything(): Promise<void> {
  await Promise.all([chrome.storage.local.remove(['vault', 'pending']), chrome.storage.session.remove(['vault', 'pending'])]);
  await chrome.action.setBadgeText({ text: '' });
}

export const FIELD_LABELS = Object.fromEntries(Object.entries(AUTOFILL_FIELDS).map(([key, def]) => [key, def.label])) as Record<AutofillKey, string>;
