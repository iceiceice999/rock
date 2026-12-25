// 仮の OK を「早く開ける道」（作業票 332 の追記、審議 noah-proxy の R-noah-proxy-07）。副作用は無い。
// 当たりの件数がたまる前でも、本人が先に開けられる。切り替えと本人の設定は、この道でも全部要る。
import {
  bunshinCanOpen, bunshinProvisionalTopics, bunshinRate, NOAH_BUNSHIN_LIMITS as L,
  type BunshinOutcome, type BunshinReason, type BunshinTopic,
} from './noah-bunshin.ts';

export type BunshinEarlyTopic = (typeof bunshinProvisionalTopics)[number];
export type BunshinOpening = { opened_by: 'rate' | 'owner_early' };

// 早く開けた種類で、同時に開いていてよい仮の OK の数（候補）。割合の道の provisionalOpenMax とは別。
export const NOAH_BUNSHIN_EARLY_OPEN_MAX = 1;

export const bunshinEarlyTopic = (topic: unknown): topic is BunshinEarlyTopic => bunshinProvisionalTopics.some((value) => value === topic);
/** 行が無い種類は、当たりの割合の道（rate）。 */
export const bunshinOpenedEarly = (opening: BunshinOpening | null | undefined) => opening?.opened_by === 'owner_early';

/** 一度外れて割合の道に戻った種類（rate の行がある・自動で閉じた）は、早く開け直せない。 */
export function bunshinCanOpenEarly(input: {
  topic: unknown; setting: boolean; owner: boolean; opening: BunshinOpening | null | undefined;
  gate: { provisional_open: number; provisional_closed_reason: string | null } | null | undefined;
}) {
  const reason = input.gate?.provisional_closed_reason;
  return bunshinEarlyTopic(input.topic) && input.setting && input.owner && input.gate?.provisional_open !== 1 &&
    input.opening?.opened_by !== 'rate' && reason !== 'auto_miss' && reason !== 'auto_undo';
}

/** 早く開けた種類で、仮の OK を返せない時の理由。返せる時は null。 */
export function bunshinEarlyBlock(input: {
  topic: BunshinTopic; undo: string | null; reversibleClaim: boolean; openProvisionals: number;
}): BunshinReason | null {
  if (!bunshinEarlyTopic(input.topic)) return 'topic';
  if (!input.undo?.trim() || !input.reversibleClaim) return 'not_reversible';
  return input.openProvisionals >= NOAH_BUNSHIN_EARLY_OPEN_MAX ? 'busy' : null;
}

/** 早く開けた種類で外れが 1 件出た後も、割合の道の条件を満たすので開けておけるか。recent は、この外れを入れる前の新しい順。 */
export function bunshinRateHoldsAfterMiss(recent: { outcome: 'hit' | 'miss' }[], previous: BunshinOutcome | null, minRate: number) {
  const rows = [...recent];
  // 一度「OK」にした物の取り消しは、当たりの 1 件が外れに変わる。同じ質問を 2 回数えない。
  const counted = previous === 'hit' ? rows.findIndex((row) => row.outcome === 'hit') : -1;
  if (counted >= 0) rows.splice(counted, 1);
  return bunshinCanOpen(bunshinRate([{ outcome: 'miss' as const }, ...rows]), minRate, L.samplesProvisional);
}
