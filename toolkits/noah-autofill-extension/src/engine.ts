/**
 * 「このページに入れる」の流れ。ポップアップ（拡張機能の画面）が呼ぶ。
 * 登録情報の全体は、ページの側（content script）へ渡さない。渡すのは、そのフォームに入れる値だけ。
 */
import type { AutofillFieldSignals } from '../../../lib/noah-autofill-classify.ts';
import type { AutofillKey, AutofillTier } from '../../../lib/noah-autofill-fields.ts';
import { type AutofillSkip, autofillOriginSecure, planAutofill } from '../../../lib/noah-autofill-plan.ts';
import { chrome } from './chrome.ts';
import { getSettings, getVault } from './storage.ts';

export type FillResult =
  | { ok: false; reason: 'off' | 'unsupported' | 'no-form' }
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

const TELL: AutofillSkip[] = ['no-data', 'needs-roman', 'no-option', 'format-unknown', 'too-long', 'insecure'];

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
  if (!autofillOriginSecure(origin)) return { ok: false, reason: 'unsupported' };

  let collected: { token: string; fields: AutofillFieldSignals[] } | undefined;
  try {
    collected = (await chrome.tabs.sendMessage(tabId, { type: 'noah:collect' })) as typeof collected;
  } catch {
    return { ok: false, reason: 'unsupported' };
  }
  if (!collected?.fields?.length) return { ok: false, reason: 'no-form' };

  const plan = planAutofill({ origin, fields: collected.fields }, await getVault(), { enabled: true, learnBasic: settings.learnBasic });
  const fills = plan.fills.filter(fill => fill.tier === tier).map(({ index, value }) => ({ index, value }));
  let written = 0;
  if (fills.length) {
    const reply = (await chrome.tabs.sendMessage(tabId, { type: 'noah:write', token: collected.token, fills })) as { written?: number[] } | undefined;
    written = reply?.written?.length ?? 0;
  }
  const waiting = tier === 'basic' ? [...new Set(plan.fills.filter(fill => fill.tier === 'sensitive').map(fill => fill.key))] : [];
  const skipped = plan.skipped.flatMap(s => (s.key && TELL.includes(s.reason) ? [{ key: s.key, reason: s.reason }] : []));
  return { ok: true, host: new URL(origin).host, written, waiting, skipped: dedupe(skipped) };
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
