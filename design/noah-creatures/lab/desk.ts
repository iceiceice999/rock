/**
 * 合体ラボの「机」。個体を生む・合体する・更新する、と、最初に並べる見本の個体。画面は持たない（通信も保存もしない）。
 * 画面（app.js）と、組み立ての script（scripts/noah-fusion-lab.mjs）と、検査が、同じ机を使う。
 * 同じ手順で作った机は、いつも同じ個体・同じ注文書になる（乱数なし）。
 */
import { NOAH_ART_BASE, noahArtOrders, type NoahArtOrder } from '../../../lib/noah-creature-art.ts';
import { NOAH_FAMILY_VIEW, noahCreatureSpecies, type NoahSlot } from '../../../lib/noah-creature-dex.ts';
import { noahInnate, noahPhenotype } from '../../../lib/noah-creature.ts';
import {
  noahGeneration, noahGenomeBook, noahGenomeFuse, noahGenomeLine, noahGenomeRoot,
  type NoahGene, type NoahGenome, type NoahGenomeLookup,
} from '../../../lib/noah-genome.ts';

/** 成長の入力（動かして試すための見本の数字。本物の記録ではない）。 */
export type NoahLabInput = {
  kind: 'net' | 'rating' | 'paper'; accepted: number; rate: number; minutes: number; cost: number; hands: number; users: number; again: number;
  monthly: number; months: number; swing: number; buyer: number; crownRate: number; paperDays: number; paperMean: number; paperSwing: number;
};
export const NOAH_LAB_INPUT: Readonly<NoahLabInput> = Object.freeze({
  kind: 'net', accepted: 0, rate: 0.9, minutes: 8, cost: 60, hands: 2, users: 0, again: 0.5, monthly: 0, months: 0, swing: 0.1, buyer: 0.2, crownRate: 0.3, paperDays: 0, paperMean: 0.08, paperSwing: 0.9,
});
/** 机の種類。full は、図形の絵で見る見本（いろいろな種）。zodiac は、絵のセットで見る見本（十二支の 12 体だけ）。 */
export type NoahLabSeed = 'full' | 'zodiac';
const MAKERS = ['さくらさん', 'たくみさん', 'みおさん', 'はるとさん'];
/** 見本の 12 体。順は、ウシ（土台）→ 10 代目までに合体する 9 体 → 残り。full と zodiac で、科は同じ。 */
const CAST: Readonly<Record<NoahLabSeed, readonly string[]>> = {
  full: ['ushi', 'tora', 'inko', 'usagi', 'ryu', 'kitsune', 'hitsuji', 'saru', 'uma', 'kame', 'buta', 'risu'],
  zodiac: ['ushi', 'tora', 'niwatori', 'usagi', 'ryu', 'inu', 'hitsuji', 'saru', 'uma', 'hebi', 'inoshishi', 'nezumi'],
};

export type NoahLabDesk = {
  readonly day: string;
  readonly lookup: NoahGenomeLookup;
  /** 机の上の個体（個体ごとに、一番新しい版の名前）。新しい順。 */
  tray: string[];
  /** 個体（版を除いた名前）→ 成長の入力。 */
  readonly inputs: Map<string, NoahLabInput>;
  /** 1 代目を生む。本番では動物を選べないが、試作なので、選んだ動物になる名前を探して生む。 */
  spawn(species: string, maker?: string): NoahGenome;
  /** 合体の下書き（まだ記録に入れない）。parts は [個体, 工程の数] の並び。最初が土台。 */
  draft(parts: readonly (readonly [NoahGenome, number])[], own: number, topic: string, maker?: string): NoahGenome | null;
  /** 下書きを、記録に入れて、机に置く。 */
  commit(genome: NoahGenome): NoahGenome;
  fuse(parts: readonly (readonly [NoahGenome, number])[], own?: number, topic?: string, maker?: string): NoahGenome;
  /** 更新（同じ個体の次の版）。keep は、働かせる単位。外した単位は、眠って残る。 */
  update(genome: NoahGenome, keep: readonly NoahGene[]): NoahGenome;
  /** 見本の個体を並べる。最初に見せる個体の名前を返す。 */
  seed(kind: NoahLabSeed): string;
  /** from を土台に、10 代目になるまで、毎回「今の個体 3 工程 : 机の上の 1 代目 1 工程」で合体する。最後の個体の名前を返す。 */
  evolve(from: string): string;
  /** 机の上の個体の、絵の注文書。made にある絵は作らない。土台の絵が先に来る順。shows は、絵に写っている部位。 */
  orders(made?: (key: string) => boolean, shows?: readonly NoahSlot[]): NoahArtOrder[];
};

export function noahLabDesk(day = '2026-12-05'): NoahLabDesk {
  const book = noahGenomeBook(), lookup = book.lookup;
  const spawned = new Map<string, number>();
  let serial = 0;
  const lineOf = noahGenomeLine;
  const desk: NoahLabDesk = {
    day, lookup, tray: [], inputs: new Map(),
    spawn(species, maker = 'あなた') {
      const kind = noahCreatureSpecies(species), topic = NOAH_FAMILY_VIEW[kind.family].topic;
      let n = spawned.get(species) ?? 0;
      for (let tries = 0; tries < 100000; tries += 1) {
        n += 1;
        const ref = `${kind.name}${n}@1`;
        if (noahInnate({ ref, born: day, topic, seed: '' }).species !== species) continue;
        spawned.set(species, n);
        const genome = book.add(noahGenomeRoot({ ref, born: day, maker, topic }));
        desk.tray.unshift(genome.ref);
        return genome;
      }
      throw new Error('その動物になる名前が見つかりません。');
    },
    draft(parts, own, topic, maker = 'あなた') {
      const units: { key: string; by?: NoahGenome }[] = [];
      for (const [genome, count] of parts) for (let k = 0; k < count; k += 1) units.push({ key: `工程${units.length + 1}`, by: genome });
      for (let k = 0; k < own; k += 1) units.push({ key: `自分の工程${k + 1}` });
      if (!units.length) return null;
      return noahGenomeFuse({ ref: `合体${serial + 1}@1`, born: day, maker, topic, units });
    },
    commit(genome) {
      book.add(genome);
      serial += 1;
      desk.tray = [genome.ref, ...desk.tray.filter((ref) => lineOf(ref) !== lineOf(genome.ref))];
      return genome;
    },
    fuse(parts, own = 0, topic = parts[0][0].topic, maker = 'あなた') {
      return desk.commit(desk.draft(parts, own, topic, maker) as NoahGenome);
    },
    update(genome, keep) {
      const version = Number(genome.ref.slice(genome.ref.lastIndexOf('@') + 1)) + 1;
      const next = book.add(noahGenomeFuse({
        ref: `${lineOf(genome.ref)}@${version}`, born: genome.born, maker: 'あなた', topic: genome.topic, previous: genome,
        units: keep.map((gene) => ({ key: gene.key, inherit: gene.origin })),
      }));
      desk.tray = desk.tray.map((ref) => (ref === genome.ref ? next.ref : ref));
      return next;
    },
    seed(kind) {
      const [cow, cat, bird, rabbit, dragon, fox, sheep, monkey, horse, turtle, boar, mouse] = CAST[kind].map((id, i) => desk.spawn(id, MAKERS[i % MAKERS.length]));
      const put = (genome: NoahGenome, change: Partial<NoahLabInput>) => desk.inputs.set(lineOf(genome.ref), { ...NOAH_LAB_INPUT, ...change });
      put(cow, { accepted: 900, rate: 0.96, users: 120, again: 0.7, monthly: 180000, months: 20, swing: 0.1 });
      put(cat, { accepted: 260, rate: 0.9, users: 60, again: 0.5, monthly: 60000, months: 9, swing: 0.25 });
      put(bird, { accepted: 70, rate: 0.85, users: 22, again: 0.4, monthly: 12000, months: 4, swing: 0.2 });
      put(rabbit, { kind: 'rating', accepted: 400, rate: 0.93, users: 300, again: 0.6, crownRate: 0.6 });
      put(fox, { accepted: 30, rate: 0.9, users: 9, again: 0.6, monthly: 8000, months: 2 });
      put(dragon, { kind: 'paper', accepted: 150, rate: 0.98, paperDays: 200, paperMean: 0.09, paperSwing: 0.8 });
      // 10 代目まで: ウシを土台に、毎回、今の個体 3 工程 : 新しい動物 1 工程。
      const chain = [cow];
      for (const next of [cat, bird, rabbit, dragon, fox, sheep, monkey, horse, turtle]) chain.push(desk.fuse([[chain[chain.length - 1], 3], [next, 1]], 0, 'money', 'あなた'));
      const current = chain[9];
      put(turtle, { accepted: 80, rate: 0.9, minutes: 3, cost: 20, hands: 0.5, users: 20, again: 0.5, monthly: 9000, months: 3 });
      put(chain[8], { accepted: 210, rate: 0.93, minutes: 6, cost: 45, hands: 1.5, users: 40, again: 0.6, monthly: 70000, months: 8, swing: 0.2 });
      // 10 代目の見本の数字は、部品（9 代目が 3 工程、最後の 1 体が 1 工程）の実績から出る理論値の内側に置く。
      put(current, { accepted: 45, rate: 0.7, minutes: 24, cost: 170, hands: 6, users: 14, again: 0.57, monthly: 40000, months: 3, swing: 0.15 });
      // 親が 3 つの合体と、もう 1 つの合体（図形の机では、自分の工程が多い個体。絵のセットの机では、十二支の 2 体を半分ずつ）。
      desk.fuse([[boar, 1], [mouse, 1], [bird, 1]], 0, 'health', 'みおさん');
      desk.fuse([[fox, 1], [turtle, 1]], kind === 'full' ? 4 : 0, 'research', 'たくみさん');
      return current.ref;
    },
    evolve(from) {
      const roots = desk.tray.map((ref) => lookup(ref) as NoahGenome).filter((genome) => !genome.parents.length);
      let turn = serial;
      let current = lookup(from) as NoahGenome;
      // もう 10 代目より先にいる時は、机の上の 1 代目から、新しい道すじを始める。
      if (noahGeneration(current, lookup) >= 10 && roots.length) current = roots[turn % roots.length];
      while (noahGeneration(current, lookup) < 10 && roots.length) {
        const blood = new Set(noahPhenotype(current, lookup).lines.map((item) => item.line));
        const fresh = roots.filter((genome) => !blood.has(lineOf(genome.ref)));
        const pool = fresh.length ? fresh : roots.filter((genome) => genome.ref !== current.ref);
        if (!pool.length) break;
        current = desk.fuse([[current, 3], [pool[turn % pool.length], 1]], 0, current.topic);
        turn += 7;
      }
      return current.ref;
    },
    orders(made = () => false, shows) {
      return noahArtOrders(desk.tray.map((ref) => lookup(ref) as NoahGenome), lookup, made, shows);
    },
  };
  return desk;
}

/** 絵のセットの机に並ぶ、十二支の 12 体（種の id）。 */
export const NOAH_LAB_ZODIAC: readonly string[] = Object.freeze(NOAH_ART_BASE.map((item) => item.species));
