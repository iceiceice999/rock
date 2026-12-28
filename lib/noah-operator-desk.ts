/**
 * 運転の画面（/eye/operations）の、運営者だけの口（W-noah-standing-5・W-noah-eye-9）。/api/noah/eve-revenue?view=… から呼ぶ。
 * GET ?view=automation … 自動で動く 2 つの仕組みの様子。
 * GET ?view=shelf      … 自分たち用の Agent の棚と、一般へ出す Agent の今の段。
 * 査定額の試算の値は、ここには置かない。画面が、審査者だけの今ある口 /api/noah/fund を読む。
 * GET ?view=xdraft     … 公式の X に出す、今日の下書き 1 本（作業票 403）。投稿はしない。
 * POST ?view=shelf     … { action: 'raise', agentId, from, to, confirm: true }。1 段だけ上げる。棚の一覧で一般へ出すとした Agent だけ（自分たち用の物・利用者が掲載した物は断る）。
 * 運営者でない人には、どの view も、無い view も、同じ 404 を返す（棚があるかどうかも教えない）。
 */
import { boundedNoahBody } from './noah-bounded-body.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import {
  NOAH_AGENT_STAGES, NOAH_AGENT_STAGE_LABELS, NOAH_OPERATOR_AGENTS, noahNextStage, noahStageOf,
  type NoahAgentStage, type NoahAgentStageStore, type NoahOperatorAgent, type NoahStageRow,
} from './noah-agent-stages.ts';
import type { NoahAutomationSwitch } from './noah-automation-status.ts';
import type { NoahXDraftView } from './noah-x-agent-post.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';

export type NoahShelfAgentView = {
  id: string; name: string; note: string; ready: boolean;
  /** 一般へ出す Agent の段。自分たち用の Agent は、段が無いので null。 */
  stage: NoahAgentStage | null; stageLabel: string | null; raisedAt: number | null; raisedByMe: boolean;
  /** 次の段。無い時・上げられない時は null で、blocked に理由を出す。 */
  next: { stage: NoahAgentStage; label: string } | null;
  blocked: string | null;
};
export type NoahShelfView = { ownerScope: string; recordReady: boolean; agents: NoahShelfAgentView[] };

export type NoahOperatorDeskDeps = {
  /** 運営者ならその本人。そうでなければ null。 */
  operator: (request: Request) => Promise<string | null>;
  automation: () => Promise<NoahAutomationSwitch[]>;
  /** 公式の X の、今日の下書き。無い時（試験など）は、この view も 404。 */
  xDraft?: () => Promise<NoahXDraftView>;
  store: () => NoahAgentStageStore;
  /** 今の掲載の検査を通っているか。 */
  listed: (packageKey: string) => Promise<boolean>;
  agents?: readonly NoahOperatorAgent[];
  now?: () => number;
};

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization' } });
const notFound = () => json({ error: 'not_found' }, 404);
const NOT_LISTED = '掲載の検査を通った後に、一般へ上げられます。';

export function createNoahOperatorDesk(deps: NoahOperatorDeskDeps) {
  const agents = deps.agents ?? NOAH_OPERATOR_AGENTS;
  const now = deps.now ?? Date.now;
  const listed = async (agent: NoahOperatorAgent) => (agent.listing ? deps.listed(agent.listing) : false);

  async function shelf(owner: string, known?: NoahStageRow[] | null): Promise<NoahShelfView> {
    const ownerScope = await ownerScopeFor(owner);
    const rows = known === undefined ? await deps.store().rows() : known;
    const views = await Promise.all(agents.map(async (agent): Promise<NoahShelfAgentView> => {
      if (!agent.release) return { id: agent.id, name: agent.name, note: agent.note, ready: agent.ready, stage: null, stageLabel: null, raisedAt: null, raisedByMe: false, next: null, blocked: null };
      const { stage, row } = noahStageOf(rows ?? [], agent.id);
      const next = noahNextStage(stage);
      const blocked = !agent.ready || !next ? null
        : !rows ? '段を残す表がまだ無いので、上げられません。'
          : next === 'public' && !await listed(agent).catch(() => false) ? NOT_LISTED : null;
      return {
        id: agent.id, name: agent.name, note: agent.note, ready: agent.ready, stage, stageLabel: NOAH_AGENT_STAGE_LABELS[stage],
        raisedAt: row?.raisedAt ?? null, raisedByMe: row?.raisedBy === ownerScope,
        next: agent.ready && next && !blocked ? { stage: next, label: NOAH_AGENT_STAGE_LABELS[next] } : null, blocked,
      };
    }));
    return { ownerScope, recordReady: rows !== null, agents: views };
  }

  async function raise(request: Request, url: URL, owner: string): Promise<Response> {
    if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: 'intent' }, 403);
    if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'intent' }, 415);
    const ownerScope = await ownerScopeFor(owner);
    if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) return json({ error: 'owner-changed' }, 409);
    let input: Record<string, unknown>;
    try {
      const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, 512)));
      if (!value || typeof value !== 'object' || Array.isArray(value)) return json({ error: 'request' }, 400);
      input = value as Record<string, unknown>;
    } catch (error) { if (error instanceof NoahAgentError) throw error; return json({ error: 'request' }, 400); }
    const agent = agents.find((entry) => entry.id === input.agentId);
    const from = NOAH_AGENT_STAGES.find((stage) => stage === input.from), to = NOAH_AGENT_STAGES.find((stage) => stage === input.to);
    // 段を飛ばす・下げる・同じ段へ「上げる」頼みは、ここで断る。
    if (input.action !== 'raise' || input.confirm !== true || !agent || !from || !to || to === 'self' || noahNextStage(from) !== to) return json({ error: 'request' }, 400);
    if (!agent.release) return json({ error: 'operator-only' }, 409);
    if (!agent.ready) return json({ error: 'not-ready' }, 409);
    const store = deps.store();
    const reached = (rows: NoahStageRow[] | null) => rows !== null && noahStageOf(rows, agent.id).stage === to;
    const before = await store.rows();
    // 同じ頼みの 2 回目は、もう上がっているので、そのまま今の棚を返す。
    if (reached(before)) return json({ changed: false, ...await shelf(owner, before) });
    if (before && noahStageOf(before, agent.id).stage !== from) return json({ error: 'changed' }, 409);
    if (to === 'public' && !await listed(agent)) return json({ error: 'not-listed' }, 409);
    const changed = await store.raise({ agentId: agent.id, stage: to, listing: to === 'public' ? agent.listing : null, raisedBy: ownerScope, raisedAt: now() });
    const after = await store.rows();
    if (!changed && !reached(after)) return json({ error: 'changed' }, 409);
    return json({ changed, ...await shelf(owner, after) });
  }

  return async function handle(request: Request): Promise<Response> {
    const owner = await deps.operator(request).catch(() => null);
    if (!owner) return notFound();
    const url = new URL(request.url), view = url.searchParams.get('view');
    try {
      if (request.method === 'POST' && view === 'shelf') return await raise(request, url, owner);
      if (request.method !== 'GET') return notFound();
      if (view === 'automation') return json({ switches: await deps.automation() });
      if (view === 'shelf') return json(await shelf(owner));
      if (view === 'xdraft' && deps.xDraft) return json(await deps.xDraft());
      return notFound();
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: 'code' in error && typeof error.code === 'string' ? error.code : 'request' }, error.status);
      return json({ error: 'unavailable' }, 503);
    }
  };
}
