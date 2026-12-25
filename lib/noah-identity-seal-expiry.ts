// 封の期限の数え方（W-noah-registration-agent-1 の (e)）。画面と、定期の掃除の両方が使う。通信も保存もしない。
/** 有効期限の何日前から知らせるか（設計書 5.6）。 */
export const NOAH_SEAL_NOTICE_DAYS = 30;
/** 委任が切れてから、封を残す日数（設計書 5.6）。 */
export const NOAH_SEAL_MANDATE_KEEP_DAYS = 90;
export const NOAH_SEAL_DAY_MS = 86_400_000;
/** UTC の日付（YYYY-MM-DD）。期限切れの決め方は、預ける時・渡す時と同じ（期限の日の間は、まだ切れていない）。 */
export const sealDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** 期限の 30 日前から、期限の日まで。 */
export const sealExpiresSoon = (expiresOn: string, now: number) =>
  expiresOn >= sealDate(now) && expiresOn <= sealDate(now + NOAH_SEAL_NOTICE_DAYS * NOAH_SEAL_DAY_MS);
