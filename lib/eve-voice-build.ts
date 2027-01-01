import type { EveChatPlan } from './eve-chat.ts';
import { eveOneTapTrialInput } from './eve-one-tap.ts';
import { evePersonalBuildId, evePersonalReviewPlan, type EveCloudBuildModel } from './eve-personal-build.ts';
import { noahCloudId } from './noah-cloud-contract.ts';
import { OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { jevTrialVerdict } from './jev-trial.ts';

export type EveVoiceBuildState = 'held' | 'cancelled' | 'rejected' | 'failed' | 'unconfirmed';
export type EveVoiceBuildStage = 'build' | 'trial' | 'jev' | 'save';

/** A failed or paused voice build keeps its deterministic Agent ID and any accepted trial job ID. */
export class EveVoiceBuildError extends Error {
  readonly state: EveVoiceBuildState;
  readonly stage: EveVoiceBuildStage;
  readonly id?: string;
  readonly trialJobId?: string;

  constructor(
    message: string,
    state: EveVoiceBuildState,
    stage: EveVoiceBuildStage,
    id?: string,
    trialJobId?: string,
  ) {
    super(message);
    this.name = 'EveVoiceBuildError';
    this.state = state;
    this.stage = stage;
    this.id = id;
    this.trialJobId = trialJobId;
  }
}

type PersonalAgentReply = {
  ownerScope?: string;
  error?: string;
  agent?: { id?: string; name?: string; trial?: string; build?: { model?: unknown; instructions?: unknown } };
};

export type BuildVoiceAgentOptions = {
  owner: string;
  designId: string;
  plan: EveChatPlan;
  signal: AbortSignal;
  confirmed: true;
  /** true allows the cloud build to start; false leaves the design untouched and held. */
  beforeBuild: () => boolean;
  /** Ordinary creation needs a separate, explicit trial confirmation. It never writes a one-tap badge. */
  confirmTrial?: (sample:string, signal:AbortSignal) => Promise<void>;
  buildModel?: EveCloudBuildModel;
  runModel?: EveCloudBuildModel;
  /** Pass a stored ID to re-read that trial. The operation never starts a replacement trial on recovery. */
  trialJobId?: string;
  trial: (
    agentId: string,
    prompt: string,
    signal: AbortSignal,
    jobId?: string,
    onJob?: (jobId?: string) => void,
  ) => Promise<{ text: string; jobId: string }>;
  progress: (stage: string) => void;
  onBuilt?: (id: string, build?: { model?: unknown; instructions?: unknown }) => void;
  onJob?: (jobId?: string) => void;
};

const inFlight = new Set<string>();
const statusOf = (error: unknown) => typeof error === 'object' && error !== null && 'status' in error ? Number((error as { status?: unknown }).status) : 0;
const terminalOf = (error: unknown) => typeof error === 'object' && error !== null && 'terminal' in error ? String((error as { terminal?: unknown }).terminal) : '';
const messageOf = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback;

async function postPersonalAgent(owner: string, body: Record<string, unknown>, signal: AbortSignal, timeoutMs: number): Promise<PersonalAgentReply> {
  const response = await fetch('/api/noah/personal-agents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: owner },
    body: JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
  });
  const data = await response.json() as PersonalAgentReply;
  if (!response.ok) throw Object.assign(Error(data.error || '自分用Agentを確認できませんでした。'), { status: response.status });
  if (data.ownerScope !== owner || !data.agent?.id || data.agent.id !== body.id) {
    throw Object.assign(Error('保存先または設計の版を確認できません。画面を読み直してください。'), { status: 409 });
  }
  return data;
}

/** Build, run the design example, ask Jev, then ask the existing server to mark the same Agent as passed. */
export async function buildVoiceAgent(options: BuildVoiceAgentOptions): Promise<{ id: string; name: string }> {
  const { owner, designId, plan: requestedPlan, signal } = options;
  if (options.confirmed !== true) throw new EveVoiceBuildError('本人の実行確認を待っています。', 'held', 'build');
  if (!owner || !designId || !requestedPlan || !signal || typeof options.trial !== 'function') {
    throw new EveVoiceBuildError('本人と設計を確認できません。画面を読み直してください。', 'rejected', 'build');
  }
  if (options.trialJobId && !noahCloudId(options.trialJobId)) {
    throw new EveVoiceBuildError('試験Jobの番号を確認できません。', 'rejected', 'trial');
  }

  const plan = evePersonalReviewPlan(requestedPlan);
  if (!plan || plan.hands?.length) {
    throw new EveVoiceBuildError('接続や外部操作を含まない設計だけを音声から作れます。', 'rejected', 'build');
  }
  const id = await evePersonalBuildId(designId, options.buildModel, options.runModel);
  if (!noahCloudId(id)) throw new EveVoiceBuildError('設計番号を確認できません。', 'rejected', 'build');
  if (signal.aborted) throw new EveVoiceBuildError('作業を停止しました。', 'cancelled', 'build', id, options.trialJobId);

  const lock = owner + ':' + id;
  if (inFlight.has(lock)) throw new EveVoiceBuildError('この設計の作成をすでに確認中です。進捗を待ってください。', 'held', 'build', id, options.trialJobId);
  inFlight.add(lock);
  let jobId = options.trialJobId;
  let stage: EveVoiceBuildStage = 'build';
  try {
    if (!options.beforeBuild()) {
      options.progress('held');
      throw new EveVoiceBuildError('作成を保留しました。確認後に続けてください。', 'held', 'build', id, jobId);
    }
    signal.throwIfAborted();
    options.progress('building');
    const manual = options.confirmTrial;
    const buildReply = await postPersonalAgent(owner, {
      id, plan, confirm: true, ...(manual ? {} : {oneTap:true}),
      ...(options.buildModel ? { buildModel: options.buildModel } : {}),
      ...(options.runModel ? { runModel: options.runModel } : {}),
    }, signal, 65000);
    signal.throwIfAborted();
    if (buildReply.agent?.name !== plan.name || (manual ? buildReply.agent.trial !== undefined : buildReply.agent.trial !== 'untested' && buildReply.agent.trial !== 'passed')) {
      throw new EveVoiceBuildError('保存済みのAgentと設計版が一致しません。', 'rejected', 'build', id, jobId);
    }
    options.onBuilt?.(id, buildReply.agent.build);

    if (manual && !jobId) {
      options.progress('trial-ready');
      await manual(eveOneTapTrialInput(plan),signal);
      signal.throwIfAborted();
      if (!options.beforeBuild()) throw new EveVoiceBuildError('試運転を保留しました。','held','trial',id);
    }
    stage = 'trial';
    options.progress(jobId ? 'checking-trial' : 'trial');
    let reportedJobId = jobId;
    const onJob = (next?: string) => {
      if (next && !noahCloudId(next)) throw new EveVoiceBuildError('試験Jobの番号を確認できません。', 'unconfirmed', 'trial', id, reportedJobId);
      if (jobId && next && next !== jobId) throw new EveVoiceBuildError('既存の試験Jobと違う仕事が始まりそうです。', 'unconfirmed', 'trial', id, jobId);
      reportedJobId = next;
      jobId = next;
      options.onJob?.(next);
    };
    const tried = await options.trial(id, eveOneTapTrialInput(plan), signal, options.trialJobId, onJob);
    signal.throwIfAborted();
    if (!tried || typeof tried.text !== 'string' || !tried.text.trim() || !noahCloudId(tried.jobId)
      || (reportedJobId && tried.jobId !== reportedJobId) || (options.trialJobId && tried.jobId !== options.trialJobId)) {
      throw new EveVoiceBuildError('試験結果またはJob番号を確認できません。', 'unconfirmed', 'trial', id, jobId);
    }
    jobId = tried.jobId;

    stage = 'jev';
    options.progress('jev');
    const verdict = jevTrialVerdict(plan.acceptance, tried.text);
    if (verdict.verdict !== 'pass') {
      throw new EveVoiceBuildError('Jevの条件を満たす結果を確認できませんでした。', 'failed', 'jev', id, jobId);
    }
    signal.throwIfAborted();

    stage = 'save';
    options.progress('saving-pass');
    if (manual) {
      // The ordinary Agent API has no trial badge. Verify the persisted example and its result for this dialog only.
      const response = await fetch('/api/noah/personal-agents?id='+encodeURIComponent(id),{
        cache:'no-store', headers:{[OWNER_SCOPE_HEADER]:owner}, signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),
      });
      const data = await response.json() as PersonalAgentReply & {jobs?:{id:string;state:string;prompt:string;result?:{text?:string}}[]};
      signal.throwIfAborted();
      const job = data.jobs?.find(row=>row.id===jobId);
      if (!response.ok || data.ownerScope!==owner || data.agent?.id!==id || data.agent.name!==plan.name ||
          data.agent.trial!==undefined || job?.state!=='returned' || job.prompt!==eveOneTapTrialInput(plan) ||
          job.result?.text!==tried.text) {
        throw new EveVoiceBuildError('本人の試運転記録を照合できません。','unconfirmed','save',id,jobId);
      }
      options.progress('passed');
      return {id,name:plan.name};
    }
    const passed = await postPersonalAgent(owner, {
      id, plan, confirm: true, oneTap: true, trialJobId: jobId,
      ...(options.buildModel ? { buildModel: options.buildModel } : {}),
      ...(options.runModel ? { runModel: options.runModel } : {}),
    }, signal, 25000);
    signal.throwIfAborted();
    if (passed.agent?.name !== plan.name || passed.agent?.trial !== 'passed') {
      throw new EveVoiceBuildError('サーバーで合格印を確認できませんでした。試験Jobを使って再確認できます。', 'unconfirmed', 'save', id, jobId);
    }
    options.progress('passed');
    return { id, name: passed.agent.name };
  } catch (error) {
    if (error instanceof EveVoiceBuildError) throw error;
    if (signal.aborted) throw new EveVoiceBuildError('作業を停止しました。保存済みのAgentは残り、試験Jobがあれば同じ番号で再確認できます。', 'cancelled', stage, id, jobId);
    const status = statusOf(error), terminal = terminalOf(error);
    const state: EveVoiceBuildState = stage === 'trial' && jobId && !terminal ? 'unconfirmed'
      : [400, 401, 403, 409, 429].includes(status) ? 'rejected'
      : terminal === 'cancelled' ? 'cancelled' : 'failed';
    const fallback = stage === 'build' ? 'Agentを作成できませんでした。'
      : stage === 'trial' ? '試験結果を確認できません。Job番号があれば同じ番号で再確認してください。'
      : 'サーバーの合格印を確認できませんでした。';
    throw new EveVoiceBuildError(messageOf(error, fallback), state, stage, id, jobId);
  } finally {
    inFlight.delete(lock);
  }
}
