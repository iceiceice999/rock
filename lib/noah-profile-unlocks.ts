/**
 * 「この情報を足すと、何ができるようになるか」（R-noah-registration-agent-04、W-noah-registration-agent-5）。保存も通信もしない式。数と名前だけを返す。
 * - ここでは数えない。「稼ぎたい」の答え（lib/eve-earn-plan.ts）と同じ設計図・同じ数を、そのまま使う。数えるのは lib/noah-business.ts の noahAccountKit だけ。
 * - ここで足せない物が要る組は出さない: 本人確認の書類（新しく預からない）と、サインインしていない本人の受取口座。
 *   仮の決め: 本人確認が要る売り場は、使える書類を前から預けている人の時だけ「応募できる」に入れる（少なく数える側）。
 * - 金額は出さない（原則 3）。登録情報の値も返さない。
 */
import { EVE_EARN_NEED_LABELS, eveEarnPlan, type EveEarnFacts, type EveEarnNeed } from './eve-earn-plan.ts';
import { roles as revenueRoles } from './eve-revenue-roles.ts';
import { NOAH_TOUCH_HANDS_NOW, NOAH_TOUCH_WHY_LABELS, noahBlueprints, noahBlueprintTouch, type NoahBlueprint } from './noah-business.ts';
import { HAND_SEND_FIELDS } from './noah-hands-registration.ts';
import { hasCurrentProfileConsent, NOAH_PROFILE_FIELDS, profileFieldSignedInOnly, type NoahProfile, type NoahProfileView, type ProfileField } from './noah-profile-contract.ts';

export const PROFILE_WORK_KINDS: Readonly<Record<NoahBlueprint['model'], string>> = { affiliate: '紹介（アフィリエイト）', gig: '受注', digital: 'デジタル商品', ads: '広告収益', commerce: '物販', app: 'アプリ', oshi: '推し活', tool: '小さな道具' };
const FIELDS: Readonly<Record<Exclude<EveEarnNeed, 'identity'>, readonly ProfileField[]>> = { email: ['email'], phone: ['phone'], address: ['address'], bank: ['bankName', 'bankBranch', 'bankType', 'bankNumber', 'bankHolder'] };

/** add を足すと、応募できる売り場（名前）と、稼ぎ方の数が増える。also は、応募を送る時に手の門が求める、まだ空の項目の名前。 */
export type ProfileUnlockStep = { add: string[]; markets: string[]; ways: number; also: string[] };
/** 仕事の種類ごとの、本人が触る工程の数（一番少ない設計図）と、残る理由の内訳。 */
export type ProfileTouch = { kind: string; count: number; reasons: { label: string; count: number }[] };
export type ProfileUnlocks = { steps: ProfileUnlockStep[]; touch: ProfileTouch[] };
export type ProfileUnlockInput = Pick<NoahProfile, 'fields' | 'documents' | 'reuseEnabled' | 'paused' | 'consents'> & Pick<NoahProfileView, 'browserOwned'>;

/** 登録情報の「ある・無い」。「稼ぎたい」の答えの eveEarnFacts（lib/eve-earn-api.ts）と同じ読み方（同じである事は試験が確かめる。あちらはサーバーの部品を読むので、画面には持ち込まない）。 */
export function profileEarnFacts(profile: ProfileUnlockInput, today: string): EveEarnFacts {
  const filled = (fields: readonly ProfileField[]) => fields.every((field) => Boolean(profile.fields[field]?.trim()));
  const expiry = profile.fields.identityExpiry?.trim();
  if (!profile.reuseEnabled || profile.paused || !hasCurrentProfileConsent(profile)) {
    const stored = profile.documents.length > 0 || Object.values(profile.fields).some((value) => value?.trim());
    // 全部の停止をした人は、登録情報が空でも止まる（eveEarnFacts と同じ）。
    return { reuse: stored || profile.paused ? 'stopped' : 'ok', has: { email: false, phone: false, address: false, bank: false, identity: false }, roles: [], accounts: [] };
  }
  return {
    reuse: 'ok',
    has: { email: filled(FIELDS.email), phone: filled(FIELDS.phone), address: filled(FIELDS.address), bank: filled(FIELDS.bank), identity: profile.documents.length > 0 && !(expiry && expiry < today) },
    roles: revenueRoles.filter(([, words]) => words.test(profile.fields.skills ?? '')).map(([role]) => role),
    accounts: [],
  };
}

/** 設計図の表は動かないので、1 回だけ組み立てる。 */
let samples: NoahBlueprint[] | null = null;

export function profileUnlocks(profile: ProfileUnlockInput, today: string): ProfileUnlocks {
  const facts = profileEarnFacts(profile, today), { has } = facts;
  const addable = (need: EveEarnNeed) => need !== 'identity' && !(profile.browserOwned && FIELDS[need].some(profileFieldSignedInOnly));
  const steps = eveEarnPlan(facts).gains.filter((gain) => gain.add.every(addable)).map((gain): ProfileUnlockStep => ({
    add: gain.add.map((need) => EVE_EARN_NEED_LABELS[need]), markets: gain.markets.map((market) => market.place), ways: gain.ways,
    also: gain.markets.length ? HAND_SEND_FIELDS.filter((field) => !profile.fields[field]?.trim() && !gain.add.some((need) => need !== 'identity' && FIELDS[need].includes(field))).map((field) => NOAH_PROFILE_FIELDS[field].label) : [],
  }));
  // 本人が触る工程: 仕事の種類ごとに、一番少ない設計図。段は、今の登録情報で渡せる所まで（本人確認の書類は渡さない。再利用を止めている間は、何も渡さない）。
  const level = !profile.reuseEnabled ? 'none' as const : has.bank ? 'payout' as const : (has.email || has.phone || has.address) ? 'contact' as const : 'none' as const;
  const hands = new Set(NOAH_TOUCH_HANDS_NOW);
  const touch = new Map<string, ProfileTouch>();
  for (const b of (samples ??= noahBlueprints().filter((b) => !b.hold))) {
    const kind = PROFILE_WORK_KINDS[b.model], { left } = noahBlueprintTouch(b, { level, hands, today });
    if ((touch.get(kind)?.count ?? Infinity) <= left.length) continue;
    const reasons = new Map<string, number>();
    for (const l of left) reasons.set(NOAH_TOUCH_WHY_LABELS[l.why], (reasons.get(NOAH_TOUCH_WHY_LABELS[l.why]) ?? 0) + 1);
    touch.set(kind, { kind, count: left.length, reasons: [...reasons].map(([label, count]) => ({ label, count })) });
  }
  return { steps, touch: [...touch.values()].sort((a, b) => a.count - b.count) };
}
