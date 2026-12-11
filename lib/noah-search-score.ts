import { noahSearchGroupMatches } from './noah-search-terms.ts';

export type NoahSearchFields = {
  name?: string;
  tags?: string;
  summaryJa?: string;
  summary?: string;
  other?: string;
};

const WEIGHTS = [
  ['name', 8],
  ['tags', 6],
  ['summaryJa', 4],
  ['summary', 3],
  ['other', 1],
] as const satisfies readonly (readonly [keyof NoahSearchFields, number])[];

/** Score one directory card using the same matching rules as the filter. */
export function noahSearchScore(
  groups: readonly (readonly string[])[],
  fields: NoahSearchFields,
  query?: string,
): { matched: number; score: number } {
  const normalized = Object.fromEntries(
    WEIGHTS.map(([key]) => [key, String(fields[key] ?? '').toLowerCase()]),
  ) as Record<keyof NoahSearchFields, string>;
  let matched = 0;
  let score = 0;
  for (const group of groups) {
    if (!group.length) continue;
    let best = 0;
    for (const [field, weight] of WEIGHTS) {
      if (noahSearchGroupMatches([...group], normalized[field])) best = Math.max(best, weight);
    }
    if (best > 0) {
      matched++;
      score += best;
    }
  }
  const exact = (query ?? groups.map(group => group[0] ?? '').filter(Boolean).join(' ')).trim().toLowerCase();
  if (exact && normalized.name.trim() === exact) score += 20;
  return { matched, score };
}

export const NOAH_SEARCH_SCORE_WEIGHTS = Object.freeze(Object.fromEntries(WEIGHTS));
