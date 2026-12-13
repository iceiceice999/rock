import { database } from '@/lib/fund-store';
const day = 86400000, offset = 9 * 3600000;
export async function GET(request: Request) {
  const agent = new URL(request.url).searchParams.get('agent');
  if (!agent || agent.length > 400) return Response.json({}, {status:400});
  const end = Math.floor((Date.now()+offset)/day)*day-offset;
  const rows = await database().prepare(`SELECT CASE WHEN a.finished_at>=? THEN 1 ELSE 0 END AS recent,
    COUNT(*) AS jobs, COUNT(DISTINCT CAST((a.finished_at+32400000)/86400000 AS INTEGER)) AS active
    FROM noah_intake_families f JOIN noah_connections c ON c.family_key=f.id
    JOIN noah_asks a ON a.connection_id=c.id AND a.owner_id=c.owner_id
    JOIN work_jobs w ON w.id=a.work_id AND w.user_id=a.owner_id
    WHERE f.id=? AND f.listed=1 AND f.hidden_at IS NULL AND f.withdrawn_at IS NULL
      AND a.state='succeeded' AND a.finished_at>=? AND a.finished_at<?
    GROUP BY 1 HAVING COUNT(DISTINCT a.owner_id)>=3`).bind(end-30*day,agent,end-60*day,end)
    .all<{ recent:number; jobs:number; active:number }>();
  const current = rows.results.find(r => r.recent === 1), past = rows.results.find(r => r.recent === 0);
  return Response.json({ active:current?.active ?? null, growth:current && past ? 100*current.jobs/(current.jobs+past.jobs) : null },
    {headers:{'Cache-Control':'public, max-age=300'}});
}
