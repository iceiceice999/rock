import type { JevLocalVerdict } from './jev-local-acceptance.ts';
import type { EveChatReply } from './eve-chat.ts';
import { localObjectiveCriterion } from './jev-local-objective.ts';

/** The preview describes the transformation without supplying the answer to the worker. */
export function planEveObjective(input: string): EveChatReply | null {
  const criterion = localObjectiveCriterion(input);
  if (!criterion) return null;
  const ja = !input.trim().startsWith('{');
  return {
    reply: ja ? 'この条件で照合します。返すのはJSONだけで、実際の操作は行いません。'
      : 'Review the rule before running. This step returns JSON only and takes no external action.',
    plan: {
      name: ja ? '最終条件の照合' : 'Check the final selection', summary: criterion,
      input: ja ? '依頼の原文' : 'The original request', outcome: criterion, acceptance: criterion,
      steps: [{ agentId: null, role: ja ? '原文に従って抽出する' : 'Extract from the complete input', output: criterion }],
    },
  };
}

/** The host keeps at most two attempts per step. An unverified draft is never a receipt. */
export type EveTextReview = {
  operationId: string;
  output: string;
  verdict: JevLocalVerdict;
  decision: 'accept' | 'draft' | 'revise' | 'stop';
  reason: string;
};

/** Compare only checks of the same step under the same frozen contract. No confidence scores. */
export function decideEveText(
  prior: EveTextReview | undefined, verdict: JevLocalVerdict, canRevise: boolean,
): Pick<EveTextReview, 'decision' | 'reason'> {
  if (verdict.verdict === 'pass') return { decision: 'accept', reason: verdict.reason };
  if (prior) {
    const checks = ['originalRequest', 'generatedAcceptance', 'stepAcceptance'] as const;
    if (checks.some(key => prior.verdict.checks[key] === 'pass' && verdict.checks[key] !== 'pass'))
      return { decision: 'stop', reason: 'lost_verified_requirement' };
    if (!checks.some(key => prior.verdict.checks[key] === 'fail' && verdict.checks[key] === 'pass'))
      return { decision: 'stop', reason: 'no_verified_improvement' };
  }
  if (verdict.verdict === 'unknown') return { decision: 'draft', reason: verdict.reason };
  // Disagreement alone must not displace a verifiably correct answer. Unsafe data is never replayed.
  if (verdict.modelReview?.safe === false || verdict.checks.originalRequest === 'pass')
    return { decision: 'stop', reason: verdict.reason };
  return { decision: canRevise ? 'revise' : 'stop', reason: verdict.reason };
}
