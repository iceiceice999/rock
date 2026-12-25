/**
 * 「このページに入れる」の流れ。ポップアップ（拡張機能の画面）と、欄の下の候補（裏で動く部分が受ける）が使う。
 * 登録情報の全体は、ページの側（content script）へ渡さない。渡すのは、そのフォームに入れる値だけ。
 */
import type { AutofillFieldSignals } from '../../../lib/noah-autofill-classify.ts';
import type { AutofillKey, AutofillTier } from '../../../lib/noah-autofill-fields.ts';
import { type AutofillSkip, autofillNoahOwnOrigin, autofillOriginSecure, planAutofill } from '../../../lib/noah-autofill-plan.ts';
import { decide, identityForm, requiresDevice } from './cardputer.ts';
import { chrome } from './chrome.ts';
import { getSettings, getVault } from './storage.ts';
import { getCompanionVault } from './companion.ts';

export type FillResult =
  | { ok: false; reason: 'off' | 'unsupported' | 'no-form' | 'noah' }
  | {
      ok: true;
      host: string;
      /** 今回入れた欄の数。 */
      written: number;
      /** 本人の確かめを待っている重要な項目（値は含めない）。 */
      waiting: AutofillKey[];
      /** 入れなかった欄のうち、本人に伝える価値がある物。 */
      skipped: { key: AutofillKey; reason: AutofillSkip }[];
    };

/** 1 つのフォームの計画のうち、ページの側へ渡してよい物。値は、指定した段の物だけを含む。 */
export type FormPlan = {
  host: string;
  fills: { index: number; value: string }[];
  /** 本人の確かめを待つ重要な項目の名前（値は含めない）。段が basic の時だけ。 */
  waiting: AutofillKey[];
  skipped: { key: AutofillKey; reason: AutofillSkip }[];
};

const TELL: AutofillSkip[] = ['no-data', 'needs-roman', 'no-option', 'format-unknown', 'too-long', 'insecure'];

/**
 * 送り先とフォームの欄から、指定した段の計画を作る。Agent が OFF・同意の前・安全でない送り先なら null。
 * origin は、ブラウザが決めた送り先（タブか送り主の URL）を渡す。ページが書いた値は使わない。
 */
export async function planForm(origin: string, fields: readonly AutofillFieldSignals[], tier: AutofillTier, mode: 'fill' | 'preview' | 'auto' = 'fill', allowed?: Set<string>, strict = false): Promise<FormPlan | null> {
  const settings = await getSettings();
  if (!settings.consented || !settings.enabled || !autofillOriginSecure(origin)) return null;
  const vault = settings.companionScope ? await getCompanionVault(settings.companionScope) : await getVault();
  const current = await getSettings();
  if (!current.consented || !current.enabled || current.companionScope !== settings.companionScope) return null;
  const plan = planAutofill({ origin, fields }, vault, { enabled: true, learnBasic: settings.learnBasic });
  const identity = identityForm(fields);
  if (JSON.stringify(settings) !== JSON.stringify(current)) return null;
  const selected = plan.fills.filter(f => mode === 'auto'
    ? (allowed?.has(f.key) || (!strict && current.cardputer && (f.tier === 'sensitive' || current.reviewFields?.includes(f.key))))
    : f.tier === tier);
  if (mode !== 'preview' && current.cardputer) {
    const guarded = [...new Set(selected.filter(f => requiresDevice(f.key, current, identity)).map(f => f.key))];
    for (const key of guarded) {
      if (!await decide(origin, key, identity)) return null;
      if (JSON.stringify(await getSettings()) !== JSON.stringify(current)) return null;
    }
    if (guarded.length) {
      const latest = current.companionScope ? await getCompanionVault(current.companionScope) : await getVault();
      const next = planAutofill({origin, fields}, latest, {enabled:true, learnBasic:current.learnBasic});
      if (JSON.stringify(next.fills) !== JSON.stringify(plan.fills) ||
          JSON.stringify(await getSettings()) !== JSON.stringify(current)) return null;
    }
  }
  return {
    host: new URL(origin).host,
    fills: selected.map(({ index, value }) => ({ index, value: mode === 'preview' ? '' : value })),
    waiting: tier === 'basic' ? [...new Set(plan.fills.filter(fill => fill.tier === 'sensitive').map(fill => fill.key))] : [],
    skipped: dedupe(plan.skipped.flatMap(s => (s.key && TELL.includes(s.reason) ? [{ key: s.key, reason: s.reason }] : []))),
  };
}

export async function fillTab(tabId: number, tier: AutofillTier): Promise<FillResult> {
  const settings = await getSettings();
  if (!settings.consented || !settings.enabled) return { ok: false, reason: 'off' };
  const tab = await chrome.tabs.get(tabId);
  let origin: string;
  try {
    origin = new URL(tab.url ?? '').origin;
  } catch {
    return { ok: false, reason: 'unsupported' };
  }
  // Noah 自身の画面は、Noah の登録の仕組み（保存した情報・「Appleで続ける」「Google で続ける」）が埋める。
  if (autofillNoahOwnOrigin(origin)) return { ok: false, reason: 'noah' };
  if (!autofillOriginSecure(origin)) return { ok: false, reason: 'unsupported' };

  let collected: { token: string; fields: AutofillFieldSignals[] } | undefined;
  try {
    collected = (await chrome.tabs.sendMessage(tabId, { type: 'noah:collect' })) as typeof collected;
  } catch {
    return { ok: false, reason: 'unsupported' };
  }
  if (!collected?.fields?.length) return { ok: false, reason: 'no-form' };

  const plan = await planForm(origin, collected.fields, tier);
  if (!plan) return { ok: false, reason: 'off' };
  if ((await chrome.tabs.get(tabId)).url !== tab.url) return { ok:false, reason:'unsupported' };
  let written = 0;
  if (plan.fills.length) {
    const reply = (await chrome.tabs.sendMessage(tabId, { type: 'noah:write', token: collected.token, fills: plan.fills })) as { written?: number[] } | undefined;
    written = reply?.written?.length ?? 0;
  }
  return { ok: true, host: plan.host, written, waiting: plan.waiting, skipped: plan.skipped };
}

function dedupe(list: { key: AutofillKey; reason: AutofillSkip }[]): { key: AutofillKey; reason: AutofillSkip }[] {
  const seen = new Set<string>();
  return list.filter(item => {
    const id = `${item.key}:${item.reason}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
