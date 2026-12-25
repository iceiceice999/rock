/**
 * 「生む」の保存（W-noah-gene-3。表は drizzle/0103_noah_gene_births.sql）。式は lib/noah-gene.ts、親を引く所は lib/noah-gene-parents.ts。
 *
 * 1 回の「生む」に 1 つの番号（birthId）。できる物は、Eve の設計の下書き 1 つ（noah_agent_drafts。番号は birthId と同じ。本人だけが読める）と、記録 1 行。
 * - 同じ番号が 2 回来ても、下書きも記録も 1 つ。2 回目は、1 回目の結果を返す。同じ番号で親が違う時は断る。
 * - 同じ人が同時に生めるのは 1 件（候補）。表の索引が守る。途中で止まった物は、期限（下の数）が過ぎたら片付ける。
 * - 下書きと記録は、1 つの batch で両方書くか、どちらも書かない。公開はしない（公開は、本人が下書きから行う）。
 * - 親の Agent には、1 字も書かない。
 */
import { eveCombinationFiles } from './eve-combination-catalog.ts';
import { eveLineageWithParents, type EveLineageRecordedParent, type EveLineageView } from './eve-agent-lineage.ts';
import { evePlanDraft } from './eve-chat.ts';
import type { EveCombination } from './eve-combination.ts';
import { NoahAgentError, noahSha256 } from './noah-agent-upload.ts';
import { draftInputBytesSql, draftObjectBytesSql, NOAH_DRAFT_STORAGE } from './noah-draft-storage.ts';
import { isNoahGenePersonalKey, noahGeneBirthOf, noahGeneManifestId, type NoahGeneDesign, type NoahGeneParent } from './noah-gene.ts';
import { noahLineageOwner, type NoahParentInput } from './noah-lineage-creators.ts';
import { noahMarketplaceHref } from './noah-marketplace-view.ts';

type Db = Pick<D1Database, 'prepare' | 'batch'>;
/** 途中で止まった「生む」を片付けるまでの時間（候補）。生む処理は LLM を呼ばず、数秒で終わる。 */
export const NOAH_GENE_LEASE_MS = 60_000;
/** 祖先・子孫をたどる数の上限（候補）。超えた時は、確かめられないので断る（途中まで見て通さない）。 */
const KIN_MAX = 5000;
const KIN_DEPTH = 64;
export const NOAH_GENE_KIN = '片方がもう片方の子孫なので、この 2 つは合わせられません。別の Agent を選んでください。';
export const NOAH_GENE_KIN_LARGE = '家系の記録が大きすぎて、子孫かどうかを確かめられませんでした。別の Agent を選んでください。';
export const NOAH_GENE_BUSY = 'ほかの Agent を生んでいる途中です。終わってから、もう一度押してください。';
export const NOAH_GENE_MAKING = 'この Agent を生んでいる途中です。少し待ってから、もう一度押してください。';
export const NOAH_GENE_REUSED = 'この番号は、別の組み合わせに使われています。画面を開き直してください。';
export const NOAH_GENE_FULL = '下書きの保存数か保存量が上限です。不要な下書きを削除してから、もう一度押してください。';

type BirthRow = {
  id: string; owner_id: string; state: 'making' | 'born'; child_name: string; started_at: number; born_at: number | null;
  parent_a_key: string; parent_a_name: string; parent_a_owner_id: string | null; parent_a_num: number; parent_a_den: number;
  parent_b_key: string; parent_b_name: string; parent_b_owner_id: string | null; parent_b_num: number; parent_b_den: number;
};
export const NOAH_GENE_GONE = 'この組み合わせで生んだ設計は、登録したか削除したので、もう下書きにありません。もう一度生む時は、相手を選び直してください。';
/** 画面に返してよい形（作者の番号は入れない）。 */
export type NoahGeneBirth = { id: string; draftId: string; name: string; bornAt: number; parents: { key: string; name: string }[] };
const present = (row: BirthRow): NoahGeneBirth => ({ id: row.id, draftId: row.id, name: row.child_name, bornAt: row.born_at!,
  parents: [{ key: row.parent_a_key, name: row.parent_a_name }, { key: row.parent_b_key, name: row.parent_b_name }] });

const NO_PARENTS = /no such table:?\s*noah_agent_parents/iu;
/** 合わせた記録か、その元の下書き・登録の表が無い DB。どれが無くても、合わせて生んだ物は無い。 */
const NO_BIRTHS = /no such table:?\s*noah_(?:gene_births|agent_drafts|agent_uploads)/iu;

/** 登録した組み合わせの記録で、鍵の 1 代上か 1 代下。どの版が受け継いだ物も数える。 */
function catalogNext(records: readonly EveCombination[], keys: ReadonlySet<string>, way: 'up' | 'down'): string[] {
  return records.flatMap((c) => {
    const parents = [...c.steps.flatMap((step) => (step.agent?.ref ? [step.agent.ref] : [])), ...(c.parents ?? []).map((parent) => parent.id)];
    return way === 'up' ? (keys.has(c.id) ? parents : []) : parents.some((key) => keys.has(key)) ? [c.id] : [];
  });
}

export function createNoahGeneStore(deps: { db: Db; now?: () => number; combinations?: () => readonly EveCombination[] }) {
  const { db } = deps, now = deps.now ?? (() => Date.now());
  const read = (id: string) => db.prepare('SELECT * FROM noah_gene_births WHERE id=?').bind(id).first<BirthRow>();

  /**
   * 今ある家系の記録（親子の表・登録した組み合わせ・生んだ記録）で、祖先（up）か子孫（down）を全部たどる。complete が false の時は、数え切れていない。
   * 公開の前の子は、生んだ記録でたどる。down で見るのは、owner の子だけ（ほかの人の公開の前の Agent は、owner には選べない）。
   */
  async function kin(key: string, way: 'up' | 'down', owner = ''): Promise<{ keys: Set<string>; complete: boolean }> {
    const records = (deps.combinations ?? eveCombinationFiles)();
    const keys = new Set<string>(), [from, to] = way === 'up' ? ['family_key', 'parent_family_key'] : ['parent_family_key', 'family_key'];
    const mine = way === 'down' && owner ? await bornEdges(db, owner, null) : [];
    let frontier = [key], table = true;
    for (let depth = 0; frontier.length; depth += 1) {
      if (depth >= KIN_DEPTH) return { keys, complete: false };
      const at = new Set(frontier), next = catalogNext(records, at, way);
      if (way === 'up') next.push(...(await bornEdges(db, owner, frontier)).map((edge) => edge.parent));
      else next.push(...mine.filter((edge) => at.has(edge.parent)).map((edge) => edge.child));
      if (table) try {
        const rows = (await db.prepare(`SELECT DISTINCT ${to} AS key FROM noah_agent_parents WHERE ${from} IN (SELECT value FROM json_each(?)) LIMIT ?`)
          .bind(JSON.stringify(frontier), KIN_MAX + 1).all<{ key: string }>()).results;
        next.push(...rows.map((row) => row.key));
      } catch (error) {
        // 親子の表がまだ無い DB では、登録した組み合わせの記録だけでたどる。
        if (!(error instanceof Error && NO_PARENTS.test(error.message))) throw error;
        table = false;
      }
      frontier = [...new Set(next)].filter((item) => item !== key && !keys.has(item));
      for (const item of frontier) keys.add(item);
      if (keys.size > KIN_MAX) return { keys, complete: false };
    }
    return { keys, complete: true };
  }

  /** 片方がもう片方の子孫なら、その理由。そうでなければ null。 */
  async function kinProblem(a: string, b: string, owner = ''): Promise<string | null> {
    const [aboveA, aboveB] = [await kin(a, 'up', owner), await kin(b, 'up', owner)];
    if (aboveA.keys.has(b) || aboveB.keys.has(a)) return NOAH_GENE_KIN;
    return aboveA.complete && aboveB.complete ? null : NOAH_GENE_KIN_LARGE;
  }

  /** もう生んである時は、その結果。途中・別の人・別の親の時と、できた下書きがもう無い時は断る（2 つ目は作らない）。まだ無い時は null。 */
  async function settled(owner: string, birthId: string, keys: readonly string[]): Promise<NoahGeneBirth | null> {
    const row = await read(birthId);
    if (!row) return null;
    const same = row.owner_id === owner && keys.length === 2 && [row.parent_a_key, row.parent_b_key].every((key) => keys.includes(key));
    if (!same) throw new NoahAgentError(NOAH_GENE_REUSED, 409);
    if (row.state === 'born') {
      // 登録した下書きも、ごみ箱に入る（deleted_at が付く）。どちらも、下書きの画面では開けない。
      if (!(await db.prepare('SELECT 1 AS ok FROM noah_agent_drafts WHERE id=? AND owner_id=? AND deleted_at IS NULL').bind(birthId, owner).first())) throw new NoahAgentError(NOAH_GENE_GONE, 410);
      return present(row);
    }
    if (row.started_at > now() - NOAH_GENE_LEASE_MS) throw new NoahAgentError(NOAH_GENE_MAKING, 409);
    return null;
  }

  /** 1 つ生む。呼ぶ側が、2 つの親の確かめ（範囲・子孫）と設計を済ませて渡す。 */
  async function give(owner: string, birthId: string, pair: readonly NoahGeneParent[], design: NoahGeneDesign): Promise<NoahGeneBirth> {
    const keys = pair.map((parent) => parent.key), before = await settled(owner, birthId, keys);
    if (before) return before;
    // 枠が足りない時は、始める前に止める（下の batch でも、同じ条件でもう一度見る）。
    const draft = evePlanDraft(design.plan, [], birthId);
    const content = JSON.stringify({ ...draft, manifest: { ...draft.manifest, id: noahGeneManifestId(birthId) } });
    const bytes = new TextEncoder().encode(content).length, digest = await noahSha256(new TextEncoder().encode(content));
    const ROOM = `(SELECT COUNT(*) FROM noah_agent_drafts WHERE owner_id=? AND deleted_at IS NULL)<? AND ${draftInputBytesSql}+${draftObjectBytesSql}+?<=?`;
    const room = [owner, NOAH_DRAFT_STORAGE.drafts, owner, owner, bytes, NOAH_DRAFT_STORAGE.bytes] as const;
    if (!(await db.prepare(`SELECT 1 AS ok WHERE ${ROOM}`).bind(...room).first())) throw new NoahAgentError(NOAH_GENE_FULL, 429);
    if (await db.prepare('SELECT 1 AS ok FROM noah_agent_drafts WHERE id=?').bind(birthId).first()) throw new NoahAgentError(NOAH_GENE_REUSED, 409);

    const at = now(), weight = (key: string) => {
      const found = design.weights.find((item) => item.key === key);
      if (!found) throw new RangeError('Noah gene weight is missing');
      return [found.num, found.den];
    };
    const [a, b] = pair;
    await db.prepare("DELETE FROM noah_gene_births WHERE owner_id=? AND state='making' AND started_at<=?").bind(owner, at - NOAH_GENE_LEASE_MS).run();
    const claimed = await db.prepare(`INSERT INTO noah_gene_births (id, owner_id, state, child_name,
        parent_a_key, parent_a_name, parent_a_owner_id, parent_a_num, parent_a_den, parent_b_key, parent_b_name, parent_b_owner_id, parent_b_num, parent_b_den, started_at)
      VALUES (?, ?, 'making', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
      .bind(birthId, owner, design.plan.name, a.key, a.name, a.ownerId, ...weight(a.key), b.key, b.name, b.ownerId, ...weight(b.key), at).run();
    if (Number(claimed.meta.changes) !== 1) {
      const other = await settled(owner, birthId, keys);
      if (other) return other;
      throw new NoahAgentError(NOAH_GENE_BUSY, 409);
    }
    const held = "SELECT 1 FROM noah_gene_births WHERE id=? AND owner_id=? AND state='making' AND started_at=?";
    try {
      const results = await db.batch([
        db.prepare(`INSERT INTO noah_agent_drafts (id, owner_id, content, revision, command_id, input_sha256, created_at, updated_at)
          SELECT ?, ?, ?, 1, ?, ?, ?, ? WHERE EXISTS (${held}) AND ${ROOM}`)
          .bind(birthId, owner, content, birthId, digest, at, at, birthId, owner, at, ...room),
        db.prepare(`UPDATE noah_gene_births SET state='born', born_at=? WHERE id=? AND owner_id=? AND state='making' AND started_at=?
          AND EXISTS (SELECT 1 FROM noah_agent_drafts WHERE id=? AND owner_id=? AND input_sha256=?)`)
          .bind(at, birthId, owner, at, birthId, owner, digest),
      ]);
      if (results.some((result) => Number(result.meta.changes) !== 1)) throw new NoahAgentError(NOAH_GENE_FULL, 429);
    } catch (error) {
      // 作れなかった時は、途中の行だけを片付ける（born になった行は消さない）。片付けに失敗しても、期限で開く。
      await db.prepare("DELETE FROM noah_gene_births WHERE id=? AND owner_id=? AND state='making' AND started_at=?").bind(birthId, owner, at).run().catch(() => undefined);
      throw error;
    }
    return present((await read(birthId))!);
  }
  return { kin, kinProblem, settled, give };
}
export type NoahGeneStore = ReturnType<typeof createNoahGeneStore>;

/** 公開の時に、親子の表（noah_agent_parents）へ渡す親。noahAgentParentsRecord の parents に、そのまま入れられる形に private を足した物。 */
export type NoahGeneBirthParent = NoahParentInput & { /** 本人だけの Agent。公開の家系図では「非公開の親」とだけ出す。 */ private: boolean };

/**
 * 公開する Agent が「合わせて生んだ設計」なら、その親 2 つと血の割合を返す。違う時は null。書かない。
 * 見分け方は 2 つ: 識別名の印（noahGeneBirthOf(manifestId)）と、登録した元（uploadId）の下書き。識別名は本人が下書きで変えられるので、両方を渡すとよい。
 * 本人（owner）が生んだ物だけを返す（ほかの人の番号を識別名に書いても、親にならない）。
 */
export async function noahGeneBirthParents(db: Pick<D1Database, 'prepare'>, owner: string, from: { manifestId?: unknown; uploadId?: string | null }):
Promise<{ birthId: string; parents: NoahGeneBirthParent[] } | null> {
  try {
    let id = noahGeneBirthOf(from.manifestId);
    if (!id && from.uploadId) id = (await db.prepare(`SELECT b.id FROM noah_agent_drafts d JOIN noah_gene_births b ON b.id=d.id
      WHERE d.registered_upload_id=? AND d.owner_id=? ORDER BY d.updated_at DESC LIMIT 1`).bind(from.uploadId, owner).first<{ id: string }>())?.id ?? null;
    if (!id) return null;
    const row = await db.prepare("SELECT * FROM noah_gene_births WHERE id=? AND owner_id=? AND state='born'").bind(id, owner).first<BirthRow>();
    if (!row) return null;
    const parent = (familyKey: string, num: number, den: number, ownerId: string | null): NoahGeneBirthParent => ({
      familyKey, weight: { num: Number(num), den: Number(den) }, private: isNoahGenePersonalKey(familyKey),
      // 親子の表に書けない形の作者は、空（ほかの出どころと同じ決まり）。
      ownerId: noahLineageOwner(ownerId),
    });
    return { birthId: row.id, parents: [
      parent(row.parent_a_key, row.parent_a_num, row.parent_a_den, row.parent_a_owner_id),
      parent(row.parent_b_key, row.parent_b_num, row.parent_b_den, row.parent_b_owner_id),
    ] };
  } catch (error) {
    // 表がまだ無い DB では、合わせて生んだ物も無い。
    if (error instanceof Error && NO_BIRTHS.test(error.message)) return null;
    throw error;
  }
}

/** 公開の画面が作る識別名（lib/noah-publication-form.ts の noahPublicationAgentId）。コードを付けない公開では、登録した元の番号がここにだけ残る。 */
const UPLOAD_OF = /^dev\.noah-[a-f0-9]{16}\.agent-([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/u;

/** 登録した時の識別名。下書きを戻すと、下書き側の登録の番号が消えるので、登録の記録に残る印でもたどる。 */
async function uploadedManifestId(db: Pick<D1Database, 'prepare'>, owner: string, uploadId: string): Promise<string | null> {
  try {
    return (await db.prepare("SELECT json_extract(manifest,'$.id') AS id FROM noah_agent_uploads WHERE id=? AND owner_id=? AND json_valid(manifest)")
      .bind(uploadId, owner).first<{ id: string | null }>())?.id ?? null;
  } catch (error) {
    if (error instanceof Error && NO_BIRTHS.test(error.message)) return null;
    throw error;
  }
}

/**
 * 生んだ記録にある親子。鍵（包みの tool_id か、下書きの識別名）ごとに、下の noahGeneParentSource と同じ順で、生んだ番号を引く:
 * 登録した元の下書き → 登録した時の識別名の印 → 鍵の印。公開の前でも引ける。keys が null の時は、owner の包みの全部。
 * ほかの人の公開の前の版は、その Agent に公開した版がまだ無い時だけ見る（見えない版のせいで、公開した Agent を断らない）。
 */
async function bornEdges(db: Pick<D1Database, 'prepare'>, owner: string, keys: readonly string[] | null): Promise<{ child: string; parent: string }[]> {
  const asked = keys?.filter((key) => !isNoahGenePersonalKey(key)) ?? null;
  if (asked && !asked.length) return [];
  const read = async <Row>(query: string, ...args: string[]) => {
    try { return (await db.prepare(query).bind(...args).all<Row>()).results; } catch (error) {
      // 表がまだ無い DB では、その表から分かる親子も無い。
      if (error instanceof Error && NO_BIRTHS.test(error.message)) return [];
      throw error;
    }
  };
  const packages = await read<{ child: string; owner: string; upload: string | null }>(`SELECT p.tool_id AS child, p.user_id AS owner,
      CASE WHEN json_valid(p.manifest) THEN json_extract(p.manifest,'$.source.artifact.uploadId') END AS upload FROM sky_tool_packages p
    WHERE ${asked ? `p.tool_id IN (SELECT value FROM json_each(?)) AND (p.user_id=? OR p.published_at IS NOT NULL
      OR NOT EXISTS (SELECT 1 FROM sky_tool_packages o WHERE o.tool_id=p.tool_id AND o.published_at IS NOT NULL))` : 'p.user_id=?'}`,
    ...(asked ? [JSON.stringify(asked)] : []), owner);
  const known = new Set(packages.map((row) => row.child));
  const found = [...packages, ...(asked ?? []).filter((key) => !known.has(key)).map((child) => ({ child, owner, upload: null }))]
    .map((row) => ({ ...row, upload: row.upload ?? UPLOAD_OF.exec(row.child)?.[1] ?? null, mark: noahGeneBirthOf(row.child) }))
    .filter((row) => row.upload || row.mark);
  if (!found.length) return [];
  const uploads = JSON.stringify([...new Set(found.flatMap((row) => row.upload ?? []))]);
  const [drafts, manifests] = await Promise.all([
    read<{ upload: string; owner: string; id: string }>(`SELECT d.registered_upload_id AS upload, d.owner_id AS owner, d.id FROM noah_agent_drafts d JOIN noah_gene_births b ON b.id=d.id
      WHERE d.registered_upload_id IN (SELECT value FROM json_each(?)) ORDER BY d.updated_at DESC`, uploads),
    read<{ upload: string; owner: string; id: string | null }>(`SELECT id AS upload, owner_id AS owner, json_extract(manifest,'$.id') AS id FROM noah_agent_uploads
      WHERE id IN (SELECT value FROM json_each(?)) AND json_valid(manifest)`, uploads),
  ]);
  const wanted = found.map((row) => {
    const same = (item: { upload: string; owner: string }) => item.upload === row.upload && item.owner === row.owner;
    return { ...row, ids: [drafts.find(same)?.id, noahGeneBirthOf(manifests.find(same)?.id), row.mark].filter((id): id is string => !!id) };
  });
  const births = new Map((await read<BirthRow>("SELECT * FROM noah_gene_births WHERE state='born' AND id IN (SELECT value FROM json_each(?))",
    JSON.stringify([...new Set(wanted.flatMap((row) => row.ids))]))).map((row) => [row.id, row]));
  return wanted.flatMap(({ child, owner: maker, ids }) => {
    const birth = ids.map((id) => births.get(id)).find((row) => row?.owner_id === maker);
    return birth ? [birth.parent_a_key, birth.parent_b_key].filter((parent) => parent !== child).map((parent) => ({ child, parent })) : [];
  });
}

/**
 * 公開の親子の行の「出どころ」（lib/noah-publication-parents.ts の NoahPublicationParentSource と同じ形）。
 * 合わせて生んだ設計から公開した Agent なら親 2 つ、違う時は null（次の出どころへ）。
 * 親の新しい版として公開した時は、その親は自分自身なので入れない（前の版は同じ名義。親にならない）。
 */
export async function noahGeneParentSource(child: { db: Pick<D1Database, 'prepare'>; toolId: string; ownerId: string; manifest: { source?: { artifact?: { uploadId?: string } } } }): Promise<NoahParentInput[] | null> {
  const { db, toolId, ownerId: owner } = child;
  const uploadId = child.manifest.source?.artifact?.uploadId ?? UPLOAD_OF.exec(toolId)?.[1] ?? null;
  const birth = (uploadId ? await noahGeneBirthParents(db, owner, { uploadId })
      ?? await noahGeneBirthParents(db, owner, { manifestId: await uploadedManifestId(db, owner, uploadId) }) : null)
    ?? await noahGeneBirthParents(db, owner, { manifestId: toolId });
  return birth?.parents.filter((parent) => parent.familyKey !== toolId).map(({ familyKey, weight, ownerId }) => ({ familyKey, weight, ownerId })) ?? null;
}

/** 一覧に載っていて、だれでも開ける Agent（条件は lib/noah-gene-parents.ts の LISTED と同じ）。 */
const OPEN_LISTED = `SELECT f.id AS key, c.name FROM noah_intake_families f JOIN noah_intake_candidates c ON c.id=f.representative_id
  WHERE f.listed=1 AND f.level>=1 AND f.withdrawn_at IS NULL AND f.hidden_at IS NULL AND f.id IN (SELECT value FROM json_each(?))`;
/** 審査を通って、だれでも開ける包み（条件は lib/noah-feed.ts の一覧と同じ）。新しい版が先。 */
const OPEN_PACKAGES = `SELECT p.tool_id AS key, p.package_key AS packageKey, json_extract(p.manifest,'$.name') AS name FROM sky_tool_packages p
  WHERE p.tool_id IN (SELECT value FROM json_each(?)) AND p.status='verified' AND p.published_at IS NOT NULL
    AND EXISTS (SELECT 1 FROM sky_tool_package_reviews r WHERE r.package_key=p.package_key AND r.manifest_sha256=p.manifest_sha256
      AND r.decision='verified' AND (r.expires_at IS NULL OR r.expires_at>?))
  ORDER BY p.published_at DESC, p.package_key DESC`;

/**
 * 親子の表（noah_agent_parents）にある親を、詳細の家系図に足す（W-noah-gene-5。R-noah-gene-01）。読むだけ。
 * 名前と行き先を出すのは、だれでも開けると確かめられた親だけ（登録した組み合わせ・一覧に載っている Agent・審査を通った包み）。
 * 本人だけの Agent（personal:）と、確かめられない親は「非公開の親」。作者の番号は、読まない。
 * 親子の表が無い・読めない時は、元の家系図のまま返す（詳細のページを落とさない）。
 */
export async function noahLineageWithRecordedParents(db: Pick<D1Database, 'prepare'>, view: EveLineageView, familyKey: string,
  deps: { now?: () => number; combinations?: () => readonly EveCombination[] } = {}): Promise<EveLineageView> {
  let keys: string[];
  try {
    keys = (await db.prepare('SELECT parent_family_key AS key FROM noah_agent_parents WHERE family_key=? ORDER BY created_at, parent_family_key')
      .bind(familyKey).all<{ key: string }>()).results.map((row) => row.key);
  } catch { return view; }
  if (!keys.length) return view;
  const ask = JSON.stringify(keys.filter((key) => !isNoahGenePersonalKey(key)));
  // 確かめる表が読めない時は、公開と言わない（非公開の親として出す）。
  const read = async <Row>(query: string, ...args: (string | number)[]) => {
    try { return (await db.prepare(query).bind(...args).all<Row>()).results; } catch { return []; }
  };
  const [listed, packages] = await Promise.all([
    read<{ key: string; name: string }>(OPEN_LISTED, ask),
    read<{ key: string; packageKey: string; name: string }>(OPEN_PACKAGES, ask, (deps.now ?? Date.now)()),
  ]);
  // 同じ鍵の時の優先は、親を選ぶ時（lib/noah-gene-parents.ts の find）と同じ: 組み合わせ → 一覧 → 包み。
  const open = new Map<string, EveLineageRecordedParent>();
  for (const c of [...(deps.combinations ?? eveCombinationFiles)()].sort((a, b) => b.version - a.version))
    if (!open.has(c.id)) open.set(c.id, { ref: c.id, title: c.title, isPublic: true, kind: 'combination' });
  for (const row of listed) if (!open.has(row.key)) open.set(row.key, { ref: row.key, title: row.name, isPublic: true });
  for (const row of packages) if (!open.has(row.key)) open.set(row.key, { ref: row.key, title: row.name, isPublic: true, href: noahMarketplaceHref({ package: row.packageKey }) });
  return eveLineageWithParents(view, keys.map((key) =>
    (isNoahGenePersonalKey(key) ? undefined : open.get(key)) ?? { ref: key, title: '', isPublic: false }));
}
