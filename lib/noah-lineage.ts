import type { EveCombination } from './eve-combination.ts';

/**
 * Agent の家系図（task 149 の第 1 段）。今ある記録だけから、親・子・版をたどる。新しい表は足さない。
 * 親 = 組み合わせの工程が使う Agent（steps[].agent.ref）と、元にした組み合わせ（parents）。
 * 子 = その Agent を工程に使う組み合わせ、またはその組み合わせを元にした組み合わせ。
 * 版 = 同じ組み合わせの id の版。同じ記録からは、いつも同じ図（並びは id、次に版の順）。
 * 系統の記録で、支払いや権限は生まない。外の星や「いいね」は使わない。
 */
export const NOAH_LINEAGE_VERSION = 'noah-lineage/1';
export type NoahLineageRef = { id: string; kind: 'agent' | 'combination'; version?: number };
export type NoahLineage = {
  version: typeof NOAH_LINEAGE_VERSION;
  node: NoahLineageRef;
  parents: NoahLineageRef[];
  children: NoahLineageRef[];
  versions: number[];
};
type Record_ = Pick<EveCombination, 'id' | 'version' | 'parents' | 'steps'>;

const order = (a: NoahLineageRef, b: NoahLineageRef) =>
  a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id) || (a.version ?? 0) - (b.version ?? 0);
const latest = (records: readonly Record_[]) => {
  const out = new Map<string, Record_>();
  for (const r of records) if (!out.has(r.id) || out.get(r.id)!.version < r.version) out.set(r.id, r);
  return [...out.values()];
};
const agentsOf = (r: Record_) => [...new Set(r.steps.flatMap(s => (s.agent?.ref ? [s.agent.ref] : [])))];

/**
 * id が組み合わせならその版（省くと一番新しい版）の家系図、それ以外は Agent（部品）の家系図。
 * kind を渡すと、その種類として読む。記録（ファイル）の無い組み合わせも、ほかの記録が元にしたと書いていれば子をたどれる
 * （親と版は空。版を渡した時は、その版が無いので投げる）。家系図の画面と受け継がれた数（lib/eve-agent-lineage.ts）が使う。
 */
export function noahLineage(id: string, records: readonly Record_[], version?: number, kind?: NoahLineageRef['kind']): NoahLineage {
  const same = kind === 'agent' ? [] : records.filter(r => r.id === id);
  const versions = [...new Set(same.map(r => r.version))].sort((a, b) => a - b);
  const newest = latest(records);
  if (same.length || kind === 'combination') {
    const node = same.find(r => r.version === (version ?? versions.at(-1)));
    if (!node && (same.length || version !== undefined)) throw new Error('その版の組み合わせがありません。');
    const children = newest.filter(r => r.id !== id && (r.parents ?? []).some(p => p.id === id))
      .map(r => ({ id: r.id, kind: 'combination' as const, version: r.version })).sort(order);
    if (!node) return { version: NOAH_LINEAGE_VERSION, node: { id, kind: 'combination' }, parents: [], children, versions };
    const parents: NoahLineageRef[] = [
      ...agentsOf(node).map(ref => ({ id: ref, kind: 'agent' as const })),
      ...(node.parents ?? []).map(p => ({ id: p.id, kind: 'combination' as const, version: p.version })),
    ];
    return { version: NOAH_LINEAGE_VERSION, node: { id, kind: 'combination', version: node.version }, parents: parents.sort(order), children, versions };
  }
  const children = newest.filter(r => agentsOf(r).includes(id)).map(r => ({ id: r.id, kind: 'combination' as const, version: r.version }));
  return { version: NOAH_LINEAGE_VERSION, node: { id, kind: 'agent' }, parents: [], children: children.sort(order), versions: [] };
}
