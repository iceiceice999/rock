/**
 * エージェントエンジニアへの支援の候補の一覧（運営だけ）。指示書 160 の 4.13（記録の段。お金は動かさない）。
 * 設計案: docs/noah/drafts/agent-lineage-support-share-20261203.md の 2 章、docs/services/eve-noah-agent-fund.md の「エージェント作者の期間限定スポンサー枠」。
 *
 * 作者ごとに、今ある記録だけから 3 つを並べる。
 *  1. 保守と改善: 組み合わせの数・版の数・作り替えた回数（版が上がった回数）と、その差し替え（4.12 の版の流れ。lib/eve-agent-lineage.ts）。
 *     組み合わせのファイルには日付の欄が無いので、最後に更新した日は出せない。代わりに、最後に使われた日（収益の仕事の受付・回の記録）を出す。
 *  2. 他の Agent に受け継がれた数: 4.12 の辿り方（eveInheritedDescendants・eveInheritedUseCount。4 世代まで、自分と循環は数えない）を、
 *     作者の組み合わせ全部でまとめる（同じ Agent・同じ回は 1 回）。うち、ほかの作者（人）の Agent を別に数える。
 *  3. 計算量あたりの稼ぎ: lib/eve-agent-usage.ts の Agent ごとの値を、同じ単位どうしだけ足す。
 * 並べ方（既定案。EVE_SUPPORT_ORDER）は、保守と改善の記録と受け継がれた数だけで決め、稼ぎは使わない
 * （照合済みの入金がまだ少なく、件数の少ない平均で順位が大きく動くため。関係者の間の売上で動かせないようにするため）。
 * 作者 ＝ 組み合わせの一番新しい版の author。Eve が作者の組み合わせと、部品（Eve の部品・集めた Agent。作者が Noah に登録していない）は、
 * 支援の対象にならないので並べない（数だけ返す）。支援金・額・期間・選ぶ操作は無い（指示書 7 章の問い 4・5 の後）。
 */
import type { EveCombination } from './eve-combination.ts';
import type { EveRun } from './eve-combination-run.ts';
import {
  eveInheritedDescendants, eveInheritedUseCount, eveLineageView,
  type EveInheritedUse, type EveLineageTable,
} from './eve-agent-lineage.ts';
import { eveSumUnits, type EveAgentUsage, type EveUnitEarnings } from './eve-agent-usage.ts';

/** 並べ方（既定案）。上から順に比べ、同じなら次で比べる。最後は作者の名前の順（毎回同じ並び）。 */
export const EVE_SUPPORT_ORDER = ['rebuilds', 'inheritedByOthers', 'inheritedAgents', 'usedRuns', 'combinations', 'author'] as const;

/** 作者の 1 つの組み合わせ（id。版は全部）。 */
export type EveSupportLine = {
  agentId: string;
  /** 一番新しい版の題（作者が書いた言葉）。 */
  title: string;
  /** 登録した版（古い順）。 */
  versions: number[];
  /** 作り替えた回数（版の数 − 1）。 */
  rebuilds: number;
  /** 作り替えで部品を差し替えた工程・足した工程・減らした工程の数（版の流れの合計）。 */
  changedParts: number;
  addedSteps: number;
  removedSteps: number;
  /** 4.12 の他の Agent に受け継がれた数（4 世代まで。回の記録つき）。 */
  inherited: EveInheritedUse;
};

export type EveSupportAuthor = {
  /** 組み合わせのファイルの作者の ID（person）。 */
  author: string;
  lines: EveSupportLine[];
  maintenance: {
    combinations: number;
    versions: number;
    rebuilds: number;
    changedParts: number;
    addedSteps: number;
    removedSteps: number;
    /** 最後に使われた時刻（収益の仕事の受付・回の記録の終わり）。読めない・数え切れない時は null。 */
    lastUsedAt: number | null;
  };
  inherited: {
    /** 作者の組み合わせのどれかを受け継いだ Agent の数（id ごとに 1。作者の別の組み合わせも、別の Agent として数える）。 */
    agents: number;
    /** うち、ほかの作者（人）の Agent。 */
    byOthers: number;
    /** 受け継いだ Agent の回のうち、受け継いだ工程が終わりまで動いた回（同じ回は 1 回）。 */
    usedRuns: number;
  };
  /** 計算量あたりの稼ぎ（作者の Agent の全部の版。同じ単位どうしだけを足す）。数え切れない時は null。 */
  earnings: EveUnitEarnings[] | null;
};

export type EveSupportList = {
  authors: EveSupportAuthor[];
  /** 並べていない物。eveLines: 一番新しい版の作者が Eve の組み合わせの数。 */
  excluded: { eveLines: number };
};

type Author = EveCombination['author'];
const authorKey = (author: Author) => (author.kind === 'person' ? author.id : null);

function compare(a: EveSupportAuthor, b: EveSupportAuthor): number {
  return b.maintenance.rebuilds - a.maintenance.rebuilds
    || b.inherited.byOthers - a.inherited.byOthers
    || b.inherited.agents - a.inherited.agents
    || b.inherited.usedRuns - a.inherited.usedRuns
    || b.maintenance.combinations - a.maintenance.combinations
    || a.author.localeCompare(b.author);
}

/**
 * 支援の候補の一覧。combinations は登録した組み合わせ（全部の版）、table はその親子の表（eveLineageTable(combinations)）、
 * runs は回の記録、usages は Agent（ID と版）ごとの利用量と稼ぎ（数え切れない時は null）。
 * 決まった式だけ。同じ記録からは同じ並び。
 */
export function eveSupportCandidates(input: {
  combinations: readonly EveCombination[];
  table: EveLineageTable;
  runs: readonly EveRun[];
  usages: readonly EveAgentUsage[] | null;
}): EveSupportList {
  const { table, runs, usages } = input;
  // id ごとの版（古い順）。同じ id と版が 2 つある時は、先の物（4.12 の表と同じ）。
  const lines = new Map<string, EveCombination[]>();
  for (const c of input.combinations) {
    const held = lines.get(c.id) ?? [];
    if (!held.some((x) => x.version === c.version)) held.push(c);
    lines.set(c.id, held);
  }
  for (const versions of lines.values()) versions.sort((a, b) => a.version - b.version);
  const ownerOf = new Map<string, string | null>([...lines].map(([id, versions]) => [id, authorKey(versions[versions.length - 1].author)]));

  const byAuthor = new Map<string, string[]>();
  let eveLines = 0;
  for (const [id, owner] of ownerOf) {
    if (owner === null) {
      eveLines += 1;
      continue;
    }
    byAuthor.set(owner, [...(byAuthor.get(owner) ?? []), id]);
  }

  const authors = [...byAuthor].map(([author, ids]): EveSupportAuthor => {
    const sortedIds = [...ids].sort((a, b) => a.localeCompare(b));
    const own = sortedIds.map((id): EveSupportLine => {
      const versions = lines.get(id)!;
      const flow = eveLineageView(table, { combination: id })?.versions ?? [];
      return {
        agentId: id,
        title: versions[versions.length - 1].title,
        versions: versions.map((c) => c.version),
        rebuilds: versions.length - 1,
        changedParts: flow.reduce((total, v) => total + v.changedParts.length, 0),
        addedSteps: flow.reduce((total, v) => total + v.addedSteps, 0),
        removedSteps: flow.reduce((total, v) => total + v.removedSteps, 0),
        inherited: eveInheritedUseCount(table, { combination: id }, { runs }),
      };
    });
    const descendants = new Set(sortedIds.flatMap((id) => eveInheritedDescendants(table, { combination: id }).ids));
    const byOthers = [...descendants].filter((id) => {
      const owner = ownerOf.get(id);
      return owner !== null && owner !== undefined && owner !== author;
    }).length;
    const usedRuns = runs.filter((run) => sortedIds.some((id) => eveInheritedUseCount(table, { combination: id }, { runs: [run] }).usedRuns === 1)).length;
    const mine = usages?.filter((usage) => sortedIds.includes(usage.agentId)) ?? null;
    let lastUsedAt: number | null = null;
    if (mine) {
      const times = [
        ...mine.flatMap((usage) => (usage.lastAt === null ? [] : [usage.lastAt])),
        ...runs.filter((run) => sortedIds.includes(run.combinationId)).map((run) => Date.parse(run.updatedAt)).filter(Number.isFinite),
      ];
      lastUsedAt = times.length ? Math.max(...times) : null;
    }
    return {
      author,
      lines: own,
      maintenance: {
        combinations: own.length,
        versions: own.reduce((total, line) => total + line.versions.length, 0),
        rebuilds: own.reduce((total, line) => total + line.rebuilds, 0),
        changedParts: own.reduce((total, line) => total + line.changedParts, 0),
        addedSteps: own.reduce((total, line) => total + line.addedSteps, 0),
        removedSteps: own.reduce((total, line) => total + line.removedSteps, 0),
        lastUsedAt,
      },
      inherited: { agents: descendants.size, byOthers, usedRuns },
      earnings: mine ? eveSumUnits(mine.map((usage) => usage.units)) : null,
    };
  });
  return { authors: authors.sort(compare), excluded: { eveLines } };
}
