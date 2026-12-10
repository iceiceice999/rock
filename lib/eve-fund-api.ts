/**
 * Eve のファンドの、運営の入口（審査者だけ）。GET・POST /api/noah/fund。指示書 4.11。
 * GET: Agent ごとの見込み・実績・帳簿の値（PAPER）・予測と答え合わせ・Agent に結び付かない入金。
 * POST: { action: 'forecast', agentId, version, basis: 'expectation' } … 過去の数だけで作る既定の予測を記録する。
 *       { action: 'forecast', agentId, version, basis: 'person', p10Yen, p50Yen, p90Yen, note? } … 審査者が自分の数で記録する。
 *       { action: 'judge' } … 判定の日を過ぎた予測を答え合わせする（保留の物は open のまま残す）。
 * 賭け金・景品・換金・持分・入金・出金・参加の操作は無い（設計の PAPER・NO_DEPOSITS）。書き込みの検査は、ほかの Noah の入口と同じ。
 */
import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import type { AvailabilityView } from './noah-agent-availability.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { eveCombinationCatalog, eveCombinationFile } from './eve-combination-catalog.ts';
import { EVE_DAY_MS, eveAgentRevenue, eveJstMonthRange, evePersonMonths, type EveAgentRevenue, type EveRevenueWork } from './eve-fund-revenue.ts';
import {
  EVE_FUND_FORECAST_DAYS,
  EVE_FUND_MODE,
  EVE_FUND_PAPER_RESERVE_YEN,
  EVE_FUND_RULE,
  EVE_FUND_SETTLE_DAYS,
  eveFundBaseline,
  eveFundCalibration,
  eveFundExpectation,
  eveFundForecastWindow,
  eveFundJudge,
  eveFundMonths,
  eveFundQuantiles,
  eveFundValuation,
  type EveFundExpectation,
  type EveFundMonth,
  type EveFundQuantiles,
  type EveFundValuation,
} from './eve-fund.ts';
import { createEveFundStore, EVE_FUND_LIMITS, type EveFundDependencies, type EveFundFirstEarnings, type EveFundForecastRow } from './eve-fund-store.ts';
import { teikibinMonthOf } from './noah-teikibin.ts';
import { eveCatalogLineage } from './eve-agent-lineage-catalog.ts';
import {
  NOAH_WORTH_RULES_V1, noahMonthlyNet, noahPedigreeValuation, noahValuationBacktest,
  type NoahBacktestSummary, type NoahMonthlyNet, type NoahPedigreeEntry, type NoahValuationInput,
} from './noah-agent-valuation.ts';
import { NOAH_RECORD_EMPTY, noahCensus, noahEarnedGear, noahRarity, noahTraits, noahValuation, type NoahRarity, type NoahTrait, type NoahValuation } from './noah-agent-worth.ts';
import { noahPhenotype } from './noah-creature.ts';
import { noahGenomesFromLineage } from './noah-genome-lineage.ts';

export type EveFundApiDependencies = EveFundDependencies & {
  authenticate: (request: Request) => Promise<string>;
  reviewers: string[];
};

/** 接続の状態（見せるだけ）。none: 提供元の接続の記録が無い。 */
export type EveFundRuntime = AvailabilityView['status'] | 'none';

export type EveFundAgentView = {
  agentId: string;
  version: number;
  title: string;
  author: string;
  runtime: EveFundRuntime;
  expectation: EveFundExpectation;
  months: EveFundMonth[];
  recent: EveAgentRevenue & { from: number; to: number };
  valuation: EveFundValuation;
  baseline: EveFundQuantiles | null;
  /** 試算の評価額（審査者だけ。task 203 の段 1）。この Agent の全部の版を合わせた数。 */
  worth: EveFundWorthView;
};

/**
 * 試算の評価額（審査者だけ。codex/tasks/203 の 3.4・3.6）。帳簿の値（今までに確かめた額）とは別の数（これからの見込み × 年数）。
 * whole ＝「Agent 全体の純収益から」。title ＝「名義に入る額から」（売買に使う方）。アキラ決済の帳簿の保存が無い間は null（0 円ではない）。
 */
export type EveFundWorthView = {
  /** 締まった月ごとの純収入（全部の版。古い順）と、照合待ちで並べていない月。 */
  months: string[];
  netYen: number[];
  pendingMonths: string[];
  whole: NoahValuation;
  /** 親からの見込み（血の割合）。 */
  pedigree: NoahPedigreeEntry[];
  title: NoahValuation | null;
  /** title が null の理由（画面にそのまま出す）。 */
  titleNote: string | null;
  /** 持ち主の手間の記録があるか。無い時は、手間を引いていない。 */
  laborRecorded: boolean;
  /** 検算。v2 ＝ 今の式（第 2 版）、v1 ＝ 第 1 版の決まり。v2Worse は、第 2 版のピンボール損失の平均が、第 1 版より大きい時に真。 */
  backtest: { v2: NoahBacktestSummary; v1: NoahBacktestSummary; naive: NoahBacktestSummary; v2Worse: boolean | null };
  /** 珍しさ（お金の数には足さない）。遺伝子の記録が無い時は null。 */
  rarity: Pick<NoahRarity, 'bits' | 'first'> & { parts: Pick<NoahRarity['parts'][number], 'label' | 'value' | 'bits'>[] } | null;
};

/** 名義に入る額の元（アキラ決済の帳簿の保存。task 211）が、まだ無い。 */
const TITLE_NOTE = 'まだ記録がありません（アキラ決済の帳簿の保存が、まだありません。0 円ではありません）。';

export type EveFundForecastView = EveFundQuantiles & {
  id: string;
  agentId: string;
  version: number;
  title: string;
  basis: 'expectation' | 'person';
  startAt: number;
  endAt: number;
  judgeAt: number;
  createdAt: number;
  note: string;
  byMe: boolean;
  /** open: 期日の前。waiting: 遅れて届く証憑を待つ間。held: 保留。due: 答え合わせできる。resolved: 済み。 */
  status: 'open' | 'waiting' | 'held' | 'due' | 'resolved';
  heldReason: 'receiving' | 'evidence' | 'rule' | null;
  inFlightWorks: number | null;
  result: { actualYen: number; hit: boolean; errorYen: number; pinballYen: number; countedWorks: number; pendingWorks: number; resolvedAt: number } | null;
};

export type EveFundOverview = {
  mode: typeof EVE_FUND_MODE;
  asOf: number;
  receiving: 'connected' | 'unconfigured';
  rules: { forecastDays: number; settleDays: number; reserveYen: number; rule: typeof EVE_FUND_RULE };
  overLimit: boolean;
  limits: { works: number; receipts: number };
  agents: EveFundAgentView[];
  forecastsReady: boolean;
  forecasts: EveFundForecastView[];
  calibration: { expectation: ReturnType<typeof eveFundCalibration>; person: ReturnType<typeof eveFundCalibration> };
  unattributed: { firstEarnings: EveFundFirstEarnings | null };
  ownerScope: string;
};

const HEADERS = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: HEADERS });
const NOT_FOUND = '見つかりません。';
const PROJECT = /^project-[a-f0-9]{64}$/;
const RUNTIME_ORDER: readonly EveFundRuntime[] = ['available', 'connected', 'stale', 'unverified', 'unavailable'];
const BODY_LIMIT = 4096;

function failure(error: unknown) {
  if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
  if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
  if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'サインインしてください。' }, 401);
  return json({ error: 'ファンドの記録を確認できません。少し待ってから再試行してください。' }, 503);
}

/** 決まった項目だけを受ける。 */
function exactly(value: Record<string, unknown>, required: string[], optional: string[] = []) {
  const keys = Object.keys(value);
  if (!required.every((key) => keys.includes(key)) || !keys.every((key) => key === 'action' || required.includes(key) || optional.includes(key))) {
    throw new NoahAgentError('操作の項目を確認してください。');
  }
}

/** メモ。NFKC にそろえ、前後の空白を除く。制御文字は受けない。 */
function note(value: unknown): string {
  if (value === undefined || value === '') return '';
  if (typeof value !== 'string') throw new NoahAgentError('メモは 200 文字までの文字で入力してください。');
  const text = value.normalize('NFKC').trim();
  if (text.length > 200) throw new NoahAgentError('メモは 200 文字までの文字で入力してください。');
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) throw new NoahAgentError('メモは 200 文字までの文字で入力してください。');
  }
  return text;
}

const emptyRevenue = (agentId: string, version: number): EveAgentRevenue => ({
  agentId, version, countedWorks: 0, pendingWorks: 0, inFlightWorks: 0, unverifiedWorks: 0, owners: 0, paidYen: 0, costYen: 0, authorShareYen: 0, netYen: 0,
});

export function createEveFundApi(deps: EveFundApiDependencies) {
  const store = createEveFundStore(deps);
  const receiving = () => !!deps.revenueConfig?.providerId && (deps.revenueConfig.secret?.length ?? 0) >= 32;
  const own = (works: readonly EveRevenueWork[], agentId: string, version: number) => works.filter((work) => work.agentId === agentId && work.version === version);
  const title = (agentId: string, version: number) => eveCombinationFile(agentId, version)?.title ?? agentId;

  /** 提供元の接続（金額には使わない。運営が「今動いているか」を見るためだけ）。 */
  function projectsOf(agentId: string, works: readonly EveRevenueWork[]) {
    const ids = works.flatMap((work) => (work.projectId ? [work.projectId] : []));
    const target = deps.revenueConfig?.target;
    if (target?.combinationId === agentId && PROJECT.test(target.familyKey)) ids.push(target.familyKey);
    return [...new Set(ids)].sort();
  }

  /**
   * 試算の評価額（審査者だけ。task 203 の 3.4・3.6）。個体（id。全部の版）ごとに 1 回だけ計算する。
   * 月ごとの数は noahMonthlyNet（数え方は eveAgentRevenue だけ）。親からの見込みは、登録した組み合わせの家系図（遺伝子の記録）から。
   * 買い手を見分ける記録が無いので、一番大きい買い手の割合は null（式は、買い手が 1 人として数え、根拠の文にそう書く）。
   * 持ち主の手間の記録も無いので、ownerMinutesPerMonth は渡さない（0 分として引かない）。
   */
  function worthViews(works: readonly EveRevenueWork[], agentIds: readonly string[], until: number): Map<string, EveFundWorthView> {
    const genomes = noahGenomesFromLineage(eveCatalogLineage());
    const monthly = new Map<string, NoahMonthlyNet>();
    const monthlyOf = (agentId: string) => {
      let held = monthly.get(agentId);
      if (!held) monthly.set(agentId, (held = noahMonthlyNet(works, agentId, until)));
      return held;
    };
    // 部品（p:…）は、自分の入金の記録を持たない（入金は組み合わせに付く）。
    const recordOf = (line: string): NoahValuationInput | null => {
      if (line.startsWith('p:')) return null;
      const net = monthlyOf(line);
      return net.months.length ? { monthlyNetYen: net.netYen, topBuyerShare: null } : null;
    };
    const memo = new Map<string, NoahValuation>();
    // 珍しさの表（今いる個体の形質）。姿を作れない記録は、数えない。
    const traitsOf = (agentId: string): NoahTrait[] | null => {
      const genome = genomes.combination(agentId);
      if (!genome) return null;
      try {
        const net = monthlyOf(agentId);
        return noahTraits(noahPhenotype(genome, genomes.lookup), noahEarnedGear({ ...NOAH_RECORD_EMPTY, monthlyNetYen: net.netYen }).gear);
      } catch {
        return null;
      }
    };
    const population = new Map(eveCombinationCatalog().map((entry) => [entry.id, traitsOf(entry.id)] as const));
    const views = new Map<string, EveFundWorthView>();
    for (const agentId of agentIds) {
      if (views.has(agentId)) continue;
      const net = monthlyOf(agentId);
      const genome = genomes.combination(agentId);
      const own = recordOf(agentId) ?? { monthlyNetYen: [], topBuyerShare: null };
      const { valuation: whole, pedigree } = genome
        ? noahPedigreeValuation(genome, genomes.lookup, recordOf, undefined, memo)
        : { valuation: noahValuation(own), pedigree: [] };
      const v2 = noahValuationBacktest(net.netYen), v1 = noahValuationBacktest(net.netYen, NOAH_WORTH_RULES_V1);
      const traits = population.has(agentId) ? population.get(agentId) ?? null : traitsOf(agentId);
      const others = [...population].flatMap(([id, list]) => (id !== agentId && list ? [list] : []));
      const rarity = traits ? noahRarity(traits, noahCensus(others)) : null;
      views.set(agentId, {
        months: net.months, netYen: net.netYen, pendingMonths: net.pendingMonths,
        whole, pedigree,
        title: null, titleNote: TITLE_NOTE,
        laborRecorded: false,
        backtest: {
          v2: v2.formula, v1: v1.formula, naive: v2.naive,
          v2Worse: v2.formula.meanPinballYen === null || v1.formula.meanPinballYen === null ? null : v2.formula.meanPinballYen > v1.formula.meanPinballYen,
        },
        rarity: rarity ? { bits: rarity.bits, first: rarity.first, parts: rarity.parts.map(({ label, value, bits }) => ({ label, value, bits })) } : null,
      });
    }
    return views;
  }

  const question = (row: EveFundForecastRow) => ({
    agentId: row.agent_id, version: row.agent_version, startAt: row.window_start, endAt: row.window_end, judgeAt: row.judge_at,
    p10Yen: row.p10_yen, p50Yen: row.p50_yen, p90Yen: row.p90_yen,
  });

  async function overview(ownerScope: string): Promise<EveFundOverview> {
    const asOf = deps.now();
    const [{ works, overLimit }, rows, firstEarnings] = await Promise.all([store.revenueWorks(), store.forecasts(), store.firstEarnings()]);
    const keys = new Map<string, { agentId: string; version: number }>();
    for (const entry of eveCombinationCatalog()) keys.set(JSON.stringify([entry.id, entry.version]), { agentId: entry.id, version: entry.version });
    for (const work of works) keys.set(JSON.stringify([work.agentId, work.version]), { agentId: work.agentId, version: work.version });
    const ordered = [...keys.values()].sort((a, b) => a.agentId.localeCompare(b.agentId) || a.version - b.version);
    const projects = new Map(ordered.map((key) => [JSON.stringify([key.agentId, key.version]), projectsOf(key.agentId, own(works, key.agentId, key.version))]));
    const status = await store.runtimes([...projects.values()].flat());
    const until = eveJstMonthRange(teikibinMonthOf(asOf)).start;
    const recentWindow = { from: asOf + 1 - EVE_FUND_FORECAST_DAYS * EVE_DAY_MS, to: asOf + 1 };
    const worth = overLimit ? new Map<string, EveFundWorthView>() : worthViews(works, ordered.map((key) => key.agentId), until);
    const agents = overLimit ? [] : ordered.map(({ agentId, version }): EveFundAgentView => {
      const mine = own(works, agentId, version);
      const personMonths = evePersonMonths(mine, { until });
      const runtimes: EveFundRuntime[] = (projects.get(JSON.stringify([agentId, version])) ?? []).map((id) => status.get(id) ?? 'unverified');
      const author = eveCombinationFile(agentId, version)?.author;
      return {
        agentId, version, title: title(agentId, version),
        author: author ? (author.kind === 'eve' ? 'Eve' : author.id) : '不明',
        runtime: RUNTIME_ORDER.find((value) => runtimes.includes(value)) ?? 'none',
        expectation: eveFundExpectation(personMonths),
        months: eveFundMonths(personMonths, 12),
        recent: { ...(eveAgentRevenue(mine, recentWindow)[0] ?? emptyRevenue(agentId, version)), ...recentWindow },
        // 値段・評価は、確かめた実収益・準備金・実績だけ。接続の状態（runtime）は渡さない。
        valuation: eveFundValuation({ revenue: eveAgentRevenue(mine, { from: 0, to: asOf + 1 })[0] ?? null, reserveYen: EVE_FUND_PAPER_RESERVE_YEN }),
        baseline: eveFundBaseline(mine, asOf),
        worth: worth.get(agentId)!,
      };
    });
    const forecasts = (rows ?? []).map((row): EveFundForecastView => {
      const base = {
        id: row.id, agentId: row.agent_id, version: row.agent_version, title: title(row.agent_id, row.agent_version), basis: row.basis,
        p10Yen: row.p10_yen, p50Yen: row.p50_yen, p90Yen: row.p90_yen, startAt: row.window_start, endAt: row.window_end, judgeAt: row.judge_at,
        createdAt: row.created_at, note: row.note, byMe: row.recorded_by === ownerScope,
      };
      if (row.state === 'resolved') {
        return { ...base, status: 'resolved', heldReason: null, inFlightWorks: null, result: {
          actualYen: row.actual_yen as number, hit: row.hit === 1, errorYen: row.error_yen as number, pinballYen: row.pinball_yen as number,
          countedWorks: row.counted_works as number, pendingWorks: row.pending_works as number, resolvedAt: row.resolved_at as number,
        } };
      }
      if (row.rule !== EVE_FUND_RULE) return { ...base, status: 'held', heldReason: 'rule', inFlightWorks: null, result: null };
      if (overLimit && asOf >= row.judge_at) return { ...base, status: 'held', heldReason: 'evidence', inFlightWorks: null, result: null };
      const judgement = eveFundJudge(question(row), own(works, row.agent_id, row.agent_version), { now: asOf, receiving: receiving() });
      if (judgement.status === 'held') return { ...base, status: 'held', heldReason: judgement.reason, inFlightWorks: judgement.inFlightWorks, result: null };
      return { ...base, status: judgement.status === 'ready' ? 'due' : judgement.status, heldReason: null, inFlightWorks: null, result: null };
    });
    const scores = (basis: 'expectation' | 'person') => forecasts.flatMap((forecast) => (forecast.basis === basis && forecast.result ? [forecast.result] : []));
    return {
      mode: EVE_FUND_MODE, asOf, receiving: receiving() ? 'connected' : 'unconfigured',
      rules: { forecastDays: EVE_FUND_FORECAST_DAYS, settleDays: EVE_FUND_SETTLE_DAYS, reserveYen: EVE_FUND_PAPER_RESERVE_YEN, rule: EVE_FUND_RULE },
      overLimit, limits: { works: EVE_FUND_LIMITS.works, receipts: EVE_FUND_LIMITS.receipts },
      agents, forecastsReady: rows !== null, forecasts,
      calibration: { expectation: eveFundCalibration(scores('expectation')), person: eveFundCalibration(scores('person')) },
      unattributed: { firstEarnings },
      ownerScope,
    };
  }

  async function forecast(input: Record<string, unknown>, owner: string, ownerScope: string) {
    const basis = input.basis === 'person' || input.basis === 'expectation' ? input.basis : null;
    if (basis === 'person') exactly(input, ['agentId', 'version', 'basis', 'p10Yen', 'p50Yen', 'p90Yen'], ['note']);
    else if (basis === 'expectation') exactly(input, ['agentId', 'version', 'basis']);
    else throw new NoahAgentError('予測の元（expectation か person）を確認してください。');
    const { agentId, version } = input;
    if (typeof agentId !== 'string' || agentId.length > 160 || typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) {
      throw new NoahAgentError('Agent と版を確認してください。');
    }
    const file = eveCombinationFile(agentId, version);
    if (!file) throw new NoahAgentError('その Agent の版はありません。', 404);
    const now = deps.now();
    let quantiles: EveFundQuantiles | null;
    if (basis === 'person') {
      // 設計の「自己取引を無効化」: 作者は、自分の Agent の答えを自分で動かせるので、人の予測を記録できない。
      if (file.author.kind === 'person' && deps.revenueConfig?.authorOwners[file.author.id] === owner) {
        throw new NoahAgentError('作者は、自分の Agent の予測を記録できません（結果を自分で動かせるため）。既定の予測は記録できます。', 403);
      }
      quantiles = eveFundQuantiles({ p10Yen: input.p10Yen, p50Yen: input.p50Yen, p90Yen: input.p90Yen });
      if (!quantiles) throw new NoahAgentError('10%・50%・90% の値は、−10 億〜10 億円の整数で、小さい順にしてください。');
    } else {
      const { works, overLimit } = await store.revenueWorks();
      if (overLimit) throw new NoahAgentError('仕事が多すぎて数え切れないため、既定の予測を作れません。', 409);
      quantiles = eveFundBaseline(own(works, agentId, version), now);
      if (!quantiles) throw new NoahAgentError('直近 90 日に確定した仕事が無いので、既定の予測は作れません（0 円の予測を作りません）。自分の数で記録してください。', 409);
    }
    const window = eveFundForecastWindow(now);
    const saved = await store.addForecast({
      id: crypto.randomUUID(), agent_id: agentId, agent_version: version, rule: EVE_FUND_RULE, basis,
      forecaster: basis === 'expectation' ? 'expectation' : ownerScope, recorded_by: ownerScope,
      p10_yen: quantiles.p10Yen, p50_yen: quantiles.p50Yen, p90_yen: quantiles.p90Yen,
      window_start: window.startAt, window_end: window.endAt, judge_at: window.judgeAt,
      note: basis === 'person' ? note(input.note) : '', created_at: now,
    });
    if (saved === 'missing') throw new NoahAgentError('予測の表がまだありません（migration 0070。本番の D1 には、本人の許可の後に当てます）。', 503);
    if (saved === 'duplicate') {
      throw new NoahAgentError(basis === 'expectation'
        ? 'この Agent の版には、答え合わせ前の既定の予測がもうあります。'
        : 'この Agent の版には、答え合わせ前のあなたの予測がもうあります。答え合わせの後に、次の予測を記録できます。', 409);
    }
    return json(await overview(ownerScope), 201);
  }

  async function judge(ownerScope: string) {
    const due = await store.dueForecasts();
    if (due === null) throw new NoahAgentError('予測の表がまだありません（migration 0070。本番の D1 には、本人の許可の後に当てます）。', 503);
    const { works, overLimit } = await store.revenueWorks();
    if (overLimit) throw new NoahAgentError('仕事が多すぎて数え切れないため、答え合わせを止めています。', 409);
    let judged = 0, held = 0;
    for (const row of due) {
      const judgement = row.rule === EVE_FUND_RULE
        ? eveFundJudge(question(row), own(works, row.agent_id, row.agent_version), { now: deps.now(), receiving: receiving() })
        : null;
      if (judgement?.status !== 'ready') {
        held += 1;
        continue;
      }
      const saved = await store.resolveForecast(row.id, {
        actualYen: judgement.score.actualYen, hit: judgement.score.hit, errorYen: judgement.score.errorYen, pinballYen: judgement.score.pinballYen,
        countedWorks: judgement.countedWorks, pendingWorks: judgement.pendingWorks,
      });
      if (saved) judged += 1;
    }
    return json({ ...(await overview(ownerScope)), judged, held });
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
      if (request.method === 'GET') {
        if (!owner || !reviewer) return json({ error: NOT_FOUND }, 404);
        return json(await overview(await ownerScopeFor(owner)));
      }
      if (!owner) return json({ error: 'サインインしてください。' }, 401);
      if (!reviewer) return json({ error: NOT_FOUND }, 404);
      const url = new URL(request.url);
      const ownerScope = await ownerScopeFor(owner);
      if (request.headers.get('origin') !== url.origin) return json({ error: '同じNoahから操作してください。' }, 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) return json({ error: 'アカウントが変わりました。再読込してください。' }, 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'JSONで操作してください。' }, 415);
      let bytes: Uint8Array;
      try {
        bytes = await boundedNoahBody(request, BODY_LIMIT);
      } catch (error) {
        if (error instanceof NoahAgentError && error.status === 413) throw new NoahAgentError('送信内容が大きすぎます（4 KiB まで）。', 413);
        throw error;
      }
      const input: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new NoahAgentError('入力形式を確認してください。');
      const body = input as Record<string, unknown>;
      if (body.action === 'forecast') return await forecast(body, owner, ownerScope);
      if (body.action === 'judge') {
        exactly(body, []);
        return await judge(ownerScope);
      }
      throw new NoahAgentError('対応しない操作です。');
    } catch (error) {
      return failure(error);
    }
  };
}
