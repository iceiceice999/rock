/**
 * 手の門の「登録エージェントが付いていて、その手に要る項目がそろっている」（R-noah-registration-agent-03、W-noah-registration-agent-4）。
 * 登録エージェントが付いている = 本人が登録情報を預け、今の説明の版で、再利用に同意したまま（仮の決め。根拠 R-noah-registration-agent-01・03）。
 * 見るのは項目が有るか無いかだけ。返すのは項目の名前だけで、値は返さない。
 */
import { hasCurrentProfileConsent, NOAH_PROFILE_FIELDS, profileField, type NoahProfile, type ProfileField } from './noah-profile-contract.ts';
import { handKind, type HandName } from './noah-hands.ts';
import type { RegistrationField } from './noah-registration-contract.ts';

export type HandRegistration = { attached: boolean; missing: string[] };
/** 登録情報を読めない時（鍵が無い・置き場所につながらない）は、付いていないと読む（止まる側に倒す）。 */
export const HAND_REGISTRATION_NONE: HandRegistration = Object.freeze({ attached: false, missing: [] });
export const HAND_REGISTRATION_REUSE = '登録情報の保存と再利用の同意';
export const HAND_REGISTRATION_DOCUMENT = '本人確認の書類';
/** 本人の名義で応募を送る時に要る項目（候補。相手から連絡を受けるのに要る、連絡先の段の 2 つ）。 */
export const HAND_SEND_FIELDS: readonly ProfileField[] = ['name', 'email'];

type ProfileFacts = Pick<NoahProfile, 'fields' | 'documents' | 'reuseEnabled' | 'consents'>;
/** 外へ送る・名乗る手だけが、登録を前提にする。読む手（公開の募集を読む）は要らない。 */
export const handNeedsRegistration = (hand: HandName) => handKind(hand) !== 'read';

/** fields は、登録の手の時の、登録先の項目（送る手の時は使わない）。 */
export function handRegistration(profile: ProfileFacts, hand: HandName, fields: readonly Pick<RegistrationField, 'profileField' | 'required'>[] = [], today = new Date().toISOString().slice(0, 10)): HandRegistration {
  if (!handNeedsRegistration(hand)) return { attached: true, missing: [] };
  const attached = profile.reuseEnabled && hasCurrentProfileConsent(profile);
  const needs = hand === 'registration.start' ? fields.flatMap((f) => (f.required && f.profileField ? [f.profileField] : [])) : HAND_SEND_FIELDS;
  const expired = Boolean(profile.fields.identityExpiry && profile.fields.identityExpiry < today);
  const missing = [...new Set(needs)].flatMap((key) => {
    if (key === 'identityDocument') return profile.documents.length && !expired ? [] : [HAND_REGISTRATION_DOCUMENT];
    return profileField(key) && profile.fields[key]?.trim() ? [] : [profileField(key) ? NOAH_PROFILE_FIELDS[key].label : key];
  });
  return { attached, missing: attached ? missing : [HAND_REGISTRATION_REUSE, ...missing] };
}
