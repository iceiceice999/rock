import { eveChatWorkload, parseEveChatReply, type EveChatPlan } from './eve-chat.ts';
import { NOAH_CLOUD_MODEL, NOAH_CLOUD_REASONING_MODEL } from './noah-cloud-contract.ts';

export type PersonalPlan = Omit<EveChatPlan, 'steps'> & { steps: { role: string; output: string }[] };
export const EVE_BUILD_INSTRUCTIONS_LIMIT = 900;

export function evePersonalPlan(value: unknown): PersonalPlan | null {
  const input = value as EveChatPlan | undefined;
  if (!input || !Array.isArray(input.steps) || input.steps.length > 4) return null;
  // Catalog suggestions describe a design and confer no access to the suggested tools.
  const steps = input.steps.map(step => ({ agentId: null, role: step?.role, output: step?.output }));
  const plan = parseEveChatReply({ reply: 'OK', plan: { ...input, steps } }, [])?.plan;
  return plan ? { ...plan, steps: plan.steps.map(({ role, output }) => ({ role, output })) } : null;
}

export function evePersonalBuildModel(plan: PersonalPlan) {
  const workload = eveChatWorkload(plan);
  return workload === 'synthesize' || workload === 'plan' ? NOAH_CLOUD_REASONING_MODEL : NOAH_CLOUD_MODEL;
}

export function eveBuildInstructions(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > EVE_BUILD_INSTRUCTIONS_LIMIT) return null;
  return value.trim() || null;
}
