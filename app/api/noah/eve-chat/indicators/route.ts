import { database } from '@/lib/fund-store';
import { boundedNoahBody } from '@/lib/noah-bounded-body';
import { eveIndicator, IndicatorError } from '@/lib/eve-market-indicators';

const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control':'private, no-store' } });
export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin || request.headers.get('sec-fetch-site') === 'cross-site') return reply({error:'Noahから依頼してください。'},403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return reply({error:'JSONが必要です。'},415);
  const now = Date.now();
  let body;
  try { body = JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, 4096))); }
  catch { return reply({error:'短い依頼を入力してください。'},400); }
  const { prompt, agent, marketEnd } = body ?? {};
  const today = Math.floor((now+32400000)/86400000);
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 300 || typeof agent !== 'string' || !agent || agent.length > 400
    || (marketEnd !== null && (!Number.isInteger(marketEnd) || marketEnd < today-730 || marketEnd > today))) return reply({error:'依頼と対象期間を確認してください。'},400);
  try {
    return reply(await eveIndicator(prompt,agent,marketEnd,{ now,fetcher:fetch,activity:async (id,start,end) => {
      const result = await database().prepare(`SELECT CAST((a.finished_at+32400000)/86400000 AS INTEGER) AS day,
        COUNT(*) AS jobs, COUNT(DISTINCT a.owner_id) AS people
        FROM noah_intake_families f JOIN noah_connections c ON c.family_key=f.id
        JOIN noah_asks a ON a.connection_id=c.id AND a.owner_id=c.owner_id
        JOIN work_jobs w ON w.id=a.work_id AND w.user_id=a.owner_id
        WHERE f.id=? AND f.listed=1 AND f.hidden_at IS NULL AND f.withdrawn_at IS NULL
          AND a.state='succeeded' AND a.finished_at>=? AND a.finished_at<?
        GROUP BY 1 HAVING COUNT(DISTINCT a.owner_id)>=3 ORDER BY 1`).bind(id,start,end).all<{day:number;jobs:number;people:number}>();
      return result.results;
    }}));
  } catch (e) {
    return e instanceof IndicatorError ? reply({error:e.message},422) : reply({error:'データを取得できません。時間をおいて再試行してください。'},503);
  }
}
