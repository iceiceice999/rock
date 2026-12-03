/**
 * 「仕事・配給」の画面（components/noah-work-share.tsx）とサーバー（lib/noah-work-share*.ts）が共有する決まり。
 * 通信も保存もしない。画面がサーバーの重い部品を読み込まないよう、ここには定数と小さな式だけを置く。
 */

/** 仕事に参加する時の同意の版。中身を変えたら版を上げ、参加者にもう一度同意してもらう。 */
export const WORK_SHARE_CONSENT = 'work-share-v1';

/**
 * 貢献の種類（4.10「検証を通った処理量・人の工程・紹介と判断を分けて」）。
 * compute: 端末の計算で、サーバーが同じ計算をやり直して一致した単位。
 * human: 「仕事に参加する」で答えた人の確認のうち、多数側の答え（割れた問いは答えた全員）。
 * referral: 案件を見つけて連れてきた人。
 * judgment: 条件を確かめて受けた人・検収した人・割れた問いを決めた人。
 */
export const WORK_KINDS = ['compute', 'human', 'referral', 'judgment'] as const;
export type WorkKind = (typeof WORK_KINDS)[number];

export const WORK_KIND_LABELS: Readonly<Record<WorkKind, string>> = {
  compute: '計算（検証を通った処理量）',
  human: '人の工程',
  referral: '紹介',
  judgment: '判断',
};

export const WORK_LIMITS = {
  /** 一度に引き受ける人の確認の件数の上限。 */
  humanCapacity: 50,
  /** 一度に引き受ける端末の計算の件数の上限。 */
  computeCapacity: 200,
  /** 受けた仕事の入力（公開してよい CSV）の上限。 */
  inputBytes: 64 * 1024,
  /** 1 つの塊の上限（参加型の計算の入力の上限と同じ）。 */
  lotBytes: 4096,
  /** 1 件の仕事を分ける塊の数の上限（参加型の計算の試行の上限 30 件と同じ）。 */
  lots: 30,
  /** 人の確認の問いの数の上限。 */
  questions: 10,
  /** 送信の上限。運営が募集の頁の HTML を貼る時のため、大きめにする（公開の頁は 1 頁 700 KB ほど）。 */
  body: 1_500_000,
  /** 参加者の操作（参加・答え）の送信の上限。 */
  participantBody: 4096,
} as const;

export const WORK_SHARE_VIEWS = ['join', 'phone', 'ledger'] as const;
export type WorkShareView = (typeof WORK_SHARE_VIEWS)[number];

/** 参加者の仮名の印（owner-v1: の後ろの 6 文字）。名前・メールは出さない。 */
export function workMemberCode(scope: string) {
  return /^owner-v1:([a-f0-9]{6})/u.exec(scope)?.[1] ?? '------';
}
