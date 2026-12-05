/**
 * Noah の小さな Agent（その場で答える 12 個）の、名前・性格・顔（docs/services/noah-wish.md の 3 章）。
 *
 * 本人の指示（2026-12-04）「勝手にこっちもエージェントどんどん作ってあげたい」。最初の 12 個は、暮らしで毎日出る小さな願いから選んだ。
 * 顔は、親のいない 8 個を手で決め、残りの 4 個は、親から体と耳を受け継ぐ（lib/noah-character.ts。家系図が顔で分かる）。
 * 性格は、その Agent の働き方から付けた（すぐ答える = せっかち、一覧を作る = きっちり、言葉を作る = おしゃべり、ゆっくり進める = のんびり）。
 */

import { noahCharacter, noahGenes, type NoahCharacter, type NoahGenes, type NoahTemper } from './noah-character.ts';
import { NOAH_INSTANT_IDS, NOAH_INSTANT_PARENTS, type NoahInstantId } from './noah-wish-instant.ts';
import type { NoahWishShelf } from './noah-wish.ts';

export type NoahCastMember = {
  name: string;
  /** 何をする Agent か（1 文）。 */
  does: string;
  temper: NoahTemper;
  /** 頼み方の例。そのまま頼める言葉。 */
  example: string;
  /** 言葉が無くても、押すだけで答えを出せるか（今日の献立・今日のそうじ）。 */
  auto: boolean;
  shelf: NoahWishShelf;
};

export const NOAH_WISH_CAST: Record<NoahInstantId, NoahCastMember> = {
  pick: { name: 'きめる', does: '迷った時に、1 つ選びます。', temper: 'quick', example: 'カレーかラーメンかどっち', auto: false, shelf: 'life' },
  list: { name: 'やること', does: '話した事を、やる事の一覧にします。', temper: 'steady', example: '洗濯、買い物、メールの返事', auto: false, shelf: 'life' },
  split: { name: 'わりかん', does: '割り勘を計算します。', temper: 'steady', example: '1万2千円を4人で', auto: false, shelf: 'life' },
  days: { name: 'あと何日', does: 'その日まで、あと何日かを数えます。', temper: 'steady', example: 'クリスマスまであと何日', auto: true, shelf: 'life' },
  menu: { name: 'こんだて', does: '献立と、買い物の一覧を作ります。', temper: 'handy', example: '3日分の献立', auto: true, shelf: 'life' },
  snack: { name: 'たべたい', does: '今に合う食べ物を、3 つ出します。', temper: 'quick', example: '甘いもの食べたい', auto: true, shelf: 'life' },
  letter: { name: 'てがみ', does: 'お礼・お断り・お詫びの文を作ります。', temper: 'chatty', example: '田中さんに飲み会を断る', auto: false, shelf: 'work' },
  breath: { name: 'しんこきゅう', does: '1 分だけ、いっしょに息をします。', temper: 'gentle', example: '落ち着きたい', auto: true, shelf: 'life' },
  pack: { name: 'もちもの', does: '持ち物の一覧を作ります。', temper: 'steady', example: '2泊3日の温泉旅行', auto: true, shelf: 'life' },
  cards: { name: 'たんごカード', does: '覚えたい言葉を、めくるカードにします。', temper: 'chatty', example: 'apple りんご、river 川', auto: false, shelf: 'learn' },
  clean: { name: 'そうじ', does: '今日の 15 分のそうじを出します。', temper: 'gentle', example: '掃除したい', auto: true, shelf: 'life' },
  timer: { name: 'タイマー', does: '時間をはかります。', temper: 'quick', example: '3分', auto: false, shelf: 'life' },
};

/** 親のいない 8 個の顔（手で決めた。色の組は、ポップな 8 組を 1 つずつ）。 */
const ROOT_GENES: Partial<Record<NoahInstantId, NoahGenes>> = {
  pick: { body: 'round', ears: 'cat', eyes: 0, mouth: 1, arms: 2, tone: 0 },
  list: { body: 'square', ears: 'none', eyes: 1, mouth: 1, arms: 1, tone: 2 },
  split: { body: 'square', ears: 'horn', eyes: 2, mouth: 0, arms: 0, tone: 4 },
  days: { body: 'round', ears: 'knot', eyes: 0, mouth: 2, arms: 1, tone: 1 },
  timer: { body: 'drop', ears: 'knot', eyes: 0, mouth: 1, arms: 1, tone: 3 },
  letter: { body: 'ghost', ears: 'rabbit', eyes: 1, mouth: 2, arms: 2, tone: 6 },
  breath: { body: 'ghost', ears: 'none', eyes: 2, mouth: 0, arms: 0, tone: 7 },
  cards: { body: 'drop', ears: 'none', eyes: 1, mouth: 2, arms: 2, tone: 5 },
};

const GENES = new Map<NoahInstantId, NoahGenes>();
function genesOf(id: NoahInstantId): NoahGenes {
  const known = GENES.get(id);
  if (known) return known;
  const genes = ROOT_GENES[id] ?? noahGenes(`noah-wish:${id}`, (NOAH_INSTANT_PARENTS[id] ?? []).map(genesOf));
  GENES.set(id, genes);
  return genes;
}

/** 小さな Agent の顔。 */
export const noahCastCharacter = (id: NoahInstantId): NoahCharacter => noahCharacter(genesOf(id));

/** 今の時間に合う順に並べた、小さな Agent（Agent をながめる並びに、3 枚に 1 枚ずつ入れる）。 */
export function noahCastOrder(now: Date): NoahInstantId[] {
  const hour = now.getHours();
  const first: NoahInstantId[] = hour >= 5 && hour < 10 ? ['list', 'pack', 'days'] : hour < 14 && hour >= 10 ? ['pick', 'split', 'timer']
    : hour >= 14 && hour < 17 ? ['snack', 'clean', 'breath'] : hour >= 17 && hour < 21 ? ['menu', 'letter', 'split'] : ['breath', 'list', 'letter'];
  return [...first, ...NOAH_INSTANT_IDS.filter((id) => !first.includes(id))];
}
