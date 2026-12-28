import { env } from 'cloudflare:workers';
import { createEveEarnAgent, eveEarnAgentId, EveEarnBlocked, eveEarnPreflight, type EveEarnAgent } from './eve-earn-agent';
import { createEveEarnAction, createEveEarnApi, eveEarnFacts, eveEarnOpen, type EveEarnDependencies } from './eve-earn-api';
import { database, requestUser } from './fund-store';
import { noahCreateRunForEarn } from './noah-create-server';
import { NoahAgentError } from './noah-agent-upload';
import { createNoahBrowserQuota, NOAH_BROWSER_QUOTA_MESSAGE } from './noah-browser-quota';
import { noahIsOperator, type NoahOperatorConfig } from './noah-operator';
import { PERSONAL_AGENT_CAP, personalAgents } from './noah-personal-agents';
import { noahProfileStore } from './noah-profile-server';
import { createNoahSnsStore } from './noah-sns-store';
import { noahStandingService, type NoahStandingParts as StandingParts } from './noah-standing-server';

/**
 * 「稼ぐ」の Agent を、続けて任せる仕組みの上に組む（W-eve-earn-phrase-3）。本体・置き場・暗号は、続けて任せる仕組みと同じ物。
 * 自分用 Agent は、今ある置き場（personalAgents）に、今ある保存の上限で作る。クラウドへつなぐ時も、続けて任せる時も、本人の任せ方を確かめる。
 */
function earnAgent(parts: StandingParts): EveEarnAgent {
  const records = personalAgents(parts.db);
  // 任せ方が「毎回の確認」（409）・「任せない」か全部の停止（403）の時は、理由を付けて止める。ほかの失敗は、そのまま上へ。
  const blocked = (status: number, confirmation: boolean) => {
    if (status === 409 && confirmation) throw new EveEarnBlocked('confirm');
    if (status === 403) throw new EveEarnBlocked('denied');
  };
  return createEveEarnAgent({
    store: parts.store, engine: parts.engine, cipher: parts.cipher, now: Date.now, uuid: () => crypto.randomUUID(),
    records: {
      get: (owner, id) => records.get(owner, id),
      capacity: async (owner, id) => !!await records.get(owner, id) || (await records.list(owner)).length < PERSONAL_AGENT_CAP,
      async install(owner, id, plan) {
        const row = await records.get(owner, id);
        if (!row) return this.create(owner, id, plan);
        const target = JSON.stringify(plan);
        if (JSON.stringify(row.noahAutomation.value) === target) return row;
        try { return await records.save(owner, row, plan); }
        catch (error) {
          const current = await records.get(owner, id);
          if (current && JSON.stringify(current.noahAutomation.value) === target) return current;
          throw error;
        }
      },
      async create(owner, id, plan) {
        // ブラウザーだけの本人の、全員で 1 日の上限（今ある Agent の作り口と同じ数え方）。サインインした本人は、数えずに通る。
        if (!await createNoahBrowserQuota(parts.db).take(owner, 'agents')) throw new NoahAgentError(NOAH_BROWSER_QUOTA_MESSAGE, 429);
        return records.create(owner, records.record(id, plan, plan.name), PERSONAL_AGENT_CAP);
      },
    },
    staff: (owner) => parts.staff(owner),
    inspect: (owner, agentId) => parts.runtime.inspect(owner, agentId),
    closedRuns: (owner) => parts.closedRuns(owner),
    async connect(owner, agentId, id) {
      const outcome = await parts.runtime.connect(owner, agentId, id);
      blocked(outcome.status, outcome.confirmationRequired);
      if (outcome.status < 200 || outcome.status >= 300) throw new Error('connect-unavailable');
    },
    async authorize(owner, digest) {
      try { await parts.authorize(owner, digest); }
      catch (error) { if (error instanceof NoahAgentError) blocked(error.status, true); throw error; }
    },
  });
}

/** 設定・本人の確かめ・登録情報・つながっている場所。 */
function dependencies(parts: StandingParts | null): EveEarnDependencies {
  const config = env as unknown as NoahOperatorConfig & { EVE_EARN_PHRASE?: string; EVE_EARN_BUTTON?: string; EVE_EARN_ENGINE?: string };
  const agent = parts ? earnAgent(parts) : null;
  return {
    setting: config.EVE_EARN_PHRASE,
    buttonSetting: config.EVE_EARN_ENGINE?.trim() && !parts ? undefined : config.EVE_EARN_BUTTON,
    authenticate: requestUser,
    operator: (owner) => noahIsOperator(owner, config),
    profile: async (owner) => (await noahProfileStore().load(owner)).profile,
    accounts: async (owner) => {
      try { return (await createNoahSnsStore({ db: database() }).listAccounts(owner)).filter((account) => account.status === 'active').map((account) => account.provider); }
      catch { return []; } // つながりが読めない時は、つながっていない物として選ぶ。
    },
    // 「仕事を作る」の運転の様子（NOAH_CREATE が閉じている時は null）。「稼ぐ」の Agent につなげる時は、口は、その Agent の様子だけを返す（lib/eve-earn-api.ts）。
    run: noahCreateRunForEarn,
    agent,
    ...(agent && parts && config.EVE_EARN_ENGINE?.trim() && config.EVE_EARN_BUTTON?.trim() ? { button: earnButton(parts, agent) } : {}),
    ...(parts?.allows ? { agentAllows: parts.allows } : {}),
    now: Date.now,
  };
}

/** GET /api/eve/earn。運転の様子は、続けて任せる仕組みが開いていて、印の列がある時だけ付く。 */
export const eveEarnRequest = (request: Request) => {
  const standing = noahStandingService();
  return createEveEarnApi(dependencies('parts' in standing ? standing.parts : null))(request);
};

/** 「続けて任せる」の口の操作 earn（lib/noah-standing-server.ts が、要る時に読み込んで呼ぶ）。本人は、その口が確かめた物。 */
export const eveEarnAct = (parts: StandingParts, owner: string, body: Record<string, unknown>) => createEveEarnAction(dependencies(parts))(owner, body);

/**
 * 続けて任せる本体の、始める前の確かめ（「稼ぐ」の印の Agent だけに呼ばれる）。設定が閉じた人・登録情報の利用を止めた人・確かめが読めない時は、始めない。
 * unsure は、印を読めなかった時。「稼ぐ」の決まった番号の Agent だけ、次の合図まで待つ（ほかの Agent は、今のまま始まる）。
 */
export async function eveEarnPreflightFor(agent: { ownerId: string; agentId: string; button?: true }, unsure = false, resources?: EarnResources) {
  if (unsure) return agent.agentId === await eveEarnAgentId(agent.ownerId) ? 'later' as const : null;
  const config = env as unknown as NoahOperatorConfig & { EVE_EARN_PHRASE?: string };
  if (agent.button && (!resources || !await buttonLive(resources, agent.ownerId, agent.agentId))) return 'closed' as const;
  return eveEarnPreflight({
    open: (owner) => eveEarnOpen(config.EVE_EARN_PHRASE, owner, (who) => noahIsOperator(who, config)),
    reuse: async (owner) => eveEarnFacts((await noahProfileStore().load(owner)).profile, [], Date.now()).reuse,
  })(agent);
}

/** 既定で閉。本人の印を調べるまで、回の置き場は作らない。 */
export async function eveEarnEngineOpen(owner: string) {
  const config = env as unknown as NoahOperatorConfig & { EVE_EARN_ENGINE?: string };
  return eveEarnOpen(config.EVE_EARN_ENGINE, owner, (who) => noahIsOperator(who, config));
}

type EarnResources = Pick<StandingParts, 'db' | 'store' | 'cipher'>;
/** 接続・登録は本人のものだけを照合する。値は「ある・無い」にしてから運転と画面に渡す。 */
async function connectedFacts(resources: EarnResources, owner: string) {
  const profile = (await noahProfileStore().load(owner)).profile;
  const [{ eveEarnConnections }, { noahRegistrationRuntime }] = await Promise.all([
    import('./eve-earn-selection'), import('./noah-registration-runtime-server'),
  ]);
  const active = await eveEarnConnections(owner, profile,
    (who) => createNoahSnsStore({ db: resources.db }).listAccounts(who),
    (who) => noahRegistrationRuntime(async () => who));
  return eveEarnFacts(profile, active, Date.now());
}

async function buttonOpen(owner: string) {
  const config = env as unknown as NoahOperatorConfig & { EVE_EARN_PHRASE?: string; EVE_EARN_BUTTON?: string };
  const operator = (who: string) => noahIsOperator(who, config);
  return await eveEarnEngineOpen(owner) && await eveEarnOpen(config.EVE_EARN_PHRASE, owner, operator)
    && await (await import('./eve-earn-button')).earnButtonOpen(config.EVE_EARN_BUTTON, owner, operator);
}

/** 紙の版・同意・期限を、起こす前と各工程の前で照合する。元の運転への切り戻しはしない。 */
async function buttonLive(resources: EarnResources, owner: string, id: string, requireGig = false) {
  if (!await buttonOpen(owner)) return false;
  const [{ buttonPromise, eveButtonConsents }, { eveButtonMandate }, { standingTimerAad }] = await Promise.all([
    import('./eve-earn-button-flow'), import('./eve-earn-mandate-server'), import('./noah-standing-contract'),
  ]);
  const mandate = eveButtonMandate();
  const goal = await resources.store.ownerSchedule(owner, id);
  if (!goal?.requestCipher || goal.note !== 'earn-button') return false;
  const data = await resources.cipher.open<{ button?: string; gig?: boolean }>(owner, standingTimerAad(id, goal.id), goal.requestCipher);
  const { sheet } = await buttonPromise(data.gig === true);
  if (data.button !== sheet.version || !await eveButtonConsents(resources.db).has(owner, sheet.version)) return false;
  if (!data.gig) return !requireGig;
  if (!await mandate.open(owner)) return false;
  const status = await mandate.status(owner, id);
  return status.active && !!status.until && status.until === goal.untilAt && status.until > Date.now()
    && await mandate.permitted(owner) && !(await mandate.missing(owner)).length;
}

function earnButton(parts: StandingParts, agent: EveEarnAgent): NonNullable<EveEarnDependencies['button']> {
  async function load() {
    const [{ createEveButtonFlow }, { eveButtonMandate }, { createEveEarnStore }, { createEveEarnEngine, eveEarnCreateOpen }] = await Promise.all([
      import('./eve-earn-button-flow'), import('./eve-earn-mandate-server'), import('./eve-earn-store'), import('./eve-earn-engine'),
    ]);
    const createOpen = eveEarnCreateOpen(env as unknown as Record<string, string | undefined>);
    // 画面からは既存の回を読むか、本人の返事だけを保存する。部品を実行する口を渡さない。
    function reader(revision?: number) {
      const store = createEveEarnStore(parts.db, revision);
      const engine = createEveEarnEngine({
        store, cipher: parts.cipher, now: Date.now, open: buttonOpen, createOpen,
        gigAllowed: ({ ownerId, agentId }) => buttonLive(parts, ownerId, agentId, true),
        parts: { versionOf: async () => null, call: async () => { throw Error('no-execution'); } },
        live: async ({ ownerId, agentId }) => {
          const row = await parts.store.earnAgent(ownerId);
          return !!row?.button && row.agentId === agentId && row.state === 'on' && !row.runningRunId
            && row.revision === revision && await eveEarnPreflightFor(row, false, parts) === null;
        },
      });
      return { store, engine };
    }
    return createEveButtonFlow({
      db: parts.db, store: parts.store, agent, mandate: eveButtonMandate(), now: Date.now, createOpen,
      async open(owner) {
        if (!await buttonOpen(owner) || (parts.allows && !await parts.allows(owner))) return false;
        // 移行前なら、同意・設計・開始を一つも保存しない。
        await parts.db.prepare('SELECT 1 FROM noah_standing_blueprint_runs, noah_standing_blueprint_events LIMIT 0').all();
        return true;
      },
      facts: (owner) => connectedFacts(parts, owner),
      async history(owner, id) {
        const { store, engine } = reader();
        return Promise.all((await store.list(owner, id)).map(async (row) => ({ row, ...await engine.read(row) })));
      },
      submit: (ownerId, agentId, revision, runId, stepId, answer) =>
        reader(revision).engine.submit({ ownerId, agentId }, runId, stepId, answer),
      async invent(ownerId, agentId, revision, plan, inputs) {
        const { eveEarnCombination } = await import('./eve-earn-engine');
        // 部品の版は、合図の番で初めて固定する。ここでは、回を 1 つ作るだけ。
        return reader(revision).engine.start({ ownerId, agentId }, await eveEarnCombination(plan, { versionOf: async () => null }), inputs);
      },
      revokeApproval: (ownerId, agentId, revision, runId, runRevision) =>
        reader(revision).engine.revokeApproval({ ownerId, agentId }, runId, runRevision),
    });
  }
  return {
    available: async (owner) => (await load()).available(owner),
    view: async (owner) => (await load()).view(owner),
    act: async (owner, body) => (await load()).act(owner, body),
    publication: async (owner, revision, runId, stepId) => (await load()).publication(owner, revision, runId, stepId),
  };
}

export async function advanceEveEarn(
  resources: EarnResources, agent: { ownerId: string; agentId: string; revision: number }, until: number, notify: (at: number) => Promise<void>,
  runtimeOwner: string, runtime: (body: Record<string, unknown>) => Promise<Response>,
  hands?: import('./noah-hands-runner').StandingHands,
) {
  if (!await eveEarnEngineOpen(agent.ownerId)) return false;
  const [{ createEveEarnStore }, { createEveEarnEngine, eveEarnCreateOpen }, { createEveEarnParts, eveWorkerLlm }] = await Promise.all([
    import('./eve-earn-store'), import('./eve-earn-engine'), import('./eve-earn-parts'),
  ]);
  const live = async () => {
    const row = await resources.store.earnAgent(agent.ownerId);
    return !!row && row.state === 'on' && !row.own && row.agentId === agent.agentId && row.revision === agent.revision + 1
      && !!row.runningRunId && await eveEarnPreflightFor(row, false, resources) === null;
  };
  const { eveEarnPublicRead } = await import('./eve-earn-public-read');
  const store = createEveEarnStore(resources.db, agent.revision + 1);
  const canReadGig = async () => Date.now() < until && await live() && await buttonLive(resources, agent.ownerId, agent.agentId, true);
  const engine = createEveEarnEngine({
    store, cipher: resources.cipher, now: Date.now, open: eveEarnEngineOpen, live,
    createOpen: eveEarnCreateOpen(env as unknown as Record<string, string | undefined>),
    gigReady: async () => {
      if (!hands || !await canReadGig()) return false;
      const { noahHandsOpenFor, noahHandConnected } = await import('./noah-hands-server');
      return await noahHandsOpenFor(agent.ownerId) && noahHandConnected('earn.sources.read');
    },
    gigPosting: async (blueprint) => {
      if (!hands || !await canReadGig()) return null;
      const [{ eveReadGig }, { noahHandsOpenFor, noahHandConnected }] = await Promise.all([
        import('./eve-earn-gig'), import('./noah-hands-server'),
      ]);
      if (!await noahHandsOpenFor(agent.ownerId) || !noahHandConnected('earn.sources.read')) return null;
      const saved = await personalAgents(resources.db).get(agent.ownerId, agent.agentId);
      const runId = (await resources.store.earnAgent(agent.ownerId))?.runningRunId;
      if (!saved || !runId) return null;
      return eveReadGig(blueprint, { ownerId: agent.ownerId, agentId: agent.agentId, runId, plan: saved.noahAutomation.value },
        canReadGig, hands);
    },
    gigAllowed: ({ ownerId, agentId }) => buttonLive(resources, ownerId, agentId, true),
    accounts: async (owner) => {
      const facts = await connectedFacts(resources, owner);
      if (facts.reuse !== 'ok') throw Error('reuse-stopped');
      return facts.accounts;
    },
    parts: createEveEarnParts({ fetch: eveEarnPublicRead({ live, until }), llm: eveWorkerLlm({
      owner: runtimeOwner,
      runtime: async (body) => {
        if (Date.now() >= until || !await live()) throw Error('stopped');
        return runtime(body);
      },
    }) }),
  });
  return engine.advance({ ownerId: agent.ownerId, agentId: agent.agentId }, until, notify);
}
