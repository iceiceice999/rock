/**
 * 稼ぎ方の設計図（lib/noah-business.ts の noahBlueprints）に付ける、「作る」の印（R-noah-job-create-01、W-noah-job-create-5）。
 * 設計図の一覧は変えず、id から種類を引く表をここに置く。印の無い設計図は、「作る」として始められない。
 *
 * 2 種類目の足し方: 種類の部品（NoahCreateKind）を 1 つ作り、下の表に設計図の id を 1 行足す。芯（lib/noah-create.ts）は変えない。
 * 候補は、稼ぎ方の事例集（docs/precedents/rulings/noah-side-hustle.md）の先例を引いてから選ぶ。
 */
import { noahBlueprints, type NoahBlueprint } from './noah-business.ts';
import { NOAH_CREATE_INFLUENCER } from './noah-create-influencer.ts';
import type { NoahCreateKind } from './noah-create.ts';

export type NoahCreateMarks = Readonly<Record<string, string>>;

/** 最初の 1 つ（仮の決め）: インスタの設計図のうち、お金の商品の紹介でない「AI の道具の紹介」。 */
export const NOAH_CREATE_FIRST_BLUEPRINT = 'affiliate:ai-tools:instagram';
/** 設計図の id → 「作る」の種類の id。 */
export const NOAH_CREATE_MARKS: NoahCreateMarks = { [NOAH_CREATE_FIRST_BLUEPRINT]: NOAH_CREATE_INFLUENCER };

/** 設計図の「作る」の種類。印が無ければ null。 */
export const noahCreateMark = (blueprintId: string, marks: NoahCreateMarks = NOAH_CREATE_MARKS): string | null => (Object.hasOwn(marks, blueprintId) ? marks[blueprintId] : null);

/** 印の付いた設計図。 */
export function noahCreateBlueprints(marks: NoahCreateMarks = NOAH_CREATE_MARKS): (NoahBlueprint & { create: string })[] {
  return noahBlueprints().flatMap((blueprint) => {
    const create = noahCreateMark(blueprint.id, marks);
    return create ? [{ ...blueprint, create }] : [];
  });
}

/** 芯に渡す kindFor を作る。印が無い・部品が無い設計図は null。 */
export function noahCreateKindFor(kinds: readonly NoahCreateKind[], marks: NoahCreateMarks = NOAH_CREATE_MARKS) {
  return (blueprintId: string): NoahCreateKind | null => {
    const mark = noahCreateMark(blueprintId, marks);
    return mark ? kinds.find((kind) => kind.id === mark) ?? null : null;
  };
}
