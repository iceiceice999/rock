/**
 * リンクのページの市場の数（W-eve-link-page-8・R-eve-link-page-06）。運営の人だけが、Eye の「運転」で見る。
 * 週ごと（月曜始まり・日本時間）に、ページの数だけを出す: 作られたページ・外から開かれたページ・Agent が使われたページ。
 * 表は今の noah_link_page_stats。サーバーの中だけで使う名前を 2 つ足す（だれでも送れる口 isNoahLinkStatsItem は、どちらも通さない）。
 * - `made`: 初めて名前を決めた時に、ページ 1 つにつき 1 回だけ。
 * - `open`: ページの持ち主でない人が開いた時。
 * 返すのは週と数だけ。ページの名前・持ち主・見た人は返さない。目標の数字は置かない。
 */
import { noahLinkStatsDay } from './noah-link-page.ts';
import { isMissingTable } from './noah-link-page-stats.ts';

type Database = Pick<D1Database, 'prepare'>;
const DAY = 24 * 60 * 60 * 1000;
export const NOAH_LINK_MADE_ITEM = 'made';
export const NOAH_LINK_OPEN_ITEM = 'open';
/** 出す週の数（候補）。今週を含む。 */
export const NOAH_LINK_MARKET_WEEKS = 8;

/** used は、数える設定が閉じている・表が無い時は null（画面は「準備中」）。 */
export type NoahLinkMarketWeek = { week: string; made: number; opened: number; used: number | null };

/** その日の週の始まり（月曜。日本時間）。 */
export function noahLinkWeekStart(now: number) {
  const day = new Date(`${noahLinkStatsDay(now)}T00:00:00Z`);
  return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
}

/** 初めてページを作った事を 1 回だけ残す。同じ持ち主の 2 回目は、日が違っても増えない。表が無い時は何もしない。 */
export async function recordNoahLinkPageMade(db: Database, ownerHash: string, now = Date.now()) {
  try {
    await db.prepare(`INSERT INTO noah_link_page_stats (owner_hash, day, item, count)
      SELECT ?, ?, '${NOAH_LINK_MADE_ITEM}', 1 WHERE NOT EXISTS (SELECT 1 FROM noah_link_page_stats WHERE owner_hash = ? AND item = '${NOAH_LINK_MADE_ITEM}')`)
      .bind(ownerHash, noahLinkStatsDay(now), ownerHash).run();
  } catch (error) { if (!isMissingTable(error)) throw error; }
}

/** 新しい週から順に。数が 0 の週も出す。表が無い時は null。 */
export async function readNoahLinkMarket(db: Database, now: number, usesReady: boolean): Promise<NoahLinkMarketWeek[] | null> {
  const start = Date.parse(`${noahLinkWeekStart(now)}T00:00:00Z`);
  const weeks = Array.from({ length: NOAH_LINK_MARKET_WEEKS }, (_, index) => new Date(start - index * 7 * DAY).toISOString().slice(0, 10));
  try {
    const { results } = await db.prepare(`SELECT date(day, 'weekday 0', '-6 days') AS week,
        COUNT(DISTINCT CASE WHEN item = '${NOAH_LINK_MADE_ITEM}' THEN owner_hash END) AS made,
        COUNT(DISTINCT CASE WHEN item = '${NOAH_LINK_OPEN_ITEM}' THEN owner_hash END) AS opened,
        COUNT(DISTINCT CASE WHEN item GLOB 'used:*' THEN owner_hash END) AS used
      FROM noah_link_page_stats
      WHERE day >= ? AND count > 0 AND (item IN ('${NOAH_LINK_MADE_ITEM}', '${NOAH_LINK_OPEN_ITEM}') OR item GLOB 'used:*')
      GROUP BY week`).bind(weeks.at(-1)).all<{ week: string; made: number; opened: number; used: number }>();
    const found = new Map(results.map(row => [row.week, row]));
    return weeks.map(week => {
      const row = found.get(week);
      return { week, made: row?.made ?? 0, opened: row?.opened ?? 0, used: usesReady ? row?.used ?? 0 : null };
    });
  } catch (error) { if (isMissingTable(error)) return null; throw error; }
}

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });

/** GET /api/noah/link-page/market。運営の人でなければ、DB に触らずに断る。 */
export function createNoahLinkMarketApi(deps: {
  operator: (request: Request) => Promise<boolean>; read: () => Promise<NoahLinkMarketWeek[] | null>;
}) {
  return async (request: Request) => {
    if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
    try {
      if (!await deps.operator(request)) return json({ error: 'forbidden' }, 403);
      return json({ weeks: await deps.read() });
    } catch { return json({ error: 'unavailable' }, 503); }
  };
}
