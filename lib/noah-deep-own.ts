/**
 * 奥の入口に本人が足した場所の、端末の中の置き場（R-noah-deep-07）。
 *
 * 置くのは、名前と URL の形だけ。探した言葉は置かない。Noah のサーバーへは送らない。
 * 置き場（localStorage）は呼ぶ側が渡す。使えない時は null・false を返し、画面が、開いている間だけ覚える。
 * 読む時は、1 件ずつ noahDeepOwnPlace で確かめ直す（置き場の中身は、書き換えられている事がある）。
 */

import { noahDeepOwnPlace, type NoahDeepOwnPlace } from './noah-deep-places.ts';

export const NOAH_DEEP_OWN_KEY = 'noah-deep-own-places-v1';
/** 足せる数。候補。 */
export const NOAH_DEEP_OWN_MAX = 20;

export type NoahDeepOwnStorage = Pick<Storage, 'getItem' | 'setItem'>;

export const NOAH_DEEP_OWN_FULL = '足せるのは 20 個までです。使わない場所を消してから、足してください。';
export const NOAH_DEEP_OWN_SAME = '同じ場所が、もうあります。';

/** 同じ場所かを比べる形。URL をそろえる（host の大文字と小文字・{q} の前の / の有無など、開く頁が同じ違いを無くす）。 */
const sameKey = (door: string): string => {
  try { return new URL(door.replace('{q}', 'noah-deep-own-slot')).href; } catch { return door; }
};
const hasDoor = (places: readonly NoahDeepOwnPlace[], door: string) => places.some((place) => sameKey(place.door) === sameKey(door));

/** 置き場の中身から、確かめに通った場所だけを、20 個まで返す。 */
export function noahDeepOwnParse(raw: string | null): NoahDeepOwnPlace[] {
  let rows: unknown;
  try { rows = JSON.parse(raw ?? '[]'); } catch { return []; }
  const out: NoahDeepOwnPlace[] = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const item = row && typeof row === 'object' ? row as { name?: unknown; door?: unknown } : {};
    const checked = noahDeepOwnPlace({ name: item.name, url: item.door });
    if (checked.ok && !hasDoor(out, checked.place.door)) out.push(checked.place);
    if (out.length >= NOAH_DEEP_OWN_MAX) break;
  }
  return out;
}

/** 置き場から読む。置き場が使えない時は null。 */
export function noahDeepOwnLoad(storage: NoahDeepOwnStorage | null | undefined): NoahDeepOwnPlace[] | null {
  if (!storage) return null;
  try { return noahDeepOwnParse(storage.getItem(NOAH_DEEP_OWN_KEY)); } catch { return null; }
}

/** 置き場に書く。名前と URL の形だけを書く。書けたら true。 */
export function noahDeepOwnSave(storage: NoahDeepOwnStorage | null | undefined, places: readonly NoahDeepOwnPlace[]): boolean {
  if (!storage) return false;
  try { storage.setItem(NOAH_DEEP_OWN_KEY, JSON.stringify(places.map(({ name, door }) => ({ name, door })))); return true; } catch { return false; }
}

/** 1 つ足した後の一覧。足せない時は理由。 */
export function noahDeepOwnAdd(places: readonly NoahDeepOwnPlace[], input: unknown): { ok: true; places: NoahDeepOwnPlace[] } | { ok: false; reason: string } {
  const checked = noahDeepOwnPlace(input);
  if (!checked.ok) return checked;
  if (hasDoor(places, checked.place.door)) return { ok: false, reason: NOAH_DEEP_OWN_SAME };
  if (places.length >= NOAH_DEEP_OWN_MAX) return { ok: false, reason: NOAH_DEEP_OWN_FULL };
  return { ok: true, places: [...places, checked.place] };
}
