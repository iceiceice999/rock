/**
 * キャラクターのたまご（作業票 281。設計: docs/noah/pass-cabin-ark-20261213.md の 9.2）。
 * 純関数だけ。乱数は、入口で 1 回作った 0 以上 1 未満の数を、引数 rand で受ける（Math.random は使わない）。
 * たまごから出るのは track が 'egg' の物だけ。パズルのキャラクターは出さない（9.4。カード合わせの禁止）。
 */
import type { NoahCharacterLicense } from './noah-character-license.ts';

export type NoahRarity = 1 | 2 | 3;
export type NoahCharacter = {
  id: string; name: string; holder: string; rarity: NoahRarity; image: string; track: 'egg' | 'puzzle';
  /** 自社の物でない時に要る、許諾の番号と期限（lib/noah-character-license.ts）。 */
  license?: NoahCharacterLicense;
};
export type NoahBanner = { id: string; name: string; characters: readonly string[] };

/** 星ごとの重み（合計 100。★3 が 5%・★2 が 25%・★1 が 70%。候補）。 */
export const NOAH_EGG_WEIGHTS: Readonly<Record<NoahRarity, number>> = Object.freeze({ 3: 5, 2: 25, 1: 70 });
/** ★3 が出ていない回数が、これ以上なら、次は必ず ★3（30 回目の引きが必ず ★3）。 */
export const NOAH_EGG_PITY_AT = 29;
/** かぶり 1 回の、ニューロン。トラのゲームのコイン 20 枚分。 */
export const NOAH_EGG_DUPLICATE_COINS = 20;
/** 星の順（大きい星から）。 */
const ORDER: readonly NoahRarity[] = [3, 2, 1];

/** 券で、かえせる物（track が egg で、かつ、この卵に入っている物）。 */
export function noahEggPool(banner: NoahBanner, characters: readonly NoahCharacter[]) {
  const ids = new Set(banner.characters);
  return characters.filter((character) => ids.has(character.id) && character.track === 'egg');
}

function byRarity(pool: readonly NoahCharacter[]) {
  const groups: Record<NoahRarity, NoahCharacter[]> = { 1: [], 2: [], 3: [] };
  for (const character of pool) groups[character.rarity].push(character);
  return groups;
}

/** 1 体も無い星の重みは、ほかの星に、今の比のまま分ける（残った星の重みの合計で割る）。 */
function rates(groups: Record<NoahRarity, NoahCharacter[]>) {
  const present = ORDER.filter((rarity) => groups[rarity].length > 0);
  const total = present.reduce((sum, rarity) => sum + NOAH_EGG_WEIGHTS[rarity], 0);
  return { present, total };
}

/** 表示用の割合。星ごとと、1 体ごと。合計は、どちらも 1。 */
export function noahEggOdds(banner: NoahBanner, characters: readonly NoahCharacter[]) {
  const pool = noahEggPool(banner, characters);
  const groups = byRarity(pool);
  const { present, total } = rates(groups);
  const rarities = ORDER.map((rarity) => ({
    rarity, count: groups[rarity].length,
    rate: present.includes(rarity) ? NOAH_EGG_WEIGHTS[rarity] / total : 0,
  }));
  const list = pool.map((character) => ({
    characterId: character.id, rarity: character.rarity,
    rate: NOAH_EGG_WEIGHTS[character.rarity] / total / groups[character.rarity].length,
  }));
  return { rarities, characters: list, pityAt: NOAH_EGG_PITY_AT + 1 };
}

export type NoahEggDrawInput = {
  banner: NoahBanner; characters: readonly NoahCharacter[];
  owned: Iterable<string>; misses: number; rand: number;
};
export type NoahEggDrawResult = { characterId: string; rarity: NoahRarity; duplicate: boolean; nextMisses: number };

export function noahEggDraw(input: NoahEggDrawInput): NoahEggDrawResult {
  const { rand, misses } = input;
  if (!Number.isFinite(rand) || rand < 0 || rand >= 1) throw new RangeError('rand must be in [0, 1)');
  if (!Number.isSafeInteger(misses) || misses < 0) throw new RangeError('misses must be a non-negative integer');
  const groups = byRarity(noahEggPool(input.banner, input.characters));
  const { present, total } = rates(groups);
  if (!present.length) throw new RangeError('the banner has no egg characters');
  let rarity: NoahRarity;
  let position: number; // 選んだ星の中での位置（0 以上 1 未満）。1 つの乱数を、星と体に分けて使う。
  if (misses >= NOAH_EGG_PITY_AT && groups[3].length) {
    rarity = 3; position = rand;
  } else {
    let low = 0;
    rarity = present[present.length - 1]; position = 0;
    for (const candidate of present) {
      const high = low + NOAH_EGG_WEIGHTS[candidate] / total;
      if (rand < high) { rarity = candidate; position = (rand - low) / (high - low); break; }
      low = high;
    }
  }
  const group = groups[rarity];
  const character = group[Math.min(group.length - 1, Math.floor(position * group.length))];
  const owned = new Set(input.owned);
  return { characterId: character.id, rarity, duplicate: owned.has(character.id), nextMisses: rarity === 3 ? 0 : misses + 1 };
}
