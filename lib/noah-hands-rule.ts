/**
 * 相手の決まりの判定（作業票 350）。手の門（lib/noah-hand-gate.ts）の 4 つ目の条件に渡す。売り場の表（lib/noah-hands.ts の NOAH_VENUES）を読む。
 * - 読む手は、公開の頁を読むだけなので allowed（決まりを渡さない間と同じ結果）。
 * - 本人が自分で開いて送る売り場への応募は allowed。Noah は、その売り場へ何も送らないため。
 * - 本人の端末が送る売り場（ココナラ）への応募は、売り場の印（lib/noah-business.ts の NOAH_ACCOUNTS）を「本人の口」で見る。今のデータでは silent。
 *   本人が委任状で注意に同意した時だけ、端末が送る。同意が無い時は、文を作って、本人が送る（R-noah-job-fetch-03）。会社の口は使わない（2026-12-18 の本人の決定）。
 * - 本人が 1 件ずつ押す売り場（api-confirm）への応募も allowed。本人が押すまで、何も送らないため。
 * - 登録は、表の personOnly が空の所（本人確認が要らないと確かめた所）だけ allowed。ほかは person（項目をそろえて、本人に渡す）。
 * - それ以外は unknown（止まったまま）。
 *
 * 応募の送り方を決めるのは、noahApplySendMode の 1 つだけ（R-noah-job-fetch-14。W-noah-job-fetch-1）。
 * 門の判定（下の noahHandRule）・箱へ入れる所（lib/noah-hands-dispatch.ts）・これから作るクラウドから送る道は、どれもこの関数を呼ぶ。
 */
import type { HandRuleVerdict } from './noah-hand-gate.ts';
import { NOAH_ACCOUNTS, noahEarnRule, type NoahEarnRule } from './noah-business.ts';
import { NOAH_VENUES, noahVenue, readableVenue, venueSendMode, type HandLevel, type HandName, type VenueSend } from './noah-hands.ts';

/** 送り方の厳しさの順。後ろほど、本人の手が入る（api: 聞かずにクラウドから。owner-device: 本人の端末から。api-confirm: 本人が 1 件ずつ押す。owner-manual: 本人が自分で送る）。 */
export const VENUE_SEND_ORDER: readonly VenueSend[] = ['api', 'owner-device', 'api-confirm', 'owner-manual'];
const strictness = (send: VenueSend) => VENUE_SEND_ORDER.indexOf(send);

/**
 * 売り場の印（応募・本人の口）が許す、いちばん自動に近い送り方。
 * allowed: 自動を許す新しい根拠がある → api まで。silent: 許す文も禁じる文も無い → 本人が注意に同意した時だけ、本人の端末まで。
 * forbidden: 自動を禁じる文がある → 本人が 1 件ずつ押す形まで。unknown と accepted（会社の口だけの記録）: 本人が自分で送る。
 */
export function markSendCeiling(mark: NoahEarnRule, acked: boolean): VenueSend {
  if (mark === 'allowed') return 'api';
  if (mark === 'silent') return acked ? 'owner-device' : 'owner-manual';
  if (mark === 'forbidden') return 'api-confirm';
  return 'owner-manual';
}

/**
 * 売り場の表の答え（table）と、売り場の印（mark）が違う時は、厳しい方に従う。
 * 表の答えが、印の許す所より自動に近い時は、どの途中の形にもせず、本人が自分で送る（分からない時は、本人が送る側に倒す）。
 */
export function strictSendMode(table: VenueSend, mark: NoahEarnRule, acked: boolean): VenueSend {
  return strictness(table) >= strictness(markSendCeiling(mark, acked)) ? table : 'owner-manual';
}

/**
 * 応募の送り方を決める、ただ 1 つの関数。destination は、売り場の表の ID。acked は、本人が委任状で、その売り場の注意に同意しているか。
 * 表の答え（lib/noah-hands.ts の venueSendMode）と、売り場の印（noahEarnRule の apply・本人の口）の、厳しい方を返す。売り場の表に無い相手は null（何もしない）。
 */
export function noahApplySendMode(destination: string, today: string, acked: boolean): VenueSend | null {
  const venue = Object.hasOwn(NOAH_VENUES, destination) ? NOAH_VENUES[destination] : null;
  if (!venue) return null;
  const account = NOAH_ACCOUNTS.find((a) => a.id === venue.account);
  return strictSendMode(venueSendMode(venue, acked), account ? noahEarnRule(account, 'apply', 'own', today) : 'unknown', acked);
}

/**
 * level は、登録先の項目から決めた本人情報の段。document の登録は、表に何と書いてあっても本人がする。
 * 後ろの 2 つは、取り違えないように、名前を付けて渡す（どちらも真偽の値）。
 * acked は、本人が委任状で、その売り場の注意に同意しているか。手を動かす時（lib/noah-hands-runner.ts）は、その委任状の同意を渡す。
 *   入口（lib/noah-hands-api.ts）は渡さない。「同意すれば、端末が送る売り場か」を聞くので、初めの値は true（silent が返り、注意の欄が出る）。
 * numberOnly は、求めるのが身分証の番号だけで、書類や顔の画像を求めない登録。document の段でも、その時だけは、表の personOnly で決める（R-noah-registration-agent-07: 番号を入れる事は、委任状と任せ方の段に従う）。
 */
export function noahHandRule(hand: HandName, destination: string, today: string, level: HandLevel = 'none', { acked = true, numberOnly = false }: { acked?: boolean; numberOnly?: boolean } = {}): HandRuleVerdict {
  if (hand === 'earn.sources.read') return 'allowed';
  // 入金を読み戻す手の、受注を指さない頼みは、Noah の中の照合済みの記録を読むだけ。売り場へは、つながない（受注の後の手としての決まりは、lib/noah-hands-after.ts の noahAfterHandRule）。
  if (hand === 'earn.payment.readback') return 'allowed';
  if (hand === 'registration.start') return (level !== 'document' || numberOnly) && noahVenue(destination)?.personOnly.length === 0 ? 'allowed' : 'person';
  if (hand !== 'earn.proposal.send') return 'unknown';
  const venue = readableVenue(destination);
  if (!venue) return 'unknown';
  // 本人が自分で送る時と、本人が 1 件ずつ押す時は、聞かずに出る物が無いので通す（文を作り、本人の一覧へ入れる）。
  // 端末が送る時は、下で silent になり、門が同意を確かめる。箱へ入れる所も、同じ委任状の同意をもう一度読む（端末へ渡すのを止める最後の所。消さない）。
  const mode = noahApplySendMode(destination, today, acked);
  if (mode === 'owner-manual' || mode === 'api-confirm') return 'allowed';
  const account = NOAH_ACCOUNTS.find((a) => a.id === venue.account);
  return account ? noahEarnRule(account, 'apply', 'own', today) : 'unknown';
}
