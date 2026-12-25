/**
 * 祖先の作者を引く（作業票 290。設計: docs/noah/pass-cabin-ark-20261213.md の 5.5・7.1、docs/noah/agent-genome.md の 3.5）。
 * 名義を丸ごと売った時の 16% のうち「遺伝子の作者の分」（lib/noah-akira.ts の akiraLineageShares）と、Cabin・応援の同じ分が使う。
 *
 * 記録は、親と子を結ぶ表 noah_agent_parents（drizzle/0085_noah_agent_parents.sql）。鍵は「名義の鍵」（アキラ決済の agent_ref と同じ。
 * 公開した包みの tool_id。登録した組み合わせは、その id）。1 行が 1 本の親子で、血の割合（分数のまま）と、親を作った人（owner。無い時は NULL）を持つ。
 *
 * 決まり:
 * - [0] が 1 代前。5 代前まで。1 代を 1 回の問い合わせで引く（問い合わせは、代の数まで）。
 * - 代の血の割合は、親子の割合を掛けて、同じ代の中で足して 1 になるように割った物（分数のまま計算して、最後に小数にする）。
 *   作者の owner が無い親の分は、返さない。だから、1 つの代の重みの合計は 1 以下で、足りない分を、呼ぶ側がタンクに入れる。
 * - 同じ作者が同じ代に 2 回いたら、足す。
 * - 一度訪ねた名義の鍵は、もう訪ねない（自分自身が祖先にいる輪でも止まる。後の代に同じ祖先が出ても、早い代の 1 回だけ数える）。
 * - 推測で親を足さない。表に無い親子は、無い。
 */
import { AKIRA_LINEAGE_GENERATIONS } from './noah-akira-config.ts';
import {
  noahFraction, noahFractionAdd, noahFractionCompare, noahFractionMul, noahFractionNumber, noahGenomeLine,
  type NoahFraction, type NoahGenome, type NoahGenomeLookup, type NoahGenomeRef,
} from './noah-genome.ts';

/** 祖先の代の数。値は、割合と同じ所（lib/noah-akira-config.ts）で決める。こちらは DB を引く側の上限。 */
export const NOAH_LINEAGE_GENERATIONS = AKIRA_LINEAGE_GENERATIONS;
/** 1 代で読む親子の行の上限。これを超える時は、途中で切らずに止める（読めた分だけで払うと、額が合わなくなるため）。 */
export const NOAH_LINEAGE_ROWS_MAX = 5000;
/** 1 つの子に書ける親の数。行は最初の 1 回しか書かないので、版を重ねても、この数を超えない。 */
export const NOAH_LINEAGE_PARENTS_MAX = 45;

export type NoahLineageCreator = { readonly ownerId: string; readonly weight: number };
export type NoahLineageCreators = readonly (readonly NoahLineageCreator[])[];
/** 親子の 1 行（表の行と同じ形）。 */
export type NoahParentEdge = {
  familyKey: string;
  parentFamilyKey: string;
  weightNum: number;
  weightDen: number;
  parentOwnerId: string | null;
  createdAt: number;
};

/** 空白と制御文字を含まない、長さ 1〜max の文字。 */
const plain = (value: unknown, max: number): value is string => {
  if (typeof value !== 'string' || value.length === 0 || value.length > max) return false;
  for (let i = 0; i < value.length; i += 1) if (value.charCodeAt(i) < 0x21 || /\s/u.test(value[i])) return false;
  return true;
};
const isKey = (value: unknown): value is string => plain(value, 300);
const isOwner = (value: unknown): value is string => plain(value, 64);
/** 記録にあった作者。owner の id の形でない時は、空（null）。 */
export const noahLineageOwner = (value: unknown): string | null => (isOwner(value) ? value : null);
const isWeight = (num: unknown, den: unknown) =>
  Number.isSafeInteger(num) && Number.isSafeInteger(den) && (num as number) >= 1 && (den as number) >= (num as number);
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * 祖先の作者を、代ごとに引く（純関数の芯）。parentsOf は、名義の鍵の一覧を受けて、その鍵を子とする親子の行を返す（1 代に 1 回呼ぶ）。
 * 返す形は akiraLineageShares の generations にそのまま渡せる。後ろの空の代は落とす（途中の空の代は残す。その代の分はタンク）。
 */
export async function noahLineageCreatorsFrom(
  familyKey: string,
  parentsOf: (keys: readonly string[]) => Promise<readonly NoahParentEdge[]>,
  generations = NOAH_LINEAGE_GENERATIONS,
): Promise<NoahLineageCreators> {
  if (!isKey(familyKey)) throw new RangeError('Noah lineage key is invalid');
  const depth = Math.max(0, Math.min(NOAH_LINEAGE_GENERATIONS, Math.floor(generations)));
  const visited = new Set<string>([familyKey]);
  let frontier = new Map<string, NoahFraction>([[familyKey, noahFraction(1)]]);
  const out: NoahLineageCreator[][] = [];
  for (let g = 0; g < depth && frontier.size > 0; g += 1) {
    const rows = await parentsOf([...frontier.keys()].sort(byText));
    if (rows.length > NOAH_LINEAGE_ROWS_MAX) throw new RangeError('Noah lineage has too many parent rows');
    // 同じ親が、同じ代で 2 本の道から来たら、足す。作者は、その親の一番古い行の物（同じ時刻なら、子の鍵の順）。
    const ordered = [...rows].sort((a, b) => a.createdAt - b.createdAt || byText(a.familyKey, b.familyKey) || byText(a.parentFamilyKey, b.parentFamilyKey));
    const next = new Map<string, { weight: NoahFraction; ownerId: string | null }>();
    for (const row of ordered) {
      const child = frontier.get(row.familyKey);
      if (!child || !isKey(row.parentFamilyKey) || visited.has(row.parentFamilyKey)) continue;
      if (!isWeight(row.weightNum, row.weightDen)) throw new RangeError('Noah lineage weight is invalid');
      const weight = noahFractionMul(child, noahFraction(row.weightNum, row.weightDen));
      const held = next.get(row.parentFamilyKey);
      next.set(row.parentFamilyKey, {
        weight: held ? noahFractionAdd(held.weight, weight) : weight,
        ownerId: held ? held.ownerId : (isOwner(row.parentOwnerId) ? row.parentOwnerId : null),
      });
    }
    for (const key of next.keys()) visited.add(key);
    const total = [...next.values()].reduce((sum, item) => noahFractionAdd(sum, item.weight), noahFraction(0));
    const owners = new Map<string, NoahFraction>();
    if (noahFractionCompare(total, noahFraction(0)) > 0) {
      for (const item of next.values()) {
        if (!item.ownerId) continue;
        const share = noahFraction(item.weight.n * total.d, item.weight.d * total.n);
        owners.set(item.ownerId, owners.has(item.ownerId) ? noahFractionAdd(owners.get(item.ownerId)!, share) : share);
      }
    }
    out.push([...owners].sort((a, b) => byText(a[0], b[0])).map(([ownerId, share]) => ({ ownerId, weight: noahFractionNumber(share) })));
    frontier = new Map([...next].map(([key, item]) => [key, item.weight]));
  }
  while (out.length && out[out.length - 1].length === 0) out.pop();
  return out;
}

/** 親子の行だけから引く（試験と、書く前の確かめ用）。 */
export function noahLineageCreatorsFromEdges(familyKey: string, edges: readonly NoahParentEdge[], generations?: number) {
  return noahLineageCreatorsFrom(familyKey, async (keys) => {
    const wanted = new Set(keys);
    return edges.filter((edge) => wanted.has(edge.familyKey));
  }, generations);
}

type Database = Pick<D1Database, 'prepare' | 'batch'>;
const NO_TABLE = /no such table:?\s*noah_agent_parents/iu;

/**
 * DB から引く関数を作る。返す関数の形は、名義の売り買いの deps.lineage（lib/noah-akira-title.ts）と同じ。
 * 表がまだ無い DB（本番に migration を当てる前）では、祖先がいない（全部タンク）と読む。ほかの誤りは、そのまま投げる。
 */
export function noahLineageCreators(db: Database) {
  return async (familyKey: string): Promise<NoahLineageCreators> => {
    try {
      return await noahLineageCreatorsFrom(familyKey, async (keys) => {
        const rows = (await db.prepare(
          `SELECT family_key, parent_family_key, weight_num, weight_den, parent_owner_id, created_at FROM noah_agent_parents
            WHERE family_key IN (SELECT value FROM json_each(?)) ORDER BY created_at, family_key, parent_family_key LIMIT ?`,
        ).bind(JSON.stringify(keys), NOAH_LINEAGE_ROWS_MAX + 1).all<{
          family_key: string; parent_family_key: string; weight_num: number; weight_den: number; parent_owner_id: string | null; created_at: number;
        }>()).results ?? [];
        return rows.map((row) => ({
          familyKey: row.family_key, parentFamilyKey: row.parent_family_key, weightNum: Number(row.weight_num), weightDen: Number(row.weight_den),
          parentOwnerId: row.parent_owner_id, createdAt: Number(row.created_at),
        }));
      });
    } catch (error) {
      if (error instanceof Error && NO_TABLE.test(error.message)) return [];
      throw error;
    }
  };
}

export type NoahParentInput = { familyKey: string; weight: { num: number; den: number }; ownerId: string | null };

/**
 * 親子を書く文を作る（確かめてから。1 つでも正しくなければ投げる）。足すだけで、書いた行は変えない。
 * 仮の決め（根拠 R-noah-gene-04）: 親は、最初の公開で決まる。もう行がある子には、親が同じでも違っても、1 行も足さない。
 * だから、親の全部を 1 つの文で入れる（子の行の有無は、その文が 1 行目を入れる前に見る。公開が同時に 2 つ来ても、片方の親だけが全部入る）。
 * 公開の入口（lib/noah-publication-parents.ts）は、公開の状態に変える文と同じ batch に入れる。only は、行を書く条件。
 * 重みの合計は 1 以下（自分の単位の分は、親に入らない）。作者は、書く時に記録から分かっている物だけ（分からない時は null。推測で入れない）。
 */
export function noahAgentParentStatements(
  db: Pick<D1Database, 'prepare'>, input: { familyKey: string; parents: readonly NoahParentInput[]; at: number },
  only: { sql: string; args: readonly (string | number)[] } = { sql: '1', args: [] },
): D1PreparedStatement[] {
  if (!isKey(input.familyKey)) throw new RangeError('Noah lineage key is invalid');
  if (!Number.isSafeInteger(input.at) || input.at < 0) throw new RangeError('Noah lineage time is invalid');
  if (input.parents.length === 0) return [];
  if (input.parents.length > NOAH_LINEAGE_PARENTS_MAX) throw new RangeError('Noah lineage has too many parents');
  const seen = new Set<string>();
  let total = noahFraction(0);
  for (const parent of input.parents) {
    if (!isKey(parent.familyKey) || parent.familyKey === input.familyKey || seen.has(parent.familyKey)) throw new RangeError('Noah lineage parent is invalid');
    if (!isWeight(parent.weight?.num, parent.weight?.den)) throw new RangeError('Noah lineage weight is invalid');
    if (parent.ownerId !== null && !isOwner(parent.ownerId)) throw new RangeError('Noah lineage owner is invalid');
    seen.add(parent.familyKey);
    total = noahFractionAdd(total, noahFraction(parent.weight.num, parent.weight.den));
  }
  if (noahFractionCompare(total, noahFraction(1)) > 0) throw new RangeError('Noah lineage weights add up to more than 1');
  const rows = input.parents.map((parent) => {
    const reduced = noahFraction(parent.weight.num, parent.weight.den);
    return [parent.familyKey, Number(reduced.n), Number(reduced.d), parent.ownerId];
  });
  return [db.prepare(
    `INSERT INTO noah_agent_parents (family_key, parent_family_key, weight_num, weight_den, parent_owner_id, created_at)
      SELECT ?, json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]'), ?
        FROM json_each(?)
        WHERE NOT EXISTS (SELECT 1 FROM noah_agent_parents WHERE family_key=?) AND (${only.sql})`,
  ).bind(input.familyKey, input.at, JSON.stringify(rows), input.familyKey, ...only.args)];
}

/** 親子だけを書く。全部書くか、何も書かないか（もう行がある子には、何も書かない）。 */
export async function noahAgentParentsRecord(db: Database, input: { familyKey: string; parents: readonly NoahParentInput[]; at: number }) {
  const statements = noahAgentParentStatements(db, input);
  if (statements.length === 0) return { written: 0 };
  const results = await db.batch(statements);
  return { written: results.reduce((sum, result) => sum + Number(result.meta?.changes ?? 0), 0) };
}

/** 遺伝子の記録の名前から、名義の鍵。部品（p:ref@版）は ref、組み合わせ（id@版）は id。 */
export function noahGenomeFamilyKey(ref: NoahGenomeRef): string {
  const line = noahGenomeLine(ref);
  return line.startsWith('p:') ? line.slice(2) : line;
}

/**
 * 遺伝子の記録（lib/noah-genome.ts）から、1 代前の親と、その血の割合を出す（今ある記録から表を作る道具が使う）。
 * 働いている単位を 1 つずつ、どの親から入ったかで数える。単位の数の割合（docs/noah/agent-genome.md の 3.5 と同じ数え方）。
 * - 自分の単位（つなぎ目）は、親に入らない。
 * - 元にした親（base）・前の版（previous）から受け継いだ単位は、記録を作った時と同じ順（元にした親が先）で、持っていた親を探す。
 *   前の版から来た単位は、前の版の中で、どの親から入ったかを、さかのぼって決める（前の版は同じ名義なので、親にならない）。
 * - 部品（part）の単位は、その部品。
 * 合計は 1 以下（自分の単位の分だけ 1 より小さい）。親は、名義の鍵の順。
 */
export function noahGenomeParentShares(genome: NoahGenome, lookup: NoahGenomeLookup): { familyKey: string; share: NoahFraction }[] {
  const self = noahGenomeFamilyKey(genome.ref);
  const has = (holder: NoahGenome, key: string, origin: string) =>
    [...holder.active, ...holder.dormant].some((gene) => gene.key === key && gene.origin === origin);
  const via = (current: NoahGenome, key: string, origin: string, depth: number): string | null => {
    if (depth > 64) return null;
    if (noahGenomeFamilyKey(origin) === self) return null;
    const sources = [
      ...current.parents.filter((parent) => parent.relation === 'base'),
      ...current.parents.filter((parent) => parent.relation === 'previous'),
    ];
    for (const parent of sources) {
      const held = lookup(parent.ref);
      if (!held || !has(held, key, origin)) continue;
      return parent.relation === 'base' ? noahGenomeFamilyKey(parent.ref) : via(held, key, origin, depth + 1);
    }
    return current.parents.some((parent) => parent.relation === 'part' && parent.ref === origin) ? noahGenomeFamilyKey(origin) : null;
  };
  const each = noahFraction(1, genome.active.length);
  const shares = new Map<string, NoahFraction>();
  for (const gene of genome.active) {
    const parent = via(genome, gene.key, gene.origin, 0);
    if (!parent || parent === self) continue;
    shares.set(parent, noahFractionAdd(shares.get(parent) ?? noahFraction(0), each));
  }
  return [...shares].sort((a, b) => byText(a[0], b[0])).map(([familyKey, share]) => ({ familyKey, share }));
}

/**
 * 登録した組み合わせ（一番新しい版）の遺伝子の記録から、表に書く親子の行を作る（今ある記録から後で入れる道具 scripts/noah-agent-parents-backfill.mjs が使う）。
 * - 子の鍵は組み合わせの id。親の鍵は、部品なら部品の ref、元にした組み合わせなら、その id。
 * - 親の作者は、元にした組み合わせの作者（author が person の時）を、owners で Noah の owner の id に直せた時だけ入れる。直せない作者・部品・Eve が作った物は null。
 *   作者の id は組み合わせのファイルに書いた名前で、Noah の owner の id と同じかは、記録からは確かめられない。だから、決める人が owners を渡すまでは入れない。
 */
export function noahParentRowsFromGenomes(input: {
  combinations: readonly { id: string; version: number; author: { kind: 'eve' } | { kind: 'person'; id: string } }[];
  genome: (id: string) => NoahGenome | undefined;
  lookup: NoahGenomeLookup;
  owners?: (authorId: string) => string | null;
}): { familyKey: string; parents: NoahParentInput[]; problems: string[] }[] {
  const newest = new Map<string, (typeof input.combinations)[number]>();
  for (const c of input.combinations) if ((newest.get(c.id)?.version ?? 0) < c.version) newest.set(c.id, c);
  const out: { familyKey: string; parents: NoahParentInput[]; problems: string[] }[] = [];
  for (const id of [...newest.keys()].sort(byText)) {
    const genome = input.genome(id);
    if (!genome) { out.push({ familyKey: id, parents: [], problems: ['遺伝子の記録が無い'] }); continue; }
    const problems: string[] = [];
    const parents = noahGenomeParentShares(genome, input.lookup).map(({ familyKey, share }) => {
      const file = newest.get(familyKey);
      let ownerId: string | null = null;
      if (file?.author.kind === 'person') {
        ownerId = input.owners?.(file.author.id) ?? null;
        if (!ownerId) problems.push(`${familyKey}: 作者 ${file.author.id} を Noah の owner の id に直す対応が無い`);
      } else if (!file) problems.push(`${familyKey}: 部品（作者の owner の記録が無い）`);
      else problems.push(`${familyKey}: Eve が作った組み合わせ（作者の owner が無い）`);
      return { familyKey, weight: { num: Number(share.n), den: Number(share.d) }, ownerId };
    });
    out.push({ familyKey: id, parents, problems });
  }
  return out;
}
