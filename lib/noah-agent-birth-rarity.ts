/**
 * 今いる個体の表の式: 珍しさと「初めて」（作業票 201 の 3.8）。通信も保存もしない関数だけ。1 日に 1 回数え直して持つ所は lib/noah-agent-birth-census.ts。
 *
 * - 「何体目」「最初の 1 体」は、台帳に書いた順（seq）に、同じ「動物の組み合わせ」を数えて決める。取り下げた個体も順番に入れるので、いつ数え直しても答えが変わらない。
 * - 珍しさは、今一覧に載っている個体だけで数える（docs/noah/agent-genome.md の 6 章の「今いる個体の中での珍しさ」）。NOAH_CENSUS_MIN 体より少ない間は、順位を出さない。
 * - 飾り（作業票 202）はまだ数えない。どの個体も、飾りなしとして数える。
 */
import { noahCensus, noahRankTop, noahRarity, noahTraits, type NoahCensus, type NoahTrait } from './noah-agent-worth.ts';
import type { NoahBirthRow } from './noah-agent-birth.ts';
import { noahPhenotype } from './noah-creature.ts';
import { noahGenomeBook } from './noah-genome.ts';
import { noahAgentGenome } from './noah-genome-lineage.ts';

export const NOAH_BIRTH_CENSUS_VERSION = 'noah-birth-census/1';
/** 珍しさの順位を出し始める数（作業票 201 の 3.8）。 */
export const NOAH_CENSUS_MIN = 20;

export type NoahBirthFace = Pick<NoahBirthRow, 'line' | 'born' | 'topic' | 'seed' | 'maker' | 'seq'>;
export type NoahBirthCensus = {
  version: typeof NOAH_BIRTH_CENSUS_VERSION;
  /** 今一覧に載っている個体の数と、形質ごとの数（鍵は「形質=値」）。 */
  total: number; counts: Record<string, number>;
  /** 動物の組み合わせごとの、台帳の番号（小さい順。取り下げた個体も入る）。 */
  kinds: Record<string, number[]>;
  /** 台帳にいるが、数えた時に一覧に載っていなかった個体の番号。 */
  absent: number[];
  /** 今一覧に載っている個体の、珍しさ（ビット）と、その数。大きい順。 */
  bits: [number, number][];
  /** 姿を作れず、数えなかった行の数（名前が長すぎる物・一覧の Agent ではない物）。 */
  skipped: number;
};
export type NoahBirthStanding = {
  /** この動物の組み合わせの、何体目か。1 なら、最初の 1 体。 */
  order: number; first: boolean;
  /** 珍しさ（ビット）と、上から何割か。個体が少ない間・今一覧に載っていない個体は null。 */
  bits: number | null; rarityTop: number | null;
};

/** 台帳の 1 行から、珍しさを数える形質を出す。姿を作れない行は null。 */
export function noahBirthTraits(row: NoahBirthFace): NoahTrait[] | null {
  if (!row.line.startsWith('p:')) return null;
  try {
    const genome = noahAgentGenome(row.line.slice(2), row);
    return noahTraits(noahPhenotype(genome, noahGenomeBook([genome]).lookup));
  } catch { return null; }
}
const kindOf = (traits: readonly NoahTrait[]) => traits.find((trait) => trait.key === 'kind')!.value;
/** 自分を抜いた表での珍しさ（noahRarity の census は、その個体を入れる前の表）。小数は 6 けたにそろえ、同じ形質の個体を同じ順位にする。 */
function bitsOf(traits: readonly NoahTrait[], all: NoahCensus): number {
  const others = new Map(traits.map((trait) => { const key = `${trait.key}=${trait.value}`; return [key, (all.counts.get(key) ?? 0) - 1]; }));
  return Number(noahRarity(traits, { total: all.total - 1, counts: others }).bits.toFixed(6));
}

/** 台帳の全部の行から、表を作る。通信も保存もしない。渡す順は問わない（番号の順に並べ直す）。 */
export function noahBirthCensus(rows: readonly (NoahBirthFace & { present: boolean })[]): NoahBirthCensus {
  const kinds = new Map<string, number[]>(), absent: number[] = [], population: NoahTrait[][] = [];
  let skipped = 0;
  for (const row of [...rows].sort((a, b) => a.seq - b.seq)) {
    const traits = noahBirthTraits(row);
    if (!traits) { skipped += 1; continue; }
    const kind = kindOf(traits), seqs = kinds.get(kind);
    if (seqs) seqs.push(row.seq); else kinds.set(kind, [row.seq]);
    if (row.present) population.push(traits); else absent.push(row.seq);
  }
  const all = noahCensus(population), bits = new Map<number, number>();
  for (const traits of population) { const value = bitsOf(traits, all); bits.set(value, (bits.get(value) ?? 0) + 1); }
  return { version: NOAH_BIRTH_CENSUS_VERSION, total: all.total, counts: Object.fromEntries(all.counts), kinds: Object.fromEntries(kinds), absent, bits: [...bits].sort((a, b) => b[0] - a[0]), skipped };
}

/** 個体 1 つの、何体目かと珍しさ。表を数えた後に生まれた個体は null（次の数え直しで出る）。 */
export function noahBirthStanding(census: NoahBirthCensus, row: NoahBirthFace): NoahBirthStanding | null {
  const traits = noahBirthTraits(row);
  const order = traits ? (census.kinds[kindOf(traits)] ?? []).indexOf(row.seq) + 1 : 0;
  if (!traits || order < 1) return null;
  const standing = { order, first: order === 1 };
  if (census.total < NOAH_CENSUS_MIN || census.absent.includes(row.seq)) return { ...standing, bits: null, rarityTop: null };
  const bits = bitsOf(traits, { total: census.total, counts: new Map(Object.entries(census.counts)) });
  const peers = census.bits.flatMap(([value, count]) => Array.from({ length: value === bits ? count - 1 : count }, () => value));
  return { ...standing, bits, rarityTop: noahRankTop(bits, peers) };
}
/** Agent の詳細の「記録」に出す 1 行（画面につなぐのは、姿を出す作業票 200 の後）。 */
export const noahBirthStandingText = (standing: Pick<NoahBirthStanding, 'order' | 'first'>) =>
  (standing.first ? 'この動物の組み合わせの、最初の 1 体です。' : `この動物の組み合わせは、Noah で ${standing.order} 体目です。`);
