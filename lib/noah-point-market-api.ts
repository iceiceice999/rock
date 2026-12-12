import { detectPointMarketBurst, POINT_MARKET_BURST_MS, POINT_MARKET_PAUSE_MS, type RecentPointFlow } from './noah-point-market-safety.ts';
import { akiraMonthOf, akiraMonthStart } from './noah-akira.ts';
import { boundedNoahBody } from './noah-bounded-body.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { POINT_MARKET_FIRST_COMPLETIONS, POINT_MARKET_MONTHLY_COMPLETIONS, POINT_MARKET_POSITION_LIMIT, pointMarketProbability, pointMarketQuote } from './noah-point-market.ts';

const GRANT_MILLI = 1_000_000;
const CLOSE_BUFFER = 86_400_000;
const DAY = 86_400_000;

type Identity = { owner: string; order: string };
type Market = { agent_ref: string; month: string; opens_at: number; closes_at: number; resolves_at: number; outcome: 'yes' | 'no' | 'void' | null };
type Position = { yes: number; no: number; revision: number; volumeMilli?: number };
type Trade = { id: string; month: string; side: 'yes' | 'no'; quantity: number; revision: number; costMilli: number };

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' };
function respond(body: object, status = 200) { return Response.json(body, { status, headers }); }

function monthAfter(month: string) {
  return akiraMonthOf(akiraMonthStart(month) + 32 * DAY);
}

export function createNoahPointMarketApi(deps: {
  db: D1Database;
  authenticate: () => Promise<Identity | null>;
  now?: () => number;
}) {
  const { db, authenticate, now = Date.now } = deps;
  const sql = (statement: string, ...args: (string | number | null)[]) => db.prepare(statement).bind(...args);
  const balance = `SELECT COALESCE((SELECT grant_milli FROM noah_point_accounts WHERE owner_scope=?),0) -
    COALESCE((SELECT SUM(CASE
      WHEN totals.outcome='void' THEN 0
      WHEN totals.outcome='yes' THEN totals.cost - totals.yes * 1000
      WHEN totals.outcome='no' THEN totals.cost - totals.no * 1000
      ELSE MAX(totals.cost,0) END)
    FROM (SELECT m.outcome, SUM(o.cost_milli) AS cost,
      SUM(CASE WHEN o.side='yes' THEN o.quantity ELSE 0 END) AS yes,
      SUM(CASE WHEN o.side='no' THEN o.quantity ELSE 0 END) AS no
      FROM noah_point_orders o JOIN noah_point_markets m
        ON m.agent_ref=o.agent_ref AND m.month=o.month
      WHERE o.owner_scope=? GROUP BY o.agent_ref,o.month) totals),0) AS available`;

  function finishedPeople(agent: string, start: number, end: number) {
    return sql(`SELECT COUNT(DISTINCT a.owner_id) AS n
      FROM noah_connections c JOIN noah_asks a ON a.connection_id=c.id AND a.owner_id=c.owner_id
      JOIN work_jobs w ON w.id=a.work_id AND w.user_id=a.owner_id
      WHERE c.family_key=? AND a.state='succeeded' AND a.finished_at>=? AND a.finished_at<?`,
      agent, start, end).first<{ n: number }>();
  }

  async function settle(agent: string, at: number, scope: string | null) {
    const overdue = await sql(`SELECT * FROM noah_point_markets m WHERE m.outcome IS NULL AND m.resolves_at<=?
      AND (m.agent_ref=? OR EXISTS(SELECT 1 FROM noah_point_orders o WHERE o.owner_scope=? AND o.agent_ref=m.agent_ref AND o.month=m.month))
      ORDER BY m.resolves_at LIMIT 12`, at, agent, scope).all<Market>();
    for (const row of overdue.results) {
      const observed = await finishedPeople(row.agent_ref, akiraMonthStart(row.month), row.resolves_at);
      const outcome = observed === null ? 'void' : observed.n >= POINT_MARKET_MONTHLY_COMPLETIONS ? 'yes' : 'no';
      await sql(`UPDATE noah_point_markets SET outcome=?,resolved_at=?
        WHERE agent_ref=? AND month=? AND outcome IS NULL AND resolves_at<=?`,
        outcome, at, row.agent_ref, row.month, at).run();
    }
  }

  function positions(agent: string, month: string, scope?: string) {
    return (scope ? sql(`SELECT COALESCE(SUM(CASE WHEN side='yes' THEN quantity ELSE 0 END),0) AS yes,
      COALESCE(SUM(CASE WHEN side='no' THEN quantity ELSE 0 END),0) AS no, COUNT(*) AS revision
      FROM noah_point_orders WHERE agent_ref=? AND month=? AND owner_scope=?`, agent, month, scope)
      : sql(`SELECT COALESCE(SUM(CASE WHEN side='yes' THEN quantity ELSE 0 END),0) AS yes,
      COALESCE(SUM(CASE WHEN side='no' THEN quantity ELSE 0 END),0) AS no, COUNT(*) AS revision,
      COALESCE(SUM(ABS(cost_milli)),0) AS volumeMilli
      FROM noah_point_orders WHERE agent_ref=? AND month=?`, agent, month)).first<Position>();
  }

  async function pauseUntil(agent: string, month: string, at: number) {
    const pause = await sql(`SELECT resumes_at FROM noah_point_market_pauses
      WHERE agent_ref=? AND month=? AND detected_at<=? AND resumes_at>?
      ORDER BY detected_at DESC LIMIT 1`, agent, month, at, at).first<{ resumes_at: number }>();
    return pause?.resumes_at ?? null;
  }

  async function recentFlow(agent: string, month: string, at: number) {
    return (await sql(`SELECT owner_scope scope,
      SUM(CASE WHEN side='yes' THEN quantity ELSE 0 END) yes,
      SUM(CASE WHEN side='no' THEN quantity ELSE 0 END) no,
      SUM(ABS(quantity)) volume FROM noah_point_orders
      WHERE agent_ref=? AND month=? AND placed_at>?
      GROUP BY owner_scope`, agent, month, at - POINT_MARKET_BURST_MS).all<RecentPointFlow>()).results;
  }

  async function participation(agent: string, month: string) {
    const summary = await sql(`SELECT COUNT(*) AS holders,
      COALESCE(MAX(units),0) AS largest, COALESCE(SUM(units),0) AS total
      FROM (SELECT SUM(quantity) AS units FROM noah_point_orders
        WHERE agent_ref=? AND month=? GROUP BY owner_scope HAVING SUM(quantity)>0)`, agent, month)
      .first<{ holders: number; largest: number; total: number }>();
    const holders = summary?.holders ?? 0;
    return { holders, concentrated: !!summary?.total && summary.largest * 2 >= summary.total };
  }

  async function probabilityHistory(market: Market) {
    const rows = (await sql(`SELECT date(placed_at / 1000, 'unixepoch', '+9 hours') AS day,
      SUM(CASE WHEN side='yes' THEN quantity ELSE 0 END) AS yes,
      SUM(CASE WHEN side='no' THEN quantity ELSE 0 END) AS no
      FROM noah_point_orders WHERE agent_ref=? AND month=?
      GROUP BY day ORDER BY day`, market.agent_ref, market.month).all<{ day: string; yes: number; no: number }>()).results;
    let yes = 0;
    let no = 0;
    return rows.map((row) => {
      yes += row.yes;
      no += row.no;
      return { day: row.day, probability: pointMarketProbability(yes, no) };
    });
  }

  const related = `SELECT 1 FROM noah_intake_families WHERE id=? AND claimed_by=?
    UNION ALL SELECT 1 FROM sky_tool_packages WHERE tool_id=? AND user_id=?
    UNION ALL SELECT 1 FROM noah_akira_titles AS t WHERE t.agent_ref=? AND t.owner_id=?
    UNION ALL SELECT 1 FROM noah_akira_trades WHERE agent_ref=? AND state NOT IN ('done','cancelled')
      AND ? IN (seller_owner_id,buyer_owner_id,invited_owner_id)`;
  const relatedArgs = (agent: string, owner: string) => [agent, owner, agent, owner, agent, owner, agent, owner];

  async function openMarket(agent: string, at: number) {
    const current = akiraMonthOf(at);
    const month = monthAfter(current);
    const closes = akiraMonthStart(month);
    const market = await sql('SELECT * FROM noah_point_markets WHERE agent_ref=? AND month=?', agent, month).first<Market>();
    if (market) return market;
    if (at >= closes - CLOSE_BUFFER) return null;
    const hasMarket = await sql('SELECT 1 FROM noah_point_markets WHERE agent_ref=? LIMIT 1', agent).first();
    const monthStart = akiraMonthStart(current);
    const previous = hasMarket
      ? await finishedPeople(agent, monthStart - 30 * DAY, monthStart)
      : await finishedPeople(agent, 0, at);
    if (!previous || previous.n < (hasMarket ? POINT_MARKET_MONTHLY_COMPLETIONS : POINT_MARKET_FIRST_COMPLETIONS)) return null;
    await sql(`INSERT INTO noah_point_markets(agent_ref,month,opens_at,closes_at,resolves_at) VALUES(?,?,?,?,?)
      ON CONFLICT(agent_ref,month) DO NOTHING`, agent, month, at, closes, akiraMonthStart(monthAfter(month))).run();
    return sql('SELECT * FROM noah_point_markets WHERE agent_ref=? AND month=?', agent, month).first<Market>();
  }

  function parseTrade(value: unknown): Trade | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const o = value as Trade;
    if (Object.keys(value).length !== 6 || typeof o.id !== 'string' || !/^[0-9a-f-]{36}$/u.test(o.id)
      || typeof o.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/u.test(o.month)
      || (o.side !== 'yes' && o.side !== 'no') || !Number.isSafeInteger(o.quantity) || !o.quantity || Math.abs(o.quantity) > 100
      || !Number.isSafeInteger(o.revision) || o.revision < 0 || !Number.isSafeInteger(o.costMilli)) return null;
    return o;
  }

  return async (request: Request) => {
    const url = new URL(request.url);
    const agent = url.searchParams.get('agentRef');
    if (!agent || agent.length > 400 || Array.from(agent).some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127)) return respond({ error: 'invalid_agent' }, 400);
    try {
      const listed = await sql(`SELECT 1 FROM noah_intake_families WHERE id=? AND listed=1 AND hidden_at IS NULL AND withdrawn_at IS NULL`, agent).first();
      if (!listed) return respond({ error: 'not_listed' }, 404);
      const identity = await authenticate();
      const scope = identity ? await ownerScopeFor(identity.owner) : null;
      const at = now();
      if (request.method === 'GET') {
        await settle(agent, at, scope);
        await openMarket(agent, at);
        const markets = (await sql(`SELECT * FROM noah_point_markets WHERE agent_ref=? ORDER BY month DESC LIMIT 3`, agent).all<Market>()).results;
        const account = scope ? await sql('SELECT grant_milli FROM noah_point_accounts WHERE owner_scope=?', scope).first() : null;
        const available = scope && account ? (await sql(balance, scope, scope).first<{ available: number }>())?.available : null;
        const conflict = identity ? await sql(related, ...relatedArgs(agent, identity.owner)).first() : null;
        return respond({ ownerScope: scope, canTrade: !!identity && !conflict, availableMilli: scope ? available ?? GRANT_MILLI : null,
          markets: await Promise.all(markets.map(async (market) => {
            const [totals, held, history, marketParticipation, pausedUntil] = await Promise.all([
              positions(agent, market.month), scope ? positions(agent, market.month, scope) : null, probabilityHistory(market), participation(agent, market.month),
              pauseUntil(agent, market.month, at),
            ]);
            return { month: market.month, opensAt: market.opens_at, volumeMilli: totals?.volumeMilli ?? 0, closesAt: market.closes_at, resolvesAt: market.resolves_at, outcome: market.outcome,
              open: !market.outcome && at < market.closes_at && pausedUntil === null, pausedUntil, yes: totals?.yes ?? 0, no: totals?.no ?? 0, revision: totals?.revision ?? 0,
              heldYes: held?.yes ?? 0, heldNo: held?.no ?? 0, threshold: POINT_MARKET_MONTHLY_COMPLETIONS, history, participation: marketParticipation };
          })),
        });
      }
      if (request.method !== 'POST') return respond({ error: 'method' }, 405);
      if (!identity || !scope || request.headers.get('origin') !== url.origin || request.headers.get(OWNER_SCOPE_HEADER) !== scope) return respond({ error: 'authorization' }, 403);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return respond({ error: 'invalid_order' }, 400);
      const order = parseTrade(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, 1024))));
      if (!order) return respond({ error: 'invalid_order' }, 400);
      await settle(agent, at, scope);
      const exists = await sql('SELECT agent_ref,month,side,quantity,cost_milli FROM noah_point_orders WHERE owner_scope=? AND id=?', scope, order.id)
        .first<{ agent_ref: string; month: string; side: string; quantity: number; cost_milli: number }>();
      if (exists) {
        if (exists.agent_ref !== agent || exists.month !== order.month || exists.side !== order.side || exists.quantity !== order.quantity || exists.cost_milli !== order.costMilli) return respond({ error: 'conflict' }, 409);
        return respond({ recorded: true });
      }
      const market = await sql('SELECT * FROM noah_point_markets WHERE agent_ref=? AND month=?', agent, order.month).first<Market>();
      if (!market || market.outcome || at >= market.closes_at) return respond({ error: 'quote_changed' }, 409);
      const pausedUntil = await pauseUntil(agent, order.month, at);
      if (pausedUntil !== null) return respond({ error: 'market_paused', pausedUntil }, 409);

      const totals = await positions(agent, order.month);
      if (!totals || totals.revision !== order.revision) return respond({ error: 'quote_changed' }, 409);
      const cost = pointMarketQuote(totals.yes, totals.no, order.side, order.quantity);
      if (cost !== order.costMilli || Math.abs(cost) > Math.abs(order.quantity) * 1000) return respond({ error: 'quote_changed' }, 409);
      const line = await ownerScopeFor(`point-market-esim:${identity.order}`);
      const fresh = now();
      const risk = detectPointMarketBurst(totals, await recentFlow(agent, order.month, fresh), {
        scope, yes: order.side === 'yes' ? order.quantity : 0, no: order.side === 'no' ? order.quantity : 0, volume: Math.abs(order.quantity),
      });
      // A pause and an order use identical admission checks. The revision and pause checks run inside the write transaction.
      const allowed = `EXISTS(SELECT 1 FROM noah_point_accounts WHERE owner_scope=?)
        AND EXISTS(SELECT 1 FROM noah_point_markets WHERE agent_ref=? AND month=? AND outcome IS NULL AND closes_at>?)
        AND EXISTS(SELECT 1 FROM noah_intake_families WHERE id=? AND listed=1 AND hidden_at IS NULL AND withdrawn_at IS NULL)
        AND NOT EXISTS (${related})
        AND (SELECT COUNT(*) FROM noah_point_orders WHERE agent_ref=? AND month=?)=?
        AND NOT EXISTS(SELECT 1 FROM noah_point_market_pauses WHERE agent_ref=? AND month=? AND resumes_at>?)
        AND (SELECT COALESCE(SUM(quantity),0) FROM noah_point_orders WHERE agent_ref=? AND month=? AND owner_scope=? AND side=?)+? >=0
        AND (? < 0 OR (SELECT COALESCE(SUM(quantity),0) FROM noah_point_orders
          WHERE agent_ref=? AND month=? AND owner_scope=?)+? <= ?)
        AND (${balance}) >= MAX(?,0)`;
      const bindings = [scope, agent, order.month, fresh, agent, ...relatedArgs(agent, identity.owner),
        agent, order.month, order.revision, agent, order.month, fresh, agent, order.month, scope, order.side,
        order.quantity, order.quantity, agent, order.month, scope, order.quantity, POINT_MARKET_POSITION_LIMIT, scope, scope, cost];
      const resume = Math.min(fresh + POINT_MARKET_PAUSE_MS, market.closes_at);
      const statement = risk
        ? sql(`INSERT INTO noah_point_market_pauses
            (agent_ref,month,detected_at,resumes_at,order_revision,aligned_accounts,movement_bps)
            SELECT ?,?,?,?,?,?,? WHERE ${allowed}`,
          agent, order.month, fresh, resume, order.revision, risk.alignedAccounts, risk.movementBps, ...bindings)
        : sql(`INSERT INTO noah_point_orders(id,owner_scope,agent_ref,month,side,quantity,cost_milli,placed_at)
            SELECT ?,?,?,?,?,?,?,? WHERE ${allowed} ON CONFLICT(owner_scope,id) DO NOTHING`,
          order.id, scope, agent, order.month, order.side, order.quantity, cost, fresh, ...bindings);
      const result = await db.batch([
        sql('INSERT OR IGNORE INTO noah_point_accounts(owner_scope,line_scope,grant_milli) VALUES(?,?,?)', scope, line, GRANT_MILLI),
        statement,
      ]);
      if (result[1]?.meta.changes && risk) return respond({ error: 'market_paused', pausedUntil: resume }, 409);
      if (!result[1]?.meta.changes) {
        const concurrentPause = await pauseUntil(agent, order.month, now());
        return concurrentPause === null ? respond({ error: 'order_not_recorded' }, 409)
          : respond({ error: 'market_paused', pausedUntil: concurrentPause }, 409);
      }
      return respond({ recorded: true });
    } catch (error) {
      if (error instanceof SyntaxError) return respond({ error: 'invalid_order' }, 400);
      return respond({ error: 'unavailable' }, 503);
    }
  };
}
