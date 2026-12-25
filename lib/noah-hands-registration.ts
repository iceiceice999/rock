/**
 * 手の門の「登録エージェントが付いていて、その手に要る項目がそろっている」（R-noah-registration-agent-03、W-noah-registration-agent-4）。
 * 登録エージェントが付いている = eSIM の人か、最初の入金の前の試しの人（handSeat）で、本人が登録情報を預け、今の説明の版で、再利用に同意したまま
 * （同意の部分は仮の決め。根拠 R-noah-registration-agent-01・03・05）。
 * 見るのは項目が有るか無いかだけ。返すのは項目の名前だけで、値は返さない。
 */
import { hasCurrentProfileConsent, NOAH_PROFILE_FIELDS, profileField, type NoahProfile, type ProfileField } from './noah-profile-contract.ts';
import { handKind, type HandName } from './noah-hands.ts';
import type { RegistrationField } from './noah-registration-contract.ts';

export type HandRegistration = { attached: boolean; missing: string[] };
/** 登録情報を読めない時（鍵が無い・置き場所につながらない）は、付いていないと読む（止まる側に倒す）。 */
export const HAND_REGISTRATION_NONE: HandRegistration = Object.freeze({ attached: false, missing: [] });
export const HAND_REGISTRATION_REUSE = '登録情報の保存と再利用の同意';
/** eSIM も試しも無い時に返す名前（金額は出さない）。 */
export const HAND_REGISTRATION_SEAT = 'eSIM の利用、または最初の入金までの試し';
/** 本人の名義で応募を送る時に要る項目（候補。相手から連絡を受けるのに要る、連絡先の段の 2 つ）。 */
export const HAND_SEND_FIELDS: readonly ProfileField[] = ['name', 'email'];

type ProfileFacts = Pick<NoahProfile, 'fields' | 'reuseEnabled' | 'consents'>;
/**
 * もう受けた仕事の続きの手。試しが終わっても、eSIM をやめても止めない（依頼した相手に迷惑をかけないため）。着金の照合は読む手なので、元から見ない。
 * 仮の決め: 返信は、受ける前か後かを、手の名前だけでは見分けられない。もう始まったやり取りの続きなので、止めない側に置く。
 * 2 つとも、引数に受けた仕事の番号（order。応募した募集の番号と同じ）を持ち、実行する役が、その応募を送った記録がある事を確かめる（lib/noah-hands-executors.ts の proposalSent）。
 * 確かめるのは「応募を送った」までで、「受注した」ではない。受注を読む売り場の口は、まだ無い。
 */
const HAND_ONGOING: readonly HandName[] = ['earn.reply.send', 'earn.delivery.submit'];
/**
 * 登録を前提にする手: 外へ出る手のうち、新しく仕事を取りに行く物。ここに書いていない新しい手も、前提にする側（止まる側）に入る。
 * 仮の決め: 登録を頼む手も、こちらに入れる（新しい売り場へ、本人の情報を渡す手のため）。
 */
export const handNeedsRegistration = (hand: HandName) => handKind(hand) !== 'read' && !HAND_ONGOING.includes(hand);

/**
 * eSIM の人か、試しの人か。trial は lib/noah-first-earning.ts の status（担当者が試しに登録していない人は null）。
 * 仮の決め: 試しに登録していない人と、停止中（cancelled）の人は、試しに数えない。
 * 片方でも真なら真。真が無く、読めない物がある時は投げる（呼ぶ側が止める。「無い」とは答えない）。
 */
export async function handSeat(esim: () => Promise<boolean>, trial: () => Promise<{ stage: string } | null>): Promise<boolean> {
  const [paid, first] = await Promise.allSettled([esim(), trial()]);
  if (paid.status === 'fulfilled' && paid.value) return true;
  if (first.status === 'fulfilled' && first.value && !['bank_confirmed', 'cancelled'].includes(first.value.stage)) return true;
  if (paid.status === 'rejected' || first.status === 'rejected') throw new Error('hand-seat-unavailable');
  return false;
}
/** 登録情報の答え（handRegistration）に、eSIM か試しかの答えを重ねる。 */
export const withHandSeat = (registration: HandRegistration, seat: boolean): HandRegistration =>
  seat ? registration : { attached: false, missing: [HAND_REGISTRATION_SEAT, ...registration.missing] };

/**
 * 登録情報の側だけを見る（eSIM か試しかは withHandSeat で重ねる）。
 * fields は、登録の手の時の、登録先の項目（送る手の時は使わない）。
 * 本人確認の書類は、足りない項目に数えない。登録情報には新しく足せず、書類が要る登録は相手の決まり（lib/noah-hands-rule.ts）が person にして、本人に渡すため。
 */
export function handRegistration(profile: ProfileFacts, hand: HandName, fields: readonly Pick<RegistrationField, 'profileField' | 'required'>[] = []): HandRegistration {
  if (!handNeedsRegistration(hand)) return { attached: true, missing: [] };
  const attached = profile.reuseEnabled && hasCurrentProfileConsent(profile);
  const needs = hand === 'registration.start' ? fields.flatMap((f) => (f.required && f.profileField ? [f.profileField] : [])) : HAND_SEND_FIELDS;
  const missing = [...new Set(needs)].flatMap((key) => {
    if (key === 'identityDocument') return [];
    return profileField(key) && profile.fields[key]?.trim() ? [] : [profileField(key) ? NOAH_PROFILE_FIELDS[key].label : key];
  });
  return { attached, missing: attached ? missing : [HAND_REGISTRATION_REUSE, ...missing] };
}
