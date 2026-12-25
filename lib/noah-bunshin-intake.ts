// 分身の取り込みの量（審議 noah-proxy の W-noah-proxy-4）。ここの数字は全部「候補」。

const minute = 60_000;
export const NOAH_BUNSHIN_INTAKE = {
  tickMin: 5, // 候補。NOAH_BUNSHIN_LIMITS.sourcesPerTick と同じ。
  tickMax: 50, // 候補。
  claimMs: 3 * minute, // 候補。取った印の期限。合図が途中で切れても、この後に取り直せる。
  roundMs: 60 * minute, // 候補。「最近、順番が回った人」として見る長さ。
  // 候補。呼び出し側（services/noah-automation-wake）は 240 秒で切る。後に続く仕事の時間を残して、新しい材料を始めない。
  sourcesMs: 1.5 * minute,
  compareMs: 2.5 * minute, // 候補。合図の始めから数えて、新しい比べ直しを始めない時刻。
} as const;

/** 1 回の合図で取る数。待ちの半分（候補）を、5〜50 に収める。 */
export function bunshinTickSize(waiting: number): number {
  return Math.min(NOAH_BUNSHIN_INTAKE.tickMax, Math.max(NOAH_BUNSHIN_INTAKE.tickMin, Math.ceil(waiting / 2)));
}
