import type { NoahDirectoryOrder } from './noah-agent-directory.ts';

/** The first home request key is shared by SSR and the browser hydration path. */
export function noahHomePageKey(input: {
  q?: string;
  source?: string;
  order?: NoahDirectoryOrder;
  cursor?: string;
  lang?: string;
  topic?: string;
  firstJobs?: boolean;
  homeVideos?: boolean;
  learn?: boolean;
} = {}): string {
  const params = new URLSearchParams({
    q: input.q ?? '',
    source: input.source ?? '',
    order: input.order ?? 'hot',
    cursor: input.cursor ?? '0',
    ...(input.learn ? {} : input.lang ? { lang: input.lang } : {}),
    ...(input.topic ? { topic: input.topic } : {}),
    ...(input.firstJobs ? { firstJobs: '1' } : {}),
    ...(input.homeVideos ? { homeVideos: '1' } : {}),
  });
  return params.toString();
}
