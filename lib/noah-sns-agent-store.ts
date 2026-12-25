/** SNS のルールに入れる Agent を、本人の物だけから読む。ほかの人の非公開の Agent と、無い Agent は、どちらも null（区別を返さない）。 */
import { noahAgentStore } from './noah-agent-store.ts';
import { personalAgents } from './noah-personal-agents.ts';
import type { NoahSnsAgentRef } from './noah-sns-core.ts';
import { noahSnsAgentOf, noahSnsAgentUsable, type NoahSnsAgent } from './noah-sns-agent.ts';

export type NoahSnsAgentReader = (owner: string, ref: Pick<NoahSnsAgentRef, 'source' | 'id'>) => Promise<NoahSnsAgent | null>;
export function createNoahSnsAgentReader(db: Pick<D1Database, 'prepare'> | null): NoahSnsAgentReader {
  return async (owner, { source, id }) => {
    if (!db) return null;
    if (source === 'upload') {
      const upload = await noahAgentStore(db, owner).get(id);
      return upload && noahSnsAgentUsable({ source, uploadState: upload.uploadState, manifest: upload.manifest }) ? noahSnsAgentOf(source, id, upload.manifest.name, upload.manifest.summary) : null;
    }
    const plan = (await personalAgents(db).get(owner, id))?.noahAutomation.value;
    return plan && noahSnsAgentUsable({ source, trial: plan.trial, hands: plan.hands }) ? noahSnsAgentOf(source, id, plan.name, plan.summary) : null;
  };
}
