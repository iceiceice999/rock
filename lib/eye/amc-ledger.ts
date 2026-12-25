/** AMC の巡回の台帳（公開の枝にある JSON）から、最後に動いた時刻だけを読む。 */
export const AMC_LEDGER_URL =
  'https://raw.githubusercontent.com/iceiceice999/rock/codex/amc-cloud-state/patrol.json';
/** 3 時間は候補（本人の数字ではない）。巡回の予約は 30 分ごと。 */
export const AMC_STALLED_AFTER_MS = 3 * 60 * 60_000;

/** 最後に動いた時刻。台帳の形が違う時は null。 */
export function amcLastMove(ledger: unknown): number | null {
  const patrol = (
    ledger as {
      patrol?: { lastContact?: unknown; recent?: { ended?: unknown }[] };
    } | null
  )?.patrol;
  const times = [patrol?.lastContact, patrol?.recent?.[0]?.ended].filter(
    (at): at is number =>
      typeof at === 'number' && Number.isFinite(at) && at > 0,
  );
  return times.length ? Math.max(...times) : null;
}

export function amcStalled(last: number, now: number): boolean {
  return now - last > AMC_STALLED_AFTER_MS;
}
