/**
 * 続けて任せる Agent の組み立て（作業票 290・仕様書 3 章・6.4）。環境変数・D1・クラウド・通知をつなぐ。
 * 開いているのは、NOAH_STANDING が閉じておらず（値の読み方は lib/noah-setting-scope.ts）、NOAH_STANDING_KEY（16 進 64 文字）が正しく、無料クラウドが使える時だけ。
 * NOAH_STANDING が人を限っている時（operator・owner-v1:…）は、開いていない人への入口の返事は閉じている時と同じで、その人の Agent は始まらず、手も動かない。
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
import { noahReviewerAccess, noahScopedEntry, noahSettingAllows, readNoahSetting } from './noah-reviewer';
import { noahSnsCipher } from './noah-sns-accounts';
import { createNoahStandingApi } from './noah-standing-api';
import { NOAH_STANDING_CIPHER_INFO, NOAH_STANDING_LABEL } from './noah-standing-contract';
import { createNoahStandingEngine, type NoahStandingEngine, type StandingRuntime, type StandingStartOutcome } from './noah-standing-engine';
import { createNoahStandingStore, type NoahStandingStore, type StandingAgentRow } from './noah-standing-store';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent';
import type { StandingHands } from './noah-hands-runner';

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

/** つなぐ操作の返事（W-eve-earn-phrase-3）。confirmationRequired は、本人の任せ方が「毎回の確認」の時。 */
export type StandingConnectOutcome = { status: number; confirmationRequired: boolean };
/** クラウドの入口を、サーバーの中から呼ぶ（本人は保存した行から。要求の値からは取らない）。 */
export function standingCloudRuntime(base: CloudBase): StandingRuntime & { connect(owner: string, agentId: string, id: string): Promise<StandingConnectOutcome> } {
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
    /**
     * 自分用 Agent のクラウドへつなぐ（W-eve-earn-phrase-3。「稼ぎたい」の口だけが呼ぶ）。本人の任せ方（connect）は、入口が確かめる。確認は付けない（confirm: false）。
     * もう用意中・接続済みの時は、クラウドの側が何も変えない。
     */
    async connect(owner, agentId, id) {
      const response = await api(owner)(new Request(CLOUD_URL, {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) },
        body: JSON.stringify({ projectId: NOAH_EVE_HERMES_PROJECT, action: 'connect', id, personalAgentId: agentId, confirm: false }),
      }));
      const body = await response.json().catch(() => null) as { confirmationRequired?: unknown } | null;
      return { status: response.status, confirmationRequired: body?.confirmationRequired === true };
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

/** 「稼ぎたい」の口（lib/eve-earn-server.ts。W-eve-earn-phrase-3）が使う部品。同じ本体・同じ置き場を使い、利用者の運転を 2 つ作らない。 */
export type NoahStandingParts = {
  db: D1Database; store: NoahStandingStore; engine: NoahStandingEngine; cipher: NonNullable<ReturnType<typeof noahSnsCipher>>;
  runtime: ReturnType<typeof standingCloudRuntime>; authorize(owner: string, digest: string): Promise<void>;
  /** 運営の人か（人数の上限に数えられても、いつも始められる）。 */
  staff(owner: string): Promise<boolean>;
  /** 端末を閉じていても続く人か。 */
  closedRuns(owner: string): Promise<boolean>;
  /** 続けて任せるが、その人に開いているか。全員に開いている時は、無い。 */
  allows?: (owner: string) => Promise<boolean>;
};

/** 人を限っている時: 開いていない人の手は動かさない（実行中に閉じた時も、返ってきた頼みを通さない）。 */
export const standingHandsFor = (hands: StandingHands, allows: (owner: string) => Promise<boolean>): StandingHands => ({
  prepare: async (input) => (await allows(input.ownerId) ? hands.prepare(input) : null),
  ...(hands.stopped ? { stopped: async (input: Parameters<NonNullable<StandingHands['stopped']>>[0]) => (await allows(input.ownerId) ? hands.stopped!(input) : null) } : {}),
  isV2: (ownerId, agentId, runId) => hands.isV2(ownerId, agentId, runId),
  act: async (input) => (await allows(input.ownerId) ? hands.act(input) : { events: [], notices: [] }),
});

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

/** 登録の後の部品。人を限っている時、開いていない人の登録は、結果を尋ねず、頼み直さない（登録エージェントが付いていない人と同じに、門で止まる）。 */
function afterParts(db: D1Database, allows?: (owner: string) => Promise<boolean>) {
  const parts = noahRegistrationAfterParts(db);
  if (!parts || !allows) return parts;
  const { runner, check } = parts;
  return { check: async (owner: string, jobId: string) => { if (await allows(owner)) await check(owner, jobId); }, runner: { ...runner, registration: async (...input: Parameters<typeof runner.registration>) => (await allows(input[0]) ? runner.registration(...input) : { attached: false, missing: [] }) } };
}

export function noahStandingService() {
  const config = env as unknown as Record<string, string | undefined>;
  try {
    const setting = readNoahSetting(config.NOAH_STANDING);
    const cipher = setting ? noahSnsCipher(config.NOAH_STANDING_KEY, NOAH_STANDING_CIPHER_INFO) : null;
    if (!setting || !cipher) return closed();
    // 人を限っている時だけある。全員に開いている時（on）は、確かめを 1 つも足さない。
    const allows = setting.everyone ? undefined
      : (owner: string) => noahSettingAllows(setting, owner, async (who) => (await import('./noah-operator')).noahIsOperator(who, config));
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
    const runner = noahHandsRunner(db), hands = runner && allows ? standingHandsFor(runner, allows) : runner;
    // 「稼ぐ」の印の Agent は、設定が閉じた人・登録情報の利用を止めた人の分を始めない。確かめが読めない時も、今回は始めない（W-eve-earn-phrase-3）。
    // ほかの Agent では、印を 1 回読むだけで、何もしない。「稼ぎたい」の口の部品（lib/eve-earn-server.ts）は、要る時にだけ読み込む。
    const preflight = async (agent: StandingAgentRow) => {
      if (allows && !await allows(agent.ownerId)) return 'closed' as const;
      const marked = await store.earnAgent(agent.ownerId).catch(() => undefined);
      if (marked !== undefined && marked?.agentId !== agent.agentId) return null;
      try { return await (await import('./eve-earn-server')).eveEarnPreflightFor(marked ?? agent, marked === undefined, { db, store, cipher }); }
      catch { return marked ? 'later' as const : null; }
    };
    const engine = createNoahStandingEngine({
      store, cipher, now: Date.now, agents, runtime, closedRuns, ...(hands ? { hands } : {}), digested: noahDigestedSince(db), preflight, ...(allows ? { allows } : {}),
      ...(config.EVE_EARN_ENGINE?.trim() ? { earnEngine: {
        open: async (owner) => (await import('./eve-earn-server')).eveEarnEngineOpen(owner),
        advance: async (agent, until, notify) => (await import('./eve-earn-server')).advanceEveEarn(
          { db, store, cipher }, agent, until, notify, await noahCloudDigest(agent.ownerId), async (body) => {
            await base.authorize(agent.ownerId, NOAH_EVE_HERMES_PROJECT, 'run', await noahCloudDigest(JSON.stringify(NOAH_CLOUD_PROFILES.hermes)), false);
            return base.runtime(body);
          }, hands,
        ),
      } } : {}),
      ...(trial ? { trialEndedAt: async (owner: string) => { const now = await trial(owner); return now.state === 'ended' ? now.at : null; } } : {}),
      notify: async (owner, source) => { if (!await noahPushService().notifyOwner(owner, source)) throw new Error('push-closed'); },
    });
    // 登録の後（W-noah-registration-agent-8）: 手が開いている時だけ。済んだ売り場の出来事と、結果不明の知らせ。
    const after = hands ? createRegistrationAfter({ db, now: Date.now, agents, engine, parts: afterParts(db, allows) }) : null;
    const digestTarget = NOAH_EVE_HERMES_PROJECT;
    const authorize = (owner: string, digest: string) => base.authorize(owner, digestTarget, 'run', digest, false);
    const staff = standingStaff(config);
    const parts: NoahStandingParts = { db, store, engine, cipher, runtime, authorize, staff, closedRuns, ...(allows ? { allows } : {}) };
    const api = (authenticate: (request: Request) => Promise<string>) => createNoahStandingApi({
      open: true, authenticate, store, engine, cipher, agents, inspect: (owner, agentId) => runtime.inspect(owner, agentId), closedRuns, staff,
      authorize,
      // 操作 earn（W-eve-earn-phrase-3）。設定 EVE_EARN_PHRASE がその人に閉じている時・印の列が無い時は null（知らない操作と同じ返事になる）。
      earn: async (owner, body) => (await import('./eve-earn-server')).eveEarnAct(parts, owner, body),
    });
    const handle = allows ? noahScopedEntry({ authenticate: requestUser, allows, closed: closed().handle, open: (owner) => api(async () => owner) }) : api(requestUser);
    return { open: true as const, handle, tick: async () => { await after?.sweep().catch(() => 0); return engine.tick(); }, enqueue: engine.enqueue, handNotice: engine.handNotice, gatherNotice: engine.gatherNotice, parts, ...(allows ? { allows } : {}) };
  } catch {
    return closed();
  }
}
