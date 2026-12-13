import { AUTOFILL_FIELDS, autofillTier, type AutofillKey } from '../../../lib/noah-autofill-fields.ts';
import type { AutofillFieldSignals } from '../../../lib/noah-autofill-classify.ts';
import { chrome } from './chrome.ts';
import type { ExtensionSettings } from './storage.ts';

export function identityForm(fields: readonly AutofillFieldSignals[]) {
  return fields.some(f => f.visible && /本人確認|本人証明|身分証|本人認証|パスポート|passport|\b(?:e?kyc|identity verification)\b/i
    .test([f.label, f.placeholder, f.name, f.id, f.section].join(' ')));
}

export function requiresDevice(key: AutofillKey, settings: ExtensionSettings, identity: boolean) {
  return settings.cardputer === true && (identity || autofillTier(key) === 'sensitive' || settings.reviewFields?.includes(key));
}

export async function decide(origin: string, key: AutofillKey, identity: boolean) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.port || url.hostname.length > 40 || !/^[a-z0-9.-]+$/.test(url.hostname)) return false;
  const nonce = crypto.randomUUID().replaceAll('-', '');
  const short: Partial<Record<AutofillKey, string>> = {
    passportIssueDate:'旅券発行日', passportExpiryDate:'旅券期限', passportNumber:'旅券番号',
    passportCountry:'旅券発行国', organization:'会社名', bankBranch:'支店名・番号',
    fullNameRoman:'氏名ローマ字', familyNameRoman:'姓ローマ字', givenNameRoman:'名ローマ字'
  };
  const field = (identity ? '本人確認・' : '') + (short[key] ?? AUTOFILL_FIELDS[key].label);
  if (field.length > 13) return false;
  try {
    const reply = await chrome.runtime.sendNativeMessage('si.avoado.noah.cardputer',
      {host:url.hostname, field, nonce}) as {allow?:boolean; nonce?:string};
    return reply?.nonce === nonce && reply.allow === true;
  } catch { return false; }
}
