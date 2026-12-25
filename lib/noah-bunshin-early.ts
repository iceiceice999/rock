// 仮の OK を「初めから開ける道」（作業票 332 の追記、審議 noah-proxy の R-noah-proxy-07）。副作用は無い。
// 作業（work）と順番（plan）は、本人が押せば、当たりの件数が 0 でも初めから開く。割合の門は、この 2 つの外へ種類を広げる時と、外れて戻った時に使う。
// 切り替えと本人の設定は、この道でも全部要る。
// ここの種類 work（作業を進める）は、任せ方（noah-trust-notify）の種類 work（下ごしらえ）とは別の物。
import {
  bunshinCanOpen, bunshinProvisionalTopics, bunshinRate, NOAH_BUNSHIN_LIMITS as L,
  type BunshinOutcome, type BunshinReason, type BunshinTopic,
} from './noah-bunshin.ts';

export type BunshinEarlyTopic = (typeof bunshinProvisionalTopics)[number];
export type BunshinOpening = { opened_by: 'rate' | 'owner_early' };

// 初めから開けた種類で、同時に開いていてよい仮の OK の数（候補）。割合の道の provisionalOpenMax とは別。
export const NOAH_BUNSHIN_EARLY_OPEN_MAX = 1;

export const bunshinEarlyTopic = (topic: unknown): topic is BunshinEarlyTopic => bunshinProvisionalTopics.some((value) => value === topic);
/** 行が無い種類は、当たりの割合の道（rate）。 */
export const bunshinOpenedEarly = (opening: BunshinOpening | null | undefined) => opening?.opened_by === 'owner_early';

/** 一度外れて割合の道に戻った種類（rate の行がある・自動で閉じた）は、初めから開ける道では開け直せない。 */
export function bunshinCanOpenEarly(input: {
  topic: unknown; setting: boolean; owner: boolean; opening: BunshinOpening | null | undefined;
  gate: { provisional_open: number; provisional_closed_reason: string | null } | null | undefined;
}) {
  const reason = input.gate?.provisional_closed_reason;
  return bunshinEarlyTopic(input.topic) && input.setting && input.owner && input.gate?.provisional_open !== 1 &&
    input.opening?.opened_by !== 'rate' && reason !== 'auto_miss' && reason !== 'auto_undo';
}

/** 初めから開けた種類で、仮の OK を返せない時の理由。返せる時は null。 */
export function bunshinEarlyBlock(input: {
  topic: BunshinTopic; undo: string | null; reversibleClaim: boolean; openProvisionals: number;
}): BunshinReason | null {
  if (!bunshinEarlyTopic(input.topic)) return 'topic';
  if (!input.undo?.trim() || !input.reversibleClaim) return 'not_reversible';
  return input.openProvisionals >= NOAH_BUNSHIN_EARLY_OPEN_MAX ? 'busy' : null;
}

/** 戻し方の欄に「戻せない」と書いてあるか。迷う書き方は、戻せない側に読む（本人に聞くだけなので）。初めから開ける道と割合の道の両方で使う。 */
export function bunshinUndoImpossible(undo: string | null) {
  const text = (undo ?? '').normalize('NFKC').toLowerCase().replace(/[\s。.!]+/gu, '');
  return [
    /^(?:特に)?(?:なし|無し|ない|無い|ありません|ございません|無理(?:です)?|不可(?:能)?(?:です)?|でき(?:ない|ません)|出来(?:ない|ません)|不明(?:です)?|未定(?:です)?|none|no|n\/a)$/u,
    /(?:戻|もど)[せさしらりれ](?:ない|ません|なく|なかっ|ず|ぬ|そうにない)/u,
    /(?:取り?消|とりけ|打ち消|やり直|直|復元|復旧)(?:せ|さ|し)?(?:ない|ません|なく)/u,
    /(?:(?:戻|もど|取り?消|とりけ|やり直)[すしるり]|取消|復元|復旧|元通り)(?:方法|手段|方|よう|こと|事|の|に|は|が|も|を|する)*(?:(?:でき|出来|なら|なり|あり)(?:ない|ません|ず)|無い|ない|なし|無し|無理|不可|不能|不明|困難|難し)/u,
    /(?:戻|もど|取り?消|とりけ|やり直|復元|復旧)[^。、,]{0,8}(?:か|方法?|仕方)(?:は|が|も|どうか)*(?:分から|分かり|わから|わかり|不明|知ら)/u,
    /不可逆|irreversible|cannot|can't|can’t|impossible|unable|notreversible|noundo|nowayback/u,
  ].some((pattern) => pattern.test(text));
}

/** 初めから開けた種類で外れが 1 件出た後も、割合の道の条件を満たすので開けておけるか。recent は、この外れを入れる前の新しい順。 */
export function bunshinRateHoldsAfterMiss(recent: { outcome: 'hit' | 'miss' }[], previous: BunshinOutcome | null, minRate: number) {
  const rows = [...recent];
  // 一度「OK」にした物の取り消しは、当たりの 1 件が外れに変わる。同じ質問を 2 回数えない。
  const counted = previous === 'hit' ? rows.findIndex((row) => row.outcome === 'hit') : -1;
  if (counted >= 0) rows.splice(counted, 1);
  return bunshinCanOpen(bunshinRate([{ outcome: 'miss' as const }, ...rows]), minRate, L.samplesProvisional);
}
