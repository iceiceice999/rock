/**
 * Agent の姿（合成獣）を決める式。本人の指示 2026-12-05 19:05。設計は docs/noah/agent-genome.md。通信も保存もしない関数だけ。乱数も使わない。
 *
 * 本人の言葉:
 * 「ポケモンフュージョンのコードをもっと高度なものにさせてちょっとずつ変えていくことはできない？進化過程を矢印で見せて１０代目みたいにする」
 * 「親が 3 つ以上の時: 姿に出すのは 2 つってのは面白くないしgit遍歴のかしかになってない」
 * 「最初に出現するキャラはシンプルでランダムで」
 *
 * 決まり（Claude の案。変える時は本人に聞く）:
 * 1. 生まれつき: 個体は、分野で科が決まる。種・色あい・印・耳やしっぽの大きさは、個体の名前と種（たね）の hash で決まる（作り手は選べない）。
 * 2. 部位の数: 体の 12 の部位を、血の割合で配る。まず種に配り、次にその種の中の先祖に配る（議席を配るサント・ラグ方式）。
 * 3. 部位の割り当て: どの部位をどの先祖が持つかは、次の順で決める（割り当て問題。ハンガリアン法で、いつも一番良い答えを出す）。
 *    (1) 土台の姿から変える部位を、一番少なくする。 (2) 土台の顔は、その先祖が部位を 1 つでも持てる間は残す。
 *    (3) 残りは「その種らしさ × 血の濃さ」の合計が一番大きくなるように配る。土台から残す体の色と胴には、らしさに上乗せを付ける
 *        （血が 3 分の 1 より濃い間は、どちらも +6。血が薄くなるほど小さい）。だから、血の濃い土台は色と体つきを保ち、
 *        血の薄い先祖は、一番その動物らしい部位（ウサギなら耳、キツネならしっぽ）を残す。
 *        先祖が替わっても同じ種なら +2。同点なら、新しく入った先祖に渡す。
 * 4. 土台: 前の版 → 元にした親 → 単位を一番多くやる個体（自分も数える。同じ数なら先に書いた方）。自分が一番なら、自分の生まれつきの姿が土台。
 *    だから、同じ血でも、合体の順が違えば姿が違う。姿は、たどってきた道の記録になる。
 * 5. 姿は遺伝子の記録の写し。この式を良くしても、遺伝子の記録は変わらない。式には版（NOAH_CREATURE_VERSION）がある。
 *
 * 参考にした物: Onsager の Pokémon Fusion（顔を別の体に乗せ、色を合わせる）、Impossible Creatures（部位ごとに動物を混ぜる）、
 * 議席配分のサント・ラグ方式、割り当て問題のハンガリアン法（Kuhn–Munkres）、CryptoKitties の「形質ごとの遺伝子」、名前は「同じ音でつなぐ」言葉遊び。
 */
import {
  noahBlood, noahBloodBy, noahFraction, noahFractionAdd, noahFractionCompare, noahFractionNumber, noahFractionParts, noahGeneration, noahGenomeAncestors, noahGenomeLine, noahSha256, noahUpdates,
  type NoahFraction, type NoahGenome, type NoahGenomeLookup,
} from './noah-genome.ts';
import {
  NOAH_FAMILY_VIEW, NOAH_SLOT_LABELS, NOAH_SLOTS, NOAH_SPECIES_LIST, noahCreatureSpecies, noahTopicFamily,
  type NoahFamily, type NoahSlot, type NoahSpecies,
} from './noah-creature-dex.ts';

export const NOAH_CREATURE_VERSION = 'noah-creature/1';

// ---------------------------------------------------------------------------
// 生まれつき（種・色あい・印・大きさのくせ）
// ---------------------------------------------------------------------------

export type NoahTone = 'plain' | 'deep' | 'pale' | 'odd' | 'gold';
export type NoahMark = 'none' | 'cheeks' | 'blaze' | 'star' | 'socks' | 'freckles';
/** 色あいと、出る割合（100 のうち。案）。きん色は 100 匹に 1 匹。 */
export const NOAH_TONES: readonly { id: NoahTone; label: string; weight: number }[] = [
  { id: 'plain', label: 'ふつうの色', weight: 62 }, { id: 'deep', label: 'こい色', weight: 15 }, { id: 'pale', label: 'うすい色', weight: 16 },
  { id: 'odd', label: '色ちがい', weight: 6 }, { id: 'gold', label: 'きん色', weight: 1 },
];
/** 印と、出る割合（100 のうち。案）。 */
export const NOAH_MARKS: readonly { id: NoahMark; label: string; weight: number }[] = [
  { id: 'none', label: '印なし', weight: 46 }, { id: 'cheeks', label: 'ほっぺ', weight: 14 }, { id: 'blaze', label: '鼻すじ', weight: 10 },
  { id: 'star', label: 'ひたいの星', weight: 10 }, { id: 'socks', label: 'くつした', weight: 10 }, { id: 'freckles', label: 'そばかす', weight: 10 },
];
export type NoahInnate = {
  /** 個体の id（名前から版を除いた部分）。 */
  line: string;
  species: string; tone: NoahTone; mark: NoahMark;
  /** 大きさのくせ（1 が標準）。耳・つの・しっぽ・頭・胴の太さ。 */
  ear: number; horn: number; tail: number; head: number; body: number;
};

const pick = <T extends { weight: number }>(table: readonly T[], roll: number): T => {
  let rest = roll * table.reduce((sum, item) => sum + item.weight, 0);
  for (const item of table) { rest -= item.weight; if (rest < 0) return item; }
  return table[table.length - 1];
};
const innateCache = new Map<string, NoahInnate>();
/**
 * 生まれつき。科は、生まれた時の分野で決まる。種は、生まれた日に図鑑に開いていた種の中から決まる。
 * 版が上がっても変わらない（名前の「@版」より前と、種（たね）だけを見る。どちらも更新で変わらない）。
 */
export function noahInnate(genome: Pick<NoahGenome, 'ref' | 'born' | 'topic' | 'seed'>, dex: readonly NoahSpecies[] = NOAH_SPECIES_LIST): NoahInnate {
  const line = noahGenomeLine(genome.ref);
  const key = dex === NOAH_SPECIES_LIST ? `${line}\u0001${genome.seed}\u0001${genome.born}\u0001${genome.topic}` : '';
  const held = key ? innateCache.get(key) : undefined;
  if (held) return held;
  const family = noahTopicFamily(genome.topic);
  const open = dex.filter((item) => item.family === family && item.since <= genome.born);
  const pool = open.length ? open : dex.filter((item) => item.family === family).slice(0, 1);
  const hash = noahSha256(`noah-innate/1|${line}|${genome.seed}`);
  const part = (at: number) => Number.parseInt(hash.slice(at * 4, at * 4 + 4), 16) / 65536;
  const innate: NoahInnate = Object.freeze({
    line,
    species: pool[Number.parseInt(hash.slice(0, 8), 16) % pool.length].id,
    tone: pick(NOAH_TONES, part(2)).id, mark: pick(NOAH_MARKS, part(3)).id,
    ear: 0.86 + 0.3 * part(4), horn: 0.86 + 0.3 * part(5), tail: 0.86 + 0.3 * part(6), head: 0.95 + 0.1 * part(7), body: 0.86 + 0.3 * part(8),
  });
  if (key) innateCache.set(key, innate);
  return innate;
}

// ---------------------------------------------------------------------------
// 議席の配分と、割り当て
// ---------------------------------------------------------------------------

/** 議席の配分（サント・ラグ方式）。分数のまま比べるので、同じ入力なら必ず同じ答え。同点は、割合の大きい方 → 名前の順。 */
export function noahSeats(shares: readonly { id: string; share: NoahFraction }[], seats: number = NOAH_SLOTS.length): Map<string, number> {
  const held = new Map(shares.map((item) => [item.id, 0]));
  for (let n = 0; n < seats; n += 1) {
    let best: { id: string; quotient: NoahFraction; share: NoahFraction } | null = null;
    for (const item of shares) {
      const quotient = noahFraction(item.share.n, item.share.d * BigInt(2 * held.get(item.id)! + 1));
      const order = best ? noahFractionCompare(quotient, best.quotient) || noahFractionCompare(item.share, best.share) || (item.id < best.id ? 1 : -1) : 1;
      if (order > 0) best = { id: item.id, quotient, share: item.share };
    }
    if (!best) break;
    held.set(best.id, held.get(best.id)! + 1);
  }
  return held;
}

/** 割り当て問題（ハンガリアン法）。cost[行][列] の合計が一番小さくなる、行 → 列 の組を返す。数は全部整数で渡す（誤差なし）。 */
function assign(cost: readonly (readonly number[])[]): number[] {
  const n = cost.length;
  const zeros = () => Array.from({ length: n + 1 }, () => 0);
  const u = zeros(), v = zeros(), p = zeros(), way = zeros();
  for (let i = 1; i <= n; i += 1) {
    p[0] = i;
    let j0 = 0;
    const minv = Array.from({ length: n + 1 }, () => Infinity), used = Array.from({ length: n + 1 }, () => false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= n; j += 1) {
        if (used[j]) continue;
        const current = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (current < minv[j]) { minv[j] = current; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j += 1) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const result = Array.from({ length: n }, () => 0);
  for (let j = 1; j <= n; j += 1) result[p[j] - 1] = j - 1;
  return result;
}

/**
 * 割り当ての点。上の決まりほど、けたが大きい（下の決まりを全部足しても、上の決まり 1 つに届かない）。
 * らしさの点は、らしさ（千分の 1 が単位。最大 15,000）× 重み（最大 2,000,900）。12 部位の合計は 3,700 億より小さい。
 */
const POINT = { keep: 2_000_000_000_000, head: 1_000_000_000_000 } as const;
/** 土台から残す時の、らしさへの上乗せ（体の色 +6、胴 +6）。血が 3 分の 1 より濃い間は全部、薄くなるほど小さい。 */
const STICK: Partial<Record<NoahSlot, number>> = { color1: 6, body: 6 };
/** 先祖が替わっても同じ種の部位を残す時の、らしさへの上乗せ（+2。千分の 1 が単位）。 */
const SAME_SPECIES = 2000;

// ---------------------------------------------------------------------------
// 名前（種の名前を、同じ音でつなぐ）
// ---------------------------------------------------------------------------

const KANA_SMALL = /^[ァィゥェォッャュョヮーン]/u;
/** 画面に出したくない並び（合成した名前に出たら、別の切り方にする）。広く知られた他社のキャラクターの名前も入れる。 */
const NAME_BLOCK = [
  'ウンコ', 'ウンチ', 'チンコ', 'チンチン', 'チンポ', 'マンコ', 'シコ', 'クソ', 'バカ', 'アホ', 'エロ', 'シネ', 'コロス', 'ハゲ', 'デブ', 'ブス', 'ガイジ', 'キチ', 'ヤリ', 'パイ', 'ケツ', 'ゲリ', 'ゲロ', 'シヌ', 'シタイ', 'クズ', 'カス', 'ゴミ', 'ザコ',
  'ピカチュ', 'ポケモン', 'ドラえ', 'ドラエ', 'キティ', 'ミッキ', 'トトロ', 'スヌーピ', 'マリオ', 'ソニック', 'カービ', 'ヨッシ', 'ムーミン', 'ドナルド', 'プーさん', 'ピカ',
];
const nameClean = (name: string) => !NAME_BLOCK.some((word) => name.includes(word)) && !/(.)\1\1/u.test(name);
const nameOk = (name: string, a: string, b: string) => name !== a && name !== b && name.length >= 3 && name.length <= 10 && nameClean(name);
/**
 * 2 つの名前を重ねる。同じ音があれば、そこでつなぐ（例: リュウ ＋ ウサギ → リュウサギ）。無ければ、前の名前の前半と、後ろの名前の後半。
 */
export function noahFuseNames(a: string, b: string): string {
  const A = Array.from(a), B = Array.from(b);
  const candidates: { name: string; score: number }[] = [];
  for (let i = 1; i < A.length; i += 1) for (let j = 0; j < B.length - 1; j += 1)
    if (A[i] === B[j]) candidates.push({ name: A.slice(0, i).join('') + B.slice(j).join(''), score: 100 + i * 3 + (B.length - j) * 2 - j - Math.max(0, i + B.length - j - 6) * 6 });
  // j = 0 は「前の名前の前半 ＋ 後ろの名前の全部」。後ろの名前が短くて切れない時（ヌー など）に使う。
  for (let i = A.length; i >= 1; i -= 1) for (let j = i < A.length ? 0 : 1; j < B.length; j += 1) {
    if (KANA_SMALL.test(B.slice(j).join(''))) continue;
    const half = Math.abs(i - Math.ceil(A.length / 2)) + Math.abs(j - Math.floor(B.length / 2));
    candidates.push({ name: A.slice(0, i).join('') + B.slice(j).join(''), score: 50 - half * 4 - Math.max(0, i + B.length - j - 6) * 6 });
  }
  candidates.sort((x, y) => y.score - x.score || (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
  // どの切り方も使えない時は、そのまま並べる。それも使えない時は、前の名前だけ。
  return candidates.find((item) => nameOk(item.name, a, b))?.name ?? [[...A, ...B], [...B, ...A]].map((kana) => kana.slice(0, 10).join('')).find(nameClean) ?? a;
}

// ---------------------------------------------------------------------------
// 姿（どの部位が、どの先祖の、どの種か）
// ---------------------------------------------------------------------------

export type NoahPhenotypeLine = {
  /** 先祖の個体の id（版を除いた名前）と、記録の名前。 */
  line: string; ref: string;
  innate: NoahInnate;
  /** 血の割合と、持っている部位の数。 */
  share: NoahFraction; seats: number;
};
export type NoahPhenotype = {
  version: typeof NOAH_CREATURE_VERSION;
  ref: string; hash: string; topic: string; generation: number; updates: number;
  /** 部位 → 先祖の個体と、その種。 */
  slots: Readonly<Record<NoahSlot, { line: string; species: string }>>;
  /** 種ごとの血の割合（多い順）と、持っている部位の数。 */
  species: readonly { id: string; share: NoahFraction; seats: number }[];
  /** 先祖の個体ごとの血の割合（多い順）と、持っている部位の数。 */
  lines: readonly NoahPhenotypeLine[];
  /** 土台にした親。null は、自分の生まれつきの姿が土台。 */
  main: string | null;
  /** 土台から変わった部位。 */
  changed: readonly NoahSlot[];
  /** 種の名前（顔の種 → 血の濃い種の順につないだ名前）。 */
  name: string;
  /** 型（部位を持つ種の集まり）。同じ型を世界で初めて作ったかどうかを数える鍵。 */
  kind: string;
};

/** 土台にする親。null は、自分（単位を一番多くやるのが自分）。 */
function mainParent(genome: NoahGenome, lookup: NoahGenomeLookup): NoahGenome | null {
  const direct = genome.parents.find((parent) => parent.relation === 'previous') ?? genome.parents.find((parent) => parent.relation === 'base');
  let best = direct?.ref;
  if (!best) {
    const count = new Map<string, number>();
    for (const gene of genome.active) count.set(gene.origin, (count.get(gene.origin) ?? 0) + 1);
    best = genome.active[0].origin;
    for (const [ref, units] of count) if (units > count.get(best)!) best = ref;
  }
  if (best === genome.ref) return null;
  const parent = lookup(best);
  if (!parent) throw new Error(`記録の無い個体です: ${best}`);
  return parent;
}

type Slots = Readonly<Record<NoahSlot, { line: string; species: string }>>;
type Founder = { ref: string; innate: NoahInnate; share: NoahFraction };
const byShare = <T extends { share: NoahFraction }>(id: (item: T) => string) => (a: T, b: T) => noahFractionCompare(b.share, a.share) || (id(a) < id(b) ? -1 : id(a) > id(b) ? 1 : 0);

/** 自分の生まれつきの種だけの姿（親のいない個体の姿。自分が土台の時の、土台の姿）。 */
function pureSlots(genome: NoahGenome): Slots {
  const self = noahInnate(genome);
  return Object.fromEntries(NOAH_SLOTS.map((slot) => [slot, { line: self.line, species: self.species }])) as Record<NoahSlot, { line: string; species: string }>;
}

/**
 * 部位の数と、割り当ての点を出す。
 * rows は議席（先祖を、もらった部位の数だけ並べた列）。points[行][部位] は、その先祖がその部位を持つ時の点。
 */
function layout(current: NoahGenome, lookup: NoahGenomeLookup, before: Slots) {
  // 1) 先祖の個体ごとの血（同じ個体の版は、まとめて数える）。
  const byLine = new Map<string, Founder>();
  for (const [ref, share] of noahBlood(current, lookup)) {
    const founder = ref === current.ref ? current : lookup(ref);
    if (!founder) throw new Error(`記録の無い個体です: ${ref}`);
    const innate = noahInnate(founder), held = byLine.get(innate.line);
    byLine.set(innate.line, held ? { ...held, share: noahFractionAdd(held.share, share) } : { ref, innate, share });
  }
  const founders = [...byLine.values()].sort(byShare((item) => item.innate.line));

  // 2) 部位の数: まず種に配り、次にその種の中の先祖に配る。
  const bySpecies = new Map<string, NoahFraction>();
  for (const founder of founders) bySpecies.set(founder.innate.species, noahFractionAdd(bySpecies.get(founder.innate.species) ?? noahFraction(0), founder.share));
  const species = [...bySpecies].map(([id, share]) => ({ id, share })).sort(byShare((item) => item.id));
  const speciesSeats = noahSeats(species);
  const lineSeats = new Map<string, number>();
  for (const kind of species) {
    const members = founders.filter((founder) => founder.innate.species === kind.id).map((founder) => ({ id: founder.innate.line, share: founder.share }));
    for (const [line, seats] of noahSeats(members, speciesSeats.get(kind.id) ?? 0)) lineSeats.set(line, seats);
  }

  // 3) 割り当ての点。行 = 議席。列 = 部位。
  const inBefore = new Set(NOAH_SLOTS.map((slot) => before[slot].line));
  const rows = founders.flatMap((founder) => Array.from({ length: lineSeats.get(founder.innate.line) ?? 0 }, () => founder));
  const points = rows.map((row) => {
    const kind = noahCreatureSpecies(row.innate.species);
    const blood = noahFractionParts(bySpecies.get(kind.id)!, 1000);
    const weight = (1000 + blood) * 1000 + (inBefore.has(row.innate.line) ? 0 : 500) + noahFractionParts(row.share, 400);
    const hold = Math.min(1000, 3 * blood);
    return NOAH_SLOTS.map((slot) => {
      const was = before[slot], mine = was.line === row.innate.line;
      const likeness = kind.sig[slot] * 1000 + (mine ? (STICK[slot] ?? 0) * hold : was.species === kind.id ? SAME_SPECIES : 0);
      return (mine ? POINT.keep + (slot === 'head' ? POINT.head : 0) : 0) + likeness * weight;
    });
  });
  return { founders, species, speciesSeats, lineSeats, rows, points };
}

const cache = new WeakMap<NoahGenomeLookup, Map<string, NoahPhenotype>>();

/** 遺伝子の記録から、姿（どの部位が、どの先祖の、どの種か）を決める。同じ記録からは、いつも同じ姿。 */
export function noahPhenotype(genome: NoahGenome, lookup: NoahGenomeLookup): NoahPhenotype {
  let book = cache.get(lookup);
  if (!book) cache.set(lookup, (book = new Map()));
  const done = book;
  const go = (current: NoahGenome): NoahPhenotype => {
    const held = done.get(current.hash);
    if (held) return held;
    // 土台の姿（親が土台なら親の姿。自分が土台なら、自分の生まれつきの種だけの姿）。
    const main = mainParent(current, lookup);
    const before = main ? go(main).slots : pureSlots(current);
    const { founders, species, speciesSeats, lineSeats, rows, points } = layout(current, lookup, before);
    // 点の合計が一番大きい割り当て。
    const picked = assign(points.map((row) => row.map((point) => -point)));
    const slots = {} as Record<NoahSlot, { line: string; species: string }>;
    picked.forEach((column, row) => { slots[NOAH_SLOTS[column]] = Object.freeze({ line: rows[row].innate.line, species: rows[row].innate.species }); });

    // 名前と型。顔の種を先頭に、部位を持つ種を血の濃い順につなぐ（3 つ目は、血が 2 割より濃い時だけ）。
    const seated = species.filter((kind) => (speciesSeats.get(kind.id) ?? 0) > 0);
    const others = seated.filter((kind) => kind.id !== slots.head.species);
    const named = [slots.head.species, ...others.filter((kind, index) => index === 0 || (index === 1 && noahFractionParts(kind.share, 100) >= 20)).map((kind) => kind.id)];
    const phenotype: NoahPhenotype = Object.freeze({
      version: NOAH_CREATURE_VERSION,
      ref: current.ref, hash: current.hash, topic: current.topic,
      generation: noahGeneration(current, lookup), updates: noahUpdates(current, lookup),
      slots: Object.freeze(slots),
      species: Object.freeze(species.map((kind) => Object.freeze({ ...kind, seats: speciesSeats.get(kind.id) ?? 0 }))),
      lines: Object.freeze(founders.map((founder) => Object.freeze({ line: founder.innate.line, ref: founder.ref, innate: founder.innate, share: founder.share, seats: lineSeats.get(founder.innate.line) ?? 0 }))),
      main: main?.ref ?? null,
      changed: Object.freeze(NOAH_SLOTS.filter((slot) => before[slot].line !== slots[slot].line)),
      name: named.map((id) => noahCreatureSpecies(id).name).reduce((name, next) => noahFuseNames(name, next)),
      kind: seated.map((kind) => kind.id).sort().join('+'),
    });
    done.set(current.hash, phenotype);
    return phenotype;
  };
  return go(genome);
}

/**
 * 割り当ての点の表（検査と、画面の「なぜこの部位か」の説明に使う）。
 * lines[行] は、その議席の先祖。points[行][部位] は点（NOAH_SLOTS の順）。姿は、点の合計が一番大きい割り当て。
 */
export function noahPhenotypePoints(genome: NoahGenome, lookup: NoahGenomeLookup): { lines: string[]; points: number[][] } {
  const main = mainParent(genome, lookup);
  const { rows, points } = layout(genome, lookup, main ? noahPhenotype(main, lookup).slots : pureSlots(genome));
  return { lines: rows.map((row) => row.innate.line), points };
}

/** 血の濃さ → 部位の出方の強さ（血が全部なら 1、薄いほど小さく、0.62 まで）。耳・つの・しっぽの大きさ、模様の濃さに掛ける。 */
export const noahPartStrength = (share: number) => 0.62 + 0.38 * Math.sqrt(Math.max(0, Math.min(1, share)));

export type NoahPhenotypePart = {
  slot: NoahSlot; label: string;
  /** その部位をくれた先祖の個体。 */
  line: string; ref: string; innate: NoahInnate;
  species: NoahSpecies;
  /** その種の血の割合（0〜1）と、部位の出方の強さ。 */
  share: number; strength: number;
  /** 土台から変わった部位か。 */
  changed: boolean;
};
/** 部位ごとの出どころ（画面の「どの部位が、どの先祖から」）。 */
export function noahPhenotypeParts(phenotype: NoahPhenotype): NoahPhenotypePart[] {
  const share = new Map(phenotype.species.map((item) => [item.id, noahFractionNumber(item.share)]));
  const lines = new Map(phenotype.lines.map((item) => [item.line, item]));
  return NOAH_SLOTS.map((slot) => {
    const held = phenotype.slots[slot], founder = lines.get(held.line)!, part = share.get(held.species) ?? 0;
    return { slot, label: NOAH_SLOT_LABELS[slot], line: held.line, ref: founder.ref, innate: founder.innate, species: noahCreatureSpecies(held.species), share: part, strength: noahPartStrength(part), changed: phenotype.changed.includes(slot) };
  });
}

// ---------------------------------------------------------------------------
// 進化の道すじと、血すじの内訳
// ---------------------------------------------------------------------------

/**
 * 進化の道すじ。土台にした親を、一番古い個体までさかのぼる。古い順（最後が自分）。
 * 画面で「1 代目 → 2 代目 → … → 今」と矢印で並べるための列。
 */
export function noahEvolutionLine(genome: NoahGenome, lookup: NoahGenomeLookup): NoahGenome[] {
  const line: NoahGenome[] = [genome];
  const seen = new Set<string>([genome.ref]);
  for (let parent = mainParent(genome, lookup); parent && !seen.has(parent.ref); parent = mainParent(parent, lookup)) {
    seen.add(parent.ref);
    line.unshift(parent);
  }
  return line;
}

export type NoahAncestryRow = { key: string; label: string; share: NoahFraction };
export type NoahAncestry = {
  /** 先祖の個体ごと（だれの Agent の血が、何割か）。 */
  lines: NoahAncestryRow[];
  /** 種ごと・科ごと。 */
  species: NoahAncestryRow[];
  families: NoahAncestryRow[];
  /** 単位を作った人ごと（血の割合。働く部品を作った人）。 */
  makers: NoahAncestryRow[];
  /** 組み合わせた人（合体・作り替えをした人）。血には入らないが、発想の記録として残る。古い順。 */
  combiners: { ref: string; maker: string; generation: number }[];
};
/** 血すじの内訳（23andMe のような「何が何 %」）。割合は分数のまま。合計は、どの表もちょうど 1。 */
export function noahAncestry(genome: NoahGenome, lookup: NoahGenomeLookup): NoahAncestry {
  const phenotype = noahPhenotype(genome, lookup);
  const families = new Map<NoahFamily, NoahFraction>();
  for (const kind of phenotype.species) {
    const family = noahCreatureSpecies(kind.id).family;
    families.set(family, noahFractionAdd(families.get(family) ?? noahFraction(0), kind.share));
  }
  const resolve: NoahGenomeLookup = (ref) => (ref === genome.ref ? genome : lookup(ref));
  return {
    lines: phenotype.lines.map((item) => ({ key: item.line, label: item.line, share: item.share })),
    species: phenotype.species.map((item) => ({ key: item.id, label: noahCreatureSpecies(item.id).name, share: item.share })),
    families: [...families].map(([family, share]) => ({ key: family, label: `${NOAH_FAMILY_VIEW[family].kanji}（${NOAH_FAMILY_VIEW[family].label}）`, share }))
      .sort((a, b) => noahFractionCompare(b.share, a.share) || (a.key < b.key ? -1 : 1)),
    makers: [...noahBloodBy(noahBlood(genome, lookup), resolve, (founder) => founder.maker)].map(([maker, share]) => ({ key: maker, label: maker, share })),
    combiners: noahGenomeAncestors(genome, resolve).filter((ancestor) => ancestor.parents.length > 0)
      .map((ancestor) => ({ ref: ancestor.ref, maker: ancestor.maker, generation: noahGeneration(ancestor, lookup) })),
  };
}
