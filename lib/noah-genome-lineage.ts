/**
 * 今ある系統の記録（組み合わせのファイルと、親子の表）から、遺伝子の記録を作る。本人の指示 2026-12-05 19:05。設計は docs/noah/agent-genome.md。
 * 通信も保存もしない関数だけ。同じ表からは、いつも同じ記録。
 *
 * 読むのは、親子の表（lib/eve-agent-lineage.ts の eveLineageTable。組み合わせのファイルに書いてある記録だけから作った物）。
 * 推測で親を足さない。表に無い親は、問題として返す（記録は作る）。
 *
 * 対応（Claude の案）:
 * - 部品の Agent（steps[].agent）は、親のいない個体。名前は「p:ref@版の hash」。
 * - 組み合わせは、合体した個体。名前は「id@版」。
 * - 働く単位 ＝ 自動の工程のうち、部品が決まっている工程（部品の単位）と、つなぎ目の工程（自分の単位）。
 *   本人がやる工程と、部品がまだ決まっていない工程は、単位に数えない。単位が 1 つも無い組み合わせは、自分の単位を 1 つ持つ。
 * - 同じ id の 1 つ前の版は「前の版」。元にした組み合わせ（名乗った親・形が 6 割重なって機械が記録した親）は「元にした親」。
 * - 前の版・元にした親と、工程の名前も中身（部品とその版・つなぎ目の中身）も同じ単位は、受け継ぐ。
 *   部品の版を替えた工程は、新しい単位になり、古い単位は眠って残る（替えた事が、記録に残る）。
 * - 分野: 組み合わせは、一番古い版の題から（カードと同じ noahPinTopic）。部品は、一番多く使われた能力から。更新しても変えない。
 * - 種（たね）は、台帳ができるまで空。
 * - 生まれ（生まれた日・分野・種（たね）・作った人）を外から渡せる（options.births）。台帳（codex/tasks/191）と、一覧のカードが使う。
 *   一覧の Agent は、組み合わせの部品として使われる時も、同じ名前（p:一覧の id）なので、カードの顔と家系図の顔が同じ姿になる。
 */
import type { EveCombination, EveStep } from './eve-combination.ts';
import type { EveLineageTable } from './eve-agent-lineage.ts';
import { NOAH_DEX_FIRST } from './noah-creature-dex.ts';
import { noahGenomeBook, noahGenomeFuse, noahGenomeRoot, type NoahGenome, type NoahGenomeLookup } from './noah-genome.ts';
import { noahPinTopic } from './noah-pins.ts';
import { noahCapabilityTopic } from './noah-species.ts';

export type NoahLineageGenomes = {
  lookup: NoahGenomeLookup;
  all: () => NoahGenome[];
  /** 組み合わせの記録。版を省くと、一番新しい版。 */
  combination: (id: string, version?: number) => NoahGenome | undefined;
  /** 部品の記録。 */
  part: (ref: string, version: string) => NoahGenome | undefined;
  /** 記録にできなかった所（表に無い親・循環）。 */
  problems: string[];
};

export const noahPartGenomeRef = (ref: string, version: string) => `p:${ref}@${version}`;
export const noahCombinationGenomeRef = (id: string, version: number) => `${id}@${version}`;

/** 個体の生まれ。生まれた日・生まれた時の分野・種（たね）・作った人。1 回決めたら、変えない（台帳が持つ。codex/tasks/191）。 */
export type NoahBirth = { born: string; topic: string; seed?: string; maker?: string };
/** 一覧の Agent の、個体の名前（版を除く）。組み合わせの工程が部品として使う時の名前と同じ（部品の ref ＝ 一覧の id）。 */
export const noahAgentLine = (id: string) => `p:${id}`;
/**
 * 一覧の Agent の記録（親のいない 1 代目）。カードの顔は、これから描く。
 * 同じ生まれを noahGenomesFromLineage の births に渡すと、家系図の中の同じ Agent（部品の、どの版）も、同じ姿になる。
 */
export function noahAgentGenome(id: string, birth: NoahBirth): NoahGenome {
  return noahGenomeRoot({ ref: `${noahAgentLine(id)}@1`, born: birth.born, maker: birth.maker ?? `agent:${id}`, topic: birth.topic, seed: birth.seed ?? '' });
}

/** 中身が同じかを比べるための文（鍵の順をそろえる）。 */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
/** 働く単位になる工程か。部品が決まっている自動の工程か、つなぎ目の工程。 */
const works = (step: EveStep) => step.kind === 'auto' && Boolean(step.agent || step.glue);

/**
 * 親子の表から、遺伝子の記録を作る。
 * born は、生まれた日（記録に日付が無いので、渡す。省くと、図鑑を最初に開いた日）。
 * births は、個体ごとの生まれ（鍵は、個体の名前。部品は noahAgentLine(ref)、組み合わせは id）。返さない個体は、今までどおりに決める。
 */
export function noahGenomesFromLineage(table: EveLineageTable, options: { born?: string; births?: (line: string) => NoahBirth | undefined } = {}): NoahLineageGenomes {
  const born = options.born ?? NOAH_DEX_FIRST;
  const book = noahGenomeBook();
  const problems: string[] = [];
  const maker = (c: EveCombination) => (c.author.kind === 'person' ? `person:${c.author.id}` : 'eve');

  // 部品: 一番多く使われた能力から、分野を決める（同じ数なら、能力の名前の順）。
  const uses = new Map<string, Map<string, number>>();
  for (const c of table.combinations) for (const step of c.steps) {
    if (!works(step) || !step.agent) continue;
    const count = uses.get(step.agent.ref) ?? new Map<string, number>();
    count.set(step.capability ?? '', (count.get(step.capability ?? '') ?? 0) + 1);
    uses.set(step.agent.ref, count);
  }
  const partTopic = (ref: string) => {
    const best = [...(uses.get(ref) ?? [])].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
    return noahCapabilityTopic(best || null);
  };
  const partOf = (ref: string, version: string): NoahGenome => {
    const name = noahPartGenomeRef(ref, version);
    const held = book.lookup(name);
    if (held) return held;
    const birth = options.births?.(noahAgentLine(ref));
    return book.add(noahGenomeRoot({ ref: name, born: birth?.born ?? born, maker: birth?.maker ?? `agent:${ref}`, topic: birth?.topic ?? partTopic(ref), seed: birth?.seed ?? '' }));
  };

  // 組み合わせ: id ごとに、版の古い順。分野は、一番古い版の題から。
  const versions = new Map<string, EveCombination[]>();
  for (const c of table.combinations) {
    const list = versions.get(c.id) ?? [];
    if (!list.some((held) => held.version === c.version)) list.push(c);
    versions.set(c.id, list);
  }
  for (const list of versions.values()) list.sort((a, b) => a.version - b.version);
  const topicOf = (id: string) => noahPinTopic(versions.get(id)![0].title, '');
  const basesOf = (c: EveCombination) => table.links
    .filter((link) => link.child.id === c.id && link.child.version === c.version && link.parent.kind === 'combination')
    .map((link) => link.parent as { kind: 'combination'; id: string; version: number })
    .filter((parent) => parent.id !== c.id);

  const building = new Set<string>();
  const build = (c: EveCombination): NoahGenome | undefined => {
    const name = noahCombinationGenomeRef(c.id, c.version);
    const held = book.lookup(name);
    if (held) return held;
    if (building.has(name)) { problems.push(`${name}: 親の記録が循環しているので、その親をたどるのを止めた。`); return undefined; }
    building.add(name);
    const list = versions.get(c.id)!;
    const before = list[list.findIndex((item) => item.version === c.version) - 1];
    const previous = before ? build(before) : undefined;
    const bases: NoahGenome[] = [];
    for (const parent of basesOf(c)) {
      const file = versions.get(parent.id)?.find((item) => item.version === parent.version);
      const genome = file ? build(file) : undefined;
      if (genome) bases.push(genome);
      else if (!file) problems.push(`${name}: 元にした組み合わせ ${noahCombinationGenomeRef(parent.id, parent.version)} の記録が無い。`);
    }
    // 受け継げる単位（前の版 → 元にした親の順）。鍵は「工程の名前 + 中身」。
    const sources: { genome: NoahGenome; file: EveCombination }[] = [];
    if (previous && before) sources.push({ genome: previous, file: before });
    for (const base of bases) {
      const file = table.combinations.find((item) => noahCombinationGenomeRef(item.id, item.version) === base.ref);
      if (file) sources.push({ genome: base, file });
    }
    const content = (step: EveStep) => (step.agent ? `part:${step.agent.ref}@${step.agent.version}` : `glue:${stable(step.glue)}`);
    const units = c.steps.filter(works).map((step) => {
      for (const source of sources) {
        const same = source.file.steps.find((item) => works(item) && item.id === step.id && content(item) === content(step));
        const gene = same ? source.genome.active.find((item) => item.key === step.id) : undefined;
        if (gene) return { key: step.id, inherit: gene.origin };
      }
      return step.agent ? { key: step.id, by: partOf(step.agent.ref, step.agent.version) } : { key: step.id };
    });
    // 生まれは、個体（id）ごとに 1 つ。版が上がっても同じ物を使う（前の版と違うと、記録が作れない）。
    const birth = options.births?.(c.id);
    const genome = book.add(noahGenomeFuse({ ref: name, born: birth?.born ?? born, maker: maker(c), topic: birth?.topic ?? topicOf(c.id), seed: birth?.seed ?? '', units: units.length ? units : [{ key: 'self' }], bases, previous }));
    building.delete(name);
    return genome;
  };
  for (const c of table.combinations) build(c);

  return {
    lookup: book.lookup, all: book.all, problems,
    combination: (id, version) => {
      const list = versions.get(id);
      const picked = version === undefined ? list?.[list.length - 1] : list?.find((item) => item.version === version);
      return picked ? book.lookup(noahCombinationGenomeRef(picked.id, picked.version)) : undefined;
    },
    part: (ref, version) => book.lookup(noahPartGenomeRef(ref, version)),
  };
}
