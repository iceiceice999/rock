/**
 * 登録した組み合わせファイル（lib/eve-combination-catalog.ts）と回の記録（lib/eve-run-records.ts）から作る、Agent の家系図。
 * 組み合わせの詳細のページ・Agent の詳細（/api/noah/intake?id= の返事）・支援の候補の一覧（指示書 160 の 4.13）が読む。
 * 外へは通信しない。何も保存しない。式は lib/eve-agent-lineage.ts。
 */

import { eveCombinationFiles } from './eve-combination-catalog.ts';
import { eveRunRecords } from './eve-run-records.ts';
import {
  eveInheritedUseCount, eveInheritedUseCounts, eveLineageTable, eveLineageView,
  type EveInheritedUse, type EveLineageSelector, type EveLineageTable, type EveLineageView,
} from './eve-agent-lineage.ts';

/** 親子の表（登録した全部の版から。同じ配列からは作り直さない）。 */
export function eveCatalogLineage(): EveLineageTable {
  return eveLineageTable(eveCombinationFiles());
}

/** Agent の詳細のページの下に出す家系図。組み合わせが登録に無い時は null。 */
export function eveCatalogLineageView(selector: EveLineageSelector): EveLineageView | null {
  return eveLineageView(eveCatalogLineage(), selector);
}

/**
 * 他の Agent に受け継がれた数（4.13 の一覧が使う）。回の記録から「受け継がれて動いた回」も数える。
 * 例: eveCatalogInheritedUse({ part: 'eve-part:terms-reader' }).agents
 */
export function eveCatalogInheritedUse(selector: EveLineageSelector, generations?: number): EveInheritedUse {
  return eveInheritedUseCount(eveCatalogLineage(), selector, { generations, runs: eveRunRecords() });
}

/** 子がいる全部の点の、他の Agent に受け継がれた数（多い順）。 */
export function eveCatalogInheritedUses(generations?: number): EveInheritedUse[] {
  return eveInheritedUseCounts(eveCatalogLineage(), { generations, runs: eveRunRecords() });
}
