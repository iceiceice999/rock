import type { NoahPageParams } from '@/lib/noah-page-routes';

export const NOAH_SEARCH_HISTORY_KEY = 'noah-global-search-history-v1';
export const NOAH_SEARCH_HISTORY_LIMIT = 6;

type SearchStorage = Pick<Storage, 'getItem' | 'setItem'>;

function cleanQuery(value: unknown) {
  return typeof value === 'string' ? value.trim().slice(0, 200) : '';
}

export function readNoahSearchHistory(
  storage: Pick<SearchStorage, 'getItem'> | null | undefined,
): string[] {
  if (!storage) return [];
  try {
    const parsed: unknown = JSON.parse(
      storage.getItem(NOAH_SEARCH_HISTORY_KEY) ?? '[]',
    );
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.map(cleanQuery).filter(Boolean))].slice(
      0,
      NOAH_SEARCH_HISTORY_LIMIT,
    );
  } catch {
    return [];
  }
}

export function rememberNoahSearch(
  storage: SearchStorage | null | undefined,
  query: string,
): string[] {
  const value = cleanQuery(query);
  const next = value
    ? [
        value,
        ...readNoahSearchHistory(storage).filter((item) => item !== value),
      ].slice(0, NOAH_SEARCH_HISTORY_LIMIT)
    : readNoahSearchHistory(storage);
  if (storage) {
    try {
      storage.setItem(NOAH_SEARCH_HISTORY_KEY, JSON.stringify(next));
    } catch {
      /* Private browsing can reject storage. */
    }
  }
  return next;
}

export function clearNoahSearchHistory(
  storage: Pick<SearchStorage, 'setItem'> | null | undefined,
) {
  if (!storage) return;
  try {
    storage.setItem(NOAH_SEARCH_HISTORY_KEY, '[]');
  } catch {
    /* Keep search usable without storage. */
  }
}

/** A submitted global search is a fresh catalog route. `via` is the one portable Noah attribution field. */
export function noahGlobalSearchHref(currentHref: string, query: string) {
  const current = new URL(currentHref, 'https://avoado.si');
  const target = new URL('/noah', current.origin);
  const via = current.searchParams.get('via')?.trim().slice(0, 160);
  if (via) target.searchParams.set('via', via);
  target.searchParams.set('view', 'discover');
  const word = cleanQuery(query);
  if (word) target.searchParams.set('q', word);
  target.hash = 'noah-collection';
  return `${target.pathname}${target.search}${target.hash}`;
}

/** Detail links keep the current filters; only an explicit new search clears them. */
export function noahGlobalSearchLinkParams(
  currentHref: string,
): NoahPageParams {
  const params = new URL(currentHref, 'https://avoado.si').searchParams;
  const result: NoahPageParams = {};
  for (const key of new Set(params.keys())) {
    const values = params.getAll(key);
    result[key] = values.length > 1 ? values : values[0];
  }
  return result;
}
