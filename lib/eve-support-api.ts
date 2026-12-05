/**
 * エージェントエンジニアへの支援の候補と、Agent ごとの利用量・計算量あたりの稼ぎの、運営の入口（審査者だけ）。GET /api/noah/support。
 * 指示書 160 の 4.13（記録の段）。読むだけ。支援金を払う・支援を決める・額を書く操作は無い（指示書 7 章の問い 4・5 の答えの後）。
 * 審査者でなければ 404（今ある審査者の入口と同じ）。GET 以外は 405。
 * 持ち主・仕事の ID・提供元・口座・証憑の値は返さない（4.11 の /api/noah/fund と同じ）。
 * 読む記録は 4.11 と同じ収益の仕事の行（lib/eve-fund-store.ts の revenueRecords）。上限を超えたら、一部だけの数を出さない。
 */
import { eveCombinationFile, eveCombinationFiles } from './eve-combination-catalog.ts';
import { eveCatalogLineage } from './eve-agent-lineage-catalog.ts';
import { eveRunRecords } from './eve-run-records.ts';
import {
  EVE_USAGE_SCALE, EVE_USAGE_UNITS, eveAgentUsage, eveEmptyAgentUsage, eveUsageRecords,
  type EveAgentUsage, type EveUsageUnit,
} from './eve-agent-usage.ts';
import { EVE_SUPPORT_ORDER, eveSupportCandidates, type EveSupportAuthor } from './eve-support-candidates.ts';
import { createEveFundStore, EVE_FUND_LIMITS } from './eve-fund-store.ts';
import type { EveFundApiDependencies } from './eve-fund-api.ts';

/** Agent（ID と版）ごとの利用量と稼ぎに、題と作者を足した物。 */
export type EveSupportAgentView = EveAgentUsage & { title: string; author: string };

export type EveSupportOverview = {
  /** 記録の段（お金は動かさない）。 */
  mode: 'RECORD';
  asOf: number;
  /** 入金の記録の受け口。未接続の間も、もう届いて照合された記録は数える（4.11 と同じ）。 */
  receiving: 'connected' | 'unconfigured';
  /** 数えた仕事の期間（受け付けた時刻で選ぶ。今は全期間）。 */
  window: { from: number; to: number };
  /** 計算量の単位と、稼ぎを割る大きさ（この並びで出す）。 */
  units: { unit: EveUsageUnit; scale: number }[];
  /** 支援の候補の並べ方（既定案）。 */
  order: typeof EVE_SUPPORT_ORDER;
  overLimit: boolean;
  limits: { works: number; receipts: number };
  agents: EveSupportAgentView[];
  authors: EveSupportAuthor[];
  excluded: { eveLines: number };
};

const HEADERS = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: HEADERS });

export function createEveSupportApi(deps: EveFundApiDependencies) {
  const store = createEveFundStore(deps);
  const receiving = () => !!deps.revenueConfig?.providerId && (deps.revenueConfig.secret?.length ?? 0) >= 32;

  async function overview(): Promise<EveSupportOverview> {
    const asOf = deps.now();
    const window = { from: 0, to: asOf + 1 };
    const { rows, overLimit } = await store.revenueRecords();
    const usages = overLimit ? null : eveAgentUsage(eveUsageRecords(rows, deps.revenueConfig), window);
    // 並べる Agent: 登録した組み合わせの一番新しい版と、仕事のある版（4.11 の画面と同じ選び方）。
    const keys = new Map<string, { agentId: string; version: number }>();
    for (const file of eveCombinationFiles()) {
      const newest = eveCombinationFile(file.id);
      if (newest) keys.set(JSON.stringify([newest.id, newest.version]), { agentId: newest.id, version: newest.version });
    }
    const found = new Map<string, EveAgentUsage>();
    for (const usage of usages ?? []) {
      const key = JSON.stringify([usage.agentId, usage.version]);
      keys.set(key, { agentId: usage.agentId, version: usage.version });
      found.set(key, usage);
    }
    const agents = overLimit ? [] : [...keys.values()]
      .sort((a, b) => a.agentId.localeCompare(b.agentId) || a.version - b.version)
      .map(({ agentId, version }): EveSupportAgentView => {
        const file = eveCombinationFile(agentId, version);
        return {
          ...(found.get(JSON.stringify([agentId, version])) ?? eveEmptyAgentUsage(agentId, version)),
          title: file?.title ?? agentId,
          author: file ? (file.author.kind === 'eve' ? 'Eve' : file.author.id) : '不明',
        };
      });
    const { authors, excluded } = eveSupportCandidates({ combinations: eveCombinationFiles(), table: eveCatalogLineage(), runs: eveRunRecords(), usages });
    return {
      mode: 'RECORD', asOf, receiving: receiving() ? 'connected' : 'unconfigured', window,
      units: EVE_USAGE_UNITS.map((unit) => ({ unit, scale: EVE_USAGE_SCALE[unit] })),
      order: EVE_SUPPORT_ORDER, overLimit, limits: { works: EVE_FUND_LIMITS.works, receipts: EVE_FUND_LIMITS.receipts },
      agents, authors, excluded,
    };
  }

  return async (request: Request) => {
    try {
      if (request.method !== 'GET') return json({ error: '対応しない操作です。' }, 405);
      let owner: string | null = null;
      try {
        owner = await deps.authenticate(request);
      } catch (error) {
        if (!(error instanceof Error && error.message === 'UNAUTHORIZED')) throw error;
      }
      if (!owner || !deps.reviewers.includes(owner)) return json({ error: '見つかりません。' }, 404);
      return json(await overview());
    } catch {
      return json({ error: '支援の候補の記録を確認できません。少し待ってから再試行してください。' }, 503);
    }
  };
}
