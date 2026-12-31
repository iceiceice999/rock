import { parseEveChatReply, type EveChatReply } from './eve-chat.ts';
import type { EveLocalRunState } from './eve-local-run.ts';
export type EveSavedLocalWork = { prompt: string; reply: EveChatReply | null; run: EveLocalRunState | null };
const bounded = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max;
/** Local storage is data. A restored record cannot certify fresh acceptance or authorize a run. */
export function restoreEveLocalWork(value: unknown): EveSavedLocalWork | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (!bounded(row.prompt, 6000)) return null;
  const reply = row.reply === null ? null : parseEveChatReply(row.reply, []);
  let run: EveLocalRunState | null = null;
  const raw = row.run as Partial<EveLocalRunState> | null;
  if (reply?.plan && raw && raw.schema === 'eve-local-run/1' && bounded(raw.id, 120) && raw.id &&
      bounded(raw.output, 32000) && Array.isArray(raw.steps) && raw.steps.length === reply.plan.steps.length &&
      raw.steps.length <= 4 && raw.steps.every((step, index) => step && step.index === index &&
        (step.output === null || bounded(step.output, 12000)))) {
    run = { schema: 'eve-local-run/1', id: raw.id, status: 'needs-review', output: raw.output,
      verdict: null, reason: 'restored_record_requires_review', steps: raw.steps.map((step, index) => ({
        index, status: step.output ? 'unverified' : 'pending', attempts: 0, operationId: null,
        engine: null, output: step.output, receipt: null, verdict: null, reason: 'restored_record_requires_review',
      })) };
  }
  return { prompt: row.prompt, reply, run };
}
