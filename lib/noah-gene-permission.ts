/**
 * 「ほかの Agent の親にしてよい」の印（W-noah-gene-3。R-noah-gene-07。表は drizzle/0125_noah_gene_permissions.sql）。
 * - 決めるのは作者。公開の画面（components/noah-publisher.tsx）の、Agent 1 つに 1 つの欄。行が無い時は、許していない（初めは入れない。候補）。
 * - 後から外せる。外しても、もうできた子と、その親の記録には触らない（この file は、印の表だけに書く）。
 * - 仮の決め: 名義が移って包みの持ち主が替わった時は、前の人の印は効かない。今の持ち主が、もう一度決める。
 */
import { SkySubmissionError } from './sky-submission.ts';

/** 包みの行 p を、今の持ち主が「親にしてよい」と決めているか（SQL の条件）。 */
export const NOAH_GENE_ALLOWED_SQL = `EXISTS (SELECT 1 FROM noah_gene_permissions g WHERE g.tool_id=p.tool_id AND g.owner_id=p.user_id AND g.allowed=1)`;

export function noahGenePermissions(db: Pick<D1Database, 'prepare'>, now: () => number = Date.now) {
  return {
    /** 本人の Agent のうち、印が入っている物の識別名。 */
    async allowed(owner: string): Promise<string[]> {
      return (await db.prepare(`SELECT DISTINCT p.tool_id AS id FROM sky_tool_packages p WHERE p.user_id=? AND ${NOAH_GENE_ALLOWED_SQL} ORDER BY p.tool_id`)
        .bind(owner).all<{ id: string }>()).results.map((row) => row.id);
    },
    /** 印を入れる・外す。本人の包みが無い識別名は断る。 */
    async set(owner: string, toolId: string, allowed: boolean): Promise<void> {
      const at = now(), row = await db.prepare(`INSERT INTO noah_gene_permissions (tool_id, owner_id, allowed, created_at, updated_at)
        SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM sky_tool_packages WHERE tool_id=? AND user_id=?)
        ON CONFLICT(tool_id) DO UPDATE SET owner_id=excluded.owner_id, allowed=excluded.allowed, updated_at=excluded.updated_at RETURNING tool_id`)
        .bind(toolId, owner, allowed ? 1 : 0, at, at, toolId, owner).first();
      if (!row) throw new SkySubmissionError('本人の公開仕様が見つかりません。', 404);
    },
  };
}
