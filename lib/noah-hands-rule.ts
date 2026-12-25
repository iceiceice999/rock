/**
 * 相手の決まりの判定（作業票 350）。手の門（lib/noah-hand-gate.ts）の 4 つ目の条件に渡す。売り場の表（lib/noah-hands.ts の NOAH_VENUES）を読む。
 * - 読む手は、公開の頁を読むだけなので allowed（決まりを渡さない間と同じ結果）。
 * - 本人が自分で開いて送る売り場への応募は allowed。Noah は、その売り場へ何も送らないため。
 * - 本人の端末が送る売り場（ココナラ）への応募は、売り場の印（lib/noah-business.ts の NOAH_ACCOUNTS）を「本人の口」で見る。今のデータでは silent
 *   （本人が委任状で注意に同意した時だけ通る）。会社の口は使わない（2026-12-18 の本人の決定）。
 * - 登録は、表の personOnly が空の所（本人確認が要らないと確かめた所）だけ allowed。ほかは person（項目をそろえて、本人に渡す）。
 * - それ以外は unknown（止まったまま）。
 */
import type { HandRuleVerdict } from './noah-hand-gate.ts';
import { NOAH_ACCOUNTS, noahEarnRule } from './noah-business.ts';
import { noahVenue, readableVenue, venueSendMode, type HandLevel, type HandName } from './noah-hands.ts';

/**
 * level は、登録先の項目から決めた本人情報の段。document の登録は、表に何と書いてあっても本人がする。
 * ただし numberOnly（求めるのが身分証の番号だけで、書類や顔の画像を求めない）の時は、表の personOnly で決める（R-noah-registration-agent-07: 番号を入れる事は、委任状と任せ方の段に従う）。
 */
export function noahHandRule(hand: HandName, destination: string, today: string, level: HandLevel = 'none', numberOnly = false): HandRuleVerdict {
  if (hand === 'earn.sources.read') return 'allowed';
  // 入金を読み戻す手は、Noah の中の照合済みの記録を読むだけ。売り場へは、つながない。
  if (hand === 'earn.payment.readback') return 'allowed';
  if (hand === 'registration.start') return (level !== 'document' || numberOnly) && noahVenue(destination)?.personOnly.length === 0 ? 'allowed' : 'person';
  if (hand !== 'earn.proposal.send') return 'unknown';
  const venue = readableVenue(destination);
  if (!venue) return 'unknown';
  // 注意に同意しても本人が送る売り場だけ、Noah は何も送らないので通す。同意すれば端末が送る売り場は、下で silent になり、門が同意を確かめる。
  if (venueSendMode(venue, true) === 'owner-manual') return 'allowed';
  const account = NOAH_ACCOUNTS.find((a) => a.id === venue.account);
  return account ? noahEarnRule(account, 'apply', 'own', today) : 'unknown';
}
