/**
 * 係のめぐり（docs/noah/wish-design-20261204.md の 6 章）。通信も保存もしない関数だけ。
 *
 * 本人の指示（2026-12-04）「ビットコインって、バーン、調整。いらなくなったもの、使われてないものも勝手に切られるみたいな。システム欲しい」「たまごっち。」
 *
 * 決まり:
 * 1. 消さない。使われない係は、棚から下がって眠るだけ（うとうと → 冬眠 → 化石）。記録・家系図・成果は残る。使えば、その場で起きる。
 *    暗号資産の焼却は、発行量を減らしても、使う人がいなければ値段は上がらない。大事なのは「捨てる事」ではなく「棚の場所が限られている事」なので、
 *    Noah は、場所を空ける（眠らせる）だけにする。
 * 2. 1 つの願いに並べる場所は限る（候補は 7: 常連 5 ＋ 新人の試し枠 2。願いの結果の画面は 3: 常連 2 ＋ 新人 1）。新人の枠があるので、新しい係は、実績が無くても必ず人の前に出る。
 *    一覧そのものに残す数は決めない（docs/noah/decisions-delegated-20261204.md の 6。冬眠の条件だけで決める）。
 * 3. 生まれてから 7 日は、眠らせない（新人を守る）。動いている組み合わせの部品になっている係も、眠らせない（部品が消えて、組み合わせが壊れないように）。
 *
 * 日数と枠の数は、候補（決めるのは本人。docs/noah/wish-design-20261204.md の 9 章）。
 */

export type NoahUse = { uses: number; first: number; last: number };
export const NOAH_LIFE_STATES = ['new', 'active', 'drowsy', 'asleep', 'fossil'] as const;
export type NoahLifeState = typeof NOAH_LIFE_STATES[number];
export const NOAH_LIFE_LABELS: Record<NoahLifeState, string> = { new: 'はじめまして', active: 'げんき', drowsy: 'うとうと', asleep: '冬眠', fossil: '化石' };

/** 使われなくなってからの日数（候補）。14 日でうとうと、30 日で冬眠、90 日で化石。生まれて 7 日は守る。 */
export const NOAH_LIFE_DAYS = { protect: 7, drowsy: 14, asleep: 30, fossil: 90 } as const;
const DAY = 86_400_000;

/** 係の今の状態。used = 本人（または全体）の使った記録。inUse = 動いている組み合わせの部品か。 */
export function noahLifeState(used: NoahUse | undefined, now: number, inUse = false): NoahLifeState {
  if (!used || used.uses <= 0) return 'new';
  if (inUse || now - used.first < NOAH_LIFE_DAYS.protect * DAY) return 'active';
  const idle = (now - used.last) / DAY;
  return idle < NOAH_LIFE_DAYS.drowsy ? 'active' : idle < NOAH_LIFE_DAYS.asleep ? 'drowsy' : idle < NOAH_LIFE_DAYS.fossil ? 'asleep' : 'fossil';
}

/** 眠っている（棚から下がっている）か。 */
export const noahResting = (state: NoahLifeState) => state === 'asleep' || state === 'fossil';

/** 棚の場所の数（候補）。常連 5 ＋ 新人の試し枠 2。 */
export const NOAH_SHELF_SLOTS = { regular: 5, rookie: 2 } as const;

export type NoahShelfCandidate = {
  id: string;
  /** 実績があるか（動く事を確かめた・使った人がいる）。無い物は、新人の枠で出る。 */
  proven: boolean;
  /** 並べる点（大きいほど前）。同じ点の時は、渡した順。 */
  score: number;
  state?: NoahLifeState;
};

/**
 * 棚に出す係を選ぶ。常連の枠は、実績のある係を点の高い順に。新人の枠は、実績の無い係を点の高い順に。
 * 眠っている係（冬眠・化石）は、どちらの枠にも出さない。片方の枠が余った時は、もう片方から埋める（棚を空けたままにしない）。
 * 棚から漏れた係は resting に入る。消えない（検索と、使った人の「うちの係」からは届く）。
 */
export function noahShelfSlots(candidates: readonly NoahShelfCandidate[], slots: { regular: number; rookie: number } = NOAH_SHELF_SLOTS): { shown: string[]; resting: string[] } {
  const awake = candidates.map((candidate, order) => ({ candidate, order })).filter(({ candidate }) => !noahResting(candidate.state ?? 'active'))
    .sort((a, b) => b.candidate.score - a.candidate.score || a.order - b.order).map(({ candidate }) => candidate);
  const regular = awake.filter((candidate) => candidate.proven);
  const rookie = awake.filter((candidate) => !candidate.proven);
  const total = slots.regular + slots.rookie;
  const takeRookie = Math.min(rookie.length, Math.max(slots.rookie, total - regular.length));
  const takeRegular = Math.min(regular.length, total - takeRookie);
  const shown = [...regular.slice(0, takeRegular), ...rookie.slice(0, takeRookie)].map((candidate) => candidate.id);
  const set = new Set(shown);
  return { shown, resting: candidates.filter((candidate) => !set.has(candidate.id)).map((candidate) => candidate.id) };
}
