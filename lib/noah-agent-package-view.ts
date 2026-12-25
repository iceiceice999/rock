type PackageView = {
  id?: string;
  source?: { artifact?: { schema: string } };
  fund?: { categories?: readonly string[]; tags?: readonly string[] };
};

/** 出品者が、自分で「Agent」と分類した包みか（分類・タグ）。画面の見分けと、お金の側の「率を決めずに止める」（lib/sky-package-kind.ts）が、同じ式を使う。 */
export function labelsNoahAgent(fund: PackageView['fund']) {
  return [...(fund?.categories ?? []), ...(fund?.tags ?? [])].some(tag => /^(?:agent|エージェント)$/i.test(tag.trim()));
}

// These are display cues from the Noah publication form, agent artifact and publisher's explicit classification.
// They grant no permission to install or run a package.
export function isNoahAgentPackage(manifest: PackageView) {
  return manifest.source?.artifact?.schema === 'noah-source/1' ||
    /^dev\.noah-[a-f\d]{16}\.agent-[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(manifest.id ?? '') ||
    labelsNoahAgent(manifest.fund);
}

/** Keep the published ordering when agent packages and regular tools share one result set. */
export function groupNoahAgentPackages<T extends { manifest: PackageView }>(items: readonly T[]) {
  const groups: { agents: boolean; items: T[] }[] = [];
  for (const item of items) {
    const agents = isNoahAgentPackage(item.manifest);
    const group = groups.at(-1);
    if (group?.agents === agents) group.items.push(item);
    else groups.push({ agents, items: [item] });
  }
  return groups;
}
