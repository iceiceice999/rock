/**
 * 相手の決まりの判定（作業票 350）。手の門（lib/noah-hand-gate.ts）の 4 つ目の条件に渡す。
 * - 読む手は、公開の頁を読むだけなので allowed（決まりを渡さない間と同じ結果）。
 * - ココナラへの応募は、売り場の印（lib/noah-business.ts の NOAH_ACCOUNTS）を「本人の口」で見る。今のデータでは silent
 *   （本人が委任状で注意に同意した時だけ通る）。会社の口は使わない（2026-12-18 の本人の決定）。
 * - 本人が自分で開いて送る売り場（send が owner）は allowed。Noah は、その売り場へ何も送らないため。
 * - それ以外（名乗る手も）は unknown（止まったまま）。
 */
import type { HandRuleVerdict } from './noah-hand-gate.ts';
import { NOAH_ACCOUNTS, noahEarnRule } from './noah-business.ts';
import { NOAH_HAND_SOURCES, type HandName } from './noah-hands.ts';

export function noahHandRule(hand: HandName, destination: string, today: string): HandRuleVerdict {
  if (hand === 'earn.sources.read') return 'allowed';
  if (hand === 'earn.proposal.send' && destination === 'coconala-requests') {
    const account = NOAH_ACCOUNTS.find((a) => a.id === 'coconala');
    return account ? noahEarnRule(account, 'apply', 'own', today) : 'unknown';
  }
  if (hand === 'earn.proposal.send' && Object.hasOwn(NOAH_HAND_SOURCES, destination) && NOAH_HAND_SOURCES[destination].send === 'owner') return 'allowed';
  return 'unknown';
}
