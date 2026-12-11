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
import { noahLineageCast, type NoahLineageCast } from './noah-lineage-cast.ts';
import { noahAncestry, noahEvolutionLine, noahPhenotype, noahPhenotypeParts } from './noah-creature.ts';
import { NOAH_SLOT_LABELS } from './noah-creature-dex.ts';
import { noahGenomesFromLineage } from './noah-genome-lineage.ts';
import { noahFractionNumber, noahFractionText, noahGeneration, noahGenomeVerify } from './noah-genome.ts';
import type { NoahPinTopic } from './noah-pins.ts';

/** 親子の表（登録した全部の版から。同じ配列からは作り直さない）。 */
export function eveCatalogLineage(): EveLineageTable {
  return eveLineageTable(eveCombinationFiles());
}

/** Agent の詳細のページの下に出す家系図。組み合わせが登録に無い時は null。 */
export function eveCatalogLineageView(selector: EveLineageSelector): EveLineageView | null {
  return eveLineageView(eveCatalogLineage(), selector);
}

/**
 * 家系図に出す、種族の顔（本人 2026-12-05。lib/noah-lineage-cast.ts）。view は eveCatalogLineageView の返事。
 * topics は、点の分野の指定（鍵は「c:id」か「p:ref」。Noah の一覧の Agent は、カードと同じ分野を渡す）。
 */
export function eveCatalogLineageCast(view: EveLineageView, topics?: Readonly<Record<string, NoahPinTopic>>): NoahLineageCast {
  return noahLineageCast(eveCatalogLineage(), view, topics);
}

/** 読み取り画面に必要な値だけを返す。出生の仮値や作者の内部識別子は返さない。 */
export function eveCatalogInheritance(view: EveLineageView) {
  if (view.self.kind !== 'combination') return null;
  const table = eveCatalogLineage();
  const { combination, lookup } = noahGenomesFromLineage(table);
  const genome = combination(view.self.key, view.self.version ?? undefined);
  if (!genome || noahGenomeVerify(genome, lookup).length) return null;
  const titles = new Map(table.combinations.map((item) => [`${item.id}@${item.version}`, item.title]));
  const title = (ref: string) => titles.get(ref) ?? ref.replace(/^p:/u, '').replace(/@[^@]+$/u, '');
  const phenotype = noahPhenotype(genome, lookup);
  return {
    evolution: noahEvolutionLine(genome, lookup).map((step) => ({
      ref: step.ref,
      title: title(step.ref),
      generation: noahGeneration(step, lookup),
      changed: noahPhenotype(step, lookup).changed.map((slot) => NOAH_SLOT_LABELS[slot]),
    })),
    parts: noahPhenotypeParts(phenotype).map((part) => ({
      slot: part.slot, label: part.label, ancestor: title(part.ref), animal: part.species.name,
    })),
    ancestry: noahAncestry(genome, lookup).species.map((row) => ({
      key: row.key, label: row.label, fraction: noahFractionText(row.share), share: noahFractionNumber(row.share),
    })),
    activeCount: genome.active.length,
    dormant: genome.dormant.map((unit) => ({ key: unit.key, origin: unit.origin, from: unit.from, ancestor: title(unit.origin) })),
  };
}

export type NoahInheritance = NonNullable<ReturnType<typeof eveCatalogInheritance>>;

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
