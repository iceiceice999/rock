/**
 * 公開した包みの掲載ページ（/noah?package=。components/sky-marketplace.tsx）が読む返事（W-noah-gene-5。R-noah-gene-01）。読むだけ。
 * 審査を通って、だれでも開ける版だけを返す（skyToolPackageStore の listRegistry の決まりのまま）。その版に、家系図と種族の顔を添える。
 * 親子の鍵は、公開した包みの識別名（tool_id ＝ manifest.id）。だれでも開けると確かめられない親は「非公開の親」とだけ出る。作者の番号は入れない。
 * 親も子も記録に無い包みと、家系図が作れない時は、包みだけを返す（ページは今までどおり）。
 */
import { eveCatalogLineageCast, eveCatalogLineageView } from './eve-agent-lineage-catalog.ts';
import type { EveLineageView } from './eve-agent-lineage.ts';
import type { EveCombination } from './eve-combination.ts';
import { noahLineageWithRecordedParents } from './noah-gene-store.ts';
import type { NoahLineageCast } from './noah-lineage-cast.ts';
import { noahPinTopic } from './noah-pins.ts';
import { skyToolPackageStore, type StoredSkyToolPackage } from './sky-tool-package-store.ts';

export type NoahPackagePageReply = { packages: StoredSkyToolPackage[]; lineage?: EveLineageView; lineageCast?: NoahLineageCast; /** 「ほかの Agent と合わせる」を出す（設定 NOAH_GENE_MERGE が開いている時だけ）。 */ geneMerge?: true };

export async function noahPackagePageReply(db: Pick<D1Database, 'prepare'>, packageKey: string,
  deps: { now?: () => number; combinations?: () => readonly EveCombination[]; geneMerge?: boolean } = {}): Promise<NoahPackagePageReply> {
  const packages = await skyToolPackageStore(db).listRegistry({ packageKey });
  const manifest = packages[0]?.manifest;
  if (!manifest) return { packages };
  const page = { packages, ...(deps.geneMerge ? { geneMerge: true as const } : {}) };
  try {
    const own = eveCatalogLineageView({ part: manifest.id });
    const lineage = own && await noahLineageWithRecordedParents(db, own, manifest.id, deps);
    if (!lineage || !(lineage.parents.length || lineage.children.length || lineage.grandchildren.length)) return page;
    // この Agent の分野は、一覧の詳細（lib/noah-intake-server.ts の lineageCast）と同じ決め方。
    return { ...page, lineage, lineageCast: eveCatalogLineageCast(lineage, { [`p:${manifest.id}`]: noahPinTopic(manifest.name, manifest.summary) }) };
  } catch { return page; }
}
