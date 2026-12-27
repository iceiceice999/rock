/**
 * 応募の採点の組み立て（作業票 361）。環境変数・D1・クラウドの実行器・募集の読み手・知らせをつなぐ。
 * 開いているのは、Dove（NOAH_DOVE）が開いていて、NOAH_DOVE_SCORING が 'on' の時だけ。閉じている時は D1 にもクラウドにも触らない。
 */
import { env } from 'cloudflare:workers';
import { database } from './fund-store';
import { noahCloudRuntime } from './noah-cloud-api';
import { createProposalDispatchExecutor, noahHandDispatchSettled } from './noah-hands-dispatch';
import { readVenuePosting, readVenuePublicPage } from './noah-hands-executors';
import type { HandExecutor } from './noah-hands-runner';
import { noahDoveParts, noahDoveScoringOpen } from './noah-hands-server';
import { personalAgents } from './noah-personal-agents';
import { NOAH_PROPOSAL_SCORING_CIPHER_INFO, createNoahProposalScoringRun, type NoahProposalScoringRun } from './noah-proposal-scoring-run';
import { createNoahProposalScoringStore, scoringRef } from './noah-proposal-scoring-store';
import { noahSnsCipher } from './noah-sns-accounts';
import { noahStandingService } from './noah-standing-server';

/** 実行器は 1 回を 45 秒で切る。それより長く待つ。 */
const CALL_TIMEOUT_MS = 50_000;

export function noahProposalScoring(): NoahProposalScoringRun | null {
  if (!noahDoveScoringOpen()) return null;
  const config = env as unknown as Record<string, string | undefined>;
  const db = database(), dove = noahDoveParts(db), cipher = noahSnsCipher(config.NOAH_HANDS_KEY, NOAH_PROPOSAL_SCORING_CIPHER_INFO);
  if (!dove || !cipher) return null;
  const service = noahStandingService();
  return createNoahProposalScoringRun({
    ...('allows' in service && service.allows ? { allows: service.allows } : {}),
    store: createNoahProposalScoringStore({ db }), cipher, dispatch: createProposalDispatchExecutor(dove), now: Date.now,
    runtime: noahCloudRuntime({ url: config.NOAH_CLOUD_URL, key: config.NOAH_CLOUD_KEY, timeoutMs: CALL_TIMEOUT_MS }),
    readPosting: async (source, posting) => (config.NOAH_WORK_SHARE_PUBLIC_READ === 'true' ? readVenuePosting(readVenuePublicPage, source, posting) : null),
    authorModel: async (ownerId, agentId) => (await personalAgents(db).get(ownerId, agentId))?.noahAutomation.value.model,
    notice: (ownerId, agentId, code, key) => noahStandingService().handNotice(ownerId, agentId, code, key),
    // 送る前に止まっただけなので、売り場への手を止める合図にはしない。
    failed: async (job) => {
      const standing = noahStandingService();
      if (standing.open) await noahHandDispatchSettled({ now: Date.now, enqueue: standing.enqueue, harm: async () => undefined }, scoringRef(job), 'failed', { first: false, harm: false });
    },
  });
}

/** 応募の手の、実行する役。設定を読み直して、閉じていれば今までの道へ渡す。 */
export const noahProposalScoringExecutor = (fallback: HandExecutor): HandExecutor => async (ctx, args) => (noahProposalScoring()?.executor ?? fallback)(ctx, args);

/** 合図 1 回分（app/api/noah/automation/tick）。 */
export async function stepNoahProposalScoring(): Promise<void> {
  await noahProposalScoring()?.step();
}
