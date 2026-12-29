/** Canonical page destinations. Query strings are allowlisted, never return URLs. */
export { NOAH_DISCOVER_HREF } from '../services/sky-web/noah-page-routes.mjs';

export type NoahPageParams = Record<string, string | string[] | undefined>;

export const NOAH_EXTERNAL_TOOL_IDS = ['coconala', 'mr-citations', 'mr-free-article'] as const;
const externalToolIds = new Set<string>(NOAH_EXTERNAL_TOOL_IDS);
const toolPrefix = 'market:tool:';
export const noahProjectHref = (id: string) => `/noah?${new URLSearchParams({ project: id })}`;

/** A single catalog selection opens inside Noah. Empty or conflicting selections leave the list usable. */
export function noahSelectedProject(value: NoahPageParams['project']): string | null {
  const id = Array.isArray(value) && value.length === 1 ? value[0] : value;
  return typeof id === 'string' && id.length <= 400 && id.trim() ? id : null;
}

export function noahExternalToolHref(toolId: string) {
  return externalToolIds.has(toolId) ? noahProjectHref(toolPrefix + toolId) : null;
}

export function noahExternalToolId(id: string) {
  const toolId = id.startsWith(toolPrefix) ? id.slice(toolPrefix.length) : '';
  return externalToolIds.has(toolId) ? toolId : null;
}
/** 以前の検索やカテゴリのURLも、同じ一覧へ戻す。 */
export function noahHomeView(params: Pick<URLSearchParams, 'get'>) {
  const tab = params.get('tab');
  if (tab === 'tools') return undefined;
  // The public home is the discover collection. `?view=discover` remains a
  // compatible shared URL, while an unadorned `/noah` is now canonical.
  return 'discover';
}

export const NOAH_EXPLORE_TABS = ['ready', 'catalog', 'tools'] as const;
export const NOAH_SAVED_TABS = ['boards', 'agents', 'roles', 'results', 'files'] as const;
export function noahPageTab<T extends string>(value: unknown, tabs: readonly T[], fallback: T): T {
  return typeof value === 'string' && tabs.includes(value as T) ? value as T : fallback;
}
export function noahPageHref(page: 'explore' | 'saved', params: NoahPageParams = {}, tab?: string) {
  const query = new URLSearchParams(page === 'explore' ? { view: 'discover' } : undefined);
  const keys = page === 'explore' ? ['q', 'via', 'collectionSource', 'collectionTopic', 'collectionQuery'] : ['board', 'job'];
  if (tab) query.set('tab', noahPageTab(tab, page === 'explore' ? NOAH_EXPLORE_TABS : NOAH_SAVED_TABS, page === 'explore' ? 'ready' : 'boards'));
  for (const key of keys) {
    const value = params[key];
    if (typeof value === 'string' && (value.trim() || key === 'collectionSource')) query.set(key, value.trim().slice(0, key === 'q' ? 200 : 160));
  }
  return `${page === 'explore' ? '/noah' : '/noah/saved'}${query.size ? `?${query}` : ''}`;
}
