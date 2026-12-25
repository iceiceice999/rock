import { classifyAutofillForm, type AutofillFieldSignals } from '../../../lib/noah-autofill-classify.ts';

export const sellerURL = 'https://coconala.com/mypage/user_information';
export const sellerSession = 'coconala-personal-registration';
export const genderChoices = ['男性', '女性', 'その他', '無回答'];
export type SellerIntent = { tabId: number; gender: string; until: number; scope?: string; nonce: string };
export const sellerFields = new Set([
  'fullName', 'familyName', 'givenName', 'fullNameKana', 'familyNameKana', 'givenNameKana',
  'postalCode', 'prefecture', 'city', 'addressLine1', 'addressLine2', 'address',
]);

export function isCoconala(url: URL): boolean {
  return /(^|\.)coconala\.com$/i.test(url.hostname);
}

export function isSellerForm(fields: readonly AutofillFieldSignals[]): boolean {
  if (fields.some(f => /password|one-time-code|cc-|captcha|otp|本人確認|認証コード|マイナンバー|銀行|口座|カード番号/i
    .test([f.type, f.autocomplete, f.id, f.name, f.label].join(' ')) || f.type === 'file')) return false;
  const classes = classifyAutofillForm(fields);
  if (classes.some((c, i) => fields[i].visible && c.kind === 'fill' && !sellerFields.has(c.key) && c.key !== 'birthDate')) return false;
  const keys = new Set(classes.flatMap((c,i) => fields[i].visible && c.kind === 'fill' && c.confidence === 'high' ? [c.key] : []));
  return (keys.has('fullName') || (keys.has('familyName') && keys.has('givenName'))) &&
    (keys.has('address') || keys.has('addressLine1') || (keys.has('postalCode') && keys.has('prefecture')));
}
