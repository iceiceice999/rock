import { noahIntakeDependencies } from '@/lib/noah-intake-server';
import { noahStatsServer } from '@/lib/noah-stats-server';

// Agent の種類と利用の集計（審査者だけ。lib/noah-stats.ts）。数だけを返し、人の ID は返さない。
const headers = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };
export async function GET(request: Request) {
  const deps = noahIntakeDependencies();
  let owner: string;
  try { owner = await deps.authenticate(request); } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return Response.json({ error: 'サインインしてください。' }, { status: 401, headers });
    return Response.json({ error: '集計を読み込めませんでした。再試行してください。' }, { status: 503, headers });
  }
  if (!deps.reviewers.includes(owner)) return Response.json({ error: '審査者だけが開けます。' }, { status: 403, headers });
  try { return Response.json(await noahStatsServer(), { headers }); }
  catch { return Response.json({ error: '集計を読み込めませんでした。再試行してください。' }, { status: 503, headers }); }
}
