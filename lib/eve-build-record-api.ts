/**
 * Eve の精度の、運営だけの口（作業票 295）。/api/eve/build-record。
 * GET: 最近 8 週の 4 つの数。POST: 「Eve の穴」を 1 行記録する（{ reason, note }）。
 * 設定 EVE_BUILD_RECORD が閉じている時・審査者でない人・サインインしていない人には、口があることも見せない（404）。
 * 書く操作の検査は、ほかの運営の口と同じ（同じ Origin・account の印・JSON・本文の大きさ）。表が無い D1（移行の前）では state: 'preparing'。
 */
import { boundedNoahBody } from './noah-bounded-body.ts';
import { noahCloudDigest } from './noah-cloud-contract.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import {
  EVE_BUILD_GAP_REASONS, EVE_BUILD_WEEK_MS, EVE_BUILD_WEEKS, eveBuildGapNoteProblem, eveBuildRecord, eveBuildWeekStart, eveBuildWeeks,
  type EveBuildEventRow, type EveBuildGapReason, type EveBuildWeek, type EveBuildWorkRow,
} from './eve-build-record.ts';

type Db = Pick<D1Database, 'prepare'>;
export type EveBuildRecordApiDependencies = {
  open: boolean;
  db: Db;
  now: () => number;
  authenticate: (request: Request) => Promise<string>;
  reviewers: string[];
};
export type EveBuildRecordView =
  | { schema: 'eve-build-record/1'; state: 'preparing' }
  | { schema: 'eve-build-record/1'; state: 'ready'; now: number; weeks: EveBuildWeek[] };

const NOT_FOUND = '見つかりません。';
const ROW_LIMIT = 50_000;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' } });

/** 表から、最近 8 週に関わる出来事と、出来た設計の仕事の時刻だけを読む（中身は読まない）。表が無ければ 'missing'。 */
export async function eveBuildRecordRead(db: Db, now: number): Promise<{ events: EveBuildEventRow[]; works: EveBuildWorkRow[] } | 'missing'> {
  const since = eveBuildWeekStart(now) - (EVE_BUILD_WEEKS - 1) * EVE_BUILD_WEEK_MS;
  let events: EveBuildEventRow[];
  try {
    const rows = await db.prepare(`SELECT design_id AS designId, kind, reason, at FROM eve_build_events
      WHERE design_id IN (SELECT design_id FROM eve_build_events WHERE at >= ?) ORDER BY at, id LIMIT ?`).bind(since, ROW_LIMIT)
      .all<{ designId: string; kind: EveBuildEventRow['kind']; reason: string | null; at: number }>();
    events = rows.results.map(row => ({ designId: row.designId, kind: row.kind, reason: row.reason, at: Number(row.at) }));
  } catch (error) {
    if (error instanceof Error && /no such table/i.test(error.message)) return 'missing';
    throw error;
  }
  const works = await db.prepare(`SELECT json_extract(payload,'$.noahRemote.cloud.personalAgentId') AS designId, json_extract(payload,'$.createdAt') AS createdAt
    FROM work_jobs WHERE json_extract(payload,'$.noahRemote.cloud.personalAgentId') IN (SELECT design_id FROM eve_build_events WHERE kind='built' AND at >= ?) LIMIT ?`)
    .bind(since, ROW_LIMIT).all<{ designId: string; createdAt: string | null }>();
  return {
    events,
    works: works.results.map(row => ({ designId: row.designId, at: row.createdAt ? Date.parse(row.createdAt) : NaN })).filter(row => Number.isFinite(row.at)),
  };
}

export function createEveBuildRecordApi(deps: EveBuildRecordApiDependencies) {
  return async (request: Request) => {
    try {
      if (!deps.open) return json({ error: NOT_FOUND }, 404);
      if (!['GET', 'POST'].includes(request.method)) return json({ error: '対応しない操作です。' }, 405);
      let owner: string | null = null;
      try {
        owner = await deps.authenticate(request);
      } catch (error) {
        if (!(error instanceof Error && error.message === 'UNAUTHORIZED')) throw error;
      }
      if (!owner || !deps.reviewers.includes(owner)) return json({ error: NOT_FOUND }, 404);
      if (request.method === 'GET') {
        const now = deps.now(), read = await eveBuildRecordRead(deps.db, now);
        if (read === 'missing') return json({ schema: 'eve-build-record/1', state: 'preparing' } satisfies EveBuildRecordView);
        return json({ schema: 'eve-build-record/1', state: 'ready', now, weeks: eveBuildWeeks(read.events, read.works, now) } satisfies EveBuildRecordView);
      }
      const url = new URL(request.url);
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: '同じ Noah から操作してください。' }, 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== await ownerScopeFor(owner)) return json({ error: 'アカウントが変わりました。読み直してください。' }, 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'JSONで操作してください。' }, 415);
      const body = JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, 2000))) as Record<string, unknown> | null;
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !['reason', 'note'].includes(key))) return json({ error: '理由と 1 行を確認してください。' }, 400);
      if (!(EVE_BUILD_GAP_REASONS as readonly unknown[]).includes(body.reason)) return json({ error: '理由を選んでください。' }, 400);
      const problem = eveBuildGapNoteProblem(body.note);
      if (problem) return json({ error: problem }, 400);
      const saved = await eveBuildRecord(deps.db, {
        kind: 'gap', ownerDigest: await noahCloudDigest(owner), designId: crypto.randomUUID(),
        reason: body.reason as EveBuildGapReason, note: (body.note as string).trim(),
      }, deps.now());
      if (!saved) return json({ error: '記録できませんでした。少し待ってから再試行してください。' }, 503);
      return json({ saved: true });
    } catch (error) {
      if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
      const status = error && typeof error === 'object' ? (error as { status?: unknown }).status : undefined;
      if (status === 413) return json({ error: '1 行が長すぎます。' }, 413);
      if (typeof status === 'number' && status >= 400 && status < 500) return json({ error: '理由と 1 行を確認してください。' }, 400);
      return json({ error: 'Eve の精度を読めませんでした。' }, 503);
    }
  };
}
