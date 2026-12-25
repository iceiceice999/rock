/**
 * 続けて任せる Agent の組み立て（作業票 290・仕様書 3 章・6.4）。環境変数・D1・クラウド・通知をつなぐ。
 * 開いているのは、NOAH_STANDING === 'on' で、NOAH_STANDING_KEY（16 進 64 文字）が正しく、無料クラウドが使える時だけ。
 * どれかが欠けたら、GET は { open: false }、POST は 404、合図は何もしないで { disabled: true }（D1 に触らない）。例外を外に出さない。
 * クラウドへは、lib/noah-cloud-server.ts の noahScheduleService の call と同じやり方で、createNoahCloudApi をサーバーの中から呼ぶ。
 * クラウドの入口の body の prompt は、決まった文（「続けて任せた回」）だけ。記憶や出来事の中身は、仕事の記録に残さない。
 */
import { env } from 'cloudflare:workers';
import { requestUser } from './fund-store';
import { NoahAgentError } from './noah-agent-upload';
import { createNoahCloudApi } from './noah-cloud-api';
import { NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT, noahCloudDigest } from './noah-cloud-contract';
import { noahCloudDependencies } from './noah-cloud-server';
import { personalAgents } from './noah-personal-agents';
import { noahFirstEarningStore } from './noah-first-earning';
import { noahPlanSource } from './noah-plan-server';
import { noahPushService } from './noah-push-server';
import { noahHandsRunner, noahRegistrationAfterParts } from './noah-hands-server';
import { createRegistrationAfter } from './noah-registration-after';
import { noahDigestedSince } from './noah-daily-digest-server';
import { noahReviewerAccess } from './noah-reviewer';
import { noahSnsCipher } from './noah-sns-accounts';
import { createNoahStandingApi } from './noah-standing-api';
import { NOAH_STANDING_CIPHER_INFO, NOAH_STANDING_LABEL } from './noah-standing-contract';
import { createNoahStandingEngine, type StandingRuntime, type StandingStartOutcome } from './noah-standing-engine';
import { createNoahStandingStore } from './noah-standing-store';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent';

type CloudBase = Omit<Parameters<typeof createNoahCloudApi>[0], 'authenticate'> & { authenticate?: unknown };
const CLOUD_URL = 'https://avoado.si/api/noah/cloud-agents';
const ORIGIN = 'https://avoado.si';

/** 初回の仕事の実行枠（lib/noah-first-earning.ts の reserve と、実行器の trialNotStarted）が断った時の文。 */
const TRIAL_TEXTS = ['初回利用を完了しました', 'この案件は停止中です', '無料AI枠の上限です', 'この実行枠は再利用できません', 'この実行枠の受付期限を過ぎました'];
/**
 * クラウドの入口の start の返事を読む（仕様書 6.4 の表）。文は lib/noah-cloud-api.ts と services/noah-cloud-agents/worker.mjs が今返している物。
 * 確かに始めていないと分かる物だけを not-started・attention にし、そのほかは uncertain（送り直さない）。
 */
export function standingStartOutcome(status: number, body: unknown): StandingStartOutcome {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const error = typeof b.error === 'string' ? b.error : '';
  if (status >= 200 && status < 300) {
    const job = b.job as { state?: unknown; result?: { text?: unknown }; error?: unknown } | undefined;
    if (!job || typeof job.state !== 'string') return { kind: 'uncertain' };
    return { kind: 'admitted', state: job.state, ...(typeof job.result?.text === 'string' ? { text: job.result.text } : {}), ...(typeof job.error === 'string' ? { error: job.error } : {}) };
  }
  if ([409, 429].includes(status) && (b.trialNotStarted === true || TRIAL_TEXTS.some((text) => error.includes(text)))) return { kind: 'attention', why: 'trial' };
  // 続けて任せた回では、1 日の枠は先に別の文で断られる。「利用枠が埋まっています」は、同時に動かせる数がいっぱいの時だけ。
  if (status === 429) return { kind: 'not-started', why: /今日の無料のクラウドの枠を使い切りました/u.test(error) ? 'quota-all' : /無料のクラウドの枠を使い切りました/u.test(error) ? 'quota' : /クラウドの利用枠が埋まっています/u.test(error) ? 'full' : 'busy' };
  if (status === 403 || (status === 409 && b.confirmationRequired === true)) return { kind: 'attention', why: 'authorize' };
  if (status === 409 && /もう一度接続してください|接続し直してください/u.test(error)) return { kind: 'attention', why: 'connection' };
  if (status === 409 && /配布版が更新されました/u.test(error)) return { kind: 'attention', why: 'version' };
  if (status === 409 && /前の依頼が終わるか、停止するまで待ってください/u.test(error)) return { kind: 'not-started', why: 'busy' };
  if (status === 404 && /自分のAgentが見つかりません/u.test(error)) return { kind: 'attention', why: 'agent-missing' };
  if (status === 400) return { kind: 'not-started', why: 'other' };
  return { kind: 'uncertain' };
}

/** クラウドの入口を、サーバーの中から呼ぶ（本人は保存した行から。要求の値からは取らない）。 */
export function standingCloudRuntime(base: CloudBase): StandingRuntime {
  const api = (owner: string, extra: Partial<Parameters<typeof createNoahCloudApi>[0]> = {}) =>
    createNoahCloudApi({ ...(base as Parameters<typeof createNoahCloudApi>[0]), authenticate: async () => owner, ...extra });
  const get = async (owner: string, params: Record<string, string>) => {
    const url = new URL(CLOUD_URL);
    for (const [key, value] of Object.entries({ projectId: NOAH_EVE_HERMES_PROJECT, ...params })) url.searchParams.set(key, value);
    const response = await api(owner)(new Request(url));
    return { status: response.status, body: await response.json().catch(() => ({})) as Record<string, unknown> };
  };
  return {
    async inspect(owner, agentId) {
      const { status, body } = await get(owner, { personalAgentId: agentId });
      if (status !== 200) throw new NoahAgentError(typeof body.error === 'string' ? body.error : 'クラウドを確認できません。', status);
      const connection = body.connection as { id?: unknown; state?: unknown } | null | undefined;
      const profile = (body.profile as { key?: unknown } | undefined)?.key;
      const digest = typeof profile === 'string' && Object.hasOwn(NOAH_CLOUD_PROFILES, profile)
        ? await noahCloudDigest(JSON.stringify(NOAH_CLOUD_PROFILES[profile as keyof typeof NOAH_CLOUD_PROFILES])) : '';
      return { connectionId: typeof connection?.id === 'string' ? connection.id : null, connected: connection?.state === 'connected', digest };
    },
    async start(owner, input) {
      try {
        const call = api(owner, { personalPrompt: (plan) => input.prompt(plan), workMark: { standing: true }, ...(input.promptVersion ? { promptVersion: input.promptVersion } : {}) });
        const response = await call(new Request(CLOUD_URL, {
          method: 'POST',
          headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) },
          // body の prompt は決まった文だけ（仕事の記録に、暗号でない形で残るため）。
          body: JSON.stringify({ projectId: NOAH_EVE_HERMES_PROJECT, action: 'start', jobId: input.runId, connectionId: input.connectionId, personalAgentId: input.agentId, prompt: NOAH_STANDING_LABEL, confirm: false }),
        }));
        return standingStartOutcome(response.status, await response.json().catch(() => null));
      } catch { return { kind: 'uncertain' }; }
    },
    async poll(owner, input) {
      const { status, body } = await get(owner, { personalAgentId: input.agentId, jobId: input.runId });
      if (status === 404) return null;
      const job = body.job as { state?: unknown; result?: { text?: unknown }; error?: unknown } | undefined;
      if (status !== 200 || !job || typeof job.state !== 'string') throw new Error('poll-unavailable');
      return { state: job.state, ...(typeof job.result?.text === 'string' ? { text: job.result.text } : {}), ...(typeof job.error === 'string' ? { error: job.error } : {}) };
    },
  };
}

/** 運営の人か。読めない時は偽。 */
export function standingStaff(config: Record<string, string | undefined>) {
  return async (owner: string): Promise<boolean> => {
    try {
      const access = noahReviewerAccess(async () => owner, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES);
      await access.authenticate(new Request(`${ORIGIN}/`));
      return access.reviewers.includes(owner);
    } catch { return false; }
  };
}
/** 最初の入金の前の試しの様子を読む。初回の売上の受付（NOAH_FIRST_EARNING）が閉じている時は渡さない（undefined。D1 も読まない）。 */
export function standingTrial(base: { db: Pick<D1Database, 'prepare'>; firstEarning?: boolean }) {
  if (!base.firstEarning) return undefined;
  const store = noahFirstEarningStore(base.db);
  return async (owner: string) => store.trial(await ownerScopeFor(owner));
}
/**
 * 閉じても続く人か（仕様書 3 章・W-noah-standing-1）: 有料の人か、運営の人か、最初の入金の前の試しの人（trial が open）。
 * 入金が確かめられた後は、有料でなければ偽。契約か試しの様子を読めない時は、例外をそのまま通す（「違う」と「分からない」を分ける。
 * エンジンの checkClosed が受けて、closed_ok は変えず、その回は始めない。画面の入口は偽として見せる）。
 * 有料かどうかは、本番の正式な読み方 noahPlanSource（lib/noah-plan-server.ts）で読む。eSIM の利用権か定期便の台帳の、どちらかが真なら真。
 */
export function standingClosedRuns(config: Record<string, string | undefined>, trial?: ReturnType<typeof standingTrial>) {
  const staff = standingStaff(config);
  return async (owner: string): Promise<boolean> => {
    if (await staff(owner)) return true;
    if ((await noahPlanSource(config)(owner)) === true) return true;
    return !!trial && (await trial(owner)).state === 'open';
  };
}

const closed = () => ({
  open: false as const,
  handle: async (request: Request) => (request.method === 'GET'
    ? Response.json({ open: false }, { headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization' } })
    : Response.json({ error: 'not_found' }, { status: 404, headers: { 'Cache-Control': 'private, no-store' } })),
  tick: async () => ({ disabled: true as const }),
  enqueue: async (_input: unknown) => ({ accepted: false }),
  handNotice: async (_owner: string, _agent: string, _code: string, _key: string, _immediate?: boolean) => undefined,
  gatherNotice: async (_owner: string, _agent: string, _code: string) => undefined,
});

export function noahStandingService() {
  const config = env as unknown as Record<string, string | undefined>;
  try {
    const cipher = config.NOAH_STANDING === 'on' ? noahSnsCipher(config.NOAH_STANDING_KEY, NOAH_STANDING_CIPHER_INFO) : null;
    if (!cipher) return closed();
    const base = noahCloudDependencies();
    if (!base.freeRuntime || !base.db) return closed();
    const db = base.db;
    const store = createNoahStandingStore({ db });
    const runtime = standingCloudRuntime(base);
    const trial = standingTrial(base), closedRuns = standingClosedRuns(config, trial);
    const agents = {
      async get(owner: string, id: string) {
        const record = await personalAgents(db).get(owner, id);
        return record ? { name: record.title, revision: record.revision, plan: record.noahAutomation.value } : null;
      },
    };
    // 手（作業票 293）: NOAH_HANDS が閉じている時は undefined（本体の動きは今のまま）。
    const hands = noahHandsRunner(db);
    const engine = createNoahStandingEngine({
      store, cipher, now: Date.now, agents, runtime, closedRuns, ...(hands ? { hands } : {}), digested: noahDigestedSince(db),
      ...(trial ? { trialEndedAt: async (owner: string) => { const now = await trial(owner); return now.state === 'ended' ? now.at : null; } } : {}),
      notify: async (owner, source) => { if (!await noahPushService().notifyOwner(owner, source)) throw new Error('push-closed'); },
    });
    // 登録の後（W-noah-registration-agent-8）: 手が開いている時だけ。済んだ売り場の出来事と、結果不明の知らせ。
    const after = hands ? createRegistrationAfter({ db, now: Date.now, agents, engine, parts: noahRegistrationAfterParts(db) }) : null;
    const digestTarget = NOAH_EVE_HERMES_PROJECT;
    const handle = createNoahStandingApi({
      open: true, authenticate: requestUser, store, engine, cipher, agents, inspect: (owner, agentId) => runtime.inspect(owner, agentId), closedRuns, staff: standingStaff(config),
      authorize: (owner, digest) => base.authorize(owner, digestTarget, 'run', digest, false),
    });
    return { open: true as const, handle, tick: async () => { await after?.sweep().catch(() => 0); return engine.tick(); }, enqueue: engine.enqueue, handNotice: engine.handNotice, gatherNotice: engine.gatherNotice };
  } catch {
    return closed();
  }
}
