/**
 * Eve のファンドの記録を読む・書く（D1）。指示書 4.11。お金は動かさない。
 * - 読む: 収益の仕事（work_jobs の noah-work-revenue/1）、初回の実売上の表（Agent の印が無いので別に数える）、接続の状態（見せるだけ）。
 * - 書く: お金を賭けない予測（eve_fund_forecasts）の記録と、判定の日の後の答え合わせだけ。直す・消す道は無い（DB の trigger でも止める）。
 * 表がまだ無い D1（migration 0070 を本番に当てる前）では、予測は「準備中」として読み、書かない。
 */
import { eveRevenueWorks, type EveRevenueWork, type EveRevenueWorkRow } from './eve-fund-revenue.ts';
import { presentNoahAvailability, type AvailabilityRow, type AvailabilityView } from './noah-agent-availability.ts';
import type { NoahRevenueConfig } from './noah-revenue-operation.ts';
import type { WorkJob } from './workflow.ts';

type Db = Pick<D1Database, 'prepare'>;

/** 読む数の上限。超えたら、数え切れないと言う（一部だけの数を全部の数として出さない）。 */
export const EVE_FUND_LIMITS = { works: 2_000, receipts: 20_000, forecasts: 200, projects: 50 } as const;

export type EveFundDependencies = { db: Db; now: () => number; revenueConfig?: NoahRevenueConfig };

export type EveFundForecastRow = {
  id: string; agent_id: string; agent_version: number; rule: string; basis: 'expectation' | 'person';
  forecaster: string; recorded_by: string; p10_yen: number; p50_yen: number; p90_yen: number;
  window_start: number; window_end: number; judge_at: number; note: string; created_at: number;
  state: 'open' | 'resolved'; actual_yen: number | null; hit: number | null; error_yen: number | null; pinball_yen: number | null;
  counted_works: number | null; pending_works: number | null; resolved_at: number | null;
};

export type EveFundNewForecast = Pick<EveFundForecastRow, 'id' | 'agent_id' | 'agent_version' | 'rule' | 'basis' | 'forecaster' | 'recorded_by'
  | 'p10_yen' | 'p50_yen' | 'p90_yen' | 'window_start' | 'window_end' | 'judge_at' | 'note' | 'created_at'>;

export type EveFundResolution = { actualYen: number; hit: boolean; errorYen: number; pinballYen: number; countedWorks: number; pendingWorks: number };

/** 初回の実売上の表（drizzle/0060）。照合済み（別の担当が銀行の着金を確かめた）と、本人の申告だけ（bank_reported）を分ける。 */
export type EveFundFirstEarnings = { confirmedCases: number; confirmedYen: number; reportedCases: number; reportedYen: number };

const missingTable = (error: unknown) => error instanceof Error && /no such table/i.test(error.message);
const uniqueFailure = (error: unknown) => error instanceof Error && /UNIQUE constraint failed/i.test(error.message);

export function createEveFundStore({ db, now, revenueConfig }: EveFundDependencies) {
  /**
   * 収益の仕事の行と、数える形を全部（上限まで）。成果の本文など大きな欄は読まない。
   * rows は同じ行の { owner, job }（job には noahRemote の数の欄が残る）。利用量（指示書 4.13。lib/eve-agent-usage.ts）は、ここから読む。
   */
  async function revenueRecords(): Promise<{ rows: EveRevenueWorkRow[]; works: EveRevenueWork[]; overLimit: boolean }> {
    const rows = await db.prepare(`SELECT id, user_id AS owner,
        json_extract(payload,'$.templateId') AS templateId,
        json_extract(payload,'$.createdAt') AS createdAt,
        json_extract(payload,'$.noahRevenue') AS revenue,
        json_remove(json_extract(payload,'$.noahRemote'),'$.result','$.prompt','$.note','$.cloud.files','$.cloud.proposal','$.cloud.proposalBrief','$.cloud.proposalTargets') AS remote
      FROM work_jobs
      WHERE json_extract(payload,'$.noahRevenue.schema')='noah-work-revenue/1'
        AND json_extract(payload,'$.templateId') IN ('noah-revenue-operation','noah-agent-remote')
      ORDER BY id LIMIT ?`).bind(EVE_FUND_LIMITS.works + 1)
      .all<{ id: string; owner: string; templateId: string; createdAt: string; revenue: string; remote: string | null }>();
    if (rows.results.length > EVE_FUND_LIMITS.works) return { rows: [], works: [], overLimit: true };
    const parsed = rows.results.flatMap((row): EveRevenueWorkRow[] => {
      try {
        const job = { id: row.id, templateId: row.templateId, createdAt: row.createdAt, noahRevenue: JSON.parse(row.revenue),
          ...(row.remote ? { noahRemote: JSON.parse(row.remote) } : {}) } as unknown as WorkJob;
        return [{ owner: row.owner, job }];
      } catch {
        return []; // 壊れた行は、どの Agent の物か分からないので数えない。
      }
    });
    const works = eveRevenueWorks(parsed, revenueConfig);
    const receipts = works.reduce((total, work) => total + (Array.isArray(work.operation.receipts) ? work.operation.receipts.length : 0), 0);
    return receipts > EVE_FUND_LIMITS.receipts ? { rows: [], works: [], overLimit: true } : { rows: parsed, works, overLimit: false };
  }

  /** 収益の仕事を全部（上限まで）。数え切れない時は overLimit（一部だけの数を出さない）。 */
  async function revenueWorks(): Promise<{ works: EveRevenueWork[]; overLimit: boolean }> {
    const { works, overLimit } = await revenueRecords();
    return { works, overLimit };
  }

  /** 初回の実売上（Agent の印が無い）。表が無ければ null。 */
  async function firstEarnings(): Promise<EveFundFirstEarnings | null> {
    try {
      const rows = await db.prepare(`SELECT stage, COUNT(*) AS cases, COALESCE(SUM(amount_yen),0) AS yen FROM noah_first_earnings
        WHERE stage IN ('bank_reported','bank_confirmed') GROUP BY stage`).all<{ stage: string; cases: number; yen: number }>();
      const pick = (stage: string) => rows.results.find((row) => row.stage === stage);
      return {
        confirmedCases: pick('bank_confirmed')?.cases ?? 0, confirmedYen: pick('bank_confirmed')?.yen ?? 0,
        reportedCases: pick('bank_reported')?.cases ?? 0, reportedYen: pick('bank_reported')?.yen ?? 0,
      };
    } catch (error) {
      if (missingTable(error)) return null;
      throw error;
    }
  }

  /** 接続の状態（見せるだけ。金額・評価には使わない）。表が無ければ空。 */
  async function runtimes(projectIds: readonly string[]): Promise<Map<string, AvailabilityView['status']>> {
    const ids = [...new Set(projectIds)].slice(0, EVE_FUND_LIMITS.projects);
    if (!ids.length) return new Map();
    try {
      const rows = await db.prepare(`SELECT * FROM noah_agent_availability WHERE project_id IN (${ids.map(() => '?').join(',')})`)
        .bind(...ids).all<AvailabilityRow>();
      const at = now();
      return new Map(rows.results.map((row) => [row.project_id, presentNoahAvailability(row, at).status]));
    } catch (error) {
      if (missingTable(error)) return new Map();
      throw error;
    }
  }

  /** 新しい順の予測。表が無ければ null（準備中）。 */
  async function forecasts(): Promise<EveFundForecastRow[] | null> {
    try {
      return (await db.prepare('SELECT * FROM eve_fund_forecasts ORDER BY created_at DESC, id LIMIT ?')
        .bind(EVE_FUND_LIMITS.forecasts).all<EveFundForecastRow>()).results;
    } catch (error) {
      if (missingTable(error)) return null;
      throw error;
    }
  }

  /** 判定の日を過ぎて、まだ答え合わせをしていない予測（古い順）。 */
  async function dueForecasts(): Promise<EveFundForecastRow[] | null> {
    try {
      return (await db.prepare("SELECT * FROM eve_fund_forecasts WHERE state='open' AND judge_at<=? ORDER BY judge_at, id LIMIT ?")
        .bind(now(), EVE_FUND_LIMITS.forecasts).all<EveFundForecastRow>()).results;
    } catch (error) {
      if (missingTable(error)) return null;
      throw error;
    }
  }

  /** 予測を 1 件記録する。同じ人の答え合わせ前の予測が同じ Agent の版にあれば duplicate。 */
  async function addForecast(row: EveFundNewForecast): Promise<'created' | 'duplicate' | 'missing'> {
    try {
      await db.prepare(`INSERT INTO eve_fund_forecasts(id,agent_id,agent_version,rule,basis,forecaster,recorded_by,p10_yen,p50_yen,p90_yen,
          window_start,window_end,judge_at,note,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(row.id, row.agent_id, row.agent_version, row.rule, row.basis, row.forecaster, row.recorded_by, row.p10_yen, row.p50_yen, row.p90_yen,
          row.window_start, row.window_end, row.judge_at, row.note, row.created_at).run();
      return 'created';
    } catch (error) {
      if (missingTable(error)) return 'missing';
      if (uniqueFailure(error)) return 'duplicate';
      throw error;
    }
  }

  /** 答え合わせを 1 回だけ書く（判定の日の後・まだ open の時だけ）。書けたら true。 */
  async function resolveForecast(id: string, result: EveFundResolution): Promise<boolean> {
    const at = now();
    const saved = await db.prepare(`UPDATE eve_fund_forecasts SET state='resolved', actual_yen=?, hit=?, error_yen=?, pinball_yen=?,
        counted_works=?, pending_works=?, resolved_at=? WHERE id=? AND state='open' AND judge_at<=?`)
      .bind(result.actualYen, result.hit ? 1 : 0, result.errorYen, result.pinballYen, result.countedWorks, result.pendingWorks, at, id, at).run();
    return saved.meta.changes === 1;
  }

  return { revenueRecords, revenueWorks, firstEarnings, runtimes, forecasts, dueForecasts, addForecast, resolveForecast };
}
