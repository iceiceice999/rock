/**
 * 管理者用の Agent の棚と、出す段（W-noah-eye-9・R-noah-eye-16）。表は drizzle/0104_noah_agent_stages.sql。
 * 段は 3 つ: 自分たちだけ（self）→ 招いた人（invited）→ 一般（public）。
 * - 行が無い Agent は self。だから、新しい Agent は必ず「自分たちだけ」から始まる。
 * - 上げるのは、運営者が押した時だけ。1 段ずつ。飛ばせない。同じ段は 1 行だけ（同時に 2 回押しても増えない）。
 * - public は、今の掲載の検査（sky_tool_packages の verified と、有効な審査）を通った物だけ。
 * 段は記録だけ。上げても、ほかの人の画面にはまだ何も出さない。
 */
import { NoahAgentError } from './noah-agent-upload.ts';

export const NOAH_AGENT_STAGES = ['self', 'invited', 'public'] as const;
export type NoahAgentStage = (typeof NOAH_AGENT_STAGES)[number];
export const NOAH_AGENT_STAGE_LABELS: Record<NoahAgentStage, string> = { self: '自分たちだけ', invited: '招いた人', public: '一般' };

export type NoahOperatorAgent = {
  id: string; name: string; note: string;
  /** 動かせるか。設計中の物は、段も上げられない。 */
  ready: boolean;
  /** 掲載の検査を受けた配布物の鍵（package_key）。まだ申請していない物は null。 */
  listing: string | null;
};
/** 棚に並べる Agent。新しい物は、ここに 1 行足す。 */
export const NOAH_OPERATOR_AGENTS: readonly NoahOperatorAgent[] = [
  { id: 'eve-revenue', name: '収益Agent', note: '公開募集を調べて、仕事案と試作を届けます。応募は本人が行います。', ready: true, listing: null },
  { id: 'agent-valuation', name: '査定額を見るAgent', note: 'Agentごとの査定額の試算を読むだけです。約束の額ではありません。', ready: true, listing: null },
  // 設計書: docs/services/noah-eye-field-finder.md（W-noah-eye-8）。
  { id: 'field-finder', name: '項目を見つけるAgent', note: '設計中。まだ動かせません。', ready: false, listing: null },
];

export const noahNextStage = (stage: NoahAgentStage): NoahAgentStage | null => NOAH_AGENT_STAGES[NOAH_AGENT_STAGES.indexOf(stage) + 1] ?? null;

export type NoahStageRow = { agentId: string; stage: Exclude<NoahAgentStage, 'self'>; raisedBy: string; raisedAt: number };
export class NoahStagesUnavailable extends NoahAgentError {
  code = 'setup-required';
  constructor() { super('段を残す表が、まだありません。', 503); }
}
const missing = (error: unknown) => error instanceof Error && /no such table: noah_agent_stages/u.test(error.message);

export function createNoahAgentStageStore({ db }: { db: D1Database }) {
  return {
    /** 全部の段の行。表がまだ無い時は null。 */
    async rows(): Promise<NoahStageRow[] | null> {
      try {
        const result = await db.prepare('SELECT agent_id, stage, raised_by, raised_at FROM noah_agent_stages ORDER BY raised_at, agent_id').all<{ agent_id: string; stage: string; raised_by: string; raised_at: number }>();
        return (result.results ?? []).map((r) => ({ agentId: r.agent_id, stage: r.stage as NoahStageRow['stage'], raisedBy: r.raised_by, raisedAt: Number(r.raised_at) }));
      } catch (error) { if (missing(error)) return null; throw error; }
    },
    /** 1 段上げる。1 つ前の段の行がある時だけ入る。足した時だけ真（同じ段が前からある時・前の段が無い時は偽）。 */
    async raise(row: NoahStageRow & { listing: string | null }): Promise<boolean> {
      try {
        const values = [row.agentId, row.stage, row.listing, row.raisedBy, row.raisedAt];
        const result = await db.prepare(`INSERT INTO noah_agent_stages (agent_id, stage, listing_key, raised_by, raised_at)
          SELECT ?, ?, ?, ?, ? WHERE ${row.stage === 'public' ? "EXISTS (SELECT 1 FROM noah_agent_stages p WHERE p.agent_id = ? AND p.stage = 'invited')" : '1 = 1'}
          ON CONFLICT (agent_id, stage) DO NOTHING`).bind(...values, ...(row.stage === 'public' ? [row.agentId] : [])).run();
        return Number(result.meta?.changes ?? 0) > 0;
      } catch (error) { if (missing(error)) throw new NoahStagesUnavailable(); throw error; }
    },
  };
}
export type NoahAgentStageStore = ReturnType<typeof createNoahAgentStageStore>;

/** その Agent の今の段と、その段へ上げた行。 */
export function noahStageOf(rows: readonly NoahStageRow[], agentId: string): { stage: NoahAgentStage; row: NoahStageRow | null } {
  const mine = rows.filter((row) => row.agentId === agentId);
  const invited = mine.find((row) => row.stage === 'invited') ?? null;
  const open = invited ? mine.find((row) => row.stage === 'public') ?? null : null;
  const row = open ?? invited;
  return { stage: row?.stage ?? 'self', row };
}
