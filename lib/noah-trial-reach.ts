/**
 * 300 人の到達と、定期便を始める月（docs/noah/trial-300.md の 11 章。2026-12-04）。通信も保存もしない部分。
 *
 * - 到達: 試行の経路のカードで成果まで行った人（段 3 までの累計。docs/contracts/noah-shelf-queries-v1.sql の trial_totals）が、
 *   最後の段の人数（候補 300。NOAH_TRIAL）に届いた事。運営が確定し、確定した人と時刻を残す（lib/noah-trial.ts）。
 * - 定期便の本人の分と有料の差し引きは、確定した日（日本時間の暦の月）の次の月の締めから（trial-300.md の 2 章の 10、spec-124 の 12 章の 4）。
 *   確定するまでの月と、確定した月までは、本人の分の率 0・有料の差し引きなしで締める。
 * - 本人が任意で入れる売上の報告（noah_trial_reports）は、到達にも定期便にも使わない（集計だけ）。定期便の入金は、台帳の受領番号つきの記録だけ。
 */
import { NOAH_TRIAL } from './noah-shelf.ts';
import { teikibinMonthOf } from './noah-teikibin.ts';

/** 到達とみなす人数（最後の段の人数。候補。変えるのは本人）。 */
export const NOAH_TRIAL_REACH_PEOPLE: number = NOAH_TRIAL.waves[NOAH_TRIAL.waves.length - 1].people;

const MONTH = /^20\d{2}-(?:0[1-9]|1[0-2])$/u;

/** 次の月（YYYY-MM）。 */
export function noahTrialNextMonth(month: string): string {
  if (!MONTH.test(month)) throw new RangeError(`month: ${month}`);
  const year = Number(month.slice(0, 4)), number = Number(month.slice(5, 7));
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`;
}

/** 確定した時刻から、定期便の本人の分と有料の差し引きを始める月（日本時間の暦で、確定した月の次の月）。 */
export function noahTrialStartMonthOf(decidedAt: number): string {
  return noahTrialNextMonth(teikibinMonthOf(decidedAt));
}

/** 締めの設定が、本人の分か、有料の差し引きを使うか（どちらも使わない締めは、試行の間でもできる）。 */
export function noahTrialPayoutNeedsStart(params: { dividendBps: number; planPriceMinor: number | null }): boolean {
  return params.dividendBps > 0 || params.planPriceMinor !== null;
}

export const NOAH_TRIAL_REACH_TEXT = {
  notConfirmed: `${NOAH_TRIAL_REACH_PEOPLE} 人の到達が、まだ確定していません（運営の画面の「試行」で確定します）。それまでの月は、本人の分の率 0・有料の差し引きなしで締めます。`,
  beforeStart: (month: string, start: string) =>
    `本人の分と有料の差し引きは、${NOAH_TRIAL_REACH_PEOPLE} 人の到達を確定した次の月（${start}）の締めからです。${month} は、本人の分の率 0・有料の差し引きなしで締めます。`,
} as const;

/**
 * その月を、その設定で締めてよいか。だめな時は、運営の画面に出す文（締めの下書きの「確かめる事」と、締める時の断り）。
 * startMonth は、確定した次の月（確定していない・取り消した時は null）。
 */
export function noahTrialPayoutProblem(month: string, startMonth: string | null, params: { dividendBps: number; planPriceMinor: number | null }): string | null {
  if (!noahTrialPayoutNeedsStart(params)) return null;
  if (startMonth === null) return NOAH_TRIAL_REACH_TEXT.notConfirmed;
  return month < startMonth ? NOAH_TRIAL_REACH_TEXT.beforeStart(month, startMonth) : null;
}
