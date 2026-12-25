/**
 * 公開が決まる時に、親子の行（noah_agent_parents）を書くための文を作る（R-noah-gene-04。作業 W-noah-gene-1）。
 * 公開の状態に変える文と同じ batch に入れる。だから、親の行が書けない時は公開も無く、公開が通らない時は親の行も無い。
 * 呼ぶ所: lib/sky-tool-package-store.ts の publishDeclared（提出）と、lib/sky-tool-review.ts の review（提出を通らずに、審査で公開になる時）。
 *
 * 親は「出どころ」（NoahPublicationParentSource）に、先頭から順に聞く。知らない Agent なら null を返し、最初に知っていた 1 つを使う
 * （重みの合計は、1 つの出どころの中で 1 以下。混ぜると超えるため）。どこにも記録が無い Agent は、親の行を作らない。
 * 出どころを足す時は、NOAH_PUBLICATION_PARENT_SOURCES に 1 つ足す。
 * 親は、最初の公開で決まる。もう行がある子の次の版は、親が変わっていても、行を足さない（lib/noah-lineage-creators.ts の noahAgentParentStatements）。
 *
 * 作者は、出どころが知らない時（null）だけ、ここで公開の記録から引く。名義が売られると包みの user_id は買った人に変わるので、
 * 名義の最初の記録（noah_akira_titles の first。本番の realm='live' だけ。試しの名義は作者にしない）を先に見る。記録が無い時は、空のまま（その分はタンク）。
 */
import { eveCatalogLineage } from './eve-agent-lineage-catalog.ts';
import type { EveLineageTable } from './eve-agent-lineage.ts';
import { noahGeneParentSource } from './noah-gene-store.ts';
import { noahGenomesFromLineage } from './noah-genome-lineage.ts';
import {
  NOAH_LINEAGE_PARENTS_MAX, noahAgentParentStatements, noahLineageOwner, noahParentRowsFromGenomes, type NoahParentInput,
} from './noah-lineage-creators.ts';
import { SkySubmissionError } from './sky-submission.ts';
import type { SkyToolPackage } from './sky-tool-package.ts';

type Database = Pick<D1Database, 'prepare'>;
/** 公開する Agent。toolId が名義の鍵（子の鍵）、ownerId が公開する人。 */
export type NoahPublicationChild = { db: Database; toolId: string; ownerId: string; manifest: SkyToolPackage };
/** 親の出どころ。この Agent の記録を持たない時は null。親の familyKey は、親の名義の鍵（公開した包みの tool_id か、組み合わせの id）。 */
export type NoahPublicationParentSource = (child: NoahPublicationChild) => Promise<readonly NoahParentInput[] | null>;

/**
 * 登録した組み合わせ: eveRecordParents が残した親と、工程で使う Agent。血の割合は、遺伝子の記録の数え方。
 * 今の登録の id は「:」を含み、公開の識別名の形（lib/sky-tool-package.ts の Tool ID）に合わないので、公開の時には一度も当たらない。
 * その分の行は、道具 scripts/noah-agent-parents-backfill.mjs で足す。id の対応は、ここで作らない。
 */
export function noahRegisteredParentSource(table: () => EveLineageTable = eveCatalogLineage): NoahPublicationParentSource {
  return async ({ toolId }) => {
    const { combinations } = table();
    if (!combinations.some((file) => file.id === toolId)) return null;
    const genomes = noahGenomesFromLineage(table());
    if (!genomes.combination(toolId)) throw new Error('Noah lineage genome is missing');
    return noahParentRowsFromGenomes({ combinations, genome: (id) => genomes.combination(id), lookup: genomes.lookup })
      .find((row) => row.familyKey === toolId)!.parents;
  };
}

/** 登録した組み合わせ → 2 つを合わせて生んだ設計（lib/noah-gene-store.ts）の順に聞く。 */
export const NOAH_PUBLICATION_PARENT_SOURCES: readonly NoahPublicationParentSource[] = [noahRegisteredParentSource(), noahGeneParentSource];

/** 名義の鍵ごとの、最初の作者（公開の記録にある物だけ）。 */
async function recordedMakers(db: Database, keys: readonly string[]) {
  const makers = new Map<string, string>();
  const read = async (query: string) => (await db.prepare(query).bind(JSON.stringify(keys)).all<{ key: string; owner: string }>()).results ?? [];
  const add = (rows: readonly { key: string; owner: string }[]) => {
    for (const row of rows) if (!makers.has(row.key)) makers.set(row.key, row.owner);
  };
  try {
    add(await read("SELECT agent_ref AS key, owner_id AS owner FROM noah_akira_titles WHERE realm='live' AND cause='first' AND agent_ref IN (SELECT value FROM json_each(?)) ORDER BY effective_at, created_at"));
  } catch (error) {
    // 名義の表が無い DB では、名義はまだ 1 つも売られていない。ほかの誤りは、そのまま投げる。
    if (!(error instanceof Error && /no such table:?\s*noah_akira_titles/iu.test(error.message))) throw error;
  }
  add(await read('SELECT tool_id AS key, user_id AS owner FROM sky_tool_packages WHERE published_at IS NOT NULL AND tool_id IN (SELECT value FROM json_each(?)) ORDER BY created_at, package_key'));
  return makers;
}

/**
 * 提出前（submitted）の版を公開にする時の、親子の行を書く文。公開の状態に変える文の後ろに並べて、1 つの batch で流す。
 * publishedAt は、その文が published_at に書く時刻。公開に変わらなかった時は、どの文も何も書かない。
 */
export async function noahPublicationParentStatements(
  db: Database, version: { packageKey: string; manifestSha256: string; publishedAt: number },
  sources: readonly NoahPublicationParentSource[] = NOAH_PUBLICATION_PARENT_SOURCES,
): Promise<D1PreparedStatement[]> {
  const row = await db.prepare(`SELECT tool_id AS toolId, user_id AS ownerId, manifest FROM sky_tool_packages
    WHERE package_key=? AND manifest_sha256=? AND status='submitted'`).bind(version.packageKey, version.manifestSha256)
    .first<{ toolId: string; ownerId: string; manifest: string }>();
  if (!row) return [];
  const child: NoahPublicationChild = { db, toolId: row.toolId, ownerId: row.ownerId, manifest: JSON.parse(row.manifest) as SkyToolPackage };
  let parents: readonly NoahParentInput[] | null = null;
  for (const source of sources) if ((parents = await source(child))) break;
  if (!parents?.length) return [];
  if (parents.length > NOAH_LINEAGE_PARENTS_MAX)
    throw new SkySubmissionError(`1 つの Agent に記録できる親は ${NOAH_LINEAGE_PARENTS_MAX} までです。先に 2 つずつ合わせてください。`, 409);
  const unknown = parents.filter((parent) => parent.ownerId === null).map((parent) => parent.familyKey);
  const makers = unknown.length ? await recordedMakers(db, unknown) : new Map<string, string>();
  return noahAgentParentStatements(db, {
    familyKey: row.toolId, at: version.publishedAt,
    parents: parents.map((parent) => ({ ...parent, ownerId: parent.ownerId ?? noahLineageOwner(makers.get(parent.familyKey)) })),
  }, {
    sql: 'EXISTS (SELECT 1 FROM sky_tool_packages WHERE package_key=? AND manifest_sha256=? AND published_at=?)',
    args: [version.packageKey, version.manifestSha256, version.publishedAt],
  });
}
