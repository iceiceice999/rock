/**
 * 名義の売り場の設定（codex/tasks/222 の最初の行）。アキラ決済の決めた値（docs/contracts/noah-akira-v1.rules.json）とは分けて持つ。
 * 理由: 決めた値の表は、本人が決めた値を写した物で、試験がその数（27）を見ている。売り場の開け閉めは、本人の決めた値ではなく、作業票の設定のため。
 *
 * - 環境の値 NOAH_MARKET_RULES（JSON）で上書きする。無い時は、既定（全部、閉）。
 * - 形が違う・知らない鍵がある時は、全部、閉にする（アキラ決済の設定の読み方と同じ考え方）。
 * - marketOpen が真でも、アキラ決済の titleOpen が偽なら、売り場は閉じる（作業票 222 の最初の行）。その判定は入口で行う。
 */
export type NoahMarketRules = Readonly<{ marketOpen: boolean; careOpen: boolean; worthPublic: boolean; lockOpen: boolean; lockDays: number; invalid: boolean }>;

/**
 * 既定。2026-12-11 の作業票 222・223 のとおり、閉。開けるのは最後の PR（引き継ぎ書の手順 8）。
 * - marketOpen: 名義の売り場（task 222）。
 * - careOpen: 手入れを Eve に任せる選び方（task 223 の段 2）。偽の間は「自分でする」だけ。
 * - worthPublic: 試算の評価額と月ごとの記録を、一般の人が見る Agent の詳細に出す（task 274 の 1.3。本人の決定）。偽の間は、審査者の画面だけ。
 * - lockOpen: 名義が売り買いで替わった後、値段と公開の状態を変えられない期間を置く（task 417 の 3.11）。偽の間は、今までどおり変えられる。
 * - lockDays: その期間の日数。90 は候補（本人が決めるまで）。1〜365 の整数だけ。
 */
export const NOAH_MARKET_DECIDED = Object.freeze({ marketOpen: false, careOpen: false, worthPublic: false, lockOpen: false, lockDays: 90 });

const LOCK_DAYS_MAX = 365;
const CLOSED: NoahMarketRules = Object.freeze({ ...NOAH_MARKET_DECIDED, invalid: true });
const DECIDED: NoahMarketRules = Object.freeze({ ...NOAH_MARKET_DECIDED, invalid: false });

export function parseNoahMarketRules(value: unknown): NoahMarketRules {
  if (value === undefined || value === null || value === '') return DECIDED;
  if (typeof value !== 'string') return CLOSED;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return CLOSED;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return CLOSED;
  for (const [key, entry] of Object.entries(parsed)) {
    if (!Object.hasOwn(NOAH_MARKET_DECIDED, key)) return CLOSED;
    if (key === 'lockDays' ? !(Number.isInteger(entry) && (entry as number) >= 1 && (entry as number) <= LOCK_DAYS_MAX) : typeof entry !== 'boolean') return CLOSED;
  }
  return Object.freeze({ ...NOAH_MARKET_DECIDED, ...(parsed as Partial<typeof NOAH_MARKET_DECIDED>), invalid: false });
}
