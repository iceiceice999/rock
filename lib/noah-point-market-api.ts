import { akiraMonthOf, akiraMonthStart } from './noah-akira.ts';
import { boundedNoahBody } from './noah-bounded-body.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { POINT_MARKET_GRANT_MILLI, POINT_MARKET_MIN_PEOPLE, pointMarketHistory, pointMarketHolders, pointMarketQuote } from './noah-point-market.ts';
import { createNoahForecastPrizeHandler, type NoahForecastPrizeDeps } from './noah-forecast-prize-api.ts';
import { NOAH_MARKET_PHASE_ERROR, noahMarketOrderAllowed, type NoahMarketPhase } from './noah-market-phase.ts';

const MIN_PEOPLE = POINT_MARKET_MIN_PEOPLE;
const GRANT_MILLI = POINT_MARKET_GRANT_MILLI;
const CLOSE_BUFFER = 86_400_000;
const DAY = 86_400_000;

type Identity = { owner: string; order: string };
type Market = { agent_ref: string; month: string; opens_at: number; closes_at: number; resolves_at: number; outcome: 'yes' | 'no' | 'void' | null };
type Position = { yes: number; no: number; revision: number };
type Trade = { id: string; month: string; side: 'yes' | 'no'; quantity: number; revision: number; costMilli: number };
type OrderLine = { owner_scope: string; side: 'yes' | 'no'; quantity: number; cost_milli: number; placed_at: number };
type RelatedRow = { agentRef: string; name: string | null; yes: number; no: number };
const ACTIVITY = 20;
const RELATED = 3;

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' };
function respond(body: object, status = 200) { return Response.json(body, { status, headers }); }

function monthAfter(month: string) {
  return akiraMonthOf(akiraMonthStart(month) + 32 * DAY);
}

export function createNoahPointMarketApi(deps: {
  db: D1Database;
  authenticate: () => Promise<Identity | null>;
  now?: () => number;
  /** 予測の賞（作業票 287）。無い時・open が偽の時は、今の予測市場のまま（返事に何も足さない）。 */
  prizes?: NoahForecastPrizeDeps;
  /**
   * 売り買いの段階（作業票 297。lib/noah-market-phase.ts）。入口（app/api/noah/point-market/route.ts）は、切り替え NOAH_MARKET_PHASE から渡す（未設定は 1）。
   * 1 の時は、新しい買う注文を 409（market-phase）で断る。手放す注文と、前に記録した同じ注文の確かめは通す。渡さない時は 2（この関数だけを試す時の、今までの動き）。
   */
  phase?: NoahMarketPhase;
  /** 試算の評価額を一般の人に見せる設定（作業票 274 の 1.3）が開いているか。偽の時は、返事に何も足さない。 */
  worth?: boolean;
}) {
  const { db, authenticate, now = Date.now, phase = 2 } = deps;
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
      const outcome = observed === null ? 'void' : observed.n >= MIN_PEOPLE ? 'yes' : 'no';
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
      COALESCE(SUM(CASE WHEN side='no' THEN quantity ELSE 0 END),0) AS no, COUNT(*) AS revision
      FROM noah_point_orders WHERE agent_ref=? AND month=?`, agent, month)).first<Position>();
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
    if (!previous || previous.n < (hasMarket ? MIN_PEOPLE : 1)) return null;
    await sql(`INSERT INTO noah_point_markets(agent_ref,month,opens_at,closes_at,resolves_at) VALUES(?,?,?,?,?)
      ON CONFLICT(agent_ref,month) DO NOTHING`, agent, month, at, closes, akiraMonthStart(monthAfter(month))).run();
    return sql('SELECT * FROM noah_point_markets WHERE agent_ref=? AND month=?', agent, month).first<Market>();
  }

  /**
   * 受付中の市場がある、ほかの掲載 Agent（task 276 の 5.1）。注文の多い順、同じなら agent_ref の順に 3 件まで。
   * 名前は、詳細と同じく、系列の代表の候補の名前（lib/noah-intake-store.ts の ROW と同じ結び方）。読めない時は agentRef。
   */
  async function relatedMarkets(agent: string, at: number) {
    try {
      const rows = (await sql(`SELECT m.agent_ref AS agentRef, c.name AS name,
          COALESCE(SUM(CASE WHEN o.side='yes' THEN o.quantity ELSE 0 END),0) AS yes,
          COALESCE(SUM(CASE WHEN o.side='no' THEN o.quantity ELSE 0 END),0) AS no
        FROM noah_point_markets m
        JOIN noah_intake_families f ON f.id=m.agent_ref AND f.listed=1 AND f.hidden_at IS NULL AND f.withdrawn_at IS NULL
        LEFT JOIN noah_intake_candidates c ON c.id=f.representative_id
        LEFT JOIN noah_point_orders o ON o.agent_ref=m.agent_ref AND o.month=m.month
        WHERE m.agent_ref<>? AND m.outcome IS NULL AND m.closes_at>?
        GROUP BY m.agent_ref, m.month ORDER BY COUNT(o.id) DESC, m.agent_ref LIMIT 12`, agent, at).all<RelatedRow>()).results;
      const seen = new Set<string>();
      return rows.filter((row) => !seen.has(row.agentRef) && !!seen.add(row.agentRef)).slice(0, RELATED)
        .map((row) => ({ agentRef: row.agentRef, name: row.name || row.agentRef, yes: row.yes, no: row.no }));
    } catch { return []; }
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

  const prizes = deps.prizes ? createNoahForecastPrizeHandler(deps.prizes, {
    db, sql, now, settle,
    isRelated: async (agent, owner) => !!await sql(related, ...relatedArgs(agent, owner)).first(),
  }) : null;
  const prizesOpen = !!deps.prizes?.open;

  return async (request: Request) => {
    const url = new URL(request.url);
    if (url.searchParams.has('prizes')) {
      if (!prizes || !prizesOpen) return respond({ error: 'not_found' }, 404);
      try {
        const identity = await authenticate();
        return await prizes.handle(request, identity ? await ownerScopeFor(identity.owner) : null);
      } catch { return respond({ error: 'unavailable' }, 503); }
    }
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
        const markets = (await sql(`SELECT * FROM noah_point_markets WHERE agent_ref=? ORDER BY month DESC LIMIT 12`, agent).all<Market>()).results;
        const account = scope ? await sql('SELECT grant_milli FROM noah_point_accounts WHERE owner_scope=?', scope).first() : null;
        const available = scope && account ? (await sql(balance, scope, scope).first<{ available: number }>())?.available : null;
        const conflict = identity ? await sql(related, ...relatedArgs(agent, identity.owner)).first() : null;
        return respond({ ownerScope: scope, canTrade: !!identity && !conflict, availableMilli: scope ? available ?? GRANT_MILLI : null,
          markets: await Promise.all(markets.map(async (market) => {
            const totals = await positions(agent, market.month);
            const held = scope ? await positions(agent, market.month, scope) : null;
            // 読むだけの項目（task 276 の 5.1）。持ち主の印と注文の ID は、返事に入れない。
            const lines = (await sql(`SELECT owner_scope,side,quantity,cost_milli,placed_at FROM noah_point_orders
              WHERE agent_ref=? AND month=? ORDER BY placed_at, rowid`, agent, market.month).all<OrderLine>()).results;
            const flow = lines.map((line) => ({ side: line.side, quantity: line.quantity, placedAt: line.placed_at }));
            return { month: market.month, closesAt: market.closes_at, resolvesAt: market.resolves_at, outcome: market.outcome,
              open: !market.outcome && at < market.closes_at, yes: totals?.yes ?? 0, no: totals?.no ?? 0, revision: totals?.revision ?? 0,
              heldYes: held?.yes ?? 0, heldNo: held?.no ?? 0, threshold: MIN_PEOPLE,
              opensAt: market.opens_at, orders: lines.length,
              volumeMilli: lines.reduce((sum, line) => sum + Math.abs(line.cost_milli), 0),
              history: pointMarketHistory(market.opens_at, flow, Math.min(at, market.closes_at)),
              holders: pointMarketHolders(lines.map((line) => ({ ...line, placedAt: line.placed_at, owner: line.owner_scope }))),
              activity: lines.slice(-ACTIVITY).reverse().map((line) => ({ side: line.side, quantity: line.quantity, costMilli: line.cost_milli, placedAt: line.placed_at })) };
          })),
          related: await relatedMarkets(agent, at),
          // 予測の賞の 1 行（作業票 287）。設定が閉じている時は、この項目を返さない。読めない時も返さない。
          ...(deps.worth ? { worth: true } : {}),
          ...(prizes && prizesOpen ? await prizes.line(scope, at).then((line) => ({ prizes: line }), () => ({})) : {}),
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
      // 第 1 段階は、買う注文を記録しない（同じ注文の確かめは上で済ませた。記録済みの注文は、そのまま recorded を返す）。
      if (!noahMarketOrderAllowed(phase, order.quantity)) return respond({ error: NOAH_MARKET_PHASE_ERROR }, 409);
      const market = await sql('SELECT * FROM noah_point_markets WHERE agent_ref=? AND month=?', agent, order.month).first<Market>();
      const totals = await positions(agent, order.month);
      if (!market || market.outcome || at >= market.closes_at || !totals || totals.revision !== order.revision) return respond({ error: 'quote_changed' }, 409);
      const cost = pointMarketQuote(totals.yes, totals.no, order.side, order.quantity);
      if (cost !== order.costMilli || Math.abs(cost) > Math.abs(order.quantity) * 1000) return respond({ error: 'quote_changed' }, 409);
      const line = await ownerScopeFor(`point-market-esim:${identity.order}`);
      const fresh = now();
      const result = await db.batch([
        sql('INSERT OR IGNORE INTO noah_point_accounts(owner_scope,line_scope,grant_milli) VALUES(?,?,?)', scope, line, GRANT_MILLI),
        sql(`INSERT INTO noah_point_orders(id,owner_scope,agent_ref,month,side,quantity,cost_milli,placed_at)
          SELECT ?,?,?,?,?,?,?,? WHERE
          EXISTS(SELECT 1 FROM noah_point_accounts WHERE owner_scope=?)
          AND EXISTS(SELECT 1 FROM noah_point_markets WHERE agent_ref=? AND month=? AND outcome IS NULL AND closes_at>?)
          AND EXISTS(SELECT 1 FROM noah_intake_families WHERE id=? AND listed=1 AND hidden_at IS NULL AND withdrawn_at IS NULL)
          AND NOT EXISTS (${related})
          AND (SELECT COUNT(*) FROM noah_point_orders WHERE agent_ref=? AND month=?)=?
          AND (SELECT COALESCE(SUM(quantity),0) FROM noah_point_orders WHERE agent_ref=? AND month=? AND owner_scope=? AND side=?)+? >=0
          AND (${balance}) >= MAX(?,0)
          ON CONFLICT(owner_scope,id) DO NOTHING`,
          order.id,scope,agent,order.month,order.side,order.quantity,cost,fresh,scope,
          agent,order.month,fresh,agent,...relatedArgs(agent,identity.owner),agent,order.month,order.revision,
          agent,order.month,scope,order.side,order.quantity,scope,scope,cost),
      ]);
      if (!result[1]?.meta.changes) return respond({ error: 'order_not_recorded' }, 409);
      return respond({ recorded: true });
    } catch (error) {
      if (error instanceof SyntaxError) return respond({ error: 'invalid_order' }, 400);
      return respond({ error: 'unavailable' }, 503);
    }
  };
}
