/**
 * Agent の家系図（親子の記録・受け継いだ能力・版の流れ）。指示書 160 の 4.12（2026-12-04）。
 *
 * 子 ＝ Eve が既存の Agent を組み合わせて作った組み合わせ（eve-combination/1。lib/eve-combination.ts）。
 * 親は 2 種類あり、どちらも組み合わせファイルに書いてある記録だけから読む（推測で線を引かない）。
 *  - 部品の親: 子の工程をこなす Agent（steps[].agent。版の hash 付き）。
 *    受け継いだ能力 ＝ その工程の能力（得意な事。lib/noah-business.ts の NOAH_CAPABILITIES）と道具（agent.tool）。
 *    差し替えの候補（fallback）は、使っていないので親にしない。
 *  - 組み合わせの親: 元にした組み合わせ（parents）。名乗った親と、作った時に形が 6 割以上重なって機械が記録した親
 *    （docs/services/agent-engineering-rules.md の 12 章の決まり 2。lib/eve-agent-ecosystem.ts の eveDetectParents）。
 *    受け継いだ能力 ＝ 親と同じ形の工程（能力｜受け取る素材＞作る素材）。
 * 作り替え（同じ id の新しい版）は「版の流れ」として横に並べ、世代には数えない。
 *
 * 誰が親で誰が子か、どの版があるかは、土台の noahLineage（lib/noah-lineage.ts。task 149、PR #207）が決める。
 * 子は、組み合わせの id ごとの一番新しい版が受け継いでいる物（古い版だけが受け継いでいた組み合わせは、子に出さず、数えない）。
 * ここは、その上に、親子の表（子の id と版・親の ref と版の hash・受け継いだ能力。設計案 1 章の「記録」）・版の流れ・孫・循環・
 * 受け継がれた数を足す。画面の親の並びは、元にした組み合わせが先、部品は工程の順（仕事の流れのとおりに読めるように）。
 *
 * 記録は作った時に行う（eveRecordParents。lib/eve-discover.ts の eveCombinationFromDiscovery も呼ぶ）。
 * 読む時は、書いてある記録だけを使う。同じ記録からは、いつも同じ家系図を返す。循環や、記録が無い親でも止まらない。
 * 通信・保存・LLM は使わない。支払い・権限・公開は生まない（分け前の計算は lib/eve-agent-ecosystem.ts、払うのは Wallet）。
 * 画面の言葉は「親」「子」「孫」「受け継いだ能力」。「特徴」（能力から決める体の部品と絵）は第 2 段の言葉なので、まだ使わない。
 * 「遺伝子」「劣性」「淘汰」は使わない（設計案 1.2）。
 */

import { NOAH_BUILTIN_CAPABILITIES, NOAH_CAPABILITIES } from './noah-business.ts';
import { defineCombination, EVE_PARENTS_MAX, EVE_PARENTS_OVER, EveCombinationShapeError, type EveCombination, type EveStep } from './eve-combination.ts';
import { EVE_PARENT_OVERLAP, EVE_SHARE_RATES, eveCombinationShape, eveDetectParents, eveShapeOverlap, eveShapeTokens } from './eve-agent-ecosystem.ts';
import type { EveRun, EveRunStep } from './eve-combination-run.ts';
import { noahLineage, type NoahLineage } from './noah-lineage.ts';

/** 家系図の点を選ぶ。組み合わせは id（版を省くと一番新しい版）、部品の Agent は ref。 */
export type EveLineageSelector = { combination: string; version?: number } | { part: string };

/** 受け継いだ能力 1 つ。 */
export type EveLineageAbility = {
  /** 能力の名前（NOAH_CAPABILITIES のキー）。工程に能力が書いていない時は null。 */
  capability: string | null;
  /** 能力の日本語の名前（画面が 6 言語に訳す）。表に無い能力は null（画面は capability をそのまま出す）。 */
  label: string | null;
  /** 道具（部品の親だけ）。組み合わせの親は null。 */
  tool: string | null;
  /** その能力をこなす工程の数。 */
  steps: number;
};

/** 組み合わせの親と、どれだけ同じ形か。shared / total ＝ 子の自動の工程のうち、親と同じ形の工程の数 / 子の自動の工程の数。 */
export type EveLineageShape = { shared: number; total: number; overlap: number };

/** 親子の表の 1 行。 */
export type EveLineageLink = {
  child: { id: string; version: number };
  parent: { kind: 'part'; ref: string; version: string } | { kind: 'combination'; id: string; version: number };
  abilities: readonly EveLineageAbility[];
  /** 組み合わせの親だけ。親のファイルが無い時と、部品の親は null。 */
  shape: EveLineageShape | null;
  /** 組み合わせの親で、その id と版のファイルが登録に無い。 */
  missing: boolean;
};

/** 親子の表。登録した組み合わせ（登録の順。全部の版）と、その親の行。 */
export type EveLineageTable = {
  schema: 'eve-lineage/1';
  combinations: readonly EveCombination[];
  links: readonly EveLineageLink[];
};

/** 画面に出す点。 */
export type EveLineageNodeView = {
  /** 本人だけの Agent など、公開していない点。名前も番号も渡さず、画面は「非公開の親」とだけ出す。 */
  hidden?: boolean;
  kind: 'combination' | 'part';
  /** 組み合わせは id、部品は ref。 */
  key: string;
  /** 組み合わせの題（作者が書いた言葉なので訳さない）。部品は ref のまま。 */
  title: string;
  /** その Agent の詳細のページ。無ければ null。 */
  href: string | null;
};
export type EveLineageParentView = EveLineageNodeView & {
  relation: 'part' | 'combination';
  /** 親の版。組み合わせは版の番号、部品は版の hash。 */
  version: string;
  abilities: readonly EveLineageAbility[];
  shape: EveLineageShape | null;
  missing: boolean;
  /** 親子の表（noah_agent_parents）か、合わせた時の記録から来た親（eveLineageWithParents）。画面は「元にした Agent」と出す。 */
  recorded?: boolean;
};
export type EveLineageKinView = EveLineageNodeView & {
  relation: 'part' | 'combination';
  /** 受け継いだ版（古い順）。一番新しい版は必ず入る。 */
  versions: readonly number[];
  /** 一番新しい受け継いだ版が、受け継いだ能力。 */
  abilities: readonly EveLineageAbility[];
  /** 孫の時の、間の子。 */
  via: EveLineageNodeView | null;
};
export type EveLineageVersionView = {
  version: number;
  current: boolean;
  /** 1 つ前の版から、部品を替えた工程（ref ごと）。from・to は版の hash。 */
  changedParts: readonly { ref: string; from: string | null; to: string | null }[];
  addedSteps: number;
  removedSteps: number;
};
/** Agent の詳細のページの下に出す家系図。JSON のまま画面へ渡せる。 */
export type EveLineageView = {
  schema: 'eve-lineage-view/1';
  self: EveLineageNodeView & { version: number | null };
  /** 組み合わせの親（id の順）、部品の親（工程の順）。 */
  parents: readonly EveLineageParentView[];
  /** 版の流れ（組み合わせだけ。古い順）。 */
  versions: readonly EveLineageVersionView[];
  children: readonly EveLineageKinView[];
  grandchildren: readonly EveLineageKinView[];
  /** 部品がまだ決まっていない自動の工程の数（組み合わせだけ）。親には数えない。 */
  unfilledSteps: number | null;
  /** 記録が循環していて、辿るのを止めた点。 */
  cycles: readonly EveLineageNodeView[];
};

/** 他の Agent に受け継がれた数（指示書 160 の 4.13「支援の候補の一覧」が使う）。 */
export type EveInheritedUse = {
  kind: 'combination' | 'part';
  key: string;
  /** 受け継いだ子の数（組み合わせの id ごとに 1。版の違いは 1 つと数える。一番新しい版が受け継いでいる物だけ。noahLineage の子）。 */
  children: number;
  /** 子・孫…と、generations 世代までに受け継いだ Agent の数（id ごとに 1。自分と循環は数えない）。 */
  agents: number;
  /** 世代ごとの数（[子, 孫, …]。長さは generations）。 */
  byGeneration: readonly number[];
  /** 受け継いだ Agent の回の記録のうち、受け継いだ工程が終わりまで動いた（done）回の数。回の記録を渡さない時は null。 */
  usedRuns: number | null;
};

/** 回の記録のうち、数えるのに使う所（lib/eve-combination-run.ts の eve-run/1）。 */
export type EveLineageRun = Pick<EveRun, 'combinationId' | 'version'> & {
  steps: Readonly<Record<string, Pick<EveRunStep, 'state' | 'part'>>>;
};

const round2 = (value: number) => Math.round(value * 100) / 100;
const builtin = (capability: string | undefined) => !!capability && NOAH_BUILTIN_CAPABILITIES.includes(capability as never);
const byIdVersion = (a: { id: string; version: number }, b: { id: string; version: number }) => a.id.localeCompare(b.id) || a.version - b.version;

/** 能力の日本語の名前。つなぎ目の変換は、組み合わせの一覧（lib/eve-combination-catalog.ts）と同じ名前。 */
export function eveCapabilityLabel(capability: string | null | undefined): string | null {
  if (!capability) return null;
  if (Object.hasOwn(NOAH_CAPABILITIES, capability)) return NOAH_CAPABILITIES[capability as keyof typeof NOAH_CAPABILITIES].label;
  return capability === 'glue.convert' ? 'つなぎ目の変換' : null;
}

/**
 * 点の詳細のページ。組み合わせは組み合わせの詳細。Eve の部品（eve-part:）は Noah の一覧に載らないので、ページが無い。
 * ほかの ref は Noah の一覧の id（確かめた部品の id。scripts/noah-business-plan.mjs と同じ決まり）なので、Agent の詳細。
 */
export function eveLineageHref(kind: 'combination' | 'part', key: string): string | null {
  if (kind === 'combination') return `/noah/engineering/combinations/${encodeURIComponent(key)}`;
  if (key.startsWith('eve-part:')) return null;
  return `/noah/ready/agent?${new URLSearchParams({ id: key })}`;
}

// ---------------------------------------------------------------------------
// 記録する（作った時）
// ---------------------------------------------------------------------------

/**
 * 組み合わせを作った時に、元にした組み合わせ（parents）を記録する。
 * 名乗った親は残し、先に登録した組み合わせのうち、形が threshold 以上重なる物を足す（12 章の決まり 2）。
 * earlier には、この組み合わせより先に登録した物だけを渡す。同じ id の版は親にしない（版の流れで辿る）。
 * 比べるのは earlier の中の id ごとの一番新しい版で、記録する版もその版。並びは id の順。
 * 名乗った親と合わせて 16 を超える時は、黙って切らずに断る（R-noah-gene-03。先に 2 つずつ合わせてもらう）。
 * 部品の親と受け継いだ能力は、工程（steps[].agent と capability）にもう書いてあるので、ここでは足さない。
 */
export function eveRecordParents(c: EveCombination, earlier: readonly EveCombination[], threshold = EVE_PARENT_OVERLAP): EveCombination {
  const newest = new Map<string, EveCombination>();
  for (const e of earlier) {
    if (e.id === c.id) continue;
    const held = newest.get(e.id);
    if (!held || held.version < e.version) newest.set(e.id, e);
  }
  const declared = c.parents ?? [];
  const candidates = [...newest.values()].sort((a, b) => a.id.localeCompare(b.id)).map((e) => ({ id: e.id, tokens: eveCombinationShape(e) }));
  const detected = eveDetectParents({ id: c.id, tokens: eveCombinationShape(c) }, candidates, declared.map((p) => p.id), threshold)
    .filter((link) => !link.declared);
  if (declared.length + detected.length > EVE_PARENTS_MAX) throw new EveCombinationShapeError('parents', EVE_PARENTS_OVER);
  const added = detected.map((link) => ({ id: link.id, version: newest.get(link.id)!.version }));
  if (!added.length) return defineCombination(c);
  return defineCombination({ ...c, parents: [...declared, ...added].sort(byIdVersion) });
}

// ---------------------------------------------------------------------------
// 親子の表
// ---------------------------------------------------------------------------

/** 工程を能力と道具でまとめる（工程の順）。 */
function stepAbilities(steps: readonly EveStep[], keep: (step: EveStep) => boolean): EveLineageAbility[] {
  const groups = new Map<string, EveLineageAbility>();
  for (const step of steps) {
    if (!keep(step)) continue;
    const capability = step.capability ?? null, tool = step.agent?.tool ?? null;
    const key = `${capability ?? ''}\u0000${tool ?? ''}`;
    const group = groups.get(key) ?? { capability, label: eveCapabilityLabel(capability), tool, steps: 0 };
    group.steps += 1;
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** 子が組み合わせの親と同じ形の工程（数まで見る。eveShapeOverlap と同じ数え方）。 */
function sharedShape(child: EveCombination, parent: EveCombination): { abilities: EveLineageAbility[]; shape: EveLineageShape } {
  const childTokens = eveCombinationShape(child), parentTokens = eveCombinationShape(parent);
  const left = new Map<string, number>();
  for (const token of parentTokens) left.set(token, (left.get(token) ?? 0) + 1);
  const groups = new Map<string, EveLineageAbility>();
  let shared = 0;
  for (const token of childTokens) {
    const count = left.get(token) ?? 0;
    if (count <= 0) continue;
    left.set(token, count - 1);
    shared += 1;
    const capability = token.slice(0, token.indexOf('|'));
    const group = groups.get(capability) ?? { capability, label: eveCapabilityLabel(capability), tool: null, steps: 0 };
    group.steps += 1;
    groups.set(capability, group);
  }
  return { abilities: [...groups.values()], shape: { shared, total: childTokens.length, overlap: round2(eveShapeOverlap(childTokens, parentTokens)) } };
}

const fileKey = (id: string, version: number) => `${id}@${version}`;
const tables = new WeakMap<readonly EveCombination[], EveLineageTable>();

/** 土台の noahLineage を、同じファイルの一覧（表の combinations）の中で、1 つの点と版につき 1 回だけ呼ぶ。 */
const trees = new WeakMap<readonly EveCombination[], Map<string, NoahLineage>>();
function lineageOf(files: readonly EveCombination[], kind: 'combination' | 'part', key: string, version?: number): NoahLineage {
  let held = trees.get(files);
  if (!held) trees.set(files, (held = new Map()));
  const memo = `${kind}\u0000${key}\u0000${version ?? ''}`;
  let tree = held.get(memo);
  if (!tree) held.set(memo, (tree = noahLineage(key, files, version, kind === 'part' ? 'agent' : 'combination')));
  return tree;
}

/**
 * 親子の表を作る。combinations は登録した組み合わせ（全部の版）。同じ id と版が 2 つある時は、先の物を使う
 * （lib/eve-combination-catalog.ts の eveCombinationFile と同じ）。同じ配列からは、同じ表を返す（作り直さない）。
 * 誰が親かは土台の noahLineage が決め、ここは版の hash・受け継いだ能力・形の重なり・記録の欠けを足す。
 * 行の並びは、子の登録の順 → 組み合わせの親（id・版の順）→ 部品の親（工程の順。同じ部品の版の hash ごとに 1 行）。
 */
export function eveLineageTable(combinations: readonly EveCombination[]): EveLineageTable {
  const cached = tables.get(combinations);
  if (cached) return cached;
  const files = new Map<string, EveCombination>();
  for (const c of combinations) if (!files.has(fileKey(c.id, c.version))) files.set(fileKey(c.id, c.version), c);
  const list: readonly EveCombination[] = Object.freeze([...files.values()]);
  const links: EveLineageLink[] = [];
  for (const c of list) {
    const child = { id: c.id, version: c.version };
    const { parents } = lineageOf(list, 'combination', c.id, c.version);
    for (const p of parents) {
      if (p.kind !== 'combination' || p.version === undefined) continue;
      const parent = files.get(fileKey(p.id, p.version));
      const shared = parent ? sharedShape(c, parent) : null;
      links.push({ child, parent: { kind: 'combination', id: p.id, version: p.version }, abilities: shared?.abilities ?? [], shape: shared?.shape ?? null, missing: !parent });
    }
    const refs = new Set(parents.filter((p) => p.kind === 'agent').map((p) => p.id));
    const seen = new Set<string>();
    for (const step of c.steps) {
      const agent = step.agent;
      if (!agent || !refs.has(agent.ref) || seen.has(`${agent.ref}@${agent.version}`)) continue;
      seen.add(`${agent.ref}@${agent.version}`);
      links.push({
        child, parent: { kind: 'part', ref: agent.ref, version: agent.version }, shape: null, missing: false,
        abilities: stepAbilities(c.steps, (s) => s.agent?.ref === agent.ref && s.agent.version === agent.version),
      });
    }
  }
  // 表は同じ配列から使い回すので、使う側が中身を書き換えられないよう、行まで凍らせる。
  for (const link of links) {
    for (const ability of link.abilities) Object.freeze(ability);
    Object.freeze(link.abilities);
    Object.freeze(link.child);
    Object.freeze(link.parent);
    if (link.shape) Object.freeze(link.shape);
    Object.freeze(link);
  }
  const table: EveLineageTable = Object.freeze({ schema: 'eve-lineage/1' as const, combinations: list, links: Object.freeze(links) });
  tables.set(combinations, table);
  return table;
}

type Index = {
  /** id → 版（古い順）。 */
  lines: Map<string, EveCombination[]>;
  /** 子のファイル（id@版）→ その親の行。 */
  byChild: Map<string, EveLineageLink[]>;
  /** 親の点（c:id か p:ref）→ その子の行。 */
  byParent: Map<string, EveLineageLink[]>;
};
const indexes = new WeakMap<EveLineageTable, Index>();
const parentNode = (link: EveLineageLink) => (link.parent.kind === 'combination' ? `c:${link.parent.id}` : `p:${link.parent.ref}`);
function indexOf(table: EveLineageTable): Index {
  const held = indexes.get(table);
  if (held) return held;
  const lines = new Map<string, EveCombination[]>(), byChild = new Map<string, EveLineageLink[]>(), byParent = new Map<string, EveLineageLink[]>();
  for (const c of table.combinations) lines.set(c.id, [...(lines.get(c.id) ?? []), c]);
  for (const versions of lines.values()) versions.sort((a, b) => a.version - b.version);
  for (const link of table.links) {
    const child = fileKey(link.child.id, link.child.version);
    byChild.set(child, [...(byChild.get(child) ?? []), link]);
    byParent.set(parentNode(link), [...(byParent.get(parentNode(link)) ?? []), link]);
  }
  const index = { lines, byChild, byParent };
  indexes.set(table, index);
  return index;
}

/** 組み合わせの点。title は、その版のファイルの題（無ければ一番新しい版の題、それも無ければ id）。 */
function lineNode(index: Index, id: string, version?: number): EveLineageNodeView {
  const versions = index.lines.get(id);
  const file = version === undefined ? versions?.at(-1) : versions?.find((x) => x.version === version) ?? versions?.at(-1);
  return { kind: 'combination', key: id, title: file?.title ?? id, href: versions ? eveLineageHref('combination', id) : null };
}
const partNode = (ref: string): EveLineageNodeView => ({ kind: 'part', key: ref, title: ref, href: eveLineageHref('part', ref) });
const plainNode = (node: EveLineageNodeView): EveLineageNodeView => ({ kind: node.kind, key: node.key, title: node.title, href: node.href });

function mergeAbilities(abilities: readonly EveLineageAbility[]): EveLineageAbility[] {
  const groups = new Map<string, EveLineageAbility>();
  for (const ability of abilities) {
    const key = `${ability.capability ?? ''}\u0000${ability.tool ?? ''}`;
    const group = groups.get(key);
    if (group) group.steps += ability.steps;
    else groups.set(key, { ...ability });
  }
  return [...groups.values()];
}

/** 点の子（土台の noahLineage の子。id の順）。受け継いだ版の全部と、一番新しい版が受け継いだ能力。 */
function childrenOf(table: EveLineageTable, index: Index, node: string, via: EveLineageNodeView | null): EveLineageKinView[] {
  const relation = node.startsWith('c:') ? 'combination' as const : 'part' as const;
  const links = index.byParent.get(node) ?? [];
  return lineageOf(table.combinations, relation, node.slice(2)).children.map((kid) => {
    const mine = links.filter((link) => link.child.id === kid.id);
    const versions = [...new Set(mine.map((link) => link.child.version))].sort((a, b) => a - b);
    const abilities = mergeAbilities(mine.filter((link) => link.child.version === kid.version).flatMap((link) => link.abilities));
    return { ...lineNode(index, kid.id), relation, versions, abilities, via };
  });
}

/** 1 つ前の版からの違い（部品を替えた工程・足した工程・減らした工程）。 */
function versionChange(before: EveCombination | undefined, after: EveCombination): Omit<EveLineageVersionView, 'version' | 'current'> {
  if (!before) return { changedParts: [], addedSteps: 0, removedSteps: 0 };
  const old = new Map(before.steps.map((step) => [step.id, step]));
  const now = new Set(after.steps.map((step) => step.id));
  const changed = new Map<string, { ref: string; from: string | null; to: string | null }>();
  for (const step of after.steps) {
    const previous = old.get(step.id);
    if (!previous) continue;
    const from = previous.agent ? `${previous.agent.ref}@${previous.agent.version}` : null;
    const to = step.agent ? `${step.agent.ref}@${step.agent.version}` : null;
    if (from === to) continue;
    const ref = step.agent?.ref ?? previous.agent!.ref;
    if (!changed.has(ref)) changed.set(ref, { ref, from: previous.agent?.version ?? null, to: step.agent?.version ?? null });
  }
  return {
    changedParts: [...changed.values()],
    addedSteps: after.steps.filter((step) => !old.has(step.id)).length,
    removedSteps: before.steps.filter((step) => !now.has(step.id)).length,
  };
}

/**
 * Agent の詳細のページの下に出す家系図。親・この Agent（と版の流れ）・子・孫。
 * 組み合わせが登録に無い時は null。部品は、子がいなくても「単体の Agent」として返す。
 * 循環している記録は、自分か、もう出した点に戻った所で止め、cycles に入れる。
 */
export function eveLineageView(table: EveLineageTable, selector: EveLineageSelector): EveLineageView | null {
  const index = indexOf(table);
  let self: EveLineageView['self'];
  let parents: EveLineageParentView[] = [];
  let versions: EveLineageVersionView[] = [];
  let unfilledSteps: number | null = null;
  let node: string;
  if ('combination' in selector) {
    const line = index.lines.get(selector.combination);
    const c = selector.version === undefined ? line?.at(-1) : line?.find((x) => x.version === selector.version);
    if (!line || !c) return null;
    node = `c:${c.id}`;
    self = { ...lineNode(index, c.id, c.version), version: c.version };
    parents = (index.byChild.get(fileKey(c.id, c.version)) ?? []).map((link): EveLineageParentView => link.parent.kind === 'combination'
      ? { ...lineNode(index, link.parent.id, link.parent.version), relation: 'combination', version: String(link.parent.version), abilities: link.abilities, shape: link.shape, missing: link.missing }
      : { ...partNode(link.parent.ref), relation: 'part', version: link.parent.version, abilities: link.abilities, shape: null, missing: false });
    const { versions: numbers } = lineageOf(table.combinations, 'combination', c.id, c.version);
    versions = numbers.map((version, i) => ({
      version, current: version === c.version,
      ...versionChange(line.find((x) => x.version === numbers[i - 1]), line.find((x) => x.version === version)!),
    }));
    unfilledSteps = c.steps.filter((s) => s.kind === 'auto' && !s.agent && !s.glue && !builtin(s.capability) && !c.keepForSelf.includes(s.id)).length;
  } else {
    node = `p:${selector.part}`;
    self = { ...partNode(selector.part), version: null };
  }
  const cycles = new Map<string, EveLineageNodeView>();
  const shown = new Set<string>([node]);
  const children: EveLineageKinView[] = [];
  for (const kin of childrenOf(table, index, node, null)) {
    // 自分を親に書いた組み合わせ（defineCombination を通っていない記録）は、循環として止める。
    if (shown.has(`c:${kin.key}`)) cycles.set(kin.key, plainNode(kin));
    else {
      shown.add(`c:${kin.key}`);
      children.push(kin);
    }
  }
  const grandchildren: EveLineageKinView[] = [];
  for (const child of children) {
    for (const kin of childrenOf(table, index, `c:${child.key}`, plainNode(child))) {
      if (shown.has(`c:${kin.key}`)) {
        // 自分に戻る線は循環。もう子として出した点は、孫に重ねて出さない。
        if (`c:${kin.key}` === node) cycles.set(kin.key, plainNode(kin));
        continue;
      }
      shown.add(`c:${kin.key}`);
      grandchildren.push(kin);
    }
  }
  // 親でもあり、子か孫でもある点は、記録が循環している。
  for (const parent of parents)
    if (parent.kind === 'combination' && shown.has(`c:${parent.key}`)) cycles.set(parent.key, plainNode(parent));
  return {
    schema: 'eve-lineage-view/1', self, parents, versions, children, grandchildren, unfilledSteps,
    cycles: [...cycles.values()].sort((a, b) => a.key.localeCompare(b.key)),
  };
}

/** 記録から足す親。isPublic は、だれでも開ける Agent だと確かめた時だけ true（分からない時は false）。 */
export type EveLineageRecordedParent = { ref: string; title: string; isPublic: boolean;
  /** 登録した組み合わせの時だけ 'combination'（行き先が、組み合わせの詳細になる）。 */ kind?: 'combination';
  /** Agent の詳細（/noah/ready/agent）のほかに行き先がある時（公開した包みの掲載ページ）。 */ href?: string };

/**
 * 親子の表や、合わせた時の記録にある親を、公開の家系図に足す（R-noah-gene-01）。元の view は変えない。
 * 公開していない親は、数には入れるが、名前・番号・行き先を渡さない（画面は「非公開の親」とだけ出す）。並べ替えにも ref を使わない。
 * 作者の内部の番号は、受け取らない。もう家系図にある親は、重ねて出さない。親は切らずに全部出す。
 */
export function eveLineageWithParents(view: EveLineageView, recorded: readonly EveLineageRecordedParent[]): EveLineageView {
  const seen = new Set(view.parents.map((parent) => parent.key));
  const added: EveLineageParentView[] = [];
  let hidden = 0;
  for (const { ref, title, isPublic, kind = 'part', href } of recorded) {
    if (seen.has(ref)) continue;
    seen.add(ref);
    const node: EveLineageNodeView = isPublic === true
      ? { kind, key: ref, title, href: href ?? eveLineageHref(kind, ref) }
      : { hidden: true, kind: 'part', key: `private-parent-${(hidden += 1)}`, title: '', href: null };
    added.push({ ...node, relation: node.kind, version: '', abilities: [], shape: null, missing: false, recorded: true });
  }
  return added.length ? { ...view, parents: [...view.parents, ...added] } : view;
}

// ---------------------------------------------------------------------------
// 他の Agent に受け継がれた数（指示書 160 の 4.13）
// ---------------------------------------------------------------------------

/**
 * 受け継いだ Agent（組み合わせの id）を、子・孫…と generations 世代まで辿る（既定は存在の分と同じ 4 世代。EVE_SHARE_RATES.maxGenerations）。
 * 子は土台の noahLineage の子（組み合わせの id ごとの一番新しい版が受け継いでいる物）。記録の無い組み合わせも、名乗った子を辿る。
 * 自分と循環は入れない。同じ id は 1 回だけ（見つけた世代に入る）。ids は見つけた順、byGeneration は世代ごとの数（[子, 孫, …]）。
 * eveInheritedUseCount と、作者ごとにまとめる支援の候補の一覧（指示書 160 の 4.13。lib/eve-support-candidates.ts）が、同じ辿り方を使う。
 */
export function eveInheritedDescendants(
  table: EveLineageTable,
  selector: EveLineageSelector,
  generations: number = EVE_SHARE_RATES.maxGenerations,
): { ids: string[]; byGeneration: number[] } {
  if (!Number.isSafeInteger(generations) || generations < 1 || generations > 16) throw new Error('lineage_generations_invalid');
  const start = 'combination' in selector ? `c:${selector.combination}` : `p:${selector.part}`;
  const visited = new Set<string>([start]);
  const ids: string[] = [];
  const byGeneration: number[] = [];
  let frontier = [start];
  for (let g = 0; g < generations; g += 1) {
    const next: string[] = [];
    for (const node of frontier)
      for (const kid of lineageOf(table.combinations, node.startsWith('c:') ? 'combination' : 'part', node.slice(2)).children) {
        const child = `c:${kid.id}`;
        if (visited.has(child)) continue;
        visited.add(child);
        ids.push(kid.id);
        next.push(child);
      }
    byGeneration.push(next.length);
    frontier = next;
  }
  return { ids, byGeneration };
}

/**
 * 他の Agent に受け継がれた数。子・孫…と generations 世代まで（既定は存在の分と同じ 4 世代。EVE_SHARE_RATES.maxGenerations）。
 * 子は土台の noahLineage の子（組み合わせの id ごとの一番新しい版が受け継いでいる物）。記録の無い組み合わせも、名乗った子を数える。
 * runs を渡すと、受け継いだ Agent の回の記録のうち、受け継いだ工程が終わりまで動いた回を数える。
 *  - 部品の Agent: その部品（ref）の工程が done の回。
 *  - 組み合わせ: その組み合わせと同じ形の工程（どれかの版の札）が done の回。
 * 決まった式だけ。同じ記録からは同じ数。循環していても止まる。子がいない点は、全部 0。
 */
export function eveInheritedUseCount(
  table: EveLineageTable,
  selector: EveLineageSelector,
  opts: { generations?: number; runs?: readonly EveLineageRun[] | null } = {},
): EveInheritedUse {
  const { ids, byGeneration } = eveInheritedDescendants(table, selector, opts.generations ?? EVE_SHARE_RATES.maxGenerations);
  const index = indexOf(table);
  const kind = 'combination' in selector ? 'combination' as const : 'part' as const;
  const key = 'combination' in selector ? selector.combination : selector.part;
  const descendants = new Set<string>(ids);
  let usedRuns: number | null = null;
  if (opts.runs) {
    const tokens = new Set(kind === 'combination' ? (index.lines.get(key) ?? []).flatMap((c) => eveCombinationShape(c)) : []);
    const files = new Map(table.combinations.map((c) => [fileKey(c.id, c.version), c]));
    usedRuns = opts.runs.filter((run) => {
      if (!descendants.has(run.combinationId)) return false;
      const file = files.get(fileKey(run.combinationId, run.version));
      return Object.entries(run.steps ?? {}).some(([stepId, step]) => {
        if (step?.state !== 'done') return false;
        if (kind === 'part') return step.part?.ref === key;
        const s = file?.steps.find((x) => x.id === stepId);
        if (!s || s.kind !== 'auto') return false;
        const [token] = eveShapeTokens([{ capability: s.capability, inputs: s.flow?.inputs, outputs: s.flow?.outputs }]);
        return token !== undefined && tokens.has(token);
      });
    }).length;
  }
  return { kind, key, children: byGeneration[0] ?? 0, agents: descendants.size, byGeneration, usedRuns };
}

/**
 * 子がいる点の全部（部品と組み合わせ。子は土台の noahLineage の子）の、他の Agent に受け継がれた数。
 * 多い順（受け継いだ Agent の数 → 動いた回 → key）。4.13 の一覧は、これを作者ごとにまとめて使う。
 */
export function eveInheritedUseCounts(table: EveLineageTable, opts: { generations?: number; runs?: readonly EveLineageRun[] | null } = {}): EveInheritedUse[] {
  const index = indexOf(table);
  return [...index.byParent.keys()]
    .map((node) => eveInheritedUseCount(table, node.startsWith('c:') ? { combination: node.slice(2) } : { part: node.slice(2) }, opts))
    .filter((use) => use.children > 0)
    .sort((a, b) => b.agents - a.agents || (b.usedRuns ?? 0) - (a.usedRuns ?? 0) || a.key.localeCompare(b.key) || a.kind.localeCompare(b.kind));
}
