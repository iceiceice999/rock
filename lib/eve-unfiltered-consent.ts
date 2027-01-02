import { NOAH_UNFILTERED_CONSENT } from './noah-model-catalog.mjs';

export const EVE_CONSENT_KEY = 'eve-unfiltered-consent-v1';
export type EveUnfilteredConsent = {
  schema: 'eve-unfiltered-consent-record/1';
  notice: string;                   // 見せた注意の版（noah-unfiltered-consent/1）
  base: string;                     // 土台の SHA-256。土台の版ごとに取り直す
  answer: 'agreed' | 'declined';    // 本人の答え
  adult: boolean;                   // 「18歳以上です」を含む押す所を押した時だけ true
  at: string;                       // 答えた時刻（ISO 8601）
};
let memory: EveUnfilteredConsent | null = null;   // 保存が使えない時だけ。画面を閉じると消える

function valid(value: unknown): value is EveUnfilteredConsent {
  const v = value as EveUnfilteredConsent | null;
  return !!v && typeof v === 'object' && v.schema === 'eve-unfiltered-consent-record/1' &&
    typeof v.notice === 'string' && /^[0-9a-f]{64}$/u.test(v.base) &&
    (v.answer === 'agreed' ? v.adult === true : v.answer === 'declined' && v.adult === false) &&
    typeof v.at === 'string' && Number.isFinite(Date.parse(v.at));
}
/** この端末の、この土台の版への答え。無い・版が違う・読めない時は null（もう一度聞く）。 */
export function eveConsent(base: string): EveUnfilteredConsent | null {
  let value: unknown = memory;
  if (!value) { try { value = JSON.parse(localStorage.getItem(EVE_CONSENT_KEY) ?? 'null'); } catch { /* 無い物として扱う */ } }
  return valid(value) && value.notice === NOAH_UNFILTERED_CONSENT && value.base === base ? value : null;
}
/** 呼んでよいのは、本人が押した時だけ（EveUnfilteredNotice の 2 つの押す所）。 */
export function answerEveConsent(base: string, agreed: boolean, now = new Date()): EveUnfilteredConsent {
  const value: EveUnfilteredConsent = { schema: 'eve-unfiltered-consent-record/1', notice: NOAH_UNFILTERED_CONSENT,
    base, answer: agreed ? 'agreed' : 'declined', adult: agreed, at: now.toISOString() };
  try {
    localStorage.setItem(EVE_CONSENT_KEY, JSON.stringify(value));
    memory = null; // 他のタブで同意を消した時も、次の受け取りから反映する。
  } catch { memory = value; }
  return value;
}
