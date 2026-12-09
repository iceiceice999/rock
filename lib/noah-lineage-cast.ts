/**
 * 家系図に出す、種族の顔（本人の指示 2026-12-05）。設計は docs/noah/agent-species.md。通信も保存もしない関数だけ。
 *
 * 本人の言葉: 「エージェントの更新履歴をgithubみたいにわかりやすくしたくて、それを視覚的に遍歴がわかるように…種族組み合わさった感じ」
 * 「育つっていうより何代目、みたいな感じ」「組み合わせによって希少性と価値が付与されるっていう概念…どうにか活かせないかな？」
 *
 * 親子の表（lib/eve-agent-lineage.ts の eveLineageTable。記録だけから作った物）を辿って、家系図に出る点の顔を決める。
 * - 親の並びは、表の並び（元にした組み合わせが先、部品は工程の順）。体は 1 番目の親から、頭は最後の親から（lib/noah-species.ts）。
 *   元にした組み合わせがあれば、その体を受け継ぐ。無ければ、最初の工程の部品の体と、最後の工程の部品の頭になる。
 * - 組み合わせの顔は、id ごとの一番新しい版の親で決める（どの頁で見ても同じ顔。頁に出る親の一覧と、いつも合う）。
 *   頁が出している版が古い版の時だけ、その版の親で決める。
 * - 分野: 組み合わせは題から（カードと同じ noahPinTopic）。部品は、渡された分野（Noah の一覧の Agent）か、受け継がせた能力から。
 * - 珍しさは、記録から数える。体と頭が別の種族の姿は、組み合わせでしか生まれない。同じ混ざり方の組み合わせの数を、そのまま出す（作った数字は出さない）。
 * - 更新（同じ id の新しい版）は、親を入れ替えなければ、姿も代も変えない。版の数だけを持つ（画面は、点の列で出す）。
 *   1 番目か最後の親を入れ替えた更新は、受け継ぐ元が変わるので、姿も変わる。
 * 記録が循環している時は、戻った所の親を「親なし」として止める（止めた途中の顔は覚えず、外から辿り直す）。
 */
import type { EveLineageLink, EveLineageNodeView, EveLineageTable, EveLineageView } from './eve-agent-lineage.ts';
import { noahPinTopic, type NoahPinTopic } from './noah-pins.ts';
import { noahCapabilityTopic, noahSpeciesFace, type NoahSpeciesFace } from './noah-species.ts';

export const NOAH_LINEAGE_CAST_SCHEMA = 'noah-lineage-cast/1';

export type NoahLineageSource = { key: string; title: string };
/** 家系図の 1 点の顔。 */
export type NoahLineageFace = NoahSpeciesFace & {
  /** 体と頭を受け継いだ親。親のいない点は null。 */
  bodyFrom: NoahLineageSource | null;
  earsFrom: NoahLineageSource | null;
  /** 体と頭が別の種族の時、同じ混ざり方の組み合わせの数（自分も数える）。同じ種族の時と、部品は null。 */
  sameMix: number | null;
  /** 版の数（組み合わせだけ。作った時が 1）。部品は null。 */
  versions: number | null;
};
/** 家系図の頁に渡す顔の束。鍵は noahLineageFaceKey。JSON のまま画面へ渡せる。 */
export type NoahLineageCast = { schema: typeof NOAH_LINEAGE_CAST_SCHEMA; faces: Readonly<Record<string, NoahLineageFace>> };

/** 顔の鍵。組み合わせは「c:id」、部品は「p:ref」。 */
export const noahLineageFaceKey = (node: Pick<EveLineageNodeView, 'kind' | 'key'>) => `${node.kind === 'combination' ? 'c' : 'p'}:${node.key}`;

type Index = {
  /** 組み合わせの id → 版（古い順）と題。 */
  lines: Map<string, { versions: number[]; titles: Map<number, string> }>;
  /** 「id@版」→ 親の行（表の並び）。 */
  byChild: Map<string, EveLineageLink[]>;
  /** 部品の ref → 受け継がせた能力（多い順に 1 つ）。 */
  partCapability: Map<string, string | null>;
};
const indexes = new WeakMap<EveLineageTable, Index>();
function indexOf(table: EveLineageTable): Index {
  const held = indexes.get(table);
  if (held) return held;
  const lines: Index['lines'] = new Map(), byChild: Index['byChild'] = new Map();
  for (const c of table.combinations) {
    const line = lines.get(c.id) ?? { versions: [], titles: new Map<number, string>() };
    if (!line.titles.has(c.version)) { line.versions.push(c.version); line.titles.set(c.version, c.title); }
    lines.set(c.id, line);
  }
  for (const line of lines.values()) line.versions.sort((a, b) => a - b);
  const counts = new Map<string, Map<string, number>>();
  for (const link of table.links) {
    const child = `${link.child.id}@${link.child.version}`;
    byChild.set(child, [...(byChild.get(child) ?? []), link]);
    if (link.parent.kind !== 'part') continue;
    const tally = counts.get(link.parent.ref) ?? new Map<string, number>();
    for (const ability of link.abilities) if (ability.capability) tally.set(ability.capability, (tally.get(ability.capability) ?? 0) + ability.steps);
    counts.set(link.parent.ref, tally);
  }
  // 同じ数の時は、名前の順（いつも同じ答えにする）。
  const partCapability = new Map([...counts].map(([ref, tally]) => [ref, [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null] as const));
  const index = { lines, byChild, partCapability };
  indexes.set(table, index);
  return index;
}

/**
 * 家系図の頁（view）に出る全部の点の顔。topics は、点の分野の指定（鍵は noahLineageFaceKey。Noah の一覧の Agent は、カードの分野を渡す）。
 * 同じ表・同じ view・同じ topics からは、いつも同じ束を返す。
 */
export function noahLineageCast(table: EveLineageTable, view: EveLineageView, topics: Readonly<Record<string, NoahPinTopic>> = {}): NoahLineageCast {
  const index = indexOf(table);
  const titleOf = (id: string, version?: number) => { const line = index.lines.get(id); return (version === undefined ? undefined : line?.titles.get(version)) ?? line?.titles.get(line.versions.at(-1) ?? -1) ?? id; };
  const done = new Map<string, NoahLineageFace>();
  /** 辿っている途中の点（外から内へ）と、循環で止めた回数。 */
  const walking: string[] = [];
  let cuts = 0;

  const partFace = (ref: string): NoahLineageFace => {
    const key = `p:${ref}`, held = done.get(key);
    if (held) return held;
    const capability = index.partCapability.get(ref);
    const topic = topics[key] ?? (capability ? noahCapabilityTopic(capability) : noahPinTopic(ref, ''));
    const face: NoahLineageFace = { ...noahSpeciesFace({ id: ref, topic }), bodyFrom: null, earsFrom: null, sameMix: null, versions: null };
    done.set(key, face);
    return face;
  };

  /** version を渡すのは、頁が出している点だけ。古い版を出している時だけ、その版の親で決める。ほかは、一番新しい版。 */
  const combinationFace = (id: string, version?: number): NoahLineageFace => {
    const key = `c:${id}`;
    const line = index.lines.get(id), latest = line?.versions.at(-1);
    const at = version ?? latest, old = at !== latest;
    if (!old) { const held = done.get(key); if (held) return held; }
    const topic = topics[key] ?? noahPinTopic(titleOf(id, at), '');
    // 循環: 辿っている途中の点に戻ったら、そこは親なしとして止める。
    const cut = walking.includes(key);
    if (cut) cuts++;
    const links = cut || at === undefined ? [] : index.byChild.get(`${id}@${at}`) ?? [];
    const before = cuts;
    walking.push(key);
    const parents = links.map((link) => (link.parent.kind === 'combination'
      ? { face: combinationFace(link.parent.id), source: { key: `c:${link.parent.id}`, title: titleOf(link.parent.id, link.parent.version) } }
      : { face: partFace(link.parent.ref), source: { key: `p:${link.parent.ref}`, title: link.parent.ref } }));
    walking.pop();
    const face: NoahLineageFace = {
      ...noahSpeciesFace({ id, topic }, parents.map((parent) => parent.face)),
      bodyFrom: parents[0]?.source ?? null, earsFrom: parents.at(-1)?.source ?? null,
      sameMix: null, versions: line?.versions.length ?? null,
    };
    // 循環で止めた顔と、その途中で作った顔は、親が欠けているので覚えない。一番外から辿った時に、作り直して覚える。
    if (!old && !cut && (cuts === before || !walking.length)) done.set(key, face);
    return face;
  };

  // 珍しさ: 体と頭が別の種族の姿を持つ組み合わせ（id ごとの一番新しい版）を、混ざり方ごとに数える。
  // 全部の組み合わせを、表の順に、一番外から辿る。顔は、ここで決まる（頁がどれでも、同じ順なので同じ顔）。
  const mixes = new Map<string, number>();
  for (const id of index.lines.keys()) {
    const face = combinationFace(id);
    if (face.bodyOf !== face.earsOf) mixes.set(`${face.bodyOf}>${face.earsOf}`, (mixes.get(`${face.bodyOf}>${face.earsOf}`) ?? 0) + 1);
  }
  const withMix = (face: NoahLineageFace, combination: boolean): NoahLineageFace => ({
    ...face, sameMix: combination && face.bodyOf !== face.earsOf ? Math.max(1, mixes.get(`${face.bodyOf}>${face.earsOf}`) ?? 0) : null,
  });

  const faces: Record<string, NoahLineageFace> = {};
  const put = (node: Pick<EveLineageNodeView, 'kind' | 'key'>, version?: number) => {
    const key = noahLineageFaceKey(node);
    if (faces[key]) return;
    faces[key] = node.kind === 'combination' ? withMix(combinationFace(node.key, version), true) : withMix(partFace(node.key), false);
  };
  put(view.self, view.self.kind === 'combination' ? view.self.version ?? undefined : undefined);
  for (const node of [...view.parents, ...view.children, ...view.grandchildren, ...view.cycles]) put(node);
  return { schema: NOAH_LINEAGE_CAST_SCHEMA, faces };
}
