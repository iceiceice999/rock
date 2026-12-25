/**
 * 委任状の期限の知らせの見回り（W-noah-job-fetch-16）。毎分の合図（app/api/noah/automation/tick/route.ts）から呼ぶ。
 * 期限の 30 日前・7 日前（候補。lib/noah-hand-caps.ts の表）と、切れた時に、続けて任せるの知らせを 1 回ずつ入れる。
 * 委任状の文の版が上がって手が止まった時も、期限に関係なく、出し直しの知らせを 1 回入れる。
 * 手の設定（NOAH_HANDS）か、続けて任せるの設定（NOAH_STANDING）が閉じている時と、表（drizzle/0140）がまだ無い時は、D1 に何も書かない。
 */
import { database } from './fund-store';
import { noahHandsOpen } from './noah-hands-server';
import { createNoahHandTerms, mandateNoticeDelivered, sweepMandateNotices } from './noah-hand-terms';
import { handDesignDigest } from './noah-hands';
import { personalAgents } from './noah-personal-agents';
import { noahStandingService } from './noah-standing-server';

export async function sweepNoahMandateTerms(): Promise<number> {
  if (!noahHandsOpen()) return 0;
  const standing = noahStandingService();
  if (!standing.open) return 0;
  const db = database();
  return sweepMandateNotices({
    terms: createNoahHandTerms({ db }), notice: standing.handNotice, now: Date.now,
    designDigest: async (ownerId, agentId) => {
      const record = await personalAgents(db).get(ownerId, agentId);
      return record ? handDesignDigest(record.noahAutomation.value as unknown as Record<string, unknown>) : null;
    },
    delivered: (ownerId, agentId, dedupeKey) => mandateNoticeDelivered(db, ownerId, agentId, dedupeKey),
  });
}
