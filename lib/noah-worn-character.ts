/**
 * 「この持ち主の、この場所の姿は何か」に答える、ただ 1 つの関数（R-noah-character-02・09。W-noah-character-1）。通信も保存もしない。
 * 順番は、本人が着せた物 → Eye で運営者が決めた物 → Agent の決まった担当（agentCharacterId）→ 今の相棒（R-noah-eye-25 と同じ）。
 * 着せた姿は、本人の答え（GET /api/noah/characters?view=worn）にだけ入る。ほかの人に見える姿は、運営者が決めた物か、決まった担当。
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
/** Eye で運営者が決めた姿。鍵は noahAgentSlot。全員に同じ物を渡す。決める画面と保存は、まだ無い（渡す所が無い間は、決まった担当のまま）。 */
export type NoahDecidedLooks = Readonly<Record<string, unknown>>;
export type NoahLook = { name: string; image: string; holder: string; worn: boolean; characterId: NoahCharacterId | null };

const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 400;
/** 絵の場所は、自分の場所だけ。 */
const IMAGE = /^\/noah\/characters\/[a-z0-9-]{1,80}\.(?:webp|png|svg)$/u;

/** 1 つの姿を確かめて読む。名前・持ち主・絵の場所のどれかが正しくない時は null。 */
function readLook(look: unknown): NoahWornLook | null {
  return object(look) && text(look.id) && text(look.name) && typeof look.image === 'string' && IMAGE.test(look.image) && text(look.holder)
    ? { id: look.id, name: look.name, image: look.image, holder: look.holder } : null;
}

/** 入口の答えを、1 つずつ確かめて読む。開いていない・壊れた答えは null。 */
export function readNoahWorn(body: unknown): NoahWornView | null {
  if (!object(body) || body.open !== true || !object(body.worn)) return null;
  const worn = Object.fromEntries(Object.entries(body.worn).flatMap(([slot, value]) => {
    const look = readLook(value);
    return look ? [[slot, look]] : [];
  }));
  return { worn, canDrawToday: body.canDrawToday === true };
}

const wornAt = (slot: string, view: NoahWornView | null) => view && Object.hasOwn(view.worn, slot) ? view.worn[slot] : null;

/**
 * slot の姿。companion は、今の相棒の担当（companion の所で、着せた物が無い時に使う）。
 * decided は、Eye で運営者が決めた物。Agent の所にだけ効く（相棒は、本人が選ぶ物）。
 */
export function noahWornCharacter(slot: string, view: NoahWornView | null, companion: NoahCharacterId, decided: NoahDecidedLooks | null = null): NoahLook {
  const isAgent = slot.startsWith('agent:'), own = wornAt(slot, view);
  const look = own ?? (isAgent && decided && Object.hasOwn(decided, slot) ? readLook(decided[slot]) : null);
  if (look) return { name: look.name, image: look.image, holder: look.holder, worn: own !== null, characterId: null };
  const characterId = isAgent ? agentCharacterId(slot.slice(6)) : companion;
  return { name: noahCharacter(characterId).name, image: `/brand/companions/${characterId}.png`, holder: 'avokado', worn: false, characterId };
}

/**
 * 歩く絵がある絵柄。形は byakko-walk.png と同じ（横 16・縦 2 のこま、1 こま 112 × 108、左向き。lib/noah-mascot-walk.ts）。
 * ドット絵の白虎は、シルバと同じ絵柄なので、同じ歩く絵を使う。歩く絵を作ったら、ここに 1 行足す。
 */
const WALK_SHEETS: Readonly<Record<string, string>> = { 'byakko-01-pixel': '/noah/mascots/byakko-walk.png' };

/** 歩く絵の場所。無い絵柄は null。歩く絵があるかどうかは、ここだけで決める。 */
export const noahWalkSheet = (characterId: string): string | null => Object.hasOwn(WALK_SHEETS, characterId) ? WALK_SHEETS[characterId] : null;

/** ホームでシルバの代わりに歩く、相棒に着せた姿。着せていない時と、歩く絵が無い絵柄の時は null（シルバのまま）。 */
export function noahWalkingLook(view: NoahWornView | null, sheetOf: (characterId: string) => string | null = noahWalkSheet): { id: string; sheet: string } | null {
  const look = wornAt(NOAH_COMPANION_SLOT, view), sheet = look && sheetOf(look.id);
  return look && sheet ? { id: look.id, sheet } : null;
}
