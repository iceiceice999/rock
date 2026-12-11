/**
 * 名義の売り場（task 222）が使う、Agent の外の記録の読み方。入口の依存（lib/noah-akira-server.ts）が使う。
 * 名義の単位は、公開した包みの tool_id（引き継ぎ書の判断 1）。
 *
 * 読む物（2026-12-11 に、今の仕組みを読んで決めた。PR 本文にも書いた）:
 * - 棚に載っている: sky_tool_packages に、その tool_id の、公開の状態（published_declared・verified）の行がある。
 * - 入金が全部 Noah の帳簿を通っている: work_jobs に、その Agent（noahRevenue.combinationId）の外の入金の証憑（noahRevenue.receipts）が 1 つも無い。
 *   表が読めない時は、偽（確かめられない物は、満たさないと読む）。
 * - 記録の検査: 組み合わせの登録から作った遺伝子の記録（lib/noah-genome-lineage.ts）が、その id にあり、noahGenomeVerify の問題が 0。
 *   記録が無い Agent（利用者が載せた包みの多く）は、偽。だから、今は、売りに出せる Agent は、組み合わせの登録にある物だけ。
 * - 働く単位を作った人: 遺伝子の記録の maker。記録が無い時は、その tool_id を最初に公開した人（包みの一番古い行の user_id）。
 * - 会社が回す Agent: 組み合わせの登録の作者が Eve（author.kind = 'eve'）。
 */
import { eveCombinationFile } from './eve-combination-catalog.ts';
import { eveCatalogLineage } from './eve-agent-lineage-catalog.ts';
import { noahGenomeVerify } from './noah-genome.ts';
import { noahGenomesFromLineage } from './noah-genome-lineage.ts';
import type { NoahAgentFacts, NoahAgentFactsPort } from './noah-title-market.ts';

const YEAR_MS = 365 * 86_400_000;

function manifestName(manifest: string | null | undefined): string | null {
  if (!manifest) return null;
  try {
    const parsed = JSON.parse(manifest) as { name?: unknown };
    return typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim().slice(0, 120) : null;
  } catch {
    return null;
  }
}

export function noahAgentFactsFromDb(db: D1Database): NoahAgentFactsPort {
  let genomes: ReturnType<typeof noahGenomesFromLineage> | null = null;
  const lineage = () => (genomes ??= noahGenomesFromLineage(eveCatalogLineage()));

  async function packages(toolId: string) {
    try {
      return (await db.prepare('SELECT user_id, status, manifest, created_at FROM sky_tool_packages WHERE tool_id=? ORDER BY created_at ASC LIMIT 50')
        .bind(toolId).all<{ user_id: string; status: string; manifest: string; created_at: number }>()).results ?? [];
    } catch {
      return [];
    }
  }

  async function outside(agentRef: string) {
    try {
      const row = await db.prepare(
        `SELECT COUNT(*) AS n FROM work_jobs WHERE json_valid(payload) AND json_extract(payload, '$.noahRevenue.combinationId')=?
          AND json_array_length(json_extract(payload, '$.noahRevenue.receipts')) > 0`,
      ).bind(agentRef).first<{ n: number }>();
      return Number(row?.n ?? 0) > 0;
    } catch {
      return true;
    }
  }

  async function agent(agentRef: string): Promise<NoahAgentFacts> {
    const rows = await packages(agentRef);
    const genome = (() => {
      try {
        return lineage().combination(agentRef) ?? null;
      } catch {
        return null;
      }
    })();
    let genomeVerified = false;
    if (genome) {
      try {
        genomeVerified = noahGenomeVerify(genome, lineage().lookup).length === 0;
      } catch {
        genomeVerified = false;
      }
    }
    const file = eveCombinationFile(agentRef);
    return {
      name: manifestName(rows.at(-1)?.manifest) ?? file?.title ?? null,
      topic: genome?.topic ?? null,
      inside: !(await outside(agentRef)),
      onShelf: rows.some((row) => row.status === 'published_declared' || row.status === 'verified'),
      genomeVerified,
      maker: genome?.maker ?? rows[0]?.user_id ?? null,
      companyRun: file?.author.kind === 'eve',
      genome,
    };
  }

  async function laterBy(ownerId: string, since: number) {
    try {
      const rows = (await db.prepare('SELECT DISTINCT tool_id FROM sky_tool_packages WHERE user_id=? AND created_at>? AND created_at<=? LIMIT 200')
        .bind(ownerId, since, since + YEAR_MS).all<{ tool_id: string }>()).results ?? [];
      return rows.map((row) => row.tool_id);
    } catch {
      return [];
    }
  }

  return { agent, laterBy };
}
