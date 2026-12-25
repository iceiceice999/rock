/**
 * 稼ぐ流れの、数の上限の表（正本。ここ 1 か所だけ）。
 * 仕事を取ってくる Agent の決まり（R-noah-job-fetch-01）の「千人が使っても壊れない条件」の表を、そのまま写した物。
 * 数字は全部「候補」（Claude と設計書が置いた数字。変えるのは本人。AGENTS.md §3）。ほかの所は数字を書かずに、ここを引く。
 * 見張り（モデルを使わない確かめ）は、回数に数えない。
 * 全体の上限（委任状の 24 時間の数）と、売り場ごとの止めるスイッチ（noah_hand_brakes）は、この表とは別に、今のまま効く。
 * 通信しない。ほかの file を読まない（どこからでも引ける）。
 */
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export const NOAH_EARN_CAPS = Object.freeze({
  /**
   * 応募（1 人あたり・1 つの売り場ごと。候補）。始めの 7 日は 24 時間に 1 件。その後は 24 時間に 10 件。
   * 「始め」は、その本人が、その売り場で最初に応募の鍵を取った時（委任状に同意した時ではない。同意してから動かない間に、始めの 7 日が過ぎないように）。
   */
  applications: Object.freeze({ windowMs: DAY_MS, rampDays: 7, rampPerWindow: 1, perWindow: 10 }),
  /** 応募の案（候補）。応募 1 件に 10 個。枠が足りない時は減らし、減らした数を残す。 */
  draftsPerApplication: 10,
  /** 試作（候補）。1 日 10 件。その日に出せる応募の数を超えない（prototypeLimit）。 */
  prototypesPerDay: 10,
  /** 同じ募集を試作できる人（候補）。応募できる人も、この数。同じ募集に全員が集まらないため。 */
  ownersPerPosting: 3,
  /** Agent が起きる回数（1 日。候補）。ふつうの Agent は 4 回で、本人が 12 回まで選べる。「稼ぐ」の印の Agent は、初めから 12 回。 */
  wakesPerDay: Object.freeze({ standard: 4, ownerMax: 12, earn: 12 }),
  /** 新しい登録（候補）。30 日に 5 件。 */
  signupsPerMonth: 5,
  /** 委任状の期限（か月。候補）。 */
  mandateMonths: 12,
  /** 委任状の期限が切れる前に知らせる日（何日前。候補）。 */
  mandateNoticeDays: Object.freeze([30, 7]),
});

/**
 * その売り場で、今の 24 時間に出せる応募の数。
 * firstAt は、その本人がその売り場で最初に応募の鍵を取った時刻（まだ 1 件も無ければ null）。
 */
export function venueApplicationLimit(firstAt: number | null, now: number): number {
  const c = NOAH_EARN_CAPS.applications;
  return firstAt !== null && now - firstAt >= c.rampDays * DAY_MS ? c.perWindow : c.rampPerWindow;
}

/** その日に試作してよい数。その日に出せる応募の数（sendable）を超えない。 */
export function prototypeLimit(sendable: number): number {
  return Number.isFinite(sendable) ? Math.max(0, Math.min(NOAH_EARN_CAPS.prototypesPerDay, Math.floor(sendable))) : 0;
}

/** 委任状の期限が切れる前に知らせる幅（いちばん早い知らせ。ms）。この幅に入ると、本人が 1 回押して延ばせる。 */
export const mandateNoticeWindowMs = () => Math.max(...NOAH_EARN_CAPS.mandateNoticeDays) * DAY_MS;
