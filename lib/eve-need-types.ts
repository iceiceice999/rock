/**
 * 確かめた型の棚と、負の周期表のマスの部品の棚（W-eve-need-resolution-3・8。R-eve-need-resolution-03・06）。
 *
 *  - 型: Jev の試験に通り、しかも本人が「消えた」と答えた作り方。残すのは、粗い欄・役割・部品の番号・合格条件・例題だけ。
 *    本人の 1 文・負の印の言葉・名前は、受け取る口そのものを持たない（粗い欄だけから作り直す）。慎重な負は、分野と時間帯を持たない。
 *    同じ負を頼んだ人が EVE_SHARED_BUILD_MIN_PEOPLE 人になるまでは、誰にも出さない（1 人の中身が透けるため）。
 *  - マスの部品: 役割 × 分野の部品。材料に本人の言葉が入らないので、頼んだ人が 1 人でも作って置いてよい。
 *    同じマスの部品は 1 つだけ（無い時だけ書く、で守る）。
 *
 * 置き場は R2。人の印は、どちらにも書かない。「何人が頼んだか」は、呼ぶ側が表（eve_need_builds）で数えて渡す。
 */
import { EVE_SHARED_BUILD_MIN_PEOPLE } from './eve-need-birth.ts';
import { EVE_CELL_ROLES, eveCellKey, type EveCellDomain, type EveCellKey } from './eve-need-cells.ts';
import type { EveNeedRequestBucket } from './eve-need-requests.ts';
import { eveNeedCoarseFrom, eveNeedSpec, type EveNeedCoarseFrame } from './eve-need-spec.ts';
import { NOAH_NEED_DOMAINS, type NoahCardRole } from './noah-need-concepts.ts';
import { EVE_BUILD_INSTRUCTIONS_LIMIT } from './eve-personal-build.ts';
import { jevTrialNeeds } from './jev-trial.ts';

export const EVE_NEED_SHELF_PREFIX = 'eve/need-types/v1/';

export type EveNeedType = {
  schema: 'eve-need-type/1';
  key: string;
  coarse: EveNeedCoarseFrame;
  roles: NoahCardRole[];
  /** 使う部品の番号（マスの鍵）。 */
  parts: EveCellKey[];
  acceptance: string;
  examples: string[];
};
export type EveNeedCellPart = { schema: 'eve-need-cell/1'; key: EveCellKey; does: string; accept: string; instructions: string };

/** 型の鍵。時間帯は人ごとの違いなので入れない。種類が読めない負は、型にしない（null）。 */
export function eveNeedTypeKey(coarse: EveNeedCoarseFrame | null | undefined): string | null {
  return coarse?.kind ? [coarse.kind, coarse.stage ?? 'any', coarse.domain ?? 'any', coarse.period ?? 'any'].join('.') : null;
}

/** 例題は、粗い欄だけから作る。受け取った例題は使わない（本人の文が入る口を作らないため）。 */
function examplesOf(coarse: EveNeedCoarseFrame): string[] {
  const spec = eveNeedSpec({ mode: 'shared', coarse, signature: [], brief: null });
  return [...new Set([spec.pain, ...spec.examples.map((example) => example.input)])];
}
const cellRole = (role: unknown): role is NoahCardRole => (EVE_CELL_ROLES as readonly unknown[]).includes(role);

/**
 * 型を作る。入れてよいのは、決まった一覧の値だけの粗い欄・役割・マスと、Jev が機械で読める合格条件だけ。
 * 余分な欄は写さない。部品の分野は、型の分野にそろえる（慎重な負は「分野なし」になる）。
 */
export function eveNeedType(input: { coarse: EveNeedCoarseFrame; sensitive: boolean; roles: readonly NoahCardRole[]; parts: readonly EveCellKey[]; acceptance: string }): EveNeedType | null {
  const { kind, stage, domain, period } = input.coarse;
  const coarse = eveNeedCoarseFrom({ kind, stage, domain: input.sensitive ? null : domain, period, bucket: null });
  const key = eveNeedTypeKey(coarse);
  if (!coarse || !key || !jevTrialNeeds(input.acceptance)) return null;
  return {
    schema: 'eve-need-type/1', key, coarse,
    roles: [...new Set(input.roles.filter(cellRole))],
    parts: [...new Set(input.parts.filter(eveNeedCellKeyValid).map((part) => eveCellKey(part.split(':')[0] as NoahCardRole, coarse.domain)))],
    acceptance: input.acceptance,
    examples: examplesOf(coarse),
  };
}

export function eveNeedCellKeyValid(key: string): key is EveCellKey {
  const [role, domain, extra] = key.split(':');
  return extra === undefined && (EVE_CELL_ROLES as readonly string[]).includes(role) && [...NOAH_NEED_DOMAINS, 'any'].includes(domain as EveCellDomain);
}

const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string');
/** 書く前と読んだ後に、同じ確かめを通す。決まった欄だけを写し、余分な欄は捨てる。 */
function readType(value: unknown, key: string): EveNeedType | null {
  const row = value as Partial<EveNeedType> | null;
  const coarse = eveNeedCoarseFrom(row?.coarse);
  if (row?.schema !== 'eve-need-type/1' || !coarse || coarse.bucket || row.key !== key || eveNeedTypeKey(coarse) !== key) return null;
  if (!strings(row.roles) || !row.roles.every(cellRole) || !strings(row.parts) || !row.parts.every((part) => eveNeedCellKeyValid(part) && part.endsWith(`:${coarse.domain ?? 'any'}`))) return null;
  if (typeof row.acceptance !== 'string' || !jevTrialNeeds(row.acceptance)) return null;
  return { schema: row.schema, key, coarse, roles: row.roles, parts: row.parts, acceptance: row.acceptance, examples: examplesOf(coarse) };
}
function readCell(value: unknown, key: string): EveNeedCellPart | null {
  const row = value as Partial<EveNeedCellPart> | null;
  return row?.schema === 'eve-need-cell/1' && row.key === key && eveNeedCellKeyValid(key) && typeof row.does === 'string' && typeof row.accept === 'string'
    && typeof row.instructions === 'string' && !!row.instructions.trim() && row.instructions.length <= EVE_BUILD_INSTRUCTIONS_LIMIT
    ? { schema: row.schema, key: row.key, does: row.does, accept: row.accept, instructions: row.instructions } : null;
}

export function createEveNeedShelf(bucket: EveNeedRequestBucket) {
  const path = (kind: 'types' | 'cells', key: string) => `${EVE_NEED_SHELF_PREFIX}${kind}/${key.replace(':', '.')}.json`;
  const load = async <T>(kind: 'types' | 'cells', key: string, read: (value: unknown, key: string) => T | null): Promise<{ etag: string | null; value: T | null }> => {
    const object = await bucket.get(path(kind, key));
    if (!object) return { etag: null, value: null };
    try { return { etag: object.etag, value: read(JSON.parse(await object.text()), key) }; } catch { return { etag: object.etag, value: null }; }
  };
  /**
   * 無い時だけ書く。もうある時は、先に書いた方を使う。
   * 先にある物が壊れていて読めない時だけ、その壊れた版と置き換える（置き換えないと、そのマスがずっと使えないため）。
   */
  const putOnce = async <T>(kind: 'types' | 'cells', key: string, value: unknown, read: (value: unknown, key: string) => T | null): Promise<T | null> => {
    const clean = read(value, key);
    if (!clean) return null;
    const put = (onlyIf: { etagMatches: string } | { etagDoesNotMatch: string }) => bucket.put(path(kind, key), JSON.stringify(clean), { onlyIf, httpMetadata: { contentType: 'application/json' } });
    if (await put({ etagDoesNotMatch: '*' })) return clean;
    const old = await load(kind, key, read);
    if (old.value || !old.etag) return old.value;
    return await put({ etagMatches: old.etag }) ? clean : (await load(kind, key, read)).value;
  };
  return {
    cell: async (key: EveCellKey): Promise<EveNeedCellPart | null> => eveNeedCellKeyValid(key) ? (await load('cells', key, readCell)).value : null,
    /** 棚に残った部品を返す（先に書かれた物があれば、そちら）。形が違う部品は置かずに null。 */
    addCell: (part: EveNeedCellPart): Promise<EveNeedCellPart | null> => putOnce('cells', part.key, part, readCell),
    async addType(type: EveNeedType): Promise<void> { await putOnce('types', type.key, type, readType); },
    /** 型を探す。people は、この型の負を頼んだ別々の人の数。足りない間は、あっても出さない。 */
    async type(coarse: EveNeedCoarseFrame | null | undefined, people: number): Promise<EveNeedType | null> {
      const key = eveNeedTypeKey(coarse);
      return key && people >= EVE_SHARED_BUILD_MIN_PEOPLE ? (await load('types', key, readType)).value : null;
    },
  };
}
export type EveNeedShelf = ReturnType<typeof createEveNeedShelf>;
