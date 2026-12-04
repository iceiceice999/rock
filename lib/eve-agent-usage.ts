/**
 * Agent（Eve の組み合わせの ID と版）ごとの利用量と、計算量あたりの稼ぎ。指示書 160 の 4.13（記録の段。お金は動かさない）。
 *
 * 利用量の記録は、新しい表を作らずに、今ある記録から読む（読む口だけ）。1 件の仕事（work_jobs の 1 行）に、次の 3 つがそろっている。
 *  - どの案件で: 仕事の ID。
 *  - どの Agent（と版）を: 同じ行の noahRevenue の combinationId と version（4.11 の lib/eve-fund-revenue.ts の eveRevenueWork と同じ読み方）。
 *  - どれだけ（計算量）: 同じ行の noahRemote の数。数えてよいかの決まりは、利用者に見せている受領票
 *    （lib/noah-work-usage-receipt.ts の noahRemoteUsageReceipt）と同じ物を使う。終わっていない仕事の数は、まだ決まっていないので使わない。
 *    「仕事 1 件」は、docs/structure/05-business.md の検収の単位（現行の Eve の組み合わせは、依頼 1 件で 1 単位）。
 * 読まない記録: 共有の計算（drizzle 0062〜0065。端末の提供者の計算で、Eve の組み合わせの仕事に結び付いていない）・
 *  Eve の回の記録（lib/eve-run-records.ts。時間と円の費用だけで、仕事の ID と計算の単位が無い）・待ち時間と自己申告の CPU 時間（05-business の決まり）。
 *
 * 計算量あたりの稼ぎ = 確定した純収益（入金 − 最終の費用 − 作者の分）÷ 計算量。どちらも同じ仕事から数える
 * （照合済みの稼ぎと、その単位の計算量の両方がそろった仕事だけ。稼ぎは仕事ごとに eveRevenueBetween で読む）。
 * 単位の違う物は足さない。計算量が 0 なら割らない（null）。稼ぎが照合待ちの仕事は 0 円にせず、割り算から外して数だけ出す。
 * 支払い・請求・分配は無い（指示書 7 章の問い 4・5 の後）。owner と仕事の ID は計算の中だけで使い、Agent ごとの値には入れない。
 */
import { noahRemoteUsageReceipt } from './noah-work-usage-receipt.ts';
import { eveRevenueBetween, eveRevenueWork, type EveRevenueWork, type EveRevenueWorkRow } from './eve-fund-revenue.ts';
import type { NoahRevenueConfig } from './noah-revenue-operation.ts';
import type { NoahRemoteExecution } from './noah-remote-work.ts';

/** 計算量の単位（この並びで出す）。違う単位は足さない。 */
export const EVE_USAGE_UNITS = ['works', 'toolCalls', 'modelCalls', 'inputTokens', 'outputTokens', 'neurons'] as const;
export type EveUsageUnit = (typeof EVE_USAGE_UNITS)[number];

/** 稼ぎを割る大きさ。トークンと neuron は 1,000 あたり、ほかは 1 あたり。 */
export const EVE_USAGE_SCALE: Readonly<Record<EveUsageUnit, number>> = Object.freeze({
  works: 1, toolCalls: 1, modelCalls: 1, inputTokens: 1_000, outputTokens: 1_000, neurons: 1_000,
});

/**
 * どこで動いた仕事か。
 * operation: 収益の記録だけの仕事（noah-revenue-operation。計算の記録は無い）。form: 入力欄から道具を 1 回呼んだ仕事。
 * provider: 提供元（Gradio・MCP）で動かした仕事。managed-cloud: Noah のクラウドで動かした仕事。unrecorded: 遠隔の仕事なのに実行の記録が無い。
 */
export type EveUsageSource = 'operation' | 'form' | 'provider' | 'managed-cloud' | 'unrecorded';

/** 1 件の仕事（案件）の利用量。数えていない単位は null（0 ではない）。 */
export type EveWorkUsage = {
  workId: string;
  agentId: string;
  version: number;
  /** 仕事を受け付けた時刻（読めなければ NaN）。 */
  createdAt: number;
  source: EveUsageSource;
  /** 実行が終わっている（道具・モデルの数が決まっている）。収益の記録だけの仕事は、動かす物が無いので true。 */
  finished: boolean;
  amounts: Record<EveUsageUnit, number | null>;
};

/** 同じ行から読んだ、稼ぎ（4.11）と利用量の組。 */
export type EveUsageRecord = { work: EveRevenueWork; usage: EveWorkUsage };

/** 1 つの単位の、利用量の記録と計算量あたりの稼ぎ。 */
export type EveUnitEarnings = {
  unit: EveUsageUnit;
  scale: number;
  /** この単位の量の記録がある仕事の数と、その量の合計（利用量の記録）。 */
  measuredWorks: number;
  total: number;
  /** 割り算に入れた仕事（照合済みの稼ぎと、この単位の量の両方がある仕事）の数・純収益の合計・量の合計。 */
  pairedWorks: number;
  pairedNetYen: number;
  pairedUnits: number;
  /** scale 単位あたりの稼ぎ（円、小数 1 桁）。組が無いか量が 0 なら null（0 で割らない）。 */
  yenPerScale: number | null;
  /**
   * unobserved: 組がまだ無い（算定不能）。zero-units: 組はあるが量が 0（割らない）。
   * provisional: 量の記録があって稼ぎが照合待ちの仕事を外した暫定。confirmed: 外した仕事が無い。
   */
  state: 'unobserved' | 'zero-units' | 'provisional' | 'confirmed';
  /** 量の記録はあるが、稼ぎがまだ照合されていない仕事（割り算に入れない。0 円にしない）。 */
  pendingWorks: number;
  /** 照合済みの稼ぎはあるが、この単位の量の記録が無い仕事（割り算に入れない）。 */
  unmeasuredWorks: number;
};

/** Agent（ID と版）ごとの、期間に受け付けた仕事の利用量と、計算量あたりの稼ぎ。 */
export type EveAgentUsage = {
  agentId: string;
  version: number;
  /** 期間に受け付けた仕事（依頼）の数。 */
  works: number;
  /** 稼ぎが照合済みの仕事の数。 */
  countedWorks: number;
  /** 稼ぎが照合待ちの仕事の数（下の unverifiedWorks を含む）。 */
  pendingWorks: number;
  /** 照合待ちのうち、提供元の署名・送った証明・証憑の形が確かめられない仕事の数。 */
  unverifiedWorks: number;
  /** 実行が終わっていない仕事の数（量はまだ数えない）。 */
  runningWorks: number;
  /** 期間に受け付けた最初と最後の仕事の時刻。 */
  firstAt: number | null;
  lastAt: number | null;
  units: EveUnitEarnings[];
};

const FINISHED: readonly NoahRemoteExecution['state'][] = ['returned', 'failed', 'cancelled', 'unknown', 'limit'];

const safe = (value: number) => {
  if (!Number.isSafeInteger(value)) throw new RangeError('eve_usage_amount_out_of_range');
  return value;
};

/** 小数 1 桁に四捨五入する（0.05 は 0 から遠い方へ）。-0 は 0 にする。 */
function oneDecimal(value: number): number {
  const rounded = (Math.sign(value) * Math.round(Math.abs(value) * 10)) / 10;
  return rounded === 0 ? 0 : rounded;
}

/** scale 単位あたりの稼ぎ。量が 0 なら null（0 で割らない）。 */
export function eveYenPerScale(netYen: number, units: number, scale: number): number | null {
  if (!(units > 0)) return null;
  return oneDecimal((netYen / units) * scale);
}

function emptyAmounts(): Record<EveUsageUnit, number | null> {
  return { works: 1, toolCalls: null, modelCalls: null, inputTokens: null, outputTokens: null, neurons: null };
}

/** 数える形にした仕事（work）と同じ行から、利用量を読む。 */
function usageOf({ job }: EveRevenueWorkRow, work: EveRevenueWork): EveWorkUsage {
  const base = { workId: work.workId, agentId: work.agentId, version: work.version, createdAt: work.createdAt, amounts: emptyAmounts() };
  if (job.templateId === 'noah-revenue-operation') return { ...base, source: 'operation', finished: true };
  const remote = job.noahRemote;
  if (!remote || typeof remote !== 'object') return { ...base, source: 'unrecorded', finished: false };
  const source = remote.cloud ? 'managed-cloud' as const : remote.provider ? 'provider' as const : 'form' as const;
  const finished = FINISHED.includes(remote.state);
  if (!finished) return { ...base, source, finished };
  // 入力欄の仕事の道具の数は、依頼の行（noah_asks.tool_calls）と同じ数を、終わる時に仕事にも書いている（lib/noah-ask-store.ts の finishNoahAsk）。
  const { metrics } = noahRemoteUsageReceipt(source, remote, source === 'form' ? remote.toolCalls : undefined);
  const amounts = base.amounts;
  amounts.toolCalls = metrics.toolCalls;
  amounts.modelCalls = metrics.modelCalls;
  amounts.inputTokens = metrics.inputTokens;
  amounts.outputTokens = metrics.outputTokens;
  amounts.neurons = metrics.neurons;
  return { ...base, amounts, source, finished };
}

/** 1 行の利用量。収益の記録（noah-work-revenue/1）が無い仕事は、どの Agent の物か分からないので null。 */
export function eveWorkUsage(row: EveRevenueWorkRow): EveWorkUsage | null {
  const work = eveRevenueWork(row);
  return work ? usageOf(row, work) : null;
}

/** 行の並びを、稼ぎと利用量の組の並びにする（収益の記録が無い行は外す）。config は 4.11 と同じ（作者との関係を解く）。 */
export function eveUsageRecords(rows: readonly EveRevenueWorkRow[], config?: NoahRevenueConfig): EveUsageRecord[] {
  return rows.flatMap((row) => {
    const work = eveRevenueWork(row, config);
    return work ? [{ work, usage: usageOf(row, work) }] : [];
  });
}

/** 単位ごとの数から、計算量あたりの稼ぎと状態を決める。 */
function finish(row: Omit<EveUnitEarnings, 'yenPerScale' | 'state'>): EveUnitEarnings {
  const yenPerScale = row.pairedWorks > 0 ? eveYenPerScale(row.pairedNetYen, row.pairedUnits, row.scale) : null;
  const state = row.pairedWorks === 0 ? 'unobserved' : yenPerScale === null ? 'zero-units' : row.pendingWorks > 0 ? 'provisional' : 'confirmed';
  return { ...row, yenPerScale, state };
}

function emptyUnits(): Omit<EveUnitEarnings, 'yenPerScale' | 'state'>[] {
  return EVE_USAGE_UNITS.map((unit) => ({
    unit, scale: EVE_USAGE_SCALE[unit], measuredWorks: 0, total: 0, pairedWorks: 0, pairedNetYen: 0, pairedUnits: 0, pendingWorks: 0, unmeasuredWorks: 0,
  }));
}

/** 仕事の無い Agent の版（全部 0、計算量あたりの稼ぎは算定不能）。 */
export function eveEmptyAgentUsage(agentId: string, version: number): EveAgentUsage {
  return { agentId, version, works: 0, countedWorks: 0, pendingWorks: 0, unverifiedWorks: 0, runningWorks: 0, firstAt: null, lastAt: null, units: emptyUnits().map(finish) };
}

/**
 * Agent（ID と版）ごとの、期間 [from, to) に受け付けた仕事の利用量と、計算量あたりの稼ぎ。並びは Agent の ID、版の順。
 * 稼ぎは、to までに届いて照合された証憑の分（eveRevenueBetween(work, 0, to)。4.11 と同じ 1 件の決まり）。全期間は { from: 0, to: 今 + 1 }。
 */
export function eveAgentUsage(records: readonly EveUsageRecord[], window: { from: number; to: number }): EveAgentUsage[] {
  const groups = new Map<string, { agentId: string; version: number; records: EveUsageRecord[] }>();
  for (const record of records) {
    const { work } = record;
    if (!(work.createdAt >= window.from && work.createdAt < window.to)) continue;
    const key = JSON.stringify([work.agentId, work.version]);
    const group = groups.get(key) ?? { agentId: work.agentId, version: work.version, records: [] };
    group.records.push(record);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map(({ agentId, version, records: list }): EveAgentUsage => {
      const units = emptyUnits();
      let countedWorks = 0, pendingWorks = 0, unverifiedWorks = 0, runningWorks = 0, firstAt = Infinity, lastAt = -Infinity;
      for (const { work, usage } of list) {
        firstAt = Math.min(firstAt, work.createdAt);
        lastAt = Math.max(lastAt, work.createdAt);
        if (!usage.finished) runningWorks += 1;
        const revenue = eveRevenueBetween(work, 0, window.to);
        const counted = revenue.state === 'counted' ? revenue : null;
        if (counted) countedWorks += 1;
        else {
          pendingWorks += 1;
          if (!work.reconciled) unverifiedWorks += 1;
        }
        for (const row of units) {
          const amount = usage.amounts[row.unit];
          if (amount !== null) {
            row.measuredWorks += 1;
            row.total = safe(row.total + amount);
          }
          if (counted && amount !== null) {
            row.pairedWorks += 1;
            row.pairedNetYen = safe(row.pairedNetYen + counted.netYen);
            row.pairedUnits = safe(row.pairedUnits + amount);
          } else if (amount !== null) row.pendingWorks += 1;
          else if (counted) row.unmeasuredWorks += 1;
        }
      }
      return { agentId, version, works: list.length, countedWorks, pendingWorks, unverifiedWorks, runningWorks, firstAt, lastAt, units: units.map(finish) };
    })
    .sort((a, b) => a.agentId.localeCompare(b.agentId) || a.version - b.version);
}

/** 同じ単位どうしだけを足す（作者ごとの合計に使う）。違う単位は足さない。 */
export function eveSumUnits(lists: readonly (readonly EveUnitEarnings[])[]): EveUnitEarnings[] {
  const units = emptyUnits();
  for (const list of lists) {
    for (const row of list) {
      const into = units.find((unit) => unit.unit === row.unit);
      if (!into) continue;
      into.measuredWorks += row.measuredWorks;
      into.total = safe(into.total + row.total);
      into.pairedWorks += row.pairedWorks;
      into.pairedNetYen = safe(into.pairedNetYen + row.pairedNetYen);
      into.pairedUnits = safe(into.pairedUnits + row.pairedUnits);
      into.pendingWorks += row.pendingWorks;
      into.unmeasuredWorks += row.unmeasuredWorks;
    }
  }
  return units.map(finish);
}
