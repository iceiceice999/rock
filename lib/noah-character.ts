/**
 * 係の顔（docs/noah/wish-design-20261204.md の 5 章）。通信も保存もしない関数だけ。
 *
 * 本人の指示（2026-12-04）「いろんなエージェントが、いろんな性格を持って出てくる」「それぞれ性格が違うような、人間みたいな感じでバーって出てきて、そこから選ぶ」「たまごっち。」
 * 本人の指示（2026-12-01）「Noah の各 Agent を、キャラクターとして覚えられるように」。
 *
 * 作り方は、Noah のマスコット「点のトラ」と同じ（lib/noah-tiger-game.ts。1 色の点の絵で、目と口は点を抜いた穴）。顔の絵・ハート・きらきらは足さない
 * （本人の指示 2026-11-24「cute じゃなくて可愛い」。可愛さは、動きで出す）。
 *
 * - 形は、Agent の ID から決まる（同じ Agent は、いつ見ても同じ顔）。親のある Agent は、体と耳を親から受け継ぐ（家系図が、顔で分かる）。
 * - 色は、今あるポップな 8 組（lib/noah-pin-diagram.ts の noahPinColors）から選ぶ。新しい色は作らない。
 * - 性格は、作り話にしない。Noah が知っている事実（接続している人数・道具の数・1 回で接続できるか・動く事を確かめたか・動く場所）から決め、その事実を横に書く。
 */

import { noahWishHash } from './noah-wish-text.ts';

/** 横 12 × 縦 11 点。'#' = 体、'o' = 穴（目・口）、'.' = 何もない。 */
export type NoahSprite = readonly string[];
export const NOAH_CHARACTER_W = 12;
export const NOAH_CHARACTER_H = 11;

export const NOAH_TEMPERS = ['quick', 'steady', 'handy', 'popular', 'rookie', 'open', 'careful', 'homebody', 'gentle', 'chatty'] as const;
export type NoahTemper = typeof NOAH_TEMPERS[number];
export type NoahMotion = 'hop' | 'nod' | 'sway' | 'wave' | 'peek' | 'float' | 'talk';

/** 性格の名前・動き・名乗り出る時の一言。 */
export const NOAH_TEMPER_VIEW: Record<NoahTemper, { label: string; motion: NoahMotion; line: string }> = {
  quick: { label: 'せっかち', motion: 'hop', line: 'すぐやります。' },
  steady: { label: 'きっちり', motion: 'nod', line: '順番に、確かめながらやります。' },
  handy: { label: 'きよう', motion: 'sway', line: 'いろいろできます。' },
  popular: { label: 'にんきもの', motion: 'wave', line: 'よく呼ばれています。' },
  rookie: { label: 'しんじん', motion: 'peek', line: 'はじめまして。試してもらえると、うれしいです。' },
  open: { label: 'おおらか', motion: 'sway', line: 'だれでも、どうぞ。' },
  careful: { label: 'しんちょう', motion: 'nod', line: '鍵を持っている人だけ、お願いします。' },
  homebody: { label: 'おうち好き', motion: 'float', line: 'あなたの Mac の中で、はたらきます。' },
  gentle: { label: 'のんびり', motion: 'float', line: 'ゆっくり、いっしょにやりましょう。' },
  chatty: { label: 'おしゃべり', motion: 'talk', line: '言葉の事なら、まかせてください。' },
};

/** 性格を決める材料（どれも、Noah が一覧で持っている事実）。 */
export type NoahCharacterFacts = {
  users?: number; tools?: number | null; oneTap?: boolean; section?: 'ran' | 'new' | null;
  run?: 'phone' | 'space' | 'key' | 'mac'; external?: boolean;
};

/** 性格の元になった事実。text は画面の文（{count} に数が入る）。画面は、言葉を切り替えてから数を入れる。 */
export type NoahTemperFact = { text: string; count?: number };

/** 事実から性格を決める。上から順に、最初に当たった 1 つ。事実が無い時は「しんじん」。 */
export function noahTemperOf(facts: NoahCharacterFacts): { temper: NoahTemper; fact: NoahTemperFact } {
  if ((facts.users ?? 0) >= 3) return { temper: 'popular', fact: { text: '{count} 人が接続しています', count: facts.users } };
  if ((facts.tools ?? 0) >= 10) return { temper: 'handy', fact: { text: '道具が {count} 個あります', count: facts.tools ?? 0 } };
  if (facts.section === 'ran' && facts.oneTap) return { temper: 'quick', fact: { text: '1 回押すだけで接続できます' } };
  if (facts.section === 'ran') return { temper: 'steady', fact: { text: 'Noah で、動く事を確かめました' } };
  if (facts.run === 'phone') return { temper: 'quick', fact: { text: 'スマホで、今すぐ動きます' } };
  if (facts.run === 'space') return { temper: 'open', fact: { text: 'ブラウザで試せます' } };
  if (facts.run === 'key') return { temper: 'careful', fact: { text: '鍵が要ります' } };
  if (facts.run === 'mac') return { temper: 'homebody', fact: { text: 'Mac の中で動きます' } };
  return { temper: 'rookie', fact: { text: 'Noah では、まだ動かしていません' } };
}

const BODIES = {
  round: ['...######...', '..########..', '.##########.', '.##########.', '.##########.', '.##########.', '..########..', '...######...'],
  square: ['..########..', '.##########.', '.##########.', '.##########.', '.##########.', '.##########.', '.##########.', '..########..'],
  drop: ['.....##.....', '....####....', '...######...', '..########..', '.##########.', '.##########.', '.##########.', '..########..'],
  ghost: ['...######...', '..########..', '.##########.', '.##########.', '.##########.', '.##########.', '.##########.', '.##########.'],
  // 種族（lib/noah-species.ts）だけが使う体。細長い。
  pill: ['...######...', '..########..', '..########..', '..########..', '..########..', '..########..', '..########..', '...######...'],
} as const;
const EARS = {
  none: ['............', '............'],
  cat: ['..#......#..', '..##....##..'],
  rabbit: ['...#....#...', '...#....#...'],
  bear: ['............', '..##....##..'],
  knot: ['.....##.....', '.....##.....'],
  horn: ['.#........#.', '.##......##.'],
  // ここから下は、種族（lib/noah-species.ts）だけが使う頭の形。乱数では選ばない。
  // 小さい札（44px）でも見分けられるよう、置く場所と形を変えてある（3 つ並ぶ歯・真ん中の輪・幅いっぱいの板と屋根・右上がり・真ん中の山・左の 1 本・横に下がる）。
  /** 歯車の歯（3 つ並ぶ）。 */
  gear: ['..##.##.##..', '..##.##.##..'],
  /** かばんの持ち手（真ん中の輪）。 */
  handle: ['....####....', '....#..#....'],
  /** 角帽（頭より広い板）。 */
  cap: ['............', '.##########.'],
  /** 家の屋根。 */
  roof: ['....####....', '..########..'],
  /** 棒グラフ（右上がり）。 */
  bars: ['........##..', '....##..##..'],
  /** 筆の穂先。 */
  tuft: ['.....#......', '....###.....'],
  /** 羽ペンの羽（左に 1 本）。 */
  quill: ['.##.........', '..##........'],
  /** たれ耳（頭の横に下がる。3・4 行目は、体の横に重なる）。 */
  flop: ['............', '.##......##.', '.#........#.', '.#........#.'],
} as const;
const FEET = { two: '...##..##...', wide: '..##....##..', wave: '.#.##.##.##.' } as const;
export type NoahBody = keyof typeof BODIES;
export type NoahEars = keyof typeof EARS;
/** ID から乱数で選ぶ体と耳（2026-12-04 に決めた 4 つと 6 つ。部品を足しても、ここは増やさない。増やすと、今ある顔が全部変わる）。 */
const BODY_IDS: readonly NoahBody[] = ['round', 'square', 'drop', 'ghost'];
const EAR_IDS: readonly NoahEars[] = ['none', 'cat', 'rabbit', 'bear', 'knot', 'horn'];
/** しずくの体（頭の先が細い）に付けられる頭の形。真ん中に立つ物だけ。 */
const NARROW_EARS: ReadonlySet<NoahEars> = new Set(['none', 'knot', 'handle', 'tuft']);

/** 顔の部品（遺伝子）。親から受け継げるのは、体と耳。 */
export type NoahGenes = { body: NoahBody; ears: NoahEars; eyes: 0 | 1 | 2; mouth: 0 | 1 | 2; arms: 0 | 1 | 2; tone: number };

/** ID から、顔の部品を決める。parents がある時は、体を 1 人目の親から、耳を最後の親から受け継ぐ。 */
export function noahGenes(id: string, parents: readonly NoahGenes[] = []): NoahGenes {
  const hash = noahWishHash(`noah-character:${id}`);
  const pick = (shift: number, size: number) => (((hash >>> shift) ^ (hash >>> (shift + 11))) >>> 0) % size;
  const body = parents[0]?.body ?? BODY_IDS[pick(0, BODY_IDS.length)];
  // しずくの体は頭の先が細いので、耳は、付けられる形（無し・結び）だけにする。
  const ownEars = body === 'drop' ? (['none', 'knot'] as const)[pick(3, 2)] : EAR_IDS[pick(3, EAR_IDS.length)];
  const inherited = parents.at(-1)?.ears;
  const ears = inherited && !(body === 'drop' && !NARROW_EARS.has(inherited)) ? inherited : ownEars;
  return { body, ears, eyes: pick(6, 3) as 0 | 1 | 2, mouth: pick(9, 3) as 0 | 1 | 2, arms: pick(12, 3) as 0 | 1 | 2, tone: pick(15, 8) };
}

export type NoahCharacter = {
  genes: NoahGenes;
  /** 目を開けた絵。 */
  sprite: NoahSprite;
  /** 目の点（まばたきで閉じる）と、口の点（話す動きで閉じる）。[x, y]。 */
  eyes: [number, number][];
  mouth: [number, number][];
  /** 色の組（noahPinColors に渡す番号）。 */
  tone: number;
  /** 種族の顔だけが持つ、分野の色（ground = 札の面、color = 点の色）。ある時は、tone より先に使う。 */
  colors?: { ground: string; color: string };
};

/** 顔の部品から、点の絵を作る。 */
export function noahCharacter(genes: NoahGenes): NoahCharacter {
  const grid = Array.from({ length: NOAH_CHARACTER_H }, () => Array<string>(NOAH_CHARACTER_W).fill('.'));
  const stamp = (rows: readonly string[], top: number) => rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] === '#') grid[top + y][x] = '#'; });
  stamp(BODIES[genes.body], 2);
  stamp(EARS[genes.ears], 0);
  const low = genes.body === 'drop';
  stamp([genes.body === 'ghost' ? FEET.wave : genes.arms === 2 ? FEET.wide : FEET.two], 10);
  // 腕は、体の横の 1 点。0 = 無し、1 = 下げる、2 = 上げる。
  if (genes.arms) {
    const y = low ? 7 : genes.arms === 2 ? 4 : 6;
    const left = grid[y].indexOf('#'), right = grid[y].lastIndexOf('#');
    if (left > 0) grid[y][left - 1] = '#';
    if (right >= 0 && right < NOAH_CHARACTER_W - 1) grid[y][right + 1] = '#';
  }
  const eyeY = low ? 6 : 5;
  const eyes: [number, number][] = genes.eyes === 0 ? [[3, eyeY], [8, eyeY]] : genes.eyes === 1 ? [[4, eyeY - 1], [4, eyeY], [7, eyeY - 1], [7, eyeY]] : [[3, eyeY], [4, eyeY], [7, eyeY], [8, eyeY]];
  const mouthY = low ? 8 : 7;
  const mouth: [number, number][] = genes.mouth === 0 ? [] : genes.mouth === 1 ? [[5, mouthY], [6, mouthY]] : [[4, mouthY], [5, mouthY], [6, mouthY], [7, mouthY]];
  for (const [x, y] of [...eyes, ...mouth]) grid[y][x] = 'o';
  return { genes, sprite: grid.map((row) => row.join('')), eyes, mouth, tone: genes.tone };
}

/** ID から、顔を作る（親が無い時の近道）。 */
export const noahCharacterOf = (id: string) => noahCharacter(noahGenes(id));

/** 外の入口の絵（扉）。係ではなく、外のサービスへ出る戸口だと、形で分かるようにする。 */
export const NOAH_DOOR_SPRITE: NoahSprite = [
  '............', '..########..', '..#......#..', '..#......#..', '..#......#..', '..#....#.#..', '..#......#..', '..#......#..', '..#......#..', '..########..', '............',
];

/** 育ち（本人が使った回数から）。0 回は、まだ育っていない。 */
export type NoahStage = 'egg' | 'kid' | 'grown' | 'veteran';
export const NOAH_STAGE_LABELS: Record<NoahStage, string> = { egg: 'たまご', kid: 'こども', grown: 'おとな', veteran: 'ベテラン' };
export function noahStage(uses: number): NoahStage {
  return uses >= 10 ? 'veteran' : uses >= 3 ? 'grown' : uses >= 1 ? 'kid' : 'egg';
}
