/** Eve → ordered AMC execution → independent Jev acceptance, including offline engines. */
import type { EveChatPlan } from './eve-chat.ts';
import { chooseEngineWithReason, type EngineCandidate, type EngineChoice } from './eve-engine-router.ts';
import { evaluateJevLocal, type JevLocalCritic, type JevLocalVerdict } from './jev-local-acceptance.ts';
import { decideEveText, type EveTextReview } from './eve-local-decision.ts';

export type EveLocalStepStatus = 'pending' | 'routing' | 'authorizing' | 'running' | 'executed' |
  'accepted' | 'rejected' | 'unverified' | 'blocked' | 'failed' | 'cancelled' | 'uncertain';
export type EveLocalArtifact = { step: number; model: string; output: string; verification: 'accepted' | 'unverified' };
export type EveLocalAuthorization =
  | { allowed: false; reason: string }
  | { allowed: true; effect: 'text-only' | 'external'; bindingId?: string };
export type EveLocalStepRequest = {
  runId: string;
  operationId: string;
  index: number;
  attempt: number;
  input: string;
  goal: { outcome: string; acceptance: string };
  step: EveChatPlan['steps'][number];
  model: string;
  previous: EveLocalArtifact[];
  feedback: string | null;
  /** Untrusted same-step evidence, separate from verified predecessor artifacts. */
  revision?: Pick<EveTextReview, 'operationId' | 'output' | 'reason'>;
  authorization?: Extract<EveLocalAuthorization, { allowed: true }>;
};
export type EveLocalExecution = {
  output: string;
  refused?: boolean;
  /** External actions need the bound executor's successful read-back receipt. */
  receipt?: { operationId: string; executor: string; status: 'succeeded' };
};
export type EveLocalStepState = {
  index: number;
  status: EveLocalStepStatus;
  attempts: number;
  operationId: string | null;
  engine: EngineChoice | null;
  output: string | null;
  receipt: EveLocalExecution['receipt'] | null;
  verdict: JevLocalVerdict | null;
  reason: string | null;
  reviews: EveTextReview[];
  selectedOperationId: string | null;
};
export type EveLocalRunState = {
  schema: 'eve-local-run/1';
  id: string;
  goal: EveLocalStepRequest['goal'];
  status: 'running' | 'accepted' | 'needs-review' | 'failed' | 'cancelled';
  steps: EveLocalStepState[];
  output: string;
  verdict: JevLocalVerdict | null;
  reason: string | null;
};
export type EveLocalRunInput = {
  id: string;
  input: string;
  plan: EveChatPlan;
  /** Host-supplied inventory and measurements, never generated candidate claims. */
  candidates: (step: EveChatPlan['steps'][number], index: number) => readonly EngineCandidate[];
  ownerModel?: string;
  offline?: boolean;
  /** Explicit host opt-in for passing labelled text drafts; never grants external authority. */
  allowUnverifiedTextHandoffs?: boolean;
  /** Host-only dependency graph. Defaults to ordered handoffs from the preceding step. */
  dependencies?: readonly (readonly number[])[];
  maxAttempts?: 1 | 2;
  timeoutMs?: number;
  signal?: AbortSignal;
};
export type EveLocalRunDependencies = {
  /** Broker/Wallet/owner gates remain here; a Jev verdict never authorizes this call. */
  authorize: (request: EveLocalStepRequest, signal: AbortSignal) => Promise<EveLocalAuthorization>;
  execute: (request: EveLocalStepRequest, signal: AbortSignal) => Promise<EveLocalExecution>;
  critic?: JevLocalCritic;
  /** Persist before execution, and after every state transition. Failure stops further work. */
  save?: (state: EveLocalRunState) => Promise<void>;
  onState?: (state: EveLocalRunState) => void;
};

const active = new Set<string>();
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const boundedText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max;

function validate(input: EveLocalRunInput, deps: EveLocalRunDependencies) {
  if (!boundedText(input.id, 120) || !boundedText(input.input, 12000) ||
      !input.plan || !boundedText(input.plan.acceptance, 300) || !boundedText(input.plan.outcome, 300) ||
      !Array.isArray(input.plan.steps) || input.plan.steps.length < 1 || input.plan.steps.length > 4 ||
      !input.plan.steps.every(step => step && boundedText(step.role, 180) && boundedText(step.output, 180) &&
        (step.agentId === null || boundedText(step.agentId, 200))) ||
      typeof input.candidates !== 'function' || typeof deps.authorize !== 'function' || typeof deps.execute !== 'function' ||
      (input.maxAttempts !== undefined && input.maxAttempts !== 1 && input.maxAttempts !== 2) ||
      (input.allowUnverifiedTextHandoffs !== undefined && typeof input.allowUnverifiedTextHandoffs !== 'boolean') ||
      (input.timeoutMs !== undefined && (!Number.isSafeInteger(input.timeoutMs) || input.timeoutMs < 100 || input.timeoutMs > 300000)))
    throw Error('INVALID_LOCAL_RUN');
  if (input.dependencies && (input.dependencies.length !== input.plan.steps.length ||
      input.dependencies.some((list, index) => !Array.isArray(list) ||
        list.some(n => !Number.isSafeInteger(n) || n < 0 || n >= index) || new Set(list).size !== list.length)))
    throw Error('INVALID_LOCAL_DEPENDENCIES');
}

/** Bound waiting even if an adapter ignores cancellation. No external call is automatically resent. */
async function bounded<T>(work: (signal: AbortSignal) => Promise<T>, parent: AbortSignal | undefined, timeoutMs: number): Promise<T> {
  parent?.throwIfAborted();
  const controller = new AbortController();
  const stop = () => controller.abort(parent?.reason ?? new DOMException('Aborted', 'AbortError'));
  parent?.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(() => controller.abort(new DOMException('Operation timed out', 'TimeoutError')), timeoutMs);
  let rejectAbort: () => void = () => undefined;
  const aborted = new Promise<never>((_, reject) => {
    rejectAbort = () => reject(controller.signal.reason);
    controller.signal.addEventListener('abort', rejectAbort, { once: true });
  });
  try { return await Promise.race([Promise.resolve().then(() => work(controller.signal)), aborted]); }
  finally {
    clearTimeout(timer);
    parent?.removeEventListener('abort', stop);
    controller.signal.removeEventListener('abort', rejectAbort);
  }
}

/** Pure text steps may be remade once after Jev rejects them. Effects always require a fresh explicit action. */
export async function runEveLocalPlan(source: EveLocalRunInput, deps: EveLocalRunDependencies): Promise<EveLocalRunState> {
  const input = { ...source };
  validate(input, deps);
  if (active.has(input.id)) throw Error('LOCAL_RUN_ALREADY_ACTIVE');
  // Freeze the contract so model/provider callbacks cannot rewrite acceptance during execution.
  const plan = clone(input.plan);
  const dependencies = plan.steps.map((_, i) => [...(input.dependencies?.[i] ?? (i ? [i - 1] : []))]);
  const goal = { outcome: plan.outcome, acceptance: plan.acceptance };
  const state: EveLocalRunState = {
    schema: 'eve-local-run/1', id: input.id, goal, status: 'running', output: '', verdict: null, reason: null,
    steps: plan.steps.map((_, index) => ({ index, status: 'pending', attempts: 0, operationId: null, engine: null,
      output: null, receipt: null, verdict: null, reason: null, reviews: [], selectedOperationId: null })),
  };
  const publish = async () => { await deps.save?.(clone(state)); deps.onState?.(clone(state)); };
  const timeoutMs = input.timeoutMs ?? 120000;
  const call = <T,>(work: (signal: AbortSignal) => Promise<T>) => bounded(work, input.signal, timeoutMs);
  let current: EveLocalStepState | null = null;
  let effect: 'text-only' | 'external' | null = null;
  const textDrafts = new Set<number>();
  // Intermediate extracts are handoff evidence, not part of the final deliverable.
  const terminal = new Set(plan.steps.map((_, i) => i).filter(i => !dependencies.some(list => list.includes(i))));
  const visibleArtifacts = () => state.steps.filter(step => terminal.has(step.index) && (step.status === 'accepted' ||
    (step.status === 'unverified' && textDrafts.has(step.index))));
  active.add(input.id);
  try {
    await publish();
    for (const [index, step] of plan.steps.entries()) {
      input.signal?.throwIfAborted();
      current = state.steps[index];
      effect = null;
      if (dependencies[index].some(n => state.steps[n].status !== 'accepted' &&
          !(input.allowUnverifiedTextHandoffs === true && state.steps[n].status === 'unverified' && textDrafts.has(n)))) {
        current.status = 'blocked'; current.reason = 'dependency_not_accepted'; await publish(); continue;
      }
      current.status = 'routing'; await publish();
      const candidates = input.candidates(clone(step), index).filter(candidate =>
        input.offline === false || candidate.place === 'device' || candidate.place === 'offline');
      const owner = candidates.find(c => c.model === input.ownerModel)?.model;
      current.engine = chooseEngineWithReason({ candidates, owner });
      const model = current.engine.model;
      if (!model) { current.status = 'blocked'; current.reason = 'no_available_engine'; await publish(); continue; }
      const previous: EveLocalArtifact[] = state.steps.filter(s => s.output !== null && (s.status === 'accepted' ||
        (input.allowUnverifiedTextHandoffs === true && s.status === 'unverified' && textDrafts.has(s.index))))
        .map(s => ({ step: s.index, model: s.engine!.model!, output: s.output!, verification: s.status === 'accepted' ? 'accepted' : 'unverified' }));
      for (let attempt = 1; attempt <= (input.maxAttempts ?? 1); attempt++) {
        input.signal?.throwIfAborted();
        const prior: EveTextReview | undefined = current.reviews[attempt - 2];
        effect = null;
        current.output = current.receipt = current.verdict = current.reason = null;
        current.attempts = attempt;
        current.operationId = `${input.id}:${index}:${attempt}`;
        const request: EveLocalStepRequest = {
          runId: input.id, operationId: current.operationId, index, attempt, input: input.input,
          goal: { ...goal }, step: clone(step), model, previous: clone(previous), feedback: prior?.reason ?? null,
          ...(prior ? { revision: { operationId: prior.operationId, output: prior.output, reason: prior.reason } } : {}),
        };
        current.status = 'authorizing'; await publish();
        const auth = await call(signal => deps.authorize(clone(request), signal));
        if (!auth || auth.allowed !== true || !['text-only', 'external'].includes(auth.effect) ||
            (step.agentId !== null && auth.bindingId !== step.agentId) ||
            (auth.effect === 'external' && (!step.agentId || auth.bindingId !== step.agentId))) {
          current.status = 'blocked'; current.reason = auth?.allowed === false ? auth.reason : 'execution_binding_not_authorized'; await publish(); break;
        }
        effect = auth.effect;
        if (attempt > 1 && effect !== 'text-only') {
          current.status = 'blocked'; current.reason = 'revision_requires_text_only'; await publish(); break;
        }
        if (effect === 'external' && state.steps.slice(0, index).some(s => s.status !== 'accepted')) {
          current.status = 'blocked'; current.reason = 'external_action_requires_verified_predecessors'; await publish(); break;
        }
        request.authorization = { allowed: true, effect: auth.effect, ...(auth.bindingId ? { bindingId: auth.bindingId } : {}) };
        current.status = 'running'; current.reason = null; await publish();
        const result = await call(signal => deps.execute(clone(request), signal));
        if (!result || typeof result.output !== 'string' || result.output.length > 32000) throw Error('INVALID_EXECUTION_RESULT');
        current.output = result.output;
        current.receipt = result.receipt && boundedText(result.receipt.operationId, 180) &&
          boundedText(result.receipt.executor, 200) && result.receipt.status === 'succeeded'
          ? { operationId: result.receipt.operationId, executor: result.receipt.executor, status: 'succeeded' } : null;
        current.status = 'executed'; await publish();
        if (result.refused === true) {
          current.status = 'rejected'; current.reason = 'content_refusal'; await publish(); break;
        }
        if (effect === 'external' && (current.receipt?.operationId !== request.operationId ||
            current.receipt?.executor !== auth.bindingId || current.receipt?.status !== 'succeeded')) {
          current.status = 'uncertain'; current.reason = 'external_receipt_required'; await publish(); break;
        }
        // A sole terminal step can still be repaired before delivery. Never grade a partial branch as a whole.
        const complete = terminal.size === 1 && terminal.has(index);
        const output = current.output;
        current.verdict = await call(signal => evaluateJevLocal(complete ? {
          input: input.input, task: plan.outcome, acceptance: plan.acceptance, stepAcceptance: step.output, output, scope: 'request',
        } : { input: input.input, task: step.role, acceptance: step.output, output, scope: 'step' },
        { critic: deps.critic, signal }));
        current.status = current.verdict.verdict === 'pass' ? 'accepted' : current.verdict.verdict === 'fail' ? 'rejected' : 'unverified';
        current.reason = current.verdict.reason;
        if (effect !== 'text-only') { await publish(); break; }
        const decision = decideEveText(prior, current.verdict, attempt < (input.maxAttempts ?? 1));
        current.reviews.push({ operationId: request.operationId, output, verdict: current.verdict, ...decision });
        current.reason = decision.reason;
        if (decision.decision === 'accept' || decision.decision === 'draft') current.selectedOperationId = request.operationId;
        if (decision.decision === 'draft') textDrafts.add(index);
        if (decision.decision === 'stop') current.status = 'rejected';
        await publish();
        if (decision.decision !== 'revise') break;
      }
    }
    state.output = visibleArtifacts().map(step => step.output).join('\n\n');
    if (terminal.size === 1) state.verdict = state.steps[terminal.values().next().value!].verdict;
    else if (state.output) state.verdict = await call(signal => evaluateJevLocal({ input: input.input, task: plan.outcome,
      acceptance: plan.acceptance, output: state.output, scope: 'request' }, { critic: deps.critic, signal }));
    const allAccepted = state.steps.every(step => step.status === 'accepted');
    state.status = state.steps.some(step => step.status === 'failed') ? 'failed'
      : allAccepted && state.verdict?.verdict === 'pass' ? 'accepted' : 'needs-review';
    state.reason = allAccepted ? state.verdict?.reason ?? 'no_verified_output' : 'not_all_steps_accepted';
    await publish();
    return clone(state);
  } catch (error) {
    const interrupted = input.signal?.aborted || (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name));
    const reason = interrupted ? (input.signal?.aborted ? 'run_cancelled' : 'operation_timed_out') : 'local_run_error';
    if (current && !['accepted', 'blocked', 'rejected', 'unverified', 'uncertain'].includes(current.status)) {
      current.status = effect === 'external' && ['running', 'executed'].includes(current.status) ? 'uncertain' : interrupted ? 'cancelled' : 'failed';
      current.reason = reason;
    }
    state.output = visibleArtifacts().map(step => step.output).join('\n\n');
    state.status = input.signal?.aborted ? 'cancelled' : 'failed';
    state.reason = reason;
    // If persistence itself failed, still notify the UI, but never execute another step.
    try { await publish(); } catch { deps.onState?.(clone(state)); }
    return clone(state);
  } finally { active.delete(input.id); }
}
