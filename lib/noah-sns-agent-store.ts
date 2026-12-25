/** SNS のルールに入れる Agent を、本人の物だけから読む。ほかの人の Agent・無い Agent・使えない Agent は、どれも null（区別を返さない）。 */
import { personalAgents } from './noah-personal-agents.ts';
import type { NoahSnsAgentRef } from './noah-sns-core.ts';
import { noahSnsAgentGuide, noahSnsAgentOf, noahSnsAgentUsable, type NoahSnsAgent } from './noah-sns-agent.ts';

type Db = Pick<D1Database, 'prepare'> | null;
export type NoahSnsAgentReader = (owner: string, ref: Pick<NoahSnsAgentRef, 'source' | 'id'>) => Promise<NoahSnsAgent | null>;
/** ルールの文を書く時に使う、Agent の設計と手順。送る直前にも、まだ使えるかを見直すために読む。 */
export type NoahSnsAgentGuideReader = (owner: string, ref: NoahSnsAgentRef) => Promise<string | null>;

async function usablePlan(db: Db, owner: string, { source, id }: Pick<NoahSnsAgentRef, 'source' | 'id'>) {
  if (!db || source !== 'personal') return null;
  const plan = (await personalAgents(db).get(owner, id))?.noahAutomation.value;
  return plan && noahSnsAgentUsable({ source, trial: plan.trial, hands: plan.hands }) ? plan : null;
}
export function createNoahSnsAgentReader(db: Db): NoahSnsAgentReader {
  return async (owner, ref) => {
    const plan = await usablePlan(db, owner, ref);
    return plan && noahSnsAgentOf(ref.source, ref.id, plan.name, plan.summary);
  };
}
/** 名前が、本人が動かした時の写しと違う Agent は、別の物として null。 */
export function createNoahSnsAgentGuideReader(db: Db): NoahSnsAgentGuideReader {
  return async (owner, ref) => {
    const plan = await usablePlan(db, owner, ref);
    return plan && noahSnsAgentOf(ref.source, ref.id, plan.name, plan.summary).name === ref.name ? noahSnsAgentGuide(plan) : null;
  };
}
