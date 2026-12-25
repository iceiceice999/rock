import { IMPACT_PAGE_SIZE, parseImpactCursor, projectImpact, type ImpactRow } from './noah-world-impact.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';

// Return only bounded metadata from the existing Work ledger. No prompt, body,
// image bytes, credentials, client-submitted "impact" or external URLs cross this boundary.
// All links are resolved against the SAME authenticated owner's Work rows.
const SOURCE = `CASE
  WHEN json_extract(w.payload,'$.templateId')='amc' AND json_extract(w.payload,'$.amcGoal.schema')='amc-goal/1' THEN 'amc'
  WHEN json_extract(w.payload,'$.templateId')='noah-package-run' AND json_extract(w.payload,'$.noahPackageRun.schema')='noah-package-run/1' THEN 'package'
  WHEN json_extract(w.payload,'$.templateId')='noah-agent-local' AND json_extract(w.payload,'$.noahExecution.verification')='host_observed_unverified' THEN 'local'
  WHEN json_extract(w.payload,'$.templateId')='noah-agent-remote' AND json_extract(w.payload,'$.noahRemote.verification')='relay_observed_unverified' THEN 'remote'
  WHEN json_extract(w.payload,'$.templateId')='noah-revenue-operation' AND json_extract(w.payload,'$.noahRevenue.schema')='noah-work-revenue/1' THEN 'revenue'
  WHEN json_extract(w.payload,'$.templateId')='noah-eve-text' AND json_extract(w.payload,'$.noahEve.schema')='noah.eve-run/1' THEN 'eve'
  WHEN json_extract(w.payload,'$.eveTool.schema')='eve.tool-work/1' THEN 'eve-tool'
  WHEN json_type(w.payload,'$.eveNews')='object' THEN 'news'
  WHEN json_extract(w.payload,'$.templateId')='free-cloud-text' AND json_type(w.payload,'$.freeCloud')='object' THEN 'cloud'
  WHEN json_extract(w.payload,'$.coordination.schema')='rockstaros-jennifer-task-job/1' THEN 'delegated'
  END`;
const SQL = `WITH page AS (
  SELECT w.id, w.revision, w.updated_at, w.payload, ${SOURCE} AS source
  FROM work_jobs w WHERE w.user_id=? AND json_valid(w.payload)
    AND (${SOURCE}) IS NOT NULL
    AND (? IS NULL OR w.updated_at < ? OR (w.updated_at = ? AND w.id < ?))
  ORDER BY w.updated_at DESC, w.id DESC LIMIT ${IMPACT_PAGE_SIZE + 1}
)
SELECT w.id, w.revision, w.updated_at AS updatedAt, w.source,
  substr(json_extract(w.payload,'$.title'),1,160) AS title,
  json_extract(w.payload,'$.createdAt') AS createdAt,
  json_extract(w.payload,'$.status') AS jobStatus,
  CASE w.source
    WHEN 'local' THEN CASE WHEN json_extract(w.payload,'$.noahExecution.state')='returned'
      AND json_type(w.payload,'$.noahExecution.result.exitCode')='integer'
      AND json_extract(w.payload,'$.noahExecution.result.exitCode')<>0 THEN 'failed' ELSE json_extract(w.payload,'$.noahExecution.state') END
    WHEN 'remote' THEN json_extract(w.payload,'$.noahRemote.state')
    WHEN 'package' THEN json_extract(w.payload,'$.noahPackageRun.state')
    WHEN 'amc' THEN json_extract(w.payload,'$.amcGoal.state')
    WHEN 'eve' THEN json_extract(w.payload,'$.noahEve.state')
    WHEN 'cloud' THEN json_extract(w.payload,'$.freeCloud.state')
    WHEN 'delegated' THEN json_extract(w.payload,'$.status')
    WHEN 'eve-tool' THEN json_extract(w.payload,'$.status')
    WHEN 'news' THEN json_extract(w.payload,'$.status')
  END AS state,
  CASE w.source
    WHEN 'local' THEN json_extract(w.payload,'$.noahExecution.state')='returned' AND json_type(w.payload,'$.noahExecution.result')='object'
    WHEN 'remote' THEN json_extract(w.payload,'$.noahRemote.state')='returned' AND json_type(w.payload,'$.noahRemote.result')='object'
    WHEN 'eve' THEN json_extract(w.payload,'$.noahEve.state')='observed' AND json_type(w.payload,'$.noahEve.result')='text'
    WHEN 'cloud' THEN json_extract(w.payload,'$.freeCloud.state')='completed' AND json_type(w.payload,'$.freeCloud.text')='text'
    ELSE 0
  END AS observed,
  CASE w.source
    WHEN 'package' THEN json_extract(w.payload,'$.noahPackageRun.state')='succeeded'
      AND json_type(w.payload,'$.noahPackageRun.inspection.passed')='true'
    WHEN 'amc' THEN json_type(w.payload,'$.amcGoal.overallAcceptance.accepted')='true'
      AND json_array_length(w.payload,'$.amcGoal.overallAcceptance.evidence')>0
      AND length(json_extract(w.payload,'$.amcGoal.overallAcceptance.reviewer'))>0
    ELSE 0
  END AS inspected,
  CASE w.source
    WHEN 'package' THEN json_extract(w.payload,'$.status')='completed'
    WHEN 'amc' THEN json_extract(w.payload,'$.amcGoal.state')='accepted'
    ELSE 0
  END AS accepted,
  CASE WHEN w.source='eve' AND json_extract(w.payload,'$.noahEve.executionKind')='local-test' THEN 1 ELSE 0 END AS isTrial,
  CASE w.source
    WHEN 'local' THEN CASE WHEN json_type(w.payload,'$.noahExecution.result.files')='array' THEN json_array_length(w.payload,'$.noahExecution.result.files') END
    WHEN 'remote' THEN CASE WHEN json_type(w.payload,'$.noahRemote.cloud.files')='array' THEN json_array_length(w.payload,'$.noahRemote.cloud.files') END
  END AS fileCount,
  CASE WHEN w.source='remote' AND json_type(w.payload,'$.noahRemote.result.images')='array'
    THEN json_array_length(w.payload,'$.noahRemote.result.images') END AS imageCount,
  CASE WHEN w.source='amc' AND json_type(w.payload,'$.amcGoal.tasks')='array' THEN (
    SELECT count(*) FROM json_each(w.payload,'$.amcGoal.tasks') t
    WHERE json_extract(t.value,'$.status')='done' AND json_extract(t.value,'$.review.role')='reviewer'
      AND json_type(t.value,'$.review.accepted')='true' AND json_array_length(t.value,'$.review.evidence')>0
  ) END AS reviewedSteps,
  CASE w.source
    WHEN 'amc' THEN json_array_length(w.payload,'$.amcGoal.tasks')
    WHEN 'package' THEN json_array_length(w.payload,'$.noahPackageRun.steps')
  END AS steps,
  CASE WHEN json_extract(w.payload,'$.coordination.schema')='rockstaros-jennifer-task-job/1' THEN (
    SELECT p.id FROM work_jobs p WHERE p.user_id=? AND p.id=json_extract(w.payload,'$.coordination.rootJobId')
      AND json_valid(p.payload) AND json_extract(p.payload,'$.amcGoal.schema')='amc-goal/1'
  ) END AS parentId,
  CASE WHEN w.source='package' THEN (
    SELECT json_group_array(child.id) FROM (
      SELECT DISTINCT c.id FROM json_each(w.payload,'$.noahPackageRun.steps') s
        JOIN json_each(s.value,'$.attempts') a
        JOIN noah_asks n ON n.id=json_extract(a.value,'$.askId') AND n.owner_id=?
        JOIN work_jobs c ON c.id=n.work_id AND c.user_id=?
      ORDER BY c.id LIMIT 100
    ) child
  ) END AS childIds,
  CASE WHEN w.source='remote' THEN (SELECT n.id FROM noah_asks n
    WHERE n.owner_id=? AND n.work_id=w.id ORDER BY n.id LIMIT 1) END AS askId,
  CASE WHEN w.source='revenue' OR (w.source='remote' AND
    (json_type(w.payload,'$.noahRemote.cloud')='object' OR json_type(w.payload,'$.noahRemote.provider')='object'
      OR EXISTS (SELECT 1 FROM noah_asks n WHERE n.owner_id=? AND n.work_id=w.id)))
    THEN 1 ELSE 0 END AS detailAvailable
FROM page w ORDER BY w.updated_at DESC,w.id DESC`;

type DB = Pick<D1Database, 'prepare'>;
export async function readWorldImpact(db: DB, owner: string, rawCursor: string | null) {
  const cursor = parseImpactCursor(rawCursor);
  const at = cursor?.[0] ?? null, id = cursor?.[1] ?? null;
  const rows = (await db.prepare(SQL).bind(owner, at, at, at, id, owner, owner, owner, owner, owner).all<ImpactRow>()).results;
  const page = rows.slice(0, IMPACT_PAGE_SIZE);
  const last = page.at(-1);
  return { entries: page.map(projectImpact), nextCursor: rows.length > IMPACT_PAGE_SIZE && last ? JSON.stringify([last.updatedAt,last.id]) : null };
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' } });
export function createWorldImpactApi(deps: { db: DB; authenticate: (request: Request) => Promise<string> }) {
  return async (request: Request) => {
    try {
      if (request.method !== 'GET') return json({ error: 'GET only' }, 405);
      const owner = await deps.authenticate(request), ownerScope = await ownerScopeFor(owner);
      const requested = request.headers.get(OWNER_SCOPE_HEADER);
      const rawCursor = new URL(request.url).searchParams.get('cursor');
      if ((requested !== null || rawCursor !== null) && requested !== ownerScope) return json({ error: 'OWNER_CHANGED' }, 409);
      try { parseImpactCursor(rawCursor); } catch { return json({ error: 'INVALID_CURSOR' }, 400); }
      return json({ ...await readWorldImpact(deps.db, owner, rawCursor), ownerScope });
    } catch (error) {
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'UNAUTHORIZED' }, 401);
      return json({ error: 'IMPACT_UNAVAILABLE' }, 503);
    }
  };
}
