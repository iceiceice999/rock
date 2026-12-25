/**
 * 予測の賞の入口（作業票 287）。予測市場の入口 app/api/noah/point-market/route.ts の中で、?prizes=YYYY-MM の時に動く。
 * - GET ?prizes=YYYY-MM: その月の順位（上位 10 人。持ち主の印は出さない）と、本人の順位。
 * - POST ?prizes=YYYY-MM { action: 'prizes.preview', esimRevenueMinor? }: 運営だけ。計算して表に書く。渡さない。
 * - POST ?prizes=YYYY-MM { action: 'prizes.grant' }: 運営だけ。寄港日だけ。渡していない行に、ニューロン（計算枠の台帳）と
 *   たまご券を渡し、最後に granted_at を入れる。1 人分は 1 つの batch。2 回押しても 1 回。
 * 設定 NOAH_FORECAST_PRIZES が on でない時は、どれも 404（GET の市場の返事にも何も足さない）。
 */
import { akiraMonth, akiraMonthOf, akiraMonthStart } from './noah-akira.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-bounded-body.ts';
import { jstMonthEnd } from './noah-compute-pool-config.ts';
import type { PointsLedger } from './noah-compute-points.ts';
import { createNoahCharacterStore } from './noah-character-store.ts';
import {
  NOAH_NEURON_BILLING_YEN_PER_USD, noahForecastPrizeFor, noahForecastPrizes, noahForecastRanking, type NoahForecastRow,
} from './noah-forecast-prize.ts';
import { createNoahPortDay } from './noah-port-day.ts';

const DAY = 86_400_000;
const TOP = 10;
const MAX_REVENUE_MINOR = 1_000_000_000_000;

export type NoahForecastPrizeDeps = {
  /** NOAH_FORECAST_PRIZES が on の時だけ真。 */
  open: boolean;
  /** 運営（審査者）か。 */
  isOperator: (request: Request) => Promise<boolean>;
  /** 計算枠の台帳。計算枠が閉じている時は null（ニューロンのある賞は渡さず、残す）。 */
  ledger: Pick<PointsLedger, 'awardStatements'> | null;
  /** 持ち主の印 → 持ち主。見つからない印は、地図に入れない（その人は賞から外す）。 */
  resolveOwners: (scopes: readonly string[]) => Promise<Map<string, string>>;
  /** こどもの登録の人か（作業票 286 が入るまでの口。既定は、だれもこどもでない）。 */
  isChild?: (ownerId: string) => Promise<boolean>;
  yenPerUsd?: number;
  /** 寄港日の種（NOAH_PORT_DAY_SEED）。無い・短い時は、寄港日が来ないので、賞を渡せない。 */
  portDaySeed?: string | null;
};

type Sql = (statement: string, ...args: (string | number | null)[]) => D1PreparedStatement;
type Helpers = {
  db: Pick<D1Database, 'prepare' | 'batch'>;
  sql: Sql;
  now: () => number;
  /** 予測市場の答え合わせ（今ある物）。 */
  settle: (agent: string, at: number, scope: string | null) => Promise<void>;
  /** その Agent の関係者か（今ある canTrade が偽になる条件と同じ）。 */
  isRelated: (agent: string, ownerId: string) => Promise<boolean>;
};
type PrizeRow = { month: string; owner_scope: string; rank: number; gain_milli: number; neurons: number; egg_tickets: number; value_minor: number; granted_at: number | null };
type OwnerTotals = NoahForecastRow & { agents: Set<string> };

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' };
const respond = (body: object, status = 200) => Response.json(body, { status, headers });

function monthAfter(month: string) {
  return akiraMonthOf(akiraMonthStart(month) + 32 * DAY);
}
export function noahForecastMonth(value: unknown): string | null {
  try { return akiraMonth(value); } catch { return null; }
}

export function createNoahForecastPrizeHandler(deps: NoahForecastPrizeDeps, helpers: Helpers) {
  const { sql, db, now } = helpers;
  const yenPerUsd = deps.yenPerUsd ?? NOAH_NEURON_BILLING_YEN_PER_USD;
  const isChild = deps.isChild ?? (async () => false);
  const eggs = createNoahCharacterStore(db);
  const portDay = createNoahPortDay({ seed: deps.portDaySeed, db });

  /** その月に結果が出た市場（答え合わせの時刻がその月の中で、はい・いいえの出た物。無効は数えない）の、人ごとの合計。 */
  async function totals(month: string) {
    const start = akiraMonthStart(month), end = akiraMonthStart(monthAfter(month));
    const rows = (await sql(`SELECT o.owner_scope AS owner, o.agent_ref AS agent, m.outcome AS outcome,
        SUM(o.cost_milli) AS cost, SUM(CASE WHEN o.side='yes' THEN o.quantity ELSE 0 END) AS yes,
        SUM(CASE WHEN o.side='no' THEN o.quantity ELSE 0 END) AS no, COUNT(*) AS trades, MIN(o.placed_at) AS firstAt
      FROM noah_point_orders o JOIN noah_point_markets m ON m.agent_ref=o.agent_ref AND m.month=o.month
      WHERE m.resolves_at>=? AND m.resolves_at<? AND m.outcome IN ('yes','no')
      GROUP BY o.owner_scope, o.agent_ref, o.month`, start, end)
      .all<{ owner: string; agent: string; outcome: 'yes' | 'no'; cost: number; yes: number; no: number; trades: number; firstAt: number }>()).results;
    const byOwner = new Map<string, OwnerTotals>();
    for (const row of rows) {
      // 今ある残高の式（noah-point-market-api.ts の balance）と同じ: 当たった 1 口は 1,000 ミリポイント。
      const gain = (row.outcome === 'yes' ? row.yes : row.no) * 1000 - row.cost;
      const item = byOwner.get(row.owner) ?? { owner: row.owner, gainMilli: 0, trades: 0, firstAt: row.firstAt, agents: new Set<string>() };
      item.gainMilli += gain; item.trades += row.trades; item.firstAt = Math.min(item.firstAt, row.firstAt); item.agents.add(row.agent);
      byOwner.set(row.owner, item);
    }
    return [...byOwner.values()];
  }

  /** 関係者・こども・持ち主の分からない人を外す。 */
  async function screened(rows: OwnerTotals[]) {
    const owners = await deps.resolveOwners(rows.map((row) => row.owner));
    const out: NoahForecastRow[] = [];
    for (const row of rows) {
      const ownerId = owners.get(row.owner);
      let excluded = !ownerId;
      if (ownerId && await isChild(ownerId)) excluded = true;
      if (ownerId && !excluded) for (const agent of row.agents) if (await helpers.isRelated(agent, ownerId)) { excluded = true; break; }
      out.push({ owner: row.owner, gainMilli: row.gainMilli, trades: row.trades, firstAt: row.firstAt, excluded });
    }
    return { rows: out, owners };
  }

  const stored = async (month: string) => (await sql(`SELECT month,owner_scope,rank,gain_milli,neurons,egg_tickets,value_minor,granted_at
    FROM noah_forecast_prizes WHERE month=? ORDER BY rank`, month).all<PrizeRow>()).results;

  /** 画面の 1 行（市場の GET に足す）。表に行があれば表から、無ければ今の順位（関係者などを外す前）と候補の賞。 */
  async function line(scope: string | null, at: number) {
    const month = akiraMonthOf(at);
    const rows = await stored(month);
    if (rows.length) {
      const mine = scope ? rows.find((row) => row.owner_scope === scope) : undefined;
      return { month, provisional: false, rank: mine?.rank ?? null, first: { neurons: rows[0].neurons, eggTickets: rows[0].egg_tickets } };
    }
    const ranking = noahForecastRanking(await totals(month));
    return { month, provisional: true, rank: scope ? ranking.find((row) => row.owner === scope)?.rank ?? null : null, first: noahForecastPrizeFor(1) };
  }

  async function view(month: string, scope: string | null) {
    const rows = await stored(month);
    if (rows.length) {
      const mine = scope ? rows.find((row) => row.owner_scope === scope) : undefined;
      const shape = (row: PrizeRow) => ({ rank: row.rank, gainMilli: row.gain_milli, neurons: row.neurons, eggTickets: row.egg_tickets });
      return { open: true, month, state: rows.every((row) => row.granted_at !== null) ? 'granted' : 'previewed',
        top: rows.slice(0, TOP).map(shape), me: mine ? { ...shape(mine), granted: mine.granted_at !== null } : null };
    }
    const ranking = noahForecastRanking(await totals(month));
    const shape = (row: { rank: number; gainMilli: number }) => ({ rank: row.rank, gainMilli: row.gainMilli, ...noahForecastPrizeFor(row.rank) });
    const mine = scope ? ranking.find((row) => row.owner === scope) : undefined;
    return { open: true, month, state: 'live', top: ranking.slice(0, TOP).map(shape), me: mine ? { ...shape(mine), granted: false } : null };
  }

  async function preview(month: string, input: Record<string, unknown>, at: number) {
    const revenue = input.esimRevenueMinor ?? 0;
    if (!Number.isSafeInteger(revenue) || (revenue as number) < 0 || (revenue as number) > MAX_REVENUE_MINOR) return respond({ error: 'invalid_revenue' }, 400);
    const start = akiraMonthStart(month), end = akiraMonthStart(monthAfter(month));
    if (at < end) return respond({ error: 'month_open' }, 409);
    if ((await stored(month)).some((row) => row.granted_at !== null)) return respond({ error: 'already_granted' }, 409);
    // 答え合わせのまだの市場を、先に答え合わせする（今ある settle。書くのは結果だけ）。
    const due = (await sql(`SELECT DISTINCT agent_ref FROM noah_point_markets WHERE outcome IS NULL AND resolves_at>=? AND resolves_at<? AND resolves_at<=?`,
      start, end, at).all<{ agent_ref: string }>()).results;
    for (const row of due) await helpers.settle(row.agent_ref, at, null);
    const left = await sql(`SELECT COUNT(*) AS n FROM noah_point_markets WHERE outcome IS NULL AND resolves_at>=? AND resolves_at<?`, start, end).first<{ n: number }>();
    if (left?.n) return respond({ error: 'unsettled' }, 409);
    const { rows } = await screened(await totals(month));
    const result = noahForecastPrizes(noahForecastRanking(rows), { esimRevenueMinor: revenue as number, yenPerUsd });
    const noneGranted = 'NOT EXISTS(SELECT 1 FROM noah_forecast_prizes WHERE month=? AND granted_at IS NOT NULL)';
    const statements = [sql(`DELETE FROM noah_forecast_prizes WHERE month=? AND ${noneGranted}`, month, month)];
    for (let index = 0; index < result.prizes.length; index += 12) {
      const chunk = result.prizes.slice(index, index + 12);
      statements.push(sql(`INSERT INTO noah_forecast_prizes(month,owner_scope,rank,gain_milli,neurons,egg_tickets,value_minor,created_at)
        SELECT column1,column2,column3,column4,column5,column6,column7,column8 FROM (VALUES ${chunk.map(() => '(?,?,?,?,?,?,?,?)').join(',')})
        WHERE ${noneGranted}`,
      ...chunk.flatMap((prize) => [month, prize.owner, prize.rank, prize.gainMilli, prize.neurons, prize.eggTickets, prize.valueMinor, at]), month));
    }
    await db.batch(statements);
    const written = await stored(month);
    if (written.some((row) => row.granted_at !== null)) return respond({ error: 'already_granted' }, 409);
    return respond({ month, previewed: true, esimRevenueMinor: revenue, yenPerUsd, capMinor: result.capMinor, totalMinor: result.totalMinor,
      prizes: written.map((row) => ({ rank: row.rank, neurons: row.neurons, eggTickets: row.egg_tickets, valueMinor: row.value_minor })) });
  }

  async function grant(month: string, at: number) {
    // 渡せるのは、その月を締めた後の寄港日（forMonth）と、それより後の寄港日。種が無い時は、いつも断る。
    const today = await portDay.today(at);
    const first = today && await portDay.forMonth(month, at);
    if (!first || at < first.opensAt) return respond({ error: 'not_port_day' }, 409);
    const rows = await stored(month);
    if (!rows.length) return respond({ error: 'not_previewed' }, 409);
    const waiting = rows.filter((row) => row.granted_at === null);
    const owners = waiting.some((row) => row.egg_tickets > 0) ? await deps.resolveOwners(waiting.map((row) => row.owner_scope)) : new Map<string, string>();
    const ref = `forecast-prize:${month}`;
    let granted = 0;
    const held: { rank: number; reason: string }[] = [];
    for (const row of waiting) {
      const ownerId = owners.get(row.owner_scope);
      if (row.neurons > 0 && !deps.ledger) { held.push({ rank: row.rank, reason: 'ledger_closed' }); continue; }
      if (row.egg_tickets > 0 && !ownerId) { held.push({ rank: row.rank, reason: 'owner_unknown' }); continue; }
      // 1 人分を 1 つの batch で。どの文も「この行が、読んだ数のまま、まだ渡していない」時だけ効く。granted_at は最後。
      const still = `EXISTS(SELECT 1 FROM noah_forecast_prizes WHERE month=? AND owner_scope=? AND granted_at IS NULL AND neurons=? AND egg_tickets=?)`;
      const bind = [month, row.owner_scope, row.neurons, row.egg_tickets];
      const statements = [];
      if (row.neurons > 0) statements.push(...deps.ledger!.awardStatements({
        id: crypto.randomUUID(), owner: row.owner_scope, amount: row.neurons, ref, expiresAt: jstMonthEnd(at, 1), now: at,
      }, { sql: still, bind }));
      if (row.egg_tickets > 0) statements.push(...eggs.eggTicketGrantStatements({
        owner: ownerId!, count: row.egg_tickets, ref, nonce: crypto.randomUUID(), now: at,
      }, { sql: still, bind }));
      statements.push(sql(`UPDATE noah_forecast_prizes SET granted_at=? WHERE month=? AND owner_scope=? AND granted_at IS NULL AND neurons=? AND egg_tickets=?`,
        at, ...bind));
      const results = await db.batch(statements);
      if (results[results.length - 1]?.meta.changes === 1) granted++;
    }
    const after = await stored(month);
    return respond({ month, granted, alreadyGranted: rows.length - waiting.length, held,
      remaining: after.filter((row) => row.granted_at === null).length });
  }

  return {
    line: (scope: string | null, at: number) => line(scope, at),
    async handle(request: Request, scope: string | null): Promise<Response> {
      if (!deps.open) return respond({ error: 'not_found' }, 404);
      const url = new URL(request.url);
      const month = noahForecastMonth(url.searchParams.get('prizes'));
      if (!month) return respond({ error: 'invalid_month' }, 400);
      try {
        if (request.method === 'GET') return respond(await view(month, scope));
        if (request.method !== 'POST') return respond({ error: 'method' }, 405);
        if (request.headers.get('origin') !== url.origin || !await deps.isOperator(request)) return respond({ error: 'forbidden' }, 403);
        if (!request.headers.get('content-type')?.startsWith('application/json')) return respond({ error: 'invalid_request' }, 415);
        const input: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, 1024)));
        if (!input || typeof input !== 'object' || Array.isArray(input)) return respond({ error: 'invalid_request' }, 400);
        const body = input as Record<string, unknown>;
        const at = now();
        if (body.action === 'prizes.preview') return await preview(month, body, at);
        if (body.action === 'prizes.grant') return await grant(month, at);
        return respond({ error: 'invalid_action' }, 400);
      } catch (error) {
        if (error instanceof SyntaxError || error instanceof TypeError) return respond({ error: 'invalid_request' }, 400);
        if (error instanceof NoahAgentError) return respond({ error: 'invalid_request' }, error.status);
        return respond({ error: 'unavailable' }, 503);
      }
    },
  };
}
