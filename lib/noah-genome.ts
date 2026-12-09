/**
 * Agent の遺伝子の記録（本人の指示 2026-12-05 19:05）。設計は docs/noah/agent-genome.md。通信も保存もしない関数だけ。乱数も使わない。
 *
 * 本人の言葉:
 * 「現金に直結するシステムだから、間違えて合体の時に要素が消えたりすると困るし、遺伝子情報見たいなのが性格に残るようにしてほしい」
 * 「自分でコードとかあまり寄与してない人は…血筋の何ぱー何人みたいな23andmeみたいな解析の一部にしか乗らない」
 * 「自分のキャラを新規発行してそのシンプルキャラ、あるいは成長していろんな装備をした状態のいずれかの既成キャラしか掛け合わせられないようにする？」
 *
 * 決まり（Claude の案。変える時は本人に聞く）:
 * - 遺伝子は「働く単位」。工程 1 つを、どの Agent がやるか。数えられる物だけで、絵の都合の数は入れない。
 * - 合体は、既にいる個体だけで行う。自分で書いた物は、まず自分の個体（親のいない 1 代目）として生まれ、それを合体に入れる。
 *   つなぎ目のように、その合体のためだけに書いた小さな単位は、子の「自分の単位」（origin が自分）として持てる。
 * - 親との関係は 3 つ。part ＝ 部品として丸ごと使う。base ＝ 別の個体を元にして作る（単位を写して、足し引きする）。previous ＝ 同じ個体の前の版（更新）。
 * - 何も消えない。元にした親の単位は、子で働いている（active）か、眠っている（dormant）かのどちらかに必ず残る。
 *   眠っている単位は、動きにも姿にも出ない。子孫がまた使えば、元の持ち主の単位として起きる。
 * - 記録は、親の記録の hash を持つ（GitHub のコミットと同じつなぎ方）。親や単位を 1 つでも書き換えると、hash が合わなくなる。
 * - 血の割合は、働いている単位を、持ち込んだ個体へさかのぼって数えた割合。分数のまま計算する（合計は、ちょうど 1）。
 * - 生まれた日・生まれた時の分野・種（たね）は、更新しても変わらない。姿の元になる値を、後から変えられないようにするため。
 *
 * 参考にした物: Git の object（内容の hash でつなぐ）、家畜の血統登録と血量、NEAT の「歴史の印」（どの遺伝子がいつ入ったかを番号で残す）。
 */

export const NOAH_GENOME_SCHEMA = 'noah-genome/1';

/** 個体の名前。「id@版」。 */
export type NoahGenomeRef = string;
export type NoahGene = {
  /** 単位の名前（その個体の中で重ならない）。工程の札など。 */
  key: string;
  /** その単位を持ち込んだ個体（部品として働く Agent。その合体のために書いた単位は、自分）。 */
  origin: NoahGenomeRef;
};
export type NoahDormantGene = NoahGene & { /** どの親から受け継いだ眠りか。 */ from: NoahGenomeRef };
export type NoahGenomeRelation = 'part' | 'base' | 'previous';
export type NoahGenomeParent = { ref: NoahGenomeRef; hash: string; relation: NoahGenomeRelation };
export type NoahGenome = {
  schema: typeof NOAH_GENOME_SCHEMA;
  ref: NoahGenomeRef;
  /** 生まれた日（その個体の最初の版ができた日。YYYY-MM-DD）。更新しても変わらない。 */
  born: string;
  /** 作った人（合体させた人）。 */
  maker: string;
  /** 生まれた時の分野。姿の科と、札の色を決める。更新しても変わらない。 */
  topic: string;
  /**
   * 台帳が決める種（たね）。生まれつきの種・色・印を決める元になる。更新しても変わらない。
   * 作り手が選べる値（名前・日付）だけで決めると、名前を変えて当たりを引けてしまう。台帳に載せる時に、作り手が先に知れない値（1 つ前の記録の hash など）を入れる。
   * 台帳ができるまでは空文字。
   */
  seed: string;
  parents: readonly NoahGenomeParent[];
  active: readonly NoahGene[];
  dormant: readonly NoahDormantGene[];
  hash: string;
};
export type NoahGenomeLookup = (ref: NoahGenomeRef) => NoahGenome | undefined;

export class NoahGenomeError extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}
function need(condition: unknown, code: string, message: string): asserts condition {
  if (!condition) throw new NoahGenomeError(code, message);
}

// ---------------------------------------------------------------------------
// hash（SHA-256。ブラウザでもサーバーでも同じ答えを、待たずに返す）
// ---------------------------------------------------------------------------

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
/** 文字列の SHA-256（16 進 64 文字）。 */
export function noahSha256(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const bits = bytes.length * 8;
  const padded = new Uint8Array((((bytes.length + 8) >> 6) + 1) << 6);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bits / 0x100000000));
  view.setUint32(padded.length - 4, bits >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i += 1) {
      const t1 = (k + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      k = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + k) >>> 0;
  }
  return [...h].map((x) => x.toString(16).padStart(8, '0')).join('');
}

/** 文字が入っていて、長すぎず、改行などの制御文字を含まない。 */
const text = (value: unknown, max = 200): value is string => {
  if (typeof value !== 'string' || value.length === 0 || value.length > max) return false;
  for (let i = 0; i < value.length; i += 1) if (value.charCodeAt(i) < 0x20) return false;
  return true;
};
const geneId = (gene: NoahGene) => `${gene.origin}\u0001${gene.key}`;
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** hash を取る元の文。並びを決めて書く（同じ中身なら、いつも同じ文）。働いている単位の順は、工程の順なのでそのまま残す。 */
function canonical(genome: Omit<NoahGenome, 'hash'>): string {
  return JSON.stringify([
    genome.schema, genome.ref, genome.born, genome.maker, genome.topic, genome.seed,
    [...genome.parents].sort((a, b) => byText(a.relation, b.relation) || byText(a.ref, b.ref)).map((p) => [p.relation, p.ref, p.hash]),
    genome.active.map((g) => [g.key, g.origin]),
    [...genome.dormant].sort((a, b) => byText(geneId(a), geneId(b)) || byText(a.from, b.from)).map((g) => [g.key, g.origin, g.from]),
  ]);
}
function seal(body: Omit<NoahGenome, 'hash'>): NoahGenome {
  return Object.freeze({ ...body, parents: Object.freeze([...body.parents]), active: Object.freeze([...body.active]), dormant: Object.freeze([...body.dormant]), hash: noahSha256(canonical(body)) });
}
type Header = { ref: string; born: string; maker: string; topic: string; seed?: string };
function header(input: Header) {
  need(text(input.ref) && /^.+@[^@]+$/u.test(input.ref), 'GENOME_REF', '個体の名前は「id@版」です。');
  need(/^\d{4}-\d{2}-\d{2}$/u.test(input.born), 'GENOME_BORN', '生まれた日は YYYY-MM-DD です。');
  need(text(input.maker, 80) && text(input.topic, 40), 'GENOME_HEADER', '作った人と分野が要ります。');
  need(input.seed === undefined || input.seed === '' || text(input.seed, 80), 'GENOME_SEED', '種（たね）は 80 文字までです。');
}
/** 個体の名前から、版を除いた部分（同じ個体の版は、ここが同じ）。 */
export const noahGenomeLine = (ref: NoahGenomeRef): string => ref.slice(0, ref.lastIndexOf('@'));

// ---------------------------------------------------------------------------
// 生まれ方
// ---------------------------------------------------------------------------

/** 親のいない個体（1 代目）。自分の単位を 1 つだけ持つ。 */
export function noahGenomeRoot(input: { ref: NoahGenomeRef; born: string; maker: string; topic: string; seed?: string }): NoahGenome {
  header(input);
  return seal({ schema: NOAH_GENOME_SCHEMA, ref: input.ref, born: input.born, maker: input.maker, topic: input.topic, seed: input.seed ?? '', parents: [], active: [{ key: 'self', origin: input.ref }], dormant: [] });
}

export type NoahFuseInput = {
  ref: NoahGenomeRef; born: string; maker: string; topic: string;
  /** 台帳が決める種（たね）。更新の時は省く（前の版の種を引き継ぐ）。 */
  seed?: string;
  /**
   * 働く単位（工程の順）。by は、その単位をやる個体。
   * - 部品として使う親（parts に入れた個体）
   * - 元にした親・前の版から受け継ぐ単位は、その親が持っていた origin のまま（inherit: true）
   * - その合体のために書いた単位は by を省く（自分の単位）
   */
  units: readonly { key: string; by?: NoahGenome; inherit?: NoahGenomeRef }[];
  /** 別の個体を元にした時の、その個体（単位を写して足し引きする）。複数でもよい。 */
  bases?: readonly NoahGenome[];
  /** 同じ個体の前の版（更新の時）。 */
  previous?: NoahGenome;
};

/**
 * 合体・作り替え・更新で、新しい遺伝子の記録を作る。
 * 元にした親（bases）と前の版（previous）の単位は、子で働くか、眠るかのどちらかに必ず残る。
 */
export function noahGenomeFuse(input: NoahFuseInput): NoahGenome {
  header(input);
  need(input.units.length >= 1 && input.units.length <= 400, 'GENOME_UNITS', '働く単位は 1〜400 個です。');
  const bases = [...(input.bases ?? [])];
  const sources = [...bases, ...(input.previous ? [input.previous] : [])];
  need(!input.previous || noahGenomeLine(input.previous.ref) === noahGenomeLine(input.ref), 'GENOME_PREVIOUS', '前の版は、同じ個体の版です。');
  need(!input.previous || input.previous.born === input.born, 'GENOME_PREVIOUS_BORN', '更新しても、生まれた日は変わりません。');
  need(!input.previous || input.previous.topic === input.topic, 'GENOME_PREVIOUS_TOPIC', '更新しても、生まれた時の分野は変わりません。');
  need(!input.previous || input.seed === undefined || input.seed === input.previous.seed, 'GENOME_PREVIOUS_SEED', '更新しても、種（たね）は変わりません。');
  const seed = input.previous ? input.previous.seed : input.seed ?? '';
  need(sources.every((source) => source.ref !== input.ref), 'GENOME_SELF', '自分を親にはできません。');

  // 元にした親が持つ単位（働いている物と眠っている物）。同じ単位を 2 つの親が持つ時は、先の親の物として数える。
  const inherited = new Map<string, { gene: NoahGene; from: NoahGenomeRef }>();
  for (const source of sources)
    for (const gene of [...source.active, ...source.dormant])
      if (!inherited.has(geneId(gene))) inherited.set(geneId(gene), { gene: { key: gene.key, origin: gene.origin }, from: source.ref });

  const parents = new Map<NoahGenomeRef, NoahGenomeParent>();
  const addParent = (genome: NoahGenome, relation: NoahGenomeRelation) => {
    const held = parents.get(genome.ref);
    need(!held || held.hash === genome.hash, 'GENOME_PARENT_HASH', `同じ名前で中身の違う親があります: ${genome.ref}`);
    // 元にした親・前の版という関係を、部品という関係より先に残す。
    if (!held || (held.relation === 'part' && relation !== 'part')) parents.set(genome.ref, { ref: genome.ref, hash: genome.hash, relation });
  };
  for (const base of bases) addParent(base, 'base');
  if (input.previous) addParent(input.previous, 'previous');

  const active: NoahGene[] = [];
  const keys = new Set<string>();
  const used = new Set<string>();
  for (const unit of input.units) {
    need(text(unit.key, 160), 'GENOME_UNIT_KEY', '単位の名前が要ります。');
    need(!keys.has(unit.key), 'GENOME_UNIT_DUP', `同じ名前の単位が 2 つあります: ${unit.key}`);
    keys.add(unit.key);
    need(!(unit.by && unit.inherit), 'GENOME_UNIT_SOURCE', `単位の出どころは 1 つです: ${unit.key}`);
    if (unit.inherit) {
      const id = geneId({ key: unit.key, origin: unit.inherit });
      need(inherited.has(id), 'GENOME_INHERIT', `元にした親に無い単位は受け継げません: ${unit.key}`);
      active.push({ key: unit.key, origin: unit.inherit });
      used.add(id);
    } else if (unit.by) {
      need(unit.by.ref !== input.ref, 'GENOME_SELF', '自分を部品にはできません。');
      addParent(unit.by, 'part');
      active.push({ key: unit.key, origin: unit.by.ref });
    } else active.push({ key: unit.key, origin: input.ref });
  }
  // 使わなかった単位は、眠らせて残す（消さない）。
  const dormant: NoahDormantGene[] = [];
  for (const [id, entry] of inherited) if (!used.has(id)) dormant.push({ ...entry.gene, from: entry.from });
  return seal({ schema: NOAH_GENOME_SCHEMA, ref: input.ref, born: input.born, maker: input.maker, topic: input.topic, seed, parents: [...parents.values()], active, dormant });
}

// ---------------------------------------------------------------------------
// 分数（血の割合を、誤差なく持つ）
// ---------------------------------------------------------------------------

export type NoahFraction = { n: bigint; d: bigint };
// この repo の型検査は ES2017 向けなので、「1n」のような書き方をせず、BigInt() で作る。
const B0 = BigInt(0), B1 = BigInt(1), SCALE = BigInt('1000000000000000');
const gcd = (a: bigint, b: bigint): bigint => { let x = a < B0 ? -a : a, y = b < B0 ? -b : b; while (y) [x, y] = [y, x % y]; return x || B1; };
export const noahFraction = (n: bigint | number, d: bigint | number = B1): NoahFraction => {
  const nn = BigInt(n), dd = BigInt(d);
  need(dd !== B0, 'FRACTION_ZERO', '分母が 0 です。');
  const g = gcd(nn, dd), sign = dd < B0 ? -B1 : B1;
  return { n: (sign * nn) / g, d: (sign * dd) / g };
};
export const noahFractionAdd = (a: NoahFraction, b: NoahFraction) => noahFraction(a.n * b.d + b.n * a.d, a.d * b.d);
export const noahFractionMul = (a: NoahFraction, b: NoahFraction) => noahFraction(a.n * b.n, a.d * b.d);
export const noahFractionCompare = (a: NoahFraction, b: NoahFraction) => { const x = a.n * b.d - b.n * a.d; return x < B0 ? -1 : x > B0 ? 1 : 0; };
/** 小数にする（画面と絵のため）。分子と分母がどれだけ大きくなっても、整数のまま割ってから小数にする（小数第 15 位まで）。 */
export const noahFractionNumber = (a: NoahFraction) => Number((a.n * SCALE) / a.d) / 1e15;
/** 割合を、決めた分母の整数にする（四捨五入）。例: parts = 1000 なら千分率。式の重みに使う（小数の誤差を入れない）。 */
export const noahFractionParts = (a: NoahFraction, parts: number) => Number((a.n * BigInt(2 * parts) + a.d) / (a.d * BigInt(2)));
/** 画面に出す文（例: 「3/8」）。 */
export const noahFractionText = (a: NoahFraction) => (a.d === B1 ? `${a.n}` : `${a.n}/${a.d}`);

// ---------------------------------------------------------------------------
// 血の割合・何代目・更新の数
// ---------------------------------------------------------------------------

export type NoahBlood = ReadonlyMap<NoahGenomeRef, NoahFraction>;
type Walk = { lookup: NoahGenomeLookup; blood: Map<NoahGenomeRef, NoahBlood>; generation: Map<NoahGenomeRef, number>; walking: Set<NoahGenomeRef> };
const walks = new WeakMap<NoahGenomeLookup, Walk>();
const walkOf = (lookup: NoahGenomeLookup): Walk => {
  let walk = walks.get(lookup);
  if (!walk) walks.set(lookup, (walk = { lookup, blood: new Map(), generation: new Map(), walking: new Set() }));
  return walk;
};
function resolve(walk: Walk, ref: NoahGenomeRef): NoahGenome {
  const genome = walk.lookup(ref);
  need(genome, 'GENOME_MISSING', `記録の無い個体です: ${ref}`);
  return genome;
}

/**
 * 血の割合。働いている単位を、持ち込んだ個体へさかのぼって数える。
 * 自分の単位は自分の血。部品の単位は、その部品の血を、単位の数の割合で受け継ぐ。合計は、ちょうど 1。
 * 眠っている単位は数えない（今の体を作っていないため）。
 */
export function noahBlood(genome: NoahGenome, lookup: NoahGenomeLookup): NoahBlood {
  const walk = walkOf(lookup);
  const go = (current: NoahGenome): NoahBlood => {
    const held = walk.blood.get(current.ref);
    if (held && walk.lookup(current.ref)?.hash === current.hash) return held;
    need(!walk.walking.has(current.ref), 'GENOME_CYCLE', `記録が循環しています: ${current.ref}`);
    walk.walking.add(current.ref);
    const total = new Map<NoahGenomeRef, NoahFraction>();
    const each = noahFraction(1, current.active.length);
    try {
      for (const gene of current.active) {
        if (gene.origin === current.ref) total.set(current.ref, noahFractionAdd(total.get(current.ref) ?? noahFraction(0), each));
        else for (const [ref, share] of go(resolve(walk, gene.origin))) total.set(ref, noahFractionAdd(total.get(ref) ?? noahFraction(0), noahFractionMul(share, each)));
      }
    } finally { walk.walking.delete(current.ref); }
    const sorted = new Map([...total].sort((a, b) => noahFractionCompare(b[1], a[1]) || byText(a[0], b[0])));
    walk.blood.set(current.ref, sorted);
    return sorted;
  };
  return go(genome);
}

/** 血の割合の合計（保存の確かめ。いつも 1/1）。 */
export const noahBloodTotal = (blood: NoahBlood) => [...blood.values()].reduce(noahFractionAdd, noahFraction(0));

/**
 * 何代目か。親のいない個体は 1。部品にした親・元にした親の一番大きい代 + 1。
 * 更新（前の版）では進まない。
 */
export function noahGeneration(genome: NoahGenome, lookup: NoahGenomeLookup): number {
  const walk = walkOf(lookup);
  const seen = new Set<NoahGenomeRef>();
  const go = (current: NoahGenome): number => {
    const held = walk.generation.get(`${current.ref}#${current.hash}`);
    if (held) return held;
    need(!seen.has(current.ref), 'GENOME_CYCLE', `記録が循環しています: ${current.ref}`);
    seen.add(current.ref);
    let generation = 1;
    for (const parent of current.parents) {
      const depth = go(resolve(walk, parent.ref));
      generation = Math.max(generation, parent.relation === 'previous' ? depth : depth + 1);
    }
    seen.delete(current.ref);
    walk.generation.set(`${current.ref}#${current.hash}`, generation);
    return generation;
  };
  return go(genome);
}

/** 更新の数（前の版をさかのぼった数）。 */
export function noahUpdates(genome: NoahGenome, lookup: NoahGenomeLookup): number {
  let count = 0;
  const seen = new Set<NoahGenomeRef>([genome.ref]);
  for (let previous = genome.parents.find((p) => p.relation === 'previous'); previous; ) {
    need(!seen.has(previous.ref), 'GENOME_CYCLE', `記録が循環しています: ${previous.ref}`);
    seen.add(previous.ref);
    count += 1;
    previous = lookup(previous.ref)?.parents.find((p) => p.relation === 'previous');
  }
  return count;
}

/**
 * 先祖を全部たどる（自分も入る）。親が先、子が後の順。同じ個体は 1 回だけ。
 * 画面の「この個体ができるまでに、だれが何を組み合わせたか」に使う。
 */
export function noahGenomeAncestors(genome: NoahGenome, lookup: NoahGenomeLookup): NoahGenome[] {
  const walk = walkOf(lookup);
  const done = new Set<NoahGenomeRef>(), walking = new Set<NoahGenomeRef>();
  const order: NoahGenome[] = [];
  const go = (current: NoahGenome) => {
    if (done.has(current.ref)) return;
    need(!walking.has(current.ref), 'GENOME_CYCLE', `記録が循環しています: ${current.ref}`);
    walking.add(current.ref);
    const refs = new Set<NoahGenomeRef>([...current.parents.map((parent) => parent.ref), ...current.active.map((gene) => gene.origin)]);
    refs.delete(current.ref);
    for (const ref of [...refs].sort(byText)) go(resolve(walk, ref));
    walking.delete(current.ref);
    done.add(current.ref);
    order.push(current);
  };
  go(genome);
  return order;
}

/** 血の割合を、まとめ直す（作った人ごと・分野ごとなど）。合計は変わらない。 */
export function noahBloodBy(blood: NoahBlood, lookup: NoahGenomeLookup, group: (genome: NoahGenome) => string): ReadonlyMap<string, NoahFraction> {
  const total = new Map<string, NoahFraction>();
  for (const [ref, share] of blood) {
    const genome = lookup(ref);
    need(genome, 'GENOME_MISSING', `記録の無い個体です: ${ref}`);
    const key = group(genome);
    total.set(key, noahFractionAdd(total.get(key) ?? noahFraction(0), share));
  }
  return new Map([...total].sort((a, b) => noahFractionCompare(b[1], a[1]) || byText(a[0], b[0])));
}

// ---------------------------------------------------------------------------
// 検査（何も消えていない事・書き換えられていない事）
// ---------------------------------------------------------------------------

export type NoahGenomeProblem = { code: string; message: string };

/**
 * 記録を確かめる。問題が無ければ空の配列。
 * - hash が中身と合う。親の hash が、親の今の記録と合う（どこかが書き換えられたら、ここで分かる）。
 * - 働いている単位の出どころが説明できる（自分・部品の親・元にした親が持っていた単位）。
 * - 元にした親と前の版の単位が、働くか眠るかのどちらかに全部残っている（保存）。
 * - 血の割合の合計が、ちょうど 1。
 */
export function noahGenomeVerify(genome: NoahGenome, lookup: NoahGenomeLookup): NoahGenomeProblem[] {
  const problems: NoahGenomeProblem[] = [];
  const bad = (code: string, message: string) => problems.push({ code, message });
  const { hash, ...body } = genome;
  if (genome.schema !== NOAH_GENOME_SCHEMA) bad('SCHEMA', '記録の型が違います。');
  if (noahSha256(canonical(body)) !== hash) bad('HASH', '記録の中身と hash が合いません。');
  if (!genome.active.length) bad('EMPTY', '働いている単位がありません。');
  if (new Set(genome.active.map((gene) => gene.key)).size !== genome.active.length) bad('UNIT_DUP', '同じ名前の単位が 2 つ働いています。');

  const parents = new Map<NoahGenomeRef, { link: NoahGenomeParent; genome?: NoahGenome }>();
  for (const link of genome.parents) {
    const parent = lookup(link.ref);
    parents.set(link.ref, { link, genome: parent });
    if (!parent) bad('PARENT_MISSING', `親の記録がありません: ${link.ref}`);
    else if (parent.hash !== link.hash) bad('PARENT_HASH', `親の記録が、合体した時と違います: ${link.ref}`);
  }
  const sources = [...parents.values()].filter((p) => p.link.relation !== 'part' && p.genome).map((p) => p.genome!);
  const inherited = new Map<string, NoahGenomeRef>();
  for (const source of sources) for (const gene of [...source.active, ...source.dormant]) if (!inherited.has(geneId(gene))) inherited.set(geneId(gene), source.ref);

  const here = new Set<string>();
  for (const gene of genome.active) {
    here.add(geneId(gene));
    const own = gene.origin === genome.ref;
    const part = parents.has(gene.origin);
    if (!own && !part && !inherited.has(geneId(gene))) bad('UNIT_ORIGIN', `出どころの分からない単位です: ${gene.key}（${gene.origin}）`);
  }
  for (const gene of genome.dormant) {
    here.add(geneId(gene));
    if (!inherited.has(geneId(gene))) bad('DORMANT_ORIGIN', `元にした親に無い単位が眠っています: ${gene.key}`);
  }
  for (const [id, from] of inherited) if (!here.has(id)) bad('LOST', `親の単位が消えています: ${id.split('\u0001')[1]}（${from} から）`);

  if (!problems.length) {
    try {
      const total = noahBloodTotal(noahBlood(genome, lookup));
      if (total.n !== B1 || total.d !== B1) bad('BLOOD_SUM', `血の割合の合計が 1 ではありません: ${noahFractionText(total)}`);
    } catch (error) { bad(error instanceof NoahGenomeError ? error.code : 'BLOOD', error instanceof Error ? error.message : '血の割合を計算できません。'); }
  }
  return problems;
}

/** 前の版・元にした親との違い（そのまま・眠らせた・起こした・足した）。画面の「版の差分」に使う。 */
export function noahGenomeDiff(child: NoahGenome, parent: NoahGenome): { kept: NoahGene[]; slept: NoahGene[]; woke: NoahGene[]; added: NoahGene[] } {
  const was = new Set(parent.active.map(geneId)), wasDormant = new Set(parent.dormant.map(geneId)), now = new Set(child.active.map(geneId));
  return {
    kept: child.active.filter((gene) => was.has(geneId(gene))),
    slept: parent.active.filter((gene) => !now.has(geneId(gene))),
    woke: child.active.filter((gene) => wasDormant.has(geneId(gene))),
    added: child.active.filter((gene) => !was.has(geneId(gene)) && !wasDormant.has(geneId(gene))),
  };
}

/** 記録の束（名前 → 記録）から、引く関数を作る。同じ名前で中身が違う記録は入れられない。 */
export function noahGenomeBook(genomes: Iterable<NoahGenome> = []): { lookup: NoahGenomeLookup; add: (genome: NoahGenome) => NoahGenome; all: () => NoahGenome[] } {
  const held = new Map<NoahGenomeRef, NoahGenome>();
  const lookup: NoahGenomeLookup = (ref) => held.get(ref);
  const add = (genome: NoahGenome) => {
    const before = held.get(genome.ref);
    need(!before || before.hash === genome.hash, 'GENOME_REWRITE', `登録済みの記録は書き換えられません: ${genome.ref}`);
    held.set(genome.ref, genome);
    return genome;
  };
  for (const genome of genomes) add(genome);
  return { lookup, add, all: () => [...held.values()] };
}
