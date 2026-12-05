import { normalizeAutofillValue, type AutofillVault } from '../../../lib/noah-autofill-fields.ts';
import { chrome } from './chrome.ts';

const CONTACT_FIELDS = [
  'fullName', 'familyName', 'givenName', 'familyNameKana', 'givenNameKana',
  'email', 'phone', 'addressLine1', 'addressLine2', 'city', 'prefecture', 'postalCode',
] as const;

type ContactReply = { status?: unknown; values?: unknown };

export async function readAppleMyCard(): Promise<AutofillVault> {
  // Chrome requires the permission request to start within the button's user gesture.
  if (!(await chrome.permissions.request({ permissions: ['nativeMessaging'] }))) {
    throw new Error('ChromeでNöahのMac連携を許可してください。');
  }

  let reply: ContactReply;
  try {
    reply = await chrome.runtime.sendNativeMessage('si.avoado.noah.contacts', { type: 'read-my-card' }) as ContactReply;
  } catch (error) {
    const detail = error instanceof Error ? `（${error.message}）` : '';
    throw new Error(`Mac用のNöah連絡先ヘルパーに接続できませんでした。${detail}`);
  }
  if (reply?.status === 'permission-denied') {
    throw new Error('Macの「システム設定」→「プライバシーとセキュリティ」→「連絡先」でアクセスを許可してください。');
  }
  if (reply?.status === 'no-card') {
    throw new Error('Macの「連絡先」で自分の連絡先を選び、「カード」→「これを自分のカードにする」を選んでください。');
  }
  if (reply?.status !== 'ok' || !reply.values || typeof reply.values !== 'object') {
    throw new Error('Appleの連絡先を読み込めませんでした。');
  }

  const values = reply.values as Record<string, unknown>;
  const result: AutofillVault = {};
  for (const key of CONTACT_FIELDS) {
    const raw = values[key];
    const value = typeof raw === 'string' ? normalizeAutofillValue(key, raw) : undefined;
    if (value) result[key] = value;
  }
  if (!Object.keys(result).length) throw new Error('自分のカードに読み込める登録情報がありません。');
  return result;
}
