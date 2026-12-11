/**
 * Noah の予測リーグの段 2（codex/tasks/224 の 4 章）。入口 GET・POST /api/noah/league。設計: docs/noah/agent-market.md の 8 章。
 *
 * - お金を賭けない。賭け金・景品・換金・持分・注文の入口と列は無い。動くのは、記録と、称号（読む時に計算する）だけ。
 * - 開くのは、NOAH_FORECAST_LEAGUE=on の時だけ。使えるのは、審査者と、試す人の一覧 NOAH_FORECAST_ALLOW の人だけ。ほかの人には 404。
 * - 当てる物は、次の月の「名義に入る額」（lib/noah-title-market.ts の帳簿を読む所と同じ数）。締め切りは、その前の月の最後の日の 23:59:59（日本時間）。
 * - みんなの見込みは、審査者にだけ返す（GET ?crowd）。一般の返事には入れない（質問表の Q48 の答えの後に決めるため）。評価額には入れない。
 * - 答え合わせは、定期の呼び出しを作らず、入口を読んだ時に、締まった月の分を採点する（今のファンドと同じやり方）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-bounded-body.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import type { AkiraRules } from './noah-akira-config.ts';
import { akiraAgentRef, akiraMonthOf, akiraMonthStart, type AkiraRealm } from './noah-akira.ts';
import { createNoahAkiraStore } from './noah-akira-store.ts';
import { createNoahAkiraTitle } from './noah-akira-title.ts';
import { createNoahTitleMarket, type NoahAgentFactsPort } from './noah-title-market.ts';
import { eveFundQuantiles, eveFundScore, type EveFundQuantiles } from './eve-fund.ts';
import {
  noahLeagueCounted, noahLeagueCrowd, noahLeagueDeadline, noahLeaguePick, noahLeagueRank, noahLeagueSkill, NOAH_LEAGUE_RULES, type NoahLeagueChoice,
} from './noah-forecast-league.ts';

export const NOAH_LEAGUE_TABLE = 'noah_league_forecasts';
/** 称号の 3 段のしきい（順位の数）。候補。名前と数は本人が決める（作業票 224 の 6 章）。 */
export const NOAH_LEAGUE_TIERS = [0.05, 0.15, 0.3] as const;
/** みんなの見込みを評価額の候補にしてよいかの条件（設計書の 8.5）。審査者の画面に出すだけ。 */
const CROWD_GATE = { months: 6, agents: 30 } as const;
const LIST_MAX = 100;
const NOTICE = 'これは、お金を賭けない予測です。当たっても、お金や物は、もらえません。';

export type NoahLeagueFlags = { open: boolean; allow: readonly string[] };
export function parseNoahLeagueFlags(env: Record<string, string | undefined>): NoahLeagueFlags {
  const allow = (env.NOAH_FORECAST_ALLOW ?? '').split(',').map((id) => id.trim()).filter((id) => id.length >= 1 && id.length <= 256);
  return { open: env.NOAH_FORECAST_LEAGUE === 'on', allow };
}

export type NoahLeagueDependencies = {
  db: D1Database; now: () => number; uuid?: () => string;
  authenticate: (request: Request) => Promise<string>;
  reviewers: string[];
  flags: NoahLeagueFlags;
  /** 名義の数を読むための、アキラ決済の設定と realm。 */
  rules: AkiraRules; realm: AkiraRealm;
  agentFacts?: NoahAgentFactsPort | null;
};

type Row = {
  id: string; agent_ref: string; month: string; forecaster: string; choice: string; p10_yen: number; p50_yen: number; p90_yen: number;
  base_p10_yen: number; base_p50_yen: number; base_p90_yen: number; counted: number; created_at: number; state: 'open' | 'resolved';
  actual_yen: number | null; hit: number | null; error_yen: number | null; pinball_yen: number | null; base_pinball_yen: number | null;
};

const HEADERS = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: HEADERS });
const NOT_FOUND = '見つかりません。';

const nextMonth = (month: string) => {
  const [year, number] = month.split('-').map(Number);
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`;
};

export function createNoahLeagueApi(deps: NoahLeagueDependencies) {
  const { db } = deps;
  const now = () => deps.now();
  const uuid = deps.uuid ?? (() => crypto.randomUUID());
  const store = createNoahAkiraStore({ db, now, rules: deps.rules, realm: deps.realm, uuid: deps.uuid });
  const title = createNoahAkiraTitle(store, { db, now, uuid: deps.uuid });
  const market = createNoahTitleMarket(store, title, { db, now, uuid: deps.uuid, facts: deps.agentFacts ?? null });
  const all = async <T>(query: string, ...args: unknown[]) => (await db.prepare(query).bind(...args).all<T>()).results ?? [];
  const run = async (query: string, ...args: unknown[]) => Number((await db.prepare(query).bind(...args).run()).meta?.changes ?? 0);

  async function ready() {
    const rows = await all<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name=?", NOAH_LEAGUE_TABLE);
    return rows.length === 1 && (await store.ready());
  }

  /** 対象の Agent の、締まった月の名義に入った額（照合待ちの月は入れない）。 */
  async function months(agentRef: string, until = now()) {
    const income = await market.income(agentRef, until);
    return { list: income.months.map((month) => ({ month: month.month, titleMinor: month.titleYen })), pending: income.pendingMonths };
  }

  /** 締まった月の予測を採点する（読んだ時に。定期の呼び出しは作らない）。 */
  async function resolveDue() {
    const current = akiraMonthOf(now());
    const due = await all<Row>("SELECT * FROM noah_league_forecasts WHERE state='open' AND month<? ORDER BY month LIMIT 200", current);
    const cache = new Map<string, Awaited<ReturnType<typeof months>>>();
    for (const row of due) {
      if (akiraMonthStart(nextMonth(row.month)) > now()) continue;
      let data = cache.get(row.agent_ref);
      if (!data) cache.set(row.agent_ref, (data = await months(row.agent_ref)));
      if (data.pending.includes(row.month)) continue;
      const actual = data.list.find((month) => month.month === row.month)?.titleMinor ?? 0;
      const mine = eveFundScore({ p10Yen: row.p10_yen, p50Yen: row.p50_yen, p90Yen: row.p90_yen }, actual);
      const base = eveFundScore({ p10Yen: row.base_p10_yen, p50Yen: row.base_p50_yen, p90Yen: row.base_p90_yen }, actual);
      await run(
        `UPDATE noah_league_forecasts SET state='resolved', actual_yen=?, hit=?, error_yen=?, pinball_yen=?, base_pinball_yen=?, resolved_at=?
          WHERE id=? AND state='open'`,
        actual, mine.hit ? 1 : 0, mine.errorYen, mine.pinballYen, base.pinballYen, now(), row.id,
      );
    }
  }

  const skillOf = (row: Row) => (row.pinball_yen === null || row.base_pinball_yen === null ? null : noahLeagueSkill(row.pinball_yen, row.base_pinball_yen));

  /** 対象の Agent（締まった月が 3 か月以上・棚に載っている）。 */
  async function agents(selectedRef?: string) {
    const refs = selectedRef
      ? await all<{ agent_ref: string }>('SELECT DISTINCT agent_ref FROM noah_akira_titles WHERE realm=? AND agent_ref=?', deps.realm, selectedRef)
      : await all<{ agent_ref: string }>('SELECT DISTINCT agent_ref FROM noah_akira_titles WHERE realm=? ORDER BY agent_ref LIMIT ?', deps.realm, LIST_MAX);
    const target = nextMonth(akiraMonthOf(now()));
    const out = [];
    for (const { agent_ref: agentRef } of refs) {
      const data = await months(agentRef);
      if (data.list.length < NOAH_LEAGUE_RULES.minMonths) continue;
      const facts = deps.agentFacts ? await deps.agentFacts.agent(agentRef).catch(() => null) : null;
      if (!facts?.onShelf) continue;
      const values = data.list.map((month) => month.titleMinor);
      out.push({
        agentRef, name: facts.name, months: data.list.slice(-12), month: target, deadline: noahLeagueDeadline(target),
        picks: { up: noahLeaguePick(values, 'up'), flat: noahLeaguePick(values, 'flat'), down: noahLeaguePick(values, 'down') },
      });
    }
    return out;
  }

  async function mine(scope: string, agentRef?: string) {
    const rows = agentRef
      ? await all<Row>('SELECT * FROM noah_league_forecasts WHERE forecaster=? AND agent_ref=? ORDER BY created_at DESC LIMIT 100', scope, agentRef)
      : await all<Row>('SELECT * FROM noah_league_forecasts WHERE forecaster=? ORDER BY created_at DESC LIMIT 100', scope);
    const skills = rows.filter((row) => row.state === 'resolved' && row.counted === 1).map(skillOf).filter((skill): skill is number => skill !== null);
    const rank = noahLeagueRank(skills);
    const tier = NOAH_LEAGUE_TIERS.filter((line) => rank >= line).length;
    return {
      forecasts: rows.map((row) => ({
        id: row.id, agentRef: row.agent_ref, month: row.month, choice: row.choice, p10Yen: row.p10_yen, p50Yen: row.p50_yen, p90Yen: row.p90_yen,
        counted: row.counted === 1, state: row.state, actualYen: row.actual_yen, hit: row.hit === null ? null : row.hit === 1, skill: skillOf(row),
      })),
      rank: { score: Math.round(rank * 1000) / 1000, count: skills.length, tier },
    };
  }

  /** 数えない人（設計書の 8.4）。人の印（owner scope）で比べる。 */
  async function parties(agentRef: string) {
    const owner = await store.titleOwner(agentRef);
    const facts = deps.agentFacts ? await deps.agentFacts.agent(agentRef).catch(() => null) : null;
    const trades = await all<{ seller_owner_id: string; buyer_owner_id: string | null; invited_owner_id: string | null }>(
      "SELECT seller_owner_id, buyer_owner_id, invited_owner_id FROM noah_akira_trades WHERE realm=? AND agent_ref=? AND state NOT IN ('done', 'cancelled')",
      deps.realm, agentRef,
    );
    const ids = trades.flatMap((trade) => [trade.seller_owner_id, trade.buyer_owner_id, trade.invited_owner_id]).filter((id): id is string => !!id);
    return {
      owner: owner ? await ownerScopeFor(owner) : null,
      unitMakers: facts?.maker ? [await ownerScopeFor(facts.maker)] : [],
      dealParties: await Promise.all(ids.map((id) => ownerScopeFor(id))),
    };
  }

  async function forecast(owner: string, reviewer: boolean, input: Record<string, unknown>) {
    const keys = Object.keys(input);
    const numbers = input.choice === 'numbers';
    const allowed = numbers ? ['action', 'agentRef', 'choice', 'p10Yen', 'p50Yen', 'p90Yen'] : ['action', 'agentRef', 'choice'];
    if (keys.some((key) => !allowed.includes(key)) || allowed.some((key) => !keys.includes(key))) throw new NoahAgentError('操作の項目を確認してください。');
    if (typeof input.agentRef !== 'string') throw new NoahAgentError('Agent を確かめてください。');
    const agentRef = akiraAgentRef(input.agentRef.trim());
    const target = (await agents()).find((agent) => agent.agentRef === agentRef);
    if (!target) throw new NoahAgentError('この Agent は、まだ予測の対象ではありません。', 409);
    const deadline = target.deadline;
    if (deadline === null || now() > deadline) throw new NoahAgentError('締め切りを過ぎました。', 409);
    let quantiles: EveFundQuantiles | null;
    if (numbers) quantiles = eveFundQuantiles({ p10Yen: input.p10Yen, p50Yen: input.p50Yen, p90Yen: input.p90Yen });
    else if (input.choice === 'up' || input.choice === 'flat' || input.choice === 'down') quantiles = target.picks[input.choice as NoahLeagueChoice];
    else throw new NoahAgentError('出し方を確かめてください。');
    if (!quantiles) throw new NoahAgentError('3 つの数を、低め ≦ 真ん中 ≦ 高め の円の整数で入れてください。');
    const base = target.picks.flat;
    if (!base) throw new NoahAgentError('この Agent は、まだ予測の対象ではありません。', 409);
    const scope = await ownerScopeFor(owner);
    const counted = noahLeagueCounted({ forecaster: scope, operator: reviewer }, await parties(agentRef));
    try {
      await run(
        `INSERT INTO noah_league_forecasts (id, agent_ref, month, forecaster, choice, p10_yen, p50_yen, p90_yen, base_p10_yen, base_p50_yen, base_p90_yen, counted, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        uuid(), agentRef, target.month, scope, input.choice, quantiles.p10Yen, quantiles.p50Yen, quantiles.p90Yen,
        base.p10Yen, base.p50Yen, base.p90Yen, counted ? 1 : 0, now(),
      );
    } catch {
      throw new NoahAgentError('この Agent のこの月には、もう予測を出しています。', 409);
    }
    return mine(scope);
  }

  /**
   * みんなの見込み（審査者だけ）。Agent と月ごと。重みは、その人のこれまでのうまさの平均（0 より下は 0）。
   * 設計書の 8.5 の条件（6 か月以上・30 体以上で、みんなの見込みの誤差が、式の見込みより小さい）を満たしたかも返す。評価額には渡さない。
   */
  async function crowd() {
    const rows = await all<Row>('SELECT * FROM noah_league_forecasts ORDER BY month DESC LIMIT 5000');
    const skillByPerson = new Map<string, number[]>();
    for (const row of rows) {
      const skill = row.state === 'resolved' && row.counted === 1 ? skillOf(row) : null;
      if (skill !== null) skillByPerson.set(row.forecaster, [...(skillByPerson.get(row.forecaster) ?? []), skill]);
    }
    const personSkill = (person: string) => {
      const list = skillByPerson.get(person) ?? [];
      return list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
    };
    const groups = new Map<string, Row[]>();
    for (const row of rows) groups.set(`${row.agent_ref}\n${row.month}`, [...(groups.get(`${row.agent_ref}\n${row.month}`) ?? []), row]);
    const items = [];
    const errors = { crowd: [] as number[], formula: [] as number[] };
    const resolvedMonths = new Set<string>(), resolvedAgents = new Set<string>();
    for (const [key, list] of groups) {
      const [agentRef, month] = key.split('\n');
      const value = noahLeagueCrowd(list.map((row) => ({ forecaster: row.forecaster, p50Yen: row.p50_yen, skill: personSkill(row.forecaster), counted: row.counted === 1 })));
      const resolved = list.find((row) => row.state === 'resolved');
      items.push({ agentRef, month, crowdYen: value, forecasts: list.length, counted: list.filter((row) => row.counted === 1).length, actualYen: resolved?.actual_yen ?? null });
      if (value !== null && resolved && resolved.actual_yen !== null) {
        errors.crowd.push(Math.abs(resolved.actual_yen - value));
        errors.formula.push(Math.abs(resolved.actual_yen - resolved.base_p50_yen));
        resolvedMonths.add(month); resolvedAgents.add(agentRef);
      }
    }
    const mean = (values: number[]) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null);
    const crowdError = mean(errors.crowd), formulaError = mean(errors.formula);
    return {
      items,
      gate: {
        months: resolvedMonths.size, agents: resolvedAgents.size, crowdErrorYen: crowdError, formulaErrorYen: formulaError,
        met: resolvedMonths.size >= CROWD_GATE.months && resolvedAgents.size >= CROWD_GATE.agents && crowdError !== null && formulaError !== null && crowdError < formulaError,
      },
    };
  }

  return async (request: Request) => {
    try {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: '対応しない操作です。' }, 405);
      let owner: string | null = null;
      try {
        owner = await deps.authenticate(request);
      } catch (error) {
        if (!(error instanceof Error && error.message === 'UNAUTHORIZED')) throw error;
      }
      const reviewer = !!owner && deps.reviewers.includes(owner);
      if (!deps.flags.open || !owner || (!reviewer && !deps.flags.allow.includes(owner)) || !(await ready())) return json({ error: NOT_FOUND }, 404);
      const url = new URL(request.url);
      if (request.method === 'GET') {
        await resolveDue();
        if (url.searchParams.has('crowd')) return reviewer ? json(await crowd()) : json({ error: NOT_FOUND }, 404);
        const requested = url.searchParams.get('agentRef');
        const agentRef = requested === null ? undefined : akiraAgentRef(requested);
        const ownerScope = await ownerScopeFor(owner);
        return json({ notice: NOTICE, agents: await agents(agentRef), ...(await mine(ownerScope, agentRef)), ownerScope });
      }
      if (request.headers.get('origin') !== url.origin) return json({ error: '同じNoahから操作してください。' }, 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== await ownerScopeFor(owner)) return json({ error: 'アカウントが変わりました。再読込してください。' }, 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'JSONで操作してください。' }, 415);
      const input: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, 2048)));
      if (!input || typeof input !== 'object' || Array.isArray(input) || (input as { action?: unknown }).action !== 'forecast') throw new NoahAgentError('操作を確かめてください。');
      return json({ notice: NOTICE, ...(await forecast(owner, reviewer, input as Record<string, unknown>)) });
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
      return json({ error: '予測の記録を確認できません。少し待ってから再試行してください。' }, 503);
    }
  };
}
