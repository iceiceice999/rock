/**
 * 「この情報を足すと、何ができるようになるか」（R-noah-registration-agent-04、W-noah-registration-agent-5）。保存も通信もしない式。数と名前だけを返す。
 * - 売り場は、売り場の表（lib/noah-hands.ts の NOAH_VENUES）のうち、募集を読む所。要る情報は、売り場の印（lib/noah-business.ts の NOAH_ACCOUNTS）の needs。
 *   応募できる売り場には、手の門が応募の時に求める項目（lib/noah-hands-registration.ts の HAND_SEND_FIELDS）も足す。
 * - サインインしていない本人が保存できない項目（受取口座）は、足す物として出さない。
 * - 仕事の種類は、設計図の model。設計図の売り場の全部で、登録情報がそろう物が 1 つでもあれば数える。
 * - 金額は出さない（原則 3）。登録情報の値も返さない。
 * 本人確認（identity）・載せる場（site）・税（tax）は、登録情報を足しても終わらないので、数に入れず、本人がする工程として出す。
 */
import { NOAH_ACCOUNTS, NOAH_TOUCH_HANDS_NOW, NOAH_TOUCH_WHY_LABELS, noahBlueprints, noahBlueprintTouch, type NoahAccountNeed, type NoahBlueprint } from './noah-business.ts';
import { NOAH_VENUES } from './noah-hands.ts';
import { HAND_SEND_FIELDS } from './noah-hands-registration.ts';
import { profileFieldSignedInOnly, type NoahProfile, type NoahProfileView, type ProfileField } from './noah-profile-contract.ts';

export type ProfileUnlockItem = 'name' | 'email' | 'phone' | 'address' | 'bank';
export const PROFILE_UNLOCK_LABELS: Readonly<Record<ProfileUnlockItem, string>> = { name: '氏名', email: 'メール', phone: '電話番号', address: '住所', bank: '受取口座' };
export const PROFILE_WORK_KINDS: Readonly<Record<NoahBlueprint['model'], string>> = { affiliate: '紹介（アフィリエイト）', gig: '受注', digital: 'デジタル商品', ads: '広告収益', commerce: '物販', app: 'アプリ', oshi: '推し活', tool: '小さな道具' };
const ITEMS = Object.keys(PROFILE_UNLOCK_LABELS) as ProfileUnlockItem[];
const FIELDS: Readonly<Record<ProfileUnlockItem, readonly ProfileField[]>> = { name: ['name'], email: ['email'], phone: ['phone'], address: ['address'], bank: ['bankName', 'bankBranch', 'bankType', 'bankNumber', 'bankHolder'] };
/** 応募の時に、手の門が求める物。 */
const SEND_ITEMS = ITEMS.filter((item) => FIELDS[item].some((f) => HAND_SEND_FIELDS.includes(f)));
const infoNeeds = (needs: readonly NoahAccountNeed[], apply: boolean) => ITEMS.filter((item) => (needs as readonly string[]).includes(item) || (apply && SEND_ITEMS.includes(item)));

/** 1 段: add を（前の段までの物に加えて）足すと、要る登録情報がそろう売り場と仕事の種類。前の段で増えた物は入れない。 */
export type ProfileUnlockStep = { add: string[]; venues: string[]; kinds: string[] };
/** 仕事の種類ごとの、本人が触る工程の数（一番少ない設計図）と、残る理由の内訳。 */
export type ProfileTouch = { kind: string; count: number; reasons: { label: string; count: number }[] };
export type ProfileUnlocks = { ready: { venues: string[]; kinds: string[] }; steps: ProfileUnlockStep[]; touch: ProfileTouch[] };

type Need = { name: string; items: readonly ProfileUnlockItem[] };
/** 売り場の表と設計図を読む所は、ここだけ。表は動かないので、1 回だけ組み立てる。 */
let table: { venues: Need[]; blueprints: Need[]; samples: NoahBlueprint[] } | null = null;
function needs() {
  if (table) return table;
  const accounts = new Map(NOAH_ACCOUNTS.map((a) => [a.id, a]));
  const applyVenues = Object.values(NOAH_VENUES).filter((v) => v.read !== 'none'), applied = new Set(applyVenues.map((v) => v.account));
  const venues = applyVenues.flatMap((v) => {
    const account = accounts.get(v.account);
    return account ? [{ name: account.label, items: infoNeeds(account.needs, true) }] : [];
  });
  const samples = noahBlueprints().filter((b) => !b.hold);
  const blueprints = samples.map((b) => ({ name: PROFILE_WORK_KINDS[b.model], items: ITEMS.filter((item) => b.accounts.some((id) => infoNeeds(accounts.get(id)?.needs ?? [], applied.has(id)).includes(item))) }));
  return (table = { venues, blueprints, samples });
}
const ready = (rows: readonly Need[], have: ReadonlySet<ProfileUnlockItem>) => [...new Set(rows.filter((r) => r.items.every((i) => have.has(i))).map((r) => r.name))];

export function profileUnlocks(profile: Pick<NoahProfile, 'fields' | 'reuseEnabled'> & Pick<NoahProfileView, 'browserOwned'>, today: string): ProfileUnlocks {
  const { venues, blueprints, samples } = needs();
  const have = new Set(ITEMS.filter((item) => FIELDS[item].every((f) => profile.fields[f]?.trim())));
  const now = { venues: ready(venues, have), kinds: ready(blueprints, have) };
  // 足す物が一番少ない組から選ぶ。同じ数なら、売り場が多く増える方、次に仕事の種類が多く増える方。
  const steps: ProfileUnlockStep[] = [];
  let at = now, held = new Set(have);
  for (;;) {
    const left = ITEMS.filter((item) => !held.has(item) && !(profile.browserOwned && FIELDS[item].some(profileFieldSignedInOnly)));
    let best: { set: Set<ProfileUnlockItem>; add: ProfileUnlockItem[]; venues: string[]; kinds: string[] } | null = null;
    for (let mask = 1; mask < 1 << left.length; mask++) {
      const add = left.filter((_, i) => mask & (1 << i));
      const set = new Set([...held, ...add]);
      const more = { venues: ready(venues, set).filter((v) => !at.venues.includes(v)), kinds: ready(blueprints, set).filter((k) => !at.kinds.includes(k)) };
      if (!more.venues.length && !more.kinds.length) continue;
      const better = !best || add.length < best.add.length || (add.length === best.add.length
        && (more.venues.length > best.venues.length || (more.venues.length === best.venues.length && more.kinds.length > best.kinds.length)));
      if (better) best = { set, add, ...more };
    }
    if (!best) break;
    steps.push({ add: best.add.map((item) => PROFILE_UNLOCK_LABELS[item]), venues: best.venues, kinds: best.kinds });
    held = best.set;
    at = { venues: ready(venues, held), kinds: ready(blueprints, held) };
  }
  // 本人が触る工程: 仕事の種類ごとに、一番少ない設計図。段は、今の登録情報で渡せる所まで（本人確認の書類は渡さない。再利用を止めている間は、何も渡さない）。
  const level = !profile.reuseEnabled ? 'none' as const : have.has('bank') ? 'payout' as const : [...have].some((item) => item !== 'name') ? 'contact' as const : 'none' as const;
  const hands = new Set(NOAH_TOUCH_HANDS_NOW);
  const touch = new Map<string, ProfileTouch>();
  for (const b of samples) {
    const kind = PROFILE_WORK_KINDS[b.model], { left } = noahBlueprintTouch(b, { level, hands, today });
    if ((touch.get(kind)?.count ?? Infinity) <= left.length) continue;
    const reasons = new Map<string, number>();
    for (const l of left) reasons.set(NOAH_TOUCH_WHY_LABELS[l.why], (reasons.get(NOAH_TOUCH_WHY_LABELS[l.why]) ?? 0) + 1);
    touch.set(kind, { kind, count: left.length, reasons: [...reasons].map(([label, count]) => ({ label, count })) });
  }
  return { ready: now, steps, touch: [...touch.values()].sort((a, b) => a.count - b.count) };
}
