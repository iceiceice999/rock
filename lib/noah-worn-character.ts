/**
 * 「この持ち主の、この場所の姿は何か」に答える、ただ 1 つの関数（R-noah-character-02・09。W-noah-character-1）。通信も保存もしない。
 * 順番は、本人が着せた物 → Agent の決まった担当（agentCharacterId）→ 今の相棒。
 * 着せた姿は、本人の答え（GET /api/noah/characters?view=worn）にだけ入る。ほかの人に見える姿は、いつも決まった担当。
 * 設定が閉じている時・読めない時は、着せた物が無い時と同じ（決まった担当の絵）で、仕事は止めない。
 */
import { agentCharacterId, noahCharacter, type NoahCharacterId } from './noah-companion.ts';

export const NOAH_COMPANION_SLOT = 'companion';
/** Agent の着せる所。key は Agent の家族の鍵（noah_intake_families.id）。 */
export const noahAgentSlot = (key: string) => `agent:${key}`;

export type NoahWornLook = { id: string; name: string; image: string; holder: string };
export type NoahWornView = {
  worn: Readonly<Record<string, NoahWornLook>>;
  /** 今日のピースを、まだ引いていない。 */
  canDrawToday: boolean;
};
export type NoahLook = { name: string; image: string; holder: string; worn: boolean; characterId: NoahCharacterId | null };

const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 400;
/** 絵の場所は、自分の場所だけ。 */
const IMAGE = /^\/noah\/characters\/[a-z0-9-]{1,80}\.(?:webp|png|svg)$/u;

/** 入口の答えを、1 つずつ確かめて読む。開いていない・壊れた答えは null。 */
export function readNoahWorn(body: unknown): NoahWornView | null {
  if (!object(body) || body.open !== true || !object(body.worn)) return null;
  const worn = Object.fromEntries(Object.entries(body.worn).flatMap(([slot, look]) => object(look) && text(look.id) && text(look.name)
    && typeof look.image === 'string' && IMAGE.test(look.image) && text(look.holder)
    ? [[slot, { id: look.id, name: look.name, image: look.image, holder: look.holder }]] : []));
  return { worn, canDrawToday: body.canDrawToday === true };
}

/** slot の姿。companion は、今の相棒の担当（companion の所で、着せた物が無い時に使う）。 */
export function noahWornCharacter(slot: string, view: NoahWornView | null, companion: NoahCharacterId): NoahLook {
  const look = view && Object.hasOwn(view.worn, slot) ? view.worn[slot] : null;
  if (look) return { name: look.name, image: look.image, holder: look.holder, worn: true, characterId: null };
  const characterId = slot.startsWith('agent:') ? agentCharacterId(slot.slice(6)) : companion;
  return { name: noahCharacter(characterId).name, image: `/brand/companions/${characterId}.png`, holder: 'avokado', worn: false, characterId };
}
