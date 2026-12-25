// 認証済みの Work の投影。応答、内部検査、受領、外の状態変化を混同しない。
export const IMPACT_PAGE_SIZE = 24;
export type ImpactSource = 'eve' | 'eve-tool' | 'news' | 'remote' | 'local' | 'package' | 'amc' | 'revenue' | 'cloud' | 'delegated';
export type ImpactState = 'registered' | 'running' | 'waiting' | 'observed' | 'inspected' | 'accepted' | 'failed' | 'stopped' | 'unknown' | 'ledger';
export type ImpactRow = {
  id: string; revision: number; title: string; createdAt: string | null; updatedAt: string;
  source: ImpactSource; state: string | null; jobStatus: string | null;
  observed: number; inspected: number; accepted: number; isTrial: number;
  fileCount: number | null; imageCount: number | null; reviewedSteps: number | null;
  steps: number | null; parentId: string | null; childIds: string | null;
  askId: string | null; detailAvailable: number;
};
export type ImpactEntry = {
  id: string; revision: number; title: string; createdAt: string | null; updatedAt: string;
  source: ImpactSource; state: ImpactState; observed: boolean; inspected: boolean; accepted: boolean; trial: boolean;
  fileCount: number | null; imageCount: number | null; reviewedSteps: number | null; steps: number | null;
  parentId: string | null; childIds: string[]; detailId: string | null;
  // 外部世界の比較観測はまだ存在しない。応答や内部合格だけでは埋めない。
  externalDelta: null;
};
export type ImpactPage = { ownerScope: string; entries: ImpactEntry[]; nextCursor: string | null };

const id = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 200;
const count = (value: unknown): number | null => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
const date = (value: unknown): string | null => typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value)) ? value : null;
const SOURCES = new Set<ImpactSource>(['eve', 'eve-tool', 'news', 'remote', 'local', 'package', 'amc', 'revenue', 'cloud', 'delegated']);

export function projectImpact(row: ImpactRow): ImpactEntry {
  if (!id(row.id) || !SOURCES.has(row.source) || !date(row.updatedAt) || count(row.revision) === null) throw Error('Invalid impact row');
  const trial = row.isTrial === 1;
  const observed = row.observed === 1;
  const inspected = row.inspected === 1;
  const accepted = row.accepted === 1 && inspected;
  const failed = ['failed', 'limit'].includes(row.state ?? '');
  const stopped = ['cancelled', 'stopped'].includes(row.state ?? '') || row.jobStatus === 'cancelled';
  let state: ImpactState = 'unknown';
  if (stopped) state = 'stopped';
  else if (failed) state = 'failed';
  else if (accepted) state = 'accepted';
  else if (inspected) state = 'inspected';
  else if (observed) state = 'observed';
  else if (row.source === 'revenue') state = 'ledger';
  else if (['draft', 'queued', 'prepared'].includes(row.state ?? '')) state = 'registered';
  else if (['waiting', 'your_turn', 'paused'].includes(row.state ?? '')) state = 'waiting';
  else if (['running', 'sending', 'active'].includes(row.state ?? '')) state = 'running';
  let children: unknown = [];
  try { children = JSON.parse(row.childIds ?? '[]'); } catch { /* no relationship is inferred */ }
  return {
    id: row.id, revision: row.revision, title: typeof row.title === 'string' ? row.title.slice(0, 160) : '',
    createdAt: date(row.createdAt), updatedAt: row.updatedAt, source: row.source, state,
    observed, inspected, accepted, trial,
    fileCount: observed ? count(row.fileCount) : null, imageCount: observed ? count(row.imageCount) : null,
    reviewedSteps: count(row.reviewedSteps), steps: count(row.steps),
    parentId: id(row.parentId) && row.parentId !== row.id ? row.parentId : null,
    childIds: Array.isArray(children) ? [...new Set(children.filter((child): child is string => id(child) && child !== row.id))].slice(0, 100) : [],
    detailId: row.detailAvailable === 1 ? (id(row.askId) ? row.askId : row.id) : null,
    externalDelta: null,
  };
}

export function mergeImpactEntries(previous: readonly ImpactEntry[], next: readonly ImpactEntry[]) {
  const unique = new Map<string, ImpactEntry>();
  for (const entry of [...previous, ...next]) {
    const old = unique.get(entry.id);
    if (!old || entry.revision >= old.revision) unique.set(entry.id, entry);
  }
  return [...unique.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id));
}

export function impactEdges(entries: readonly ImpactEntry[]) {
  const ids = new Set(entries.map(entry => entry.id));
  const edges = new Map<string, { from: string; to: string }>();
  const add = (from: string, to: string) => {
    if (from !== to && ids.has(from) && ids.has(to)) edges.set(JSON.stringify([from, to]), { from, to });
  };
  for (const entry of entries) {
    if (entry.parentId) add(entry.parentId, entry.id);
    for (const child of entry.childIds) add(entry.id, child);
  }
  return [...edges.values()];
}

export function summarizeImpact(input: readonly ImpactEntry[]) {
  const entries = mergeImpactEntries([], input);
  return {
    tracked: entries.length,
    observed: entries.filter(entry => entry.observed && !entry.trial).length,
    inspected: entries.filter(entry => entry.inspected && !entry.trial).length,
    accepted: entries.filter(entry => entry.accepted && !entry.trial).length,
    attention: entries.filter(entry => ['waiting', 'unknown', 'failed', 'stopped'].includes(entry.state)).length,
    trials: entries.filter(entry => entry.trial).length,
    // Count work records with artifacts, not globally distinct files.
    artifactWorks: entries.filter(entry => !entry.trial && ((entry.fileCount ?? 0) > 0 || (entry.imageCount ?? 0) > 0)).length,
    linked: impactEdges(entries).length,
  };
}

export type ImpactCursor = [updatedAt: string, id: string];
export function parseImpactCursor(raw: string | null): ImpactCursor | null {
  if (raw === null) return null;
  if (raw.length > 500) throw Error('Invalid impact cursor');
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value) || value.length !== 2 || !date(value[0]) || !id(value[1])) throw Error('Invalid impact cursor');
  return [value[0], value[1]];
}
