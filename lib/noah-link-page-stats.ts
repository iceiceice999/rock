/**
 * リンクのページの数（task 233 の手順 5）。表は drizzle/0075_noah_link_page_stats.sql の noah_link_page_stats。
 * 保存するのは owner_hash・day・item・count だけ。IP・Cookie・User-Agent・Referer は、受け取っても保存しない。
 * 表がまだ無い時（本番で移行を当てる前）は、数えずに静かに戻る。頁の表示は、この表に頼らない。
 */
import { isLikelyBot, isNoahLinkStatsItem, noahLinkStatsDay, parseNoahLinkHandle } from './noah-link-page.ts';
import type { NoahLinkStatsRow } from './noah-link-page-view.ts';

type Database = Pick<D1Database, 'prepare'>;

/** 1 つの住所につき、1 分に数える上限（数を水増しされないようにする）。 */
export const NOAH_LINK_HITS_PER_MINUTE = 600;
/** 名前の空きの確かめは、1 人 1 分に 30 回まで。 */
export const NOAH_LINK_HANDLE_CHECKS_PER_MINUTE = 30;

/** 表が無い（移行の前）ことを示す D1 の誤り。 */
export function isMissingTable(error: unknown) {
  return error instanceof Error && /no such table/i.test(error.message);
}

/**
 * 今ある回数の制限の表（sky_remote_ai_rate_limits。lib/csv-request-limit.ts と同じ型）で、1 分ごとに数える。
 * 上限の中なら true。表が無い・読めない時は、数えずに true（制限は守りの補助で、名前の確かめや頁を止めない）。
 */
export async function withinMinuteLimit(db: Database, subject: string, route: string, limit: number, now = Date.now()) {
  const duration = 60_000;
  const window = Math.floor(now / duration) * duration;
  try {
    const row = await db.prepare(`INSERT INTO sky_remote_ai_rate_limits
      (user_id, route, window_started_at, request_count) VALUES (?, ?, ?, 1)
      ON CONFLICT(user_id, route) DO UPDATE SET
        window_started_at = excluded.window_started_at,
        request_count = CASE WHEN sky_remote_ai_rate_limits.window_started_at = excluded.window_started_at
          THEN sky_remote_ai_rate_limits.request_count + 1 ELSE 1 END
      RETURNING request_count AS count`).bind(subject, route, window).first<{ count: number }>();
    return !row || row.count <= limit;
  } catch { return true; }
}

/** 1 回数える。表が無い時は何もしない。 */
export async function recordNoahLinkHit(db: Database, ownerHash: string, item: string, now = Date.now()) {
  try {
    await db.prepare(`INSERT INTO noah_link_page_stats (owner_hash, day, item, count) VALUES (?, ?, ?, 1)
      ON CONFLICT(owner_hash, day, item) DO UPDATE SET count = noah_link_page_stats.count + 1`).bind(ownerHash, noahLinkStatsDay(now), item).run();
    return true;
  } catch (error) {
    if (isMissingTable(error)) return false;
    throw error;
  }
}

/** 30 日分の行。表が無い時は null（画面は「準備中」と出す）。 */
export async function readNoahLinkStatsRows(db: Database, ownerHash: string, now = Date.now()): Promise<NoahLinkStatsRow[] | null> {
  try {
    const from = noahLinkStatsDay(now - 29 * 24 * 60 * 60 * 1000);
    const rows = await db.prepare(`SELECT day, item, count FROM noah_link_page_stats WHERE owner_hash = ? AND day >= ? ORDER BY day`)
      .bind(ownerHash, from).all<NoahLinkStatsRow>();
    return rows.results;
  } catch (error) {
    if (isMissingTable(error)) return null;
    throw error;
  }
}

type HitDependencies = {
  db: () => Database;
  /** 名前から、今の頁の持ち主（ハッシュ）と、数えてよい物の名前を返す。頁が無ければ null。 */
  readPage: (handle: string) => Promise<{ owner?: string; ownerHash: string; countable: ReadonlySet<string> } | null>;
  /** 開いた人の番号（サインインしていない人は null）。持ち主かどうかをその場で比べるだけで、残さない。無い時は `open` を数えない。 */
  viewer?: (request: Request) => Promise<string | null>;
  now?: () => number;
};

const noContent = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

/**
 * POST /api/noah/link-page/hit。本文は { handle, item }。返すのは、いつも 204 だけ（数えたかどうかを外に見せない）。
 * 機械・ほかのサイトから・頁に無い物・1 分の上限を超えた分・表が無い時は、数えない。例外を外に出さない。
 */
export function createNoahLinkPageHitApi(deps: HitDependencies) {
  return async (request: Request) => {
    try {
      if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
      if (isLikelyBot(request.headers.get('user-agent')) || request.headers.get('sec-fetch-site') === 'cross-site') return noContent();
      const text = await request.text();
      if (text.length > 512) return noContent();
      const body = JSON.parse(text) as unknown;
      if (!body || typeof body !== 'object' || Array.isArray(body)) return noContent();
      const { handle: input, item } = body as Record<string, unknown>;
      const handle = parseNoahLinkHandle(input);
      if (typeof handle !== 'string' || !isNoahLinkStatsItem(item)) return noContent();
      const page = await deps.readPage(handle);
      if (!page || !page.countable.has(item)) return noContent();
      const now = deps.now?.() ?? Date.now();
      const db = deps.db();
      if (!await withinMinuteLimit(db, page.ownerHash, 'noah-link:hit', NOAH_LINK_HITS_PER_MINUTE, now)) return noContent();
      await recordNoahLinkHit(db, page.ownerHash, item, now);
      // 外から開かれたページの数（lib/noah-link-market.ts の NOAH_LINK_OPEN_ITEM）。持ち主が自分で開いた分は入れない。
      if (item === 'view' && deps.viewer && await deps.viewer(request) !== page.owner) await recordNoahLinkHit(db, page.ownerHash, 'open', now);
      return noContent();
    } catch { return noContent(); }
  };
}
