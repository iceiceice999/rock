/**
 * 確かめた型の棚と、負の周期表のマスの部品の棚（W-eve-need-resolution-3・8。R-eve-need-resolution-03・06・10）。
 *
 *  - 型: Jev の試験に通り、しかも本人が「消えた」と答えた作り方。残すのは、粗い欄・役割・部品の番号・合格条件・例題だけ。
 *    例題に通った時の手順（部品をつないだ物）は、文ではなく sha256（proof）だけを残す。今つないだ手順と合う時だけ、本人用の試運転に渡す（lib/eve-need-builder.ts）。
 *    本人の 1 文・負の印の言葉・名前は、受け取る口そのものを持たない（粗い欄だけから作り直す）。慎重な負は、分野と時間帯を持たない。
 *    中身は設計だけなので、型があれば 2 人目から使う（人数の線は無い）。人数や負の中身を見せる線は、lib/eve-need-birth.ts が持つ。
 *    運営の Eve が先に作った型も、同じ棚に入る。本人の「消えた」の代わりに、例題が全部 Jev に通った時だけ作れ、origin の印が付く。
 *  - マスの部品: 役割 × 分野の部品。材料に本人の言葉が入らないので、頼んだ人が 1 人でも作って置いてよい。
 *    同じマスの部品は 1 つだけ（無い時だけ書く、で守る）。
 *
 * 置き場は R2。人の印は、どちらにも書かない。
 */
import { eveNeedTypeKey } from './eve-need-birth.ts';
import { EVE_CELL_ROLES, eveCellKey, type EveCellDomain, type EveCellKey } from './eve-need-cells.ts';
import type { EveNeedRequestBucket } from './eve-need-requests.ts';
import { eveNeedCoarseFrom, eveNeedSpec, type EveNeedCoarseFrame } from './eve-need-spec.ts';
import { NOAH_NEED_DOMAINS, type NoahCardRole } from './noah-need-concepts.ts';
import { EVE_BUILD_INSTRUCTIONS_LIMIT, eveBuildInstructions } from './eve-personal-build.ts';
import { jevTrialNeeds, jevTrialVerdict } from './jev-trial.ts';
import { sha256Hex } from './noah-connect-requirements.ts';

export { eveNeedTypeKey };
export const EVE_NEED_SHELF_PREFIX = 'eve/need-types/v1/';
/** 運営が先に作った型に付ける、画面の印。 */
export const EVE_NEED_TYPE_OPERATOR_LABEL = '運営が先に作った';

export type EveNeedType = {
  schema: 'eve-need-type/1';
  key: string;
  coarse: EveNeedCoarseFrame;
  roles: NoahCardRole[];
  /** 使う部品の番号（マスの鍵）。 */
  parts: EveCellKey[];
  acceptance: string;
  examples: string[];
  /** 試験に通った時の手順（部品をつないだ文）の sha256。 */
  proof: string;
  /** 運営の Eve が先に作った型だけに付く。本人の負から生まれた型には無い。 */
  origin?: 'operator';
};
export type EveNeedCellPart = { schema: 'eve-need-cell/1'; key: EveCellKey; does: string; accept: string; instructions: string };

/** 例題は、粗い欄だけから作る。受け取った例題は使わない（本人の文が入る口を作らないため）。 */
function examplesOf(coarse: EveNeedCoarseFrame): string[] {
  const spec = eveNeedSpec({ mode: 'shared', coarse, signature: [], brief: null });
  return [...new Set([spec.pain, ...spec.examples.map((example) => example.input)])];
}
const proofValid = (proof: unknown): proof is string => typeof proof === 'string' && /^[a-f0-9]{64}$/u.test(proof);
const cellRole = (role: unknown): role is NoahCardRole => (EVE_CELL_ROLES as readonly unknown[]).includes(role);

/**
 * 型を作る。入れてよいのは、決まった一覧の値だけの粗い欄・役割・マスと、Jev が機械で読める合格条件だけ。
 * 余分な欄は写さない。部品の分野は、型の分野にそろえる（慎重な負は「分野なし」になる）。
 */
export function eveNeedType(input: { coarse: EveNeedCoarseFrame; sensitive: boolean; roles: readonly NoahCardRole[]; parts: readonly EveCellKey[]; acceptance: string; proof: string }): EveNeedType | null {
  const { kind, stage, domain, period } = input.coarse;
  const coarse = eveNeedCoarseFrom({ kind, stage, domain: input.sensitive ? null : domain, period, bucket: null });
  const key = eveNeedTypeKey(coarse);
  if (!coarse || !key || !jevTrialNeeds(input.acceptance) || !proofValid(input.proof)) return null;
  return {
    schema: 'eve-need-type/1', key, coarse,
    roles: [...new Set(input.roles.filter(cellRole))],
    parts: [...new Set(input.parts.filter(eveNeedCellKeyValid).map((part) => eveCellKey(part.split(':')[0] as NoahCardRole, coarse.domain)))],
    acceptance: input.acceptance,
    examples: examplesOf(coarse),
    proof: input.proof,
  };
}

/**
 * 運営の Eve が先に作った型。instructions は、試した手順（eveNeedCompose の結果）。outputs は、その手順で動かした、型の例題（examples の順）ごとの出力の文。
 * 手順の文は残さず、sha256 だけを残す。
 * 合否は、呼ぶ側の言葉を信じずに、ここで Jev に 1 つずつ見せる。1 つでも通らない時・数が合わない時は、型を作らない（null）。
 */
export async function eveNeedOperatorType(input: { coarse: EveNeedCoarseFrame; roles: readonly NoahCardRole[]; parts: readonly EveCellKey[]; acceptance: string; instructions: string; outputs: readonly string[] }): Promise<EveNeedType | null> {
  const { coarse, roles, parts, acceptance, instructions, outputs } = input;
  if (!eveBuildInstructions(instructions)) return null;
  const type = eveNeedType({ coarse, sensitive: false, roles, parts, acceptance, proof: await sha256Hex(instructions) });
  if (!type || outputs.length !== type.examples.length) return null;
  return type.examples.every((_, index) => typeof outputs[index] === 'string' && jevTrialVerdict(type.acceptance, outputs[index]).verdict === 'pass') ? { ...type, origin: 'operator' } : null;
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
  if (typeof row.acceptance !== 'string' || !jevTrialNeeds(row.acceptance) || !proofValid(row.proof)) return null;
  return { schema: row.schema, key, coarse, roles: row.roles, parts: row.parts, acceptance: row.acceptance, examples: examplesOf(coarse), proof: row.proof, ...(row.origin === 'operator' ? { origin: row.origin } : {}) };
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
   * 先にある物が壊れていて読めない時と、呼ぶ側が「使えない」と判定した時（usable が false）だけ、その版と置き換える（置き換えないと、そのマスや負がずっと使えないため）。
   */
  const putOnce = async <T>(kind: 'types' | 'cells', key: string, value: unknown, read: (value: unknown, key: string) => T | null, usable: (old: T) => boolean | Promise<boolean> = () => true): Promise<T | null> => {
    const clean = read(value, key);
    if (!clean) return null;
    const put = (onlyIf: { etagMatches: string } | { etagDoesNotMatch: string }) => bucket.put(path(kind, key), JSON.stringify(clean), { onlyIf, httpMetadata: { contentType: 'application/json' } });
    if (await put({ etagDoesNotMatch: '*' })) return clean;
    const old = await load(kind, key, read);
    if (!old.etag || (old.value && await usable(old.value))) return old.value;
    return await put({ etagMatches: old.etag }) ? clean : (await load(kind, key, read)).value;
  };
  /** 鍵で型を探す。待っている行の鍵（type_key）から引く時に使う。 */
  const typeAt = async (key: string): Promise<EveNeedType | null> => (await load('types', key, readType)).value;
  return {
    typeAt,
    cell: async (key: EveCellKey): Promise<EveNeedCellPart | null> => eveNeedCellKeyValid(key) ? (await load('cells', key, readCell)).value : null,
    /** 棚に残った部品を返す（先に書かれた物があれば、そちら）。形が違う部品は置かずに null。 */
    addCell: (part: EveNeedCellPart): Promise<EveNeedCellPart | null> => putOnce('cells', part.key, part, readCell),
    /** usable は、先にある型が今の設計で使えるか（lib/eve-need-builder.ts の eveNeedTypeReady）。使えない型だけを置き換える。渡さない時は、先にある型を残す。 */
    async addType(type: EveNeedType, usable?: (old: EveNeedType) => boolean | Promise<boolean>): Promise<void> { await putOnce('types', type.key, type, readType, usable); },
    /** 型を探す。あれば、頼んだ人が何人でも返す。 */
    async type(coarse: EveNeedCoarseFrame | null | undefined): Promise<EveNeedType | null> {
      const key = eveNeedTypeKey(coarse);
      return key ? typeAt(key) : null;
    },
  };
}
export type EveNeedShelf = ReturnType<typeof createEveNeedShelf>;
