/**
 * eSIM の月額（円）。候補の数字（本人の言葉 2026-12-13「800円ぐらいでいいと思う」。R-noah-free-paid-04）。
 * まだ請求には使っていない。画面の「月800円（予定）」は、全部この 1 か所から読む。変えるのは本人（AGENTS.md §3）。
 */
export const NOAH_ESIM_MONTHLY_YEN_CANDIDATE = 800;

/** 画面に出す数字（言葉ごとの桁区切り。通貨の記号と「予定」は、文の側に書く）。 */
export const noahEsimMonthlyYenText = (locale: string): string => new Intl.NumberFormat(locale).format(NOAH_ESIM_MONTHLY_YEN_CANDIDATE);
