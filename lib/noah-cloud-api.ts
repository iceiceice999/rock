import { eveOneTapTrialRun } from './eve-one-tap.ts';
import { evePersonalBuildId, evePersonalPlan } from './eve-personal-build.ts';
import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import type { DirectoryEntry } from './noah-agent-directory.ts';
import { NOAH_CLOUD_PROFILES, NOAH_CLOUD_LIMITS, NOAH_CLOUD_MODEL, NOAH_EVE_ADVICE_PURPOSE, NOAH_EVE_HERMES_PROJECT, NOAH_PERSONAL_TEXT_PURPOSE, NOAH_THINKING_DIRECT_PURPOSE, isNoahPersonalModel, noahCloudDigest, noahCloudId, noahCloudProfile, noahCloudResult, noahCloudUsageOf, noahPersonalCloudProject, type NoahCloudJob, type NoahCloudProfile } from './noah-cloud-contract.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { createNoahRemoteWork, finishNoahRemoteWork, startNoahRemoteWork, noahCloudWorkView as view } from './noah-remote-work.ts';
import { noahSkillChecks } from './noah-skill-fit.ts';
import { legacyPersonalHermesPrompt, NOAH_STANDING_PROMPT_VERSION, personalAgents, personalWorkPrompt, personalWorks, type SavedPersonalPlan } from './noah-personal-agents.ts';
import { workStore } from './work-store.ts';
import type { WorkJob } from './workflow.ts';
import { judgeLearningWork, stampLearningModel, stampLearningStep } from './eve-learning-work.ts';
import { noahCloudReceipt, readNoahCloudReceipt } from './noah-cloud-receipt.ts';
import { eveAdviceProposal, eveProposalBrief, eveProposalTargets, eveReturnedProposal } from './eve-consultation-proposal.ts';
import { NOAH_LOCALES, type NoahLocale } from './noah-i18n.ts';
import { noahProjectSources } from './noah-provider-resolve.ts';
import { noahFirstEarningStore } from './noah-first-earning.ts';
import { NOAH_THINKING_TOOL, noahThinkingSteps, runNoahThinking } from './noah-thinking-direct.ts';
import type { NoahAgentRange } from './noah-cabin.ts';
import { SKY300_FIND, SKY300_UNAVAILABLE, sky300FindFromPrompt, sky300FindInput, sky300PromptEvidence } from './sky300-find.ts';
import { NoahNeuronStop, type NoahNeuronFunding } from './noah-neuron-meter.ts';

/**
 * ニューロンの有料の仕組み（作業票 283。lib/noah-neuron-meter.ts）。設定 NOAH_NEURON_PAID が閉じている時は渡さない（今の動きのまま）。
 * 受け付ける時に払い方を決めて台帳で取り置き（admit）、終わった時に確定する（settle。何度呼んでも 1 回だけ効く）。
 */
export type NoahCloudNeurons = {
  admit: (input: { user: string; scope: string; jobId: string; now: number; freeDay: () => Promise<{ used: number; limit: number } | null> }) => Promise<NoahNeuronFunding | null>;
  settle: (input: { user: string; scope: string; jobId: string; funding: NoahNeuronFunding; used: number | null; now: number }) => Promise<unknown>;
};

type Dependencies = {
  authenticate: (request: Request) => Promise<string>;
  directory: () => Promise<DirectoryEntry[]>;
  db: Pick<D1Database, 'prepare'>;
  runtime: (body: Record<string, unknown>) => Promise<Response>;
  authorize: (owner: string, target: string, action: string, digest: string, confirmed: boolean) => Promise<void>;
  now?: () => number;
  receiptKey?: string;
  profiles?: readonly NoahCloudProfile[];
  freeRuntime?: boolean;
  firstEarning?: boolean;
  /**
   * 影の計算の記録（lib/eve-step-shadow.ts の eveStepShadowRecorder）。EVE_STEP_PRICE_SHADOW が閉なら undefined で、何も呼ばない。
   * 1 件の実行が終わった後に、仕事の記録とは別の表へ 1 行を足すだけ。請求と仕事の記録は変えない。
   */
  stepShadow?: (owner: string, work: WorkJob) => Promise<void>;
  neurons?: NoahCloudNeurons;
  /** 続けて任せた回だけが渡す（lib/noah-standing-server.ts）。自分用 Agent に渡す文を、この関数で作る。本人の要求の body からは渡せない。 */
  personalPrompt?: (plan: SavedPersonalPlan, input: string) => string;
  /** 仕事の記録の cloud に足す印（続けて任せた回だけ）。 */
  workMark?: { standing: true };
  /** 続けて任せた回の文の版（手を持つ回だけ noah-standing-v2。作業票 293）。省くと NOAH_STANDING_PROMPT_VERSION（v1）。 */
  promptVersion?: string;
  /**
   * Cabin の範囲の門（作業票 285。lib/noah-cabin-server.ts の noahCabinRangeReader）。NOAH_CABINS が閉じている時は undefined で、何も読まない。
   * Cabin を持つ人にだけ、作った人が決めた物差し（1 日の回数・先に通す）を、実行の受付に添える。今ある動きは、せまくしない。
   */
  cabinRange?: (owner: string, familyKeys: readonly string[]) => Promise<NoahAgentRange | null>;
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' } });
const active = (job: WorkJob) => ['queued', 'running'].includes(job.noahRemote?.state ?? '');
export function noahCloudEntry(entry: DirectoryEntry) {
  for (const url of noahProjectSources(entry)) {
    if (typeof url !== 'string') continue;
    const profile = noahCloudProfile(url); if (profile) return profile;
  }
  return null;
}
/** The only server-to-runtime path. Credentials never reach the browser or container. */
export function noahCloudRuntime(config: { url?: string; key?: string; timeoutMs?: number }, fetcher: typeof fetch = fetch) {
  return async (body: Record<string, unknown>) => {
    if (!config.url || !/^https:\/\/(?:noah-cloud-agents|noah-free-cloud-agents)\.[a-z0-9-]+\.workers\.dev$/.test(config.url) || !config.key || config.key.length < 32) throw new NoahAgentError('クラウド実行環境を準備しています。', 503);
    const response = await fetcher(`${config.url}/rpc`, { method: 'POST', headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), redirect: 'manual', signal: AbortSignal.timeout(config.timeoutMs ?? 20000) });
    if (response.status >= 300 && response.status < 400) { await response.body?.cancel(); throw new NoahAgentError('クラウド接続先の転送は許可されていません。', 502); }
    return response;
  };
}
/** 台帳で払った仕事の確定（作業票 283）。使った量が無い時は、返した仕事なら取り置いた分を使った事にし（少なく数えない）、ほかは全部戻す。 */
function neuronsUsed(funding: NoahNeuronFunding, remote: NoahCloudJob | null) {
  const usage = remote ? noahCloudUsageOf((remote as { usage?: unknown }).usage) : null;
  return usage ? usage.neurons : remote?.state === 'returned' ? funding.reserved : null;
}
async function settleNeurons(neurons: NoahCloudNeurons | undefined, owner: string, work: WorkJob, remote: NoahCloudJob | null, now: number) {
  const funding = work.noahRemote?.cloud?.neuron;
  if (!neurons || !funding) return;
  await neurons.settle({ user: owner, scope: await ownerScopeFor(owner), jobId: work.id, funding, used: neuronsUsed(funding, remote), now });
}
/** 全部戻す時の仕事の記録に、確定の印「全部戻した」を付ける（状態を書き換える同じ更新で書くので、先に決まった方が勝つ）。 */
function releasedWork(job: WorkJob): WorkJob {
  const cloud = job.noahRemote?.cloud;
  if (!cloud?.neuron) return job;
  return { ...job, noahRemote: { ...job.noahRemote!, cloud: { ...cloud, neuron: { ...cloud.neuron, settled: 'released' } } } };
}
/**
 * 確定の印を、仕事ごとに 1 回だけ決める。印が無いか、同じ決めの時だけ書け（知らせの送り直しで、同じ確定を続けられる）、版を 1 つ上げる
 * （古い版を読んだ「失敗」「不明」への書き換えは成り立たなくなる）。書けた時は、印の付いた仕事を返す。違う決めが先なら null。
 */
async function claimNeurons(db: Dependencies['db'], owner: string, work: WorkJob, decision: 'used' | 'released') {
  const result = await db.prepare(`UPDATE work_jobs SET payload=json_set(payload,'$.noahRemote.cloud.neuron.settled',?,'$.revision',revision+1),revision=revision+1
    WHERE user_id=? AND id=? AND json_type(payload,'$.noahRemote.cloud.neuron')='object'
    AND COALESCE(json_extract(payload,'$.noahRemote.cloud.neuron.settled'),?)=?`).bind(decision, owner, work.id, decision, decision).run();
  return result.meta.changes === 1 ? workStore(db).get(owner, work.id) : null;
}
async function receive(db: Dependencies['db'], owner: string, work: WorkJob, remote: NoahCloudJob, now: () => number, requireSettlement = false, stepShadow?: Dependencies['stepShadow'], neurons?: NoahCloudNeurons) {
    const jobs = workStore(db);
    if (remote.id !== work.id || remote.profile !== work.noahRemote?.cloud?.profile || remote.mode !== 'run' || remote.distribution !== work.noahRemote.digest || remote.version !== work.noahRemote.cloud.version) throw new NoahAgentError('実行結果の宛先または配布版が一致しません。', 502);
    let cloud = work.noahRemote.cloud;
    if (cloud.runtimePurpose === NOAH_THINKING_DIRECT_PURPOSE) throw new NoahAgentError('この依頼はNoah内で処理します。', 409);
    if (remote.purpose !== cloud.runtimePurpose) throw new NoahAgentError('依頼の実行方式が一致しません。', 502);
    if (cloud.runtimePurpose === NOAH_PERSONAL_TEXT_PURPOSE && (!cloud.personalAgentId || !isNoahPersonalModel(cloud.runtimeModel) || remote.model !== cloud.runtimeModel)) throw new NoahAgentError('依頼の実行モデルが一致しません。', 502);
  if (Number.isSafeInteger(remote.activeMs) && ['returned', 'failed', 'cancelled'].includes(remote.state)) {
    // Worker receipts are server-authenticated. Failure to settle must not
    // prevent a seller from reading their result; the callback retries.
    const settlement = noahFirstEarningStore(db).settle(await ownerScopeFor(owner), work.id, remote.activeMs);
    if (requireSettlement) await settlement;
    else await settlement.catch(() => {});
  }
  if (neurons && cloud.neuron && ['returned', 'failed', 'cancelled', 'unknown'].includes(remote.state)) {
    // 実行器の知らせは、何度でも届く。確定は 1 回だけ効くので、毎回呼ぶ（失敗した時は、知らせの送り直しで続ける）。
    // 先に確定の印を決める。「全部戻した」が先に決まった仕事（不明・時間切れ）には、遅れて届いた結果で、台帳にも後払いにも書かない（会社が持つ）。
    const warn = (error: unknown) => console.warn(JSON.stringify({ event: 'noah_neuron_settle_failure', workId: work.id, detail: error instanceof Error ? error.message.slice(0, 200) : 'unknown' }));
    let claimed: WorkJob | null = null;
    try { claimed = await claimNeurons(db, owner, work, neuronsUsed(cloud.neuron, remote) === null ? 'released' : 'used'); }
    catch (error) { if (requireSettlement) throw error; warn(error); }
    if (claimed?.noahRemote?.cloud) {
      work = claimed; cloud = claimed.noahRemote.cloud;
      const settlement = settleNeurons(neurons, owner, claimed, remote, now());
      if (requireSettlement) await settlement;
      else await settlement.catch(warn);
    }
  }
    // 影の計算（請求は変えない）。失敗しても仕事の結果は返す（口が警告に残す）。
    const finished = async (saved: WorkJob) => {
      await stepShadow?.(owner, saved).catch((error: unknown) => console.warn(JSON.stringify({ event: 'eve_step_shadow_failure', workId: work.id, detail: error instanceof Error ? error.message.slice(0, 200) : 'unknown' })));
    };
    if (!active(work)) {
      // 仕事を保存した直後に切れると、影の行だけが欠ける。実行の場が同じ結果を送り直した時に、欠けた行を足す（検収の結果まで入った行がもうあれば、口は何もしない）。
      if (requireSettlement) await finished(work);
      return work;
    }
    let next = work;
    if (remote.state === 'running') next = startNoahRemoteWork(work, now());
    if (remote.state === 'returned' && cloud.runtimePurpose === NOAH_EVE_ADVICE_PURPOSE) {
      const result = remote.result;
      const proposal = remote.calls === 1 && result?.calls === 1 && result.operationCount === 0 && result.exitCode === 0
        && Array.isArray(result.files) && result.files.length === 0 && typeof result.text === 'string'
        ? eveAdviceProposal(result.text, cloud.proposalTargets ?? {}) : null;
      if (result && proposal) {
        next = finishNoahRemoteWork(work, { state: 'returned', result: { text: result.text, truncated: false, attachments: 0 }, note: 'EveがNoahのクラウドモデルで作成した設計案です。', used: [] }, now());
        next.noahRemote = { ...next.noahRemote!, modelCalls: 1, cloud: { ...cloud, files: [], proposal } };
      } else {
        next = finishNoahRemoteWork(work, { state: 'failed', error: 'Eveのモデルから確認できる組み合わせ案を受け取れませんでした。' }, now());
      }
    } else if (remote.state === 'returned' && cloud.runtimePurpose === NOAH_PERSONAL_TEXT_PURPOSE) {
      const raw = remote.result;
      const result = raw?.operationCount === 0 && raw.calls === 1 && remote.calls === 1 && Array.isArray(raw.files) && !raw.files.length
        ? await noahCloudResult({ ...raw, type: 'result' }, remote.calls).catch(() => null) : null;
      if (result && result.text.trim()) {
        next = finishNoahRemoteWork(work, { state: 'returned', result: { text: result.text, truncated: false, attachments: 0 }, note: '自分のAgentの設計と今回の入力から、Noahのクラウドモデルが作成した文章です。', used: [] }, now());
        next.noahRemote = { ...next.noahRemote!, modelCalls: result.calls, cloud: { ...cloud, files: [] } };
        next = stampLearningModel(next, cloud.runtimeModel);
      } else {
        next = finishNoahRemoteWork(work, { state: 'failed', error: '今回の依頼で生成された文章を確認できませんでした。' }, now());
      }
    } else if (remote.state === 'returned') {
      const result = await noahCloudResult({ type: 'result', ...remote.result }, remote.calls);
      if (result.exitCode !== 0 || result.calls < 1 || result.operationCount !== undefined) throw new NoahAgentError('実行器が正常な結果を返しませんでした。', 502);
      const proposal = cloud.proposalBrief ? eveReturnedProposal(result.text, result.files, cloud.proposalTargets ?? {}) : null;
      const note = `${NOAH_CLOUD_PROFILES[remote.profile].name} ${remote.version} がNoahのクラウドで返した結果です。内容は未検証です。`;
      next = finishNoahRemoteWork(work, { state: 'returned', result: { text: result.text, truncated: false, attachments: result.files.length }, note, used: ['cloud-agent'] }, now());
      next.noahRemote = { ...next.noahRemote!, modelCalls: result.calls, cloud: { ...cloud, files: result.files, ...(proposal ? { proposal } : {}) } };
    } else if (['failed', 'cancelled', 'unknown'].includes(remote.state)) {
      next = finishNoahRemoteWork(work, { state: remote.state as 'failed' | 'cancelled' | 'unknown', error: remote.error || 'クラウド実行を完了できませんでした。' }, now());
    }
    // 使ったモデルの量（無料のクラウドが数えた物）。失敗した依頼でも、使った分は残す。おかしい値は捨てる（結果は捨てない）。
    const usage = next !== work ? noahCloudUsageOf((remote as { usage?: unknown }).usage) : null;
    if (next !== work && next.noahRemote?.cloud) {
      const reportedModelCalls = !active(next) && Number.isSafeInteger(remote.calls) && remote.calls >= 0 && remote.calls <= NOAH_CLOUD_LIMITS.modelCalls ? remote.calls : null;
      next.noahRemote = { ...next.noahRemote, cloud: { ...next.noahRemote.cloud,
        ...(usage ? { usage } : {}), ...(reportedModelCalls !== null ? { reportedModelCalls } : {}),
      } };
    }
    // 自分の Agent の仕事が終わった時に、Jev の検収の結果を 1 回だけ書く。学習の判定と影の計算が、同じ欄を読む（W-eve-own-llm-data-1）。
    if (next !== work && !active(next) && cloud.runtimePurpose === NOAH_PERSONAL_TEXT_PURPOSE) {
      next = judgeLearningWork(next, { state: next.noahRemote!.state, text: next.noahRemote!.result?.text });
    }
    if (next !== work) await jobs.update(owner, next, work.revision);
    const saved = (await jobs.get(owner, work.id))!;
    // この呼び出しで終わった時だけ呼ぶ。
    if (active(work) && !active(saved)) await finished(saved);
    return saved;
}
/** Server-only completion path persists results even with every customer browser closed. */
export function createNoahCloudResultApi(deps: Pick<Dependencies, 'db' | 'receiptKey' | 'now' | 'stepShadow' | 'neurons'>) {
  return async (request: Request) => {
    const secret = deps.receiptKey;
    if (request.method !== 'POST' || request.headers.has('origin') || !secret || secret.length < 32 || await noahCloudDigest(request.headers.get('authorization') ?? '') !== await noahCloudDigest(`Bearer ${secret}`)) return json({ error: 'unauthorized' }, 401);
    try {
      const body = JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, 262144)));
      const ticket = await readNoahCloudReceipt(secret, body.ticket);
      const work = await workStore(deps.db).get(ticket.owner, ticket.jobId);
      if (!work || work.noahRemote?.cloud?.projectId !== ticket.project || work.noahRemote.inputSha256 !== ticket.inputHash || !['returned', 'failed', 'cancelled', 'unknown'].includes(body.job?.state)) return json({ error: 'receipt_mismatch' }, 409);
      const saved = await receive(deps.db, ticket.owner, work, body.job, deps.now ?? Date.now, true, deps.stepShadow, deps.neurons);
      return json({ saved: !active(saved) }, active(saved) ? 409 : 200);
    } catch { return json({ error: 'receipt_not_saved' }, 503); }
  };
}
export function createNoahCloudApi(deps: Dependencies) {
  const jobs = workStore(deps.db), now = deps.now ?? Date.now;
  const pilot = deps.firstEarning ? noahFirstEarningStore(deps.db) : null;
  return async (request: Request) => {
    try {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: 'method_not_allowed' }, 405);
      const owner = await deps.authenticate(request), scope = await ownerScopeFor(owner), runtimeOwner = await noahCloudDigest(owner);
      const mutate = request.method === 'POST';
      if (mutate && (request.headers.get('origin') !== new URL(request.url).origin || request.headers.get('sec-fetch-site') === 'cross-site')) throw new NoahAgentError('同じNoahから操作してください。', 403);
      if (mutate && request.headers.get(OWNER_SCOPE_HEADER) !== scope) throw new NoahAgentError('利用者が変わりました。読み直してください。', 409);
      if (mutate && !request.headers.get('content-type')?.startsWith('application/json')) throw new NoahAgentError('JSONで操作してください。', 415);
      const input = mutate ? JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, 16000))) as Record<string, unknown> : Object.fromEntries(new URL(request.url).searchParams);
      if (!input || Array.isArray(input) || Object.keys(input).some(key => !['action', 'projectId', 'id', 'jobId', 'connectionId', 'prompt', 'confirm', 'purpose', 'proposalLanguage', 'personalAgentId', 'trialModel', 'trialPlan', 'sky300Find'].includes(key)) || typeof input.projectId !== 'string' || !/^project-[a-f0-9]{64}$/.test(input.projectId)) throw new NoahAgentError('Agentの指定を確認してください。');
      const project = input.projectId;
      const consultation = input.purpose === 'eve-engineering';
      if (input.purpose !== undefined && (!consultation || project !== NOAH_EVE_HERMES_PROJECT)) throw new NoahAgentError('相談の実行先を確認してください。');
      const action = mutate ? input.action : input.jobId ? 'job' : 'status';
      if (!['status', 'connect', 'disconnect', 'start', 'job', 'stop'].includes(String(action)) || !mutate && !['status', 'job'].includes(String(action))) throw new NoahAgentError('操作を確認してください。');
      // A trial has a separate text-only connection per owner and model, never a saved Agent.
      const model = input.trialModel;
      const preview = model !== undefined;
      if (preview && (!isNoahPersonalModel(model) || input.personalAgentId !== undefined || consultation ||
        project !== NOAH_EVE_HERMES_PROJECT || !deps.freeRuntime || deps.personalPrompt ||
        (mutate && ['connect', 'start'].includes(String(action)) && input.confirm !== true)))
        throw new NoahAgentError('試運転のモデルと送信先を確認してください。');
      if (input.trialPlan !== undefined && (!preview || action !== 'start')) throw new NoahAgentError('試運転の設計を確認してください。');
      const design = preview && action === 'start' ? evePersonalPlan(input.trialPlan) : null;
      if (preview && action === 'start' && !design) throw new NoahAgentError('試運転の設計を確認してください。');
      const personalId = isNoahPersonalModel(model) ? await evePersonalBuildId('eve-trial-v1:' + runtimeOwner, model) : input.personalAgentId;
      if (personalId !== undefined && (!noahCloudId(personalId) || consultation || project !== NOAH_EVE_HERMES_PROJECT)) throw new NoahAgentError('自分のAgentの指定を確認してください。');
      const saved = typeof personalId === 'string' ? await personalAgents(deps.db).get(owner, personalId) : null;
      if (preview && saved) throw new NoahAgentError('試運転の識別子が使用されています。', 409);
      const personal = isNoahPersonalModel(model) && typeof personalId === 'string'
        ? { id: personalId, title: 'Eve 試運転 · ' + (design?.name ?? ''), revision: 1,
            noahAutomation: { value: { ...design, model } as SavedPersonalPlan } }
        : saved;
      if (personalId !== undefined && !personal) throw new NoahAgentError('自分のAgentが見つかりません。', 404);
      const allowedSky300 = action === 'start' && !!saved && !preview && !deps.personalPrompt && !deps.workMark;
      const explicitSky300 = input.sky300Find === undefined ? null : sky300FindInput(input.sky300Find);
      if (input.sky300Find !== undefined && (!explicitSky300 || !allowedSky300 || input.confirm !== true))
        throw new NoahAgentError('本人が確かめた自分のAgentの依頼で、Sky300の検索語を指定してください。');
      const language = input.proposalLanguage;
      if (language !== undefined && (!consultation || action !== 'start' || !NOAH_LOCALES.includes(language as NoahLocale))) throw new NoahAgentError('相談の言語を確認してください。');
      // Existing owned work remains stoppable/readable after catalog removal or outage.
      const existing = ['job', 'stop'].includes(String(action)) && noahCloudId(input.jobId) ? await jobs.get(owner, input.jobId) : null;
      const existingCloud = existing?.noahRemote?.cloud;
      const existingAction = ['job', 'stop'].includes(String(action));
      if (existingAction && (!existingCloud || existingCloud.personalAgentId !== personalId || existingCloud.projectId !== project || !Object.hasOwn(NOAH_CLOUD_PROFILES, existingCloud.profile))) throw new NoahAgentError('依頼が見つかりません。', 404);
      if (consultation && existingAction && existingCloud?.purpose !== 'eve-engineering') throw new NoahAgentError('依頼が見つかりません。', 404);
      const directory = existingAction ? [] : await deps.directory();
      const entry = directory.find(row => row.card.feedbackId === project || row.card.id === project);
      const profile = existingAction ? existingCloud!.profile : entry && noahCloudEntry(entry);
      if (!profile) throw new NoahAgentError('このAgentのクラウド実行は現在利用できません。', 404);
      if ((consultation || personal) && !existingAction && (profile !== 'hermes' || !deps.freeRuntime)) throw new NoahAgentError('Eveの相談用の無料クラウドを現在利用できません。', 503);
      if (!existingAction && deps.profiles && !deps.profiles.includes(profile)) throw new NoahAgentError('このAgentは無料クラウドの対応準備中です。', 403);
      // Each saved Agent has its own connection; usage remains charged to the same owner.
      const runtimeProject = personal ? await noahPersonalCloudProject(personal.id) : project;
      const directThinking = profile === 'thinking';
      const call = async (extra: Record<string, unknown>, onNotStarted?: () => Promise<void>) => {
        const response = await deps.runtime({ owner: runtimeOwner, project: runtimeProject, profile, distribution: NOAH_CLOUD_PROFILES[profile].sha256, ...extra });
        const body = JSON.parse(new TextDecoder().decode(await boundedNoahBody(new Request('https://runtime.invalid', { method: 'POST', body: response.body, duplex: 'half' } as RequestInit), 262144))) as Record<string, unknown>;
        if (!response.ok) {
          if (body.trialNotStarted === true && onNotStarted) await onNotStarted();
          throw new NoahAgentError(typeof body.error === 'string' ? body.error : 'クラウドに接続できませんでした。', response.status >= 400 && response.status < 600 ? response.status : 502);
        }
        return body;
      };
      if (action === 'status') {
        const state = await call({ action });
        const history = preview ? [] : personal ? await personalWorks(deps.db, owner, personal.id) : (await jobs.list(owner)).filter(job => !job.noahRemote?.cloud?.personalAgentId && job.noahRemote?.cloud?.projectId === project && (consultation ? job.noahRemote.cloud.purpose === 'eve-engineering' : job.noahRemote.cloud.runtimePurpose !== NOAH_EVE_ADVICE_PURPOSE)).slice(0, 20).map(view);
        const trial = await pilot?.status(scope, now()).catch(() => null);
        return json({ ...state, ownerScope: scope, jobs: history, profile: { key: profile, ...NOAH_CLOUD_PROFILES[profile] }, ...(trial ? { firstEarning: { availableMs: trial.availableMs, usedMs: trial.usedMs, waits: !!deps.freeRuntime, ended: ['bank_confirmed', 'cancelled'].includes(trial.stage) } } : {}) });
      }
      if (['connect', 'start'].includes(String(action))) {
        try { await deps.authorize(owner, project, action === 'connect' ? 'connect' : 'run', await noahCloudDigest(JSON.stringify(NOAH_CLOUD_PROFILES[profile])), input.confirm === true); }
        catch (error) {
          if (error instanceof NoahAgentError && error.status === 409) return json({ error: error.message, confirmationRequired: true }, 409);
          throw error;
        }
      }
      if (action === 'connect') {
        if (!noahCloudId(input.id)) throw new NoahAgentError('操作IDを確認してください。');
        return json({ ...await call({ action, id: input.id }), ownerScope: scope }, 202);
      }
      if (action === 'disconnect') return json({ ...await call({ action }), ownerScope: scope });
      if (!noahCloudId(input.jobId)) throw new NoahAgentError('依頼IDを確認してください。');
      let work = await jobs.get(owner, input.jobId);
      if (action === 'start') {
        const savedPlan = personal?.noahAutomation.value;
        if (savedPlan?.typeExamplePassed && savedPlan.trial !== 'passed' && !eveOneTapTrialRun(savedPlan, input.prompt))
          throw new NoahAgentError('まだ使えません（試験に通っていません）', 409);
        if (typeof input.prompt !== 'string' || !input.prompt.trim() || new TextEncoder().encode(input.prompt).length > NOAH_CLOUD_LIMITS.promptBytes || !noahCloudId(input.connectionId)) throw new NoahAgentError('依頼と接続を確認してください。');
        const hashParts = [project, profile, NOAH_CLOUD_PROFILES[profile].sha256, input.connectionId, input.prompt];
        if (design) hashParts.push('eve-trial-v1', JSON.stringify(design));
        if (personal) hashParts.push('noah-personal-v1', personal.id, String(personal.revision));
        if (deps.personalPrompt) hashParts.push(deps.promptVersion ?? NOAH_STANDING_PROMPT_VERSION);
        if (language) hashParts.push('eve-combination', language as NoahLocale);
        // An admitted job with no evidence keeps the original request, even when its text matches the new form.
        const promptedSky300 = allowedSky300 && !explicitSky300 && (!work || work.noahRemote?.cloud?.sky300Evidence)
          ? sky300FindFromPrompt(input.prompt) : null;
        const sky300 = explicitSky300 ?? promptedSky300;
        if (sky300) hashParts.push(explicitSky300 ? SKY300_FIND : 'sky300-prompt-v1', JSON.stringify(sky300));
        const hash = await noahCloudDigest(JSON.stringify(hashParts));
        if (work && (work.noahRemote?.cloud?.projectId !== project || work.noahRemote?.inputSha256 !== hash || work.noahRemote.cloud.purpose !== input.purpose)) throw new NoahAgentError('同じ依頼IDの内容は変更できません。', 409);
        if (work && !active(work)) return json({ job: view(work), ownerScope: scope });
        if (directThinking) {
          if (work && work.noahRemote?.cloud?.runtimePurpose !== NOAH_THINKING_DIRECT_PURPOSE)
            throw new NoahAgentError('以前の方式で受け付けた依頼です。依頼履歴で状態を確認してください。', 409);
          const steps = noahThinkingSteps(input.prompt);
          if (!steps)
            throw new NoahAgentError('項目を1行ずつ、12行以内で入力してください。');
          if (!work || work.noahRemote?.state === 'queued') {
            const { connection } = await call({ action: 'status' }) as { connection?: { id: string; state: string } };
            if (connection?.id !== input.connectionId || connection.state !== 'connected')
              throw new NoahAgentError('接続を確認できません。接続し直してください。', 409);
          }
          if (!work) {
            const definition = NOAH_CLOUD_PROFILES.thinking;
            const created = createNoahRemoteWork(input.jobId, {
              connectionId: input.connectionId, familyKey: project, digest: definition.sha256, agentName: entry!.card.name,
              host: 'Noahクラウド', tool: NOAH_THINKING_TOOL, toolSha256: definition.sha256,
              toolsSha256: definition.sha256, args: { prompt: input.prompt }, inputSha256: hash,
            }, now());
            created.noahRemote = {
              ...created.noahRemote!, prompt: input.prompt,
              cloud: {
                projectId: project, profile: 'thinking', version: definition.version, runtimePurpose: NOAH_THINKING_DIRECT_PURPOSE,
                reportedModelCalls: 0, usage: { inputTokens: 0, outputTokens: 0, neurons: 0 },
              },
            };
            work = await jobs.create(owner, created);
            if (!work || work.noahRemote?.inputSha256 !== hash || work.noahRemote.cloud?.runtimePurpose !== NOAH_THINKING_DIRECT_PURPOSE)
              throw new NoahAgentError('依頼IDが使用されています。', 409);
          }
          const running = startNoahRemoteWork(work, now());
          if (running === work || !await jobs.update(owner, running, work.revision))
            return json({ job: view((await jobs.get(owner, work.id))!), ownerScope: scope }, 202);
          let finished;
          try {
            const result = await runNoahThinking(steps);
            finished = finishNoahRemoteWork(running, {
              state: 'returned', result: { text: result.text, truncated: false, attachments: 1 },
              note: '公式Sequential Thinkingで入力した項目を順に記録しました。',
              used: steps.map(() => NOAH_THINKING_TOOL),
            }, now());
            finished.noahRemote!.cloud = { ...running.noahRemote!.cloud!, files: [result.file] };
          } catch {
            finished = finishNoahRemoteWork(running, { state: 'failed', error: '公式Sequential Thinkingで項目を記録できませんでした。' }, now());
          }
          await jobs.update(owner, finished, running.revision);
          return json({ job: view((await jobs.get(owner, work.id))!), ownerScope: scope }, 202);
        }
        const targets = language ? work?.noahRemote?.cloud?.proposalTargets ?? eveProposalTargets(directory) : undefined;
        const brief = work?.noahRemote?.cloud?.proposalBrief ?? (targets ? eveProposalBrief(input.prompt, language as NoahLocale, targets) : '');
        // Preserve both pre-catalog requests and their exact procedure on retry.
        // Scheduled work owns its own versioned procedure.
        const skillChecks = work ? work.noahRemote?.cloud?.skillChecks
          : savedPlan && !deps.personalPrompt ? noahSkillChecks(savedPlan) : undefined;
        const prompt = input.prompt;
        const sky300Evidence = sky300
          ? (work ? work.noahRemote?.cloud?.sky300Evidence : sky300PromptEvidence(sky300, now()))
          : undefined;
        if (sky300 && !sky300Evidence) throw new NoahAgentError(SKY300_UNAVAILABLE, 503);
        const promptFor = (evidence: string | undefined, checks: string | undefined) => {
          if (!personal) return brief + prompt;
          const material = evidence ? prompt + '\n\n' + evidence : prompt;
          const plan = personal.noahAutomation.value;
          if (deps.personalPrompt) return deps.personalPrompt(plan, material);
          if (work && !work.noahRemote?.cloud?.runtimePurpose) return legacyPersonalHermesPrompt(plan, material);
          return personalWorkPrompt(plan, material, checks ?? '');
        };
        const runtimePrompt = promptFor(sky300Evidence, skillChecks);
        if (new TextEncoder().encode(runtimePrompt).length > NOAH_CLOUD_LIMITS.promptBytes) throw new NoahAgentError(personal ? '設計と入力を合わせると長すぎます。今回渡す入力を短くしてください。' : '組み合わせの相談文が長すぎます。目的と渡したい素材に絞ってください。');
        if (!work && (personal || language) && (!deps.receiptKey || deps.receiptKey.length < 32)) throw new NoahAgentError('Noahの無料クラウドを現在利用できません。', 503);
        let trial;
        if ((!work || now() - Date.parse(work.createdAt) <= NOAH_CLOUD_LIMITS.seconds * 1000) && pilot && await pilot.enrolled(scope)) {
          if (!deps.receiptKey || (await call({ action: 'status', checkTrial: true })).trialProtocol !== 1) {
            throw new NoahAgentError('試行用のクラウド計測を準備しています。', 503);
          }
          try {
            // 取り置き無しで受け付けた依頼の送り直しには、後から枠を付けない（同じ依頼の中身が変わらないようにする）。
            if (!work || await pilot.reserved(scope, input.jobId)) trial = await pilot.reserve(scope, input.jobId, deps.freeRuntime ? 'free' : 'managed', now());
          } catch (error) {
            // 速い計算を使い切っても、最初の入金の前なら、試しは終わらない。順番を待つ無料の計算（services/noah-cloud-agents/worker.mjs の
            // ニューロンの確かめ）で続ける（W-noah-free-paid-2）。最初の入金の後も、日常の利用はこの無料の分で続く。無料でないクラウドは、今までどおり断る。
            if (!(deps.freeRuntime && error instanceof NoahAgentError && error.status === 429)) throw error;
          }
        }
        // ニューロンの払い方（作業票 283）。設定が閉じている時・試行の計測の時は、今のまま。決めた払い方は仕事に覚え、送り直しでも同じにする。
        let funding = work?.noahRemote?.cloud?.neuron ?? null;
        if (!work && deps.neurons && !trial && deps.freeRuntime) {
          funding = await deps.neurons.admit({
            user: owner, scope, jobId: input.jobId, now: now(),
            freeDay: async () => {
              const response = await deps.runtime({ action: 'owner-usage', owner: runtimeOwner });
              if (!response.ok) { await response.body?.cancel(); return null; }
              const body = await response.json() as { used?: unknown; limit?: unknown };
              return typeof body.used === 'number' && typeof body.limit === 'number' ? { used: body.used, limit: body.limit } : null;
            },
          });
        }
        if (!work) {
          const created = createNoahRemoteWork(input.jobId, { connectionId: input.connectionId, familyKey: project, digest: NOAH_CLOUD_PROFILES[profile].sha256, agentName: language ? 'Eve' : entry!.card.name, host: 'Noahクラウド', tool: 'cloud-agent', toolSha256: NOAH_CLOUD_PROFILES[profile].sha256, toolsSha256: NOAH_CLOUD_PROFILES[profile].sha256, args: { prompt: input.prompt }, inputSha256: hash }, now());
          if (personal) created.title = personal.title;
          if (language) created.title = 'Eveの組み合わせ相談';
          created.noahRemote = { ...created.noahRemote!, prompt: input.prompt, cloud: { ...(personal ? { personalAgentId: personal.id, runtimePurpose: NOAH_PERSONAL_TEXT_PURPOSE, runtimeModel: personal.noahAutomation.value.model ?? NOAH_CLOUD_MODEL } : {}), projectId: project, profile, version: NOAH_CLOUD_PROFILES[profile].version, ...(consultation ? { purpose: 'eve-engineering' } : {}), ...(targets ? { runtimePurpose: NOAH_EVE_ADVICE_PURPOSE, runtimeModel: NOAH_CLOUD_MODEL, proposalBrief: brief, proposalTargets: targets } : {}), ...(sky300Evidence ? { sky300Evidence } : {}), ...(skillChecks ? { skillChecks } : {}), ...(deps.freeRuntime ? { freeTier: true } : {}), ...(personal && deps.workMark ? { standing: true as const } : {}), ...(funding ? { neuron: funding } : {}) } };
          // create は、同じ依頼 ID の仕事が先に在れば、それを読んで返す（同時に送った 2 つ目は、1 つ目の仕事を受け取る）。
          // 学習の入口の印: 工程の種類と合格条件は、Eve の設計が持つ物をそのまま写す（文から推し量らない）。
          work = await jobs.create(owner, personal ? stampLearningStep(created, { stepRef: personal.noahAutomation.value.workload, acceptance: personal.noahAutomation.value.acceptance }) : created);
          // 取り置き（預かり口と参照は依頼 ID ごとに 1 つ）は、保存された仕事に払い方が書いてある時は、その仕事の物。戻さない。
          // 書いていない（勝った仕事が無料の 1 日の分で動いている）か、仕事が無い時だけ、持ち主がいないので全部戻す。
          const owned = work?.noahRemote?.cloud?.neuron ?? null;
          if (funding && deps.neurons && !owned) await deps.neurons.settle({ user: owner, scope, jobId: input.jobId, funding, used: null, now: now() });
          if (!work || work.noahRemote?.inputSha256 !== hash || work.noahRemote.cloud?.personalAgentId !== personalId) throw new NoahAgentError('依頼IDが使用されています。', 409);
          // 実行器へは、保存された仕事の払い方で送る（同じ依頼の 2 つ目が、違う払い方で送って断られないように）。
          funding = owned;
        }
        if (now() - Date.parse(work.createdAt) > NOAH_CLOUD_LIMITS.seconds * 1000) {
          // Read an already-admitted result before classifying an old lost response.
          // This path must never send another start, even if the runtime lost its record.
          try {
            const remote = await call({ action: 'job', jobId: work.id });
            return json({ job: view(await receive(deps.db, owner, work, remote as unknown as NoahCloudJob, now, false, deps.stepShadow, deps.neurons)), ownerScope: scope });
          } catch (error) { if (!(error instanceof NoahAgentError) || error.status !== 404) throw error; }
          const unknown = releasedWork(finishNoahRemoteWork(work, { state: 'unknown', error: '受付の期限を過ぎました。二重実行を避けるため自動再送していません。' }, now()));
          // 書き換えられなかった時は、ほかの呼び出し（実行器の知らせなど）が先に状態を変えて確定した。全部戻さない。
          if (await jobs.update(owner, unknown, work.revision)) await settleNeurons(deps.neurons, owner, work, null, now());
          return json({ job: view(unknown), ownerScope: scope });
        }
        const receipt = deps.receiptKey ? await noahCloudReceipt(deps.receiptKey, { owner, project, jobId: work.id, inputHash: hash }) : undefined;
        let remote;
        const jobId = work.id;
        const runtimePurpose = work.noahRemote?.cloud?.runtimePurpose;
        const personalRun = runtimePurpose === NOAH_PERSONAL_TEXT_PURPOSE ? { model: work.noahRemote?.cloud?.runtimeModel, personalAgentId: personalId } : {};
        // Cabin の範囲（作業票 285）。読めない・持っていない時は、何も添えない（今の動きのまま）。
        const range = !personal && !consultation && entry && deps.cabinRange ? await deps.cabinRange(owner, entry.families).catch(() => null) : null;
        const cabinRun = range && (range.dailyRuns !== null || range.priority) ? { range: { dailyRuns: range.dailyRuns, priority: range.priority } } : {};
        const recordedEvidence = work.noahRemote?.cloud?.sky300Evidence;
        if (sky300 && !recordedEvidence) throw new NoahAgentError(SKY300_UNAVAILABLE, 503);
        const recordedChecks = work.noahRemote?.cloud?.skillChecks;
        const dispatchPrompt = recordedEvidence !== sky300Evidence || recordedChecks !== skillChecks
          ? promptFor(recordedEvidence, recordedChecks) : runtimePrompt;
        if (new TextEncoder().encode(dispatchPrompt).length > NOAH_CLOUD_LIMITS.promptBytes)
          throw new NoahAgentError('設計と入力を合わせると長すぎます。今回渡す入力を短くしてください。');
        try { remote = await call({ action, jobId, connectionId: input.connectionId, prompt: dispatchPrompt, receipt, ...(personal && deps.workMark ? { standing: true } : {}), ...(trial ? { trial } : {}), ...(funding ? { funding: 'ledger' } : {}), ...(runtimePurpose ? { purpose: runtimePurpose } : {}), ...personalRun, ...cabinRun }, trial && pilot ? () => pilot.settle(scope, jobId, 0) : undefined); }
        catch (error) {
          // A definitive admission rejection did not start a guest. Transport failures remain uncertain.
          if (error instanceof NoahAgentError && [400, 403, 409, 429].includes(error.status)) {
            const failed = releasedWork(finishNoahRemoteWork(work, { state: 'failed', error: error.message }, now()));
            // 同じ依頼の別の送り直しが、もう動かした仕事（状態が変わった）は、全部戻さない。
            if (await jobs.update(owner, failed, work.revision)) await settleNeurons(deps.neurons, owner, work, null, now());
          }
          throw error;
        }
        return json({ job: view(await receive(deps.db, owner, work, remote as unknown as NoahCloudJob, now, false, deps.stepShadow, deps.neurons)), ownerScope: scope }, 202);
      }
      if (!work || work.noahRemote?.cloud?.projectId !== project) throw new NoahAgentError('依頼が見つかりません。', 404);
      if (!active(work)) return json({ job: view(work), ownerScope: scope });
      if (work.noahRemote.cloud.runtimePurpose === NOAH_THINKING_DIRECT_PURPOSE) {
        if (action === 'stop' || now() - Date.parse(work.createdAt) > NOAH_CLOUD_LIMITS.seconds * 1000) {
          const next = finishNoahRemoteWork(work, action === 'stop'
            ? { state: 'cancelled', error: '停止しました。' }
            : { state: 'unknown', error: '実行結果を確認できません。' }, now());
          await jobs.update(owner, next, work.revision);
          work = (await jobs.get(owner, work.id))!;
        }
        return json({ job: view(work), ownerScope: scope });
      }
      let remote;
      try { remote = await call({ action, jobId: work.id }); }
      catch (error) {
        if (error instanceof NoahAgentError && error.status === 404 && now() - Date.parse(work.createdAt) > NOAH_CLOUD_LIMITS.seconds * 1000) {
          const unknown = releasedWork(finishNoahRemoteWork(work, { state: 'unknown', error: '実行結果を確認できません。自動で再実行していません。' }, now()));
          // 書き換えられなかった時は、ほかの呼び出し（実行器の知らせなど）が先に状態を変えて確定した。全部戻さない。
          if (await jobs.update(owner, unknown, work.revision)) await settleNeurons(deps.neurons, owner, work, null, now());
          return json({ job: view(unknown), ownerScope: scope });
        }
        throw error;
      }
      return json({ job: view(await receive(deps.db, owner, work, remote as unknown as NoahCloudJob, now, false, deps.stepShadow, deps.neurons)), ownerScope: scope });
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message, ...(error instanceof NoahNeuronStop && error.href ? { href: error.href } : {}) }, error.status);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'Noahを読み直して利用を開始してください。' }, 401);
      if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
      return json({ error: 'クラウドに接続できません。時間をおいて再試行してください。' }, 503);
    }
  };
}
