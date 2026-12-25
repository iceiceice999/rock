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
import { EVE_CELL_ROLES, type EveCellDomain, type EveCellKey } from './eve-need-cells.ts';
import type { EveNeedRequestBucket } from './eve-need-requests.ts';
import { eveNeedCoarseFrom, eveNeedSpec, type EveNeedCoarseFrame } from './eve-need-spec.ts';
import { NOAH_NEED_DOMAINS, type NoahCardRole } from './noah-need-concepts.ts';
import { EVE_BUILD_INSTRUCTIONS_LIMIT } from './eve-personal-build.ts';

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

/** 型を作る。入れてよいのは、粗い欄と、決まった一覧にある役割・マスと、決まった合格条件だけ。例題も、粗い欄から作り直す。 */
export function eveNeedType(input: { coarse: EveNeedCoarseFrame; sensitive: boolean; roles: readonly NoahCardRole[]; parts: readonly EveCellKey[]; acceptance: string }): EveNeedType | null {
  const coarse: EveNeedCoarseFrame = { ...input.coarse, bucket: null, ...(input.sensitive ? { domain: null } : {}) };
  const key = eveNeedTypeKey(coarse);
  if (!key) return null;
  const spec = eveNeedSpec({ mode: 'shared', coarse, signature: [], brief: null });
  return {
    schema: 'eve-need-type/1', key, coarse,
    roles: input.roles.filter((role) => EVE_CELL_ROLES.includes(role)),
    parts: input.parts.filter(eveNeedCellKeyValid),
    acceptance: input.acceptance,
    examples: [...new Set([spec.pain, ...spec.examples.map((example) => example.input)])],
  };
}

export function eveNeedCellKeyValid(key: string): key is EveCellKey {
  const [role, domain, extra] = key.split(':');
  return extra === undefined && (EVE_CELL_ROLES as readonly string[]).includes(role) && [...NOAH_NEED_DOMAINS, 'any'].includes(domain as EveCellDomain);
}

const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string');
function readType(value: unknown, key: string): EveNeedType | null {
  const row = value as Partial<EveNeedType> | null;
  const coarse = eveNeedCoarseFrom(row?.coarse);
  return row?.schema === 'eve-need-type/1' && row.key === key && coarse && strings(row.roles) && strings(row.parts) && row.parts.every(eveNeedCellKeyValid)
    && typeof row.acceptance === 'string' && strings(row.examples) ? { schema: row.schema, key, coarse, roles: row.roles, parts: row.parts, acceptance: row.acceptance, examples: row.examples } : null;
}
function readCell(value: unknown, key: string): EveNeedCellPart | null {
  const row = value as Partial<EveNeedCellPart> | null;
  return row?.schema === 'eve-need-cell/1' && row.key === key && typeof row.does === 'string' && typeof row.accept === 'string'
    && typeof row.instructions === 'string' && !!row.instructions.trim() && row.instructions.length <= EVE_BUILD_INSTRUCTIONS_LIMIT
    ? { schema: row.schema, key: row.key, does: row.does, accept: row.accept, instructions: row.instructions } : null;
}

export function createEveNeedShelf(bucket: EveNeedRequestBucket) {
  const path = (kind: 'types' | 'cells', key: string) => `${EVE_NEED_SHELF_PREFIX}${kind}/${key.replace(':', '.')}.json`;
  const load = async (kind: 'types' | 'cells', key: string): Promise<unknown> => {
    const object = await bucket.get(path(kind, key));
    if (!object) return null;
    try { return JSON.parse(await object.text()); } catch { return null; }
  };
  /** 無い時だけ書く。もうある時は、先に書いた方を使う。 */
  const putOnce = (kind: 'types' | 'cells', key: string, value: unknown) =>
    bucket.put(path(kind, key), JSON.stringify(value), { onlyIf: { etagDoesNotMatch: '*' }, httpMetadata: { contentType: 'application/json' } });
  const cell = async (key: EveCellKey) => readCell(await load('cells', key), key);
  return {
    cell,
    async addCell(part: EveNeedCellPart): Promise<EveNeedCellPart | null> {
      if (!eveNeedCellKeyValid(part.key)) return null;
      await putOnce('cells', part.key, part);
      return cell(part.key);
    },
    async addType(type: EveNeedType): Promise<void> { await putOnce('types', type.key, type); },
    /** 型を探す。people は、この型の負を頼んだ別々の人の数。足りない間は、あっても出さない。 */
    async type(coarse: EveNeedCoarseFrame | null | undefined, people: number): Promise<EveNeedType | null> {
      const key = eveNeedTypeKey(coarse);
      return key && people >= EVE_SHARED_BUILD_MIN_PEOPLE ? readType(await load('types', key), key) : null;
    },
  };
}
export type EveNeedShelf = ReturnType<typeof createEveNeedShelf>;
