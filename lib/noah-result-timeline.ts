import { parseStandingResult } from './noah-standing-contract.ts';
import type { NoahAskItem } from './noah-ask-view.ts';
import { noahResultPresentation } from './noah-result-presentation.ts';
import { readOwnerScope } from './owner-intent.ts';

// The list includes pending and failed jobs. Only form a timeline entry after
// reading the matching saved response for this owner. Never run a tool here.
export function receivedJobs(asks: NoahAskItem[]) {
  const ids = new Set<string>();
  return asks.filter(ask => ask.state === 'succeeded' && !ask.delivery && !ask.stopRequested &&
    typeof ask.id === 'string' && !!ask.id && Number.isFinite(ask.finishedAt) &&
    Math.abs(ask.finishedAt!) <= 8.64e15)
    .sort((a, b) => b.finishedAt! - a.finishedAt! || b.id.localeCompare(a.id))
    .filter(ask => !ids.has(ask.id) && ids.add(ask.id));
}

export function resultExcerpt(job: NoahAskItem) {
  if (job.state !== 'succeeded' || job.delivery || job.result?.delivery || job.stopRequested) return null;
  if (job.mode === 'revenue') return { title: '収益記録を作成済み', text: '' };
  const file = job.cloudFiles?.[0]?.name;
  let result = job.result;
  if (job.standing && result) {
    const message = parseStandingResult(result.text);
    if (!message.say) return null;
    result = { ...result, text: message.body };
  }
  if (!result || (!result.text.trim() && !result.images?.length && !result.imageUrls?.length)) {
    return file ? { title: 'ファイル', text: file } : null;
  }
  const view = noahResultPresentation(result);
  const text = view.cards.slice(0, 3).map(card => card.title).join(' · ') ||
    view.summary || view.fields.slice(0, 2).map(field => field.label + ' ' + field.value).join(' · ') || file || '';
  return { title: view.title, text: text.replace(/\s+/g, ' ').trim().slice(0, 160), count: view.count };
}

export type TimelineEntry = { job: NoahAskItem; excerpt: NonNullable<ReturnType<typeof resultExcerpt>> };
export class TimelineOwnerChanged extends Error {}

export async function readTimelinePage(jobs: NoahAskItem[], scope: string, signal: AbortSignal) {
  // Keep the binary files and full responses out of component state.
  const results = await Promise.allSettled(jobs.map(async job => {
    const response = await fetch('/api/noah/ask/' + encodeURIComponent(job.id), { cache: 'no-store', signal });
    if (response.status === 401 || response.status === 403) throw new TimelineOwnerChanged();
    if (!response.ok) throw Error();
    const item = await response.json() as NoahAskItem & { ownerScope?: string };
    if (!readOwnerScope(scope) || item.ownerScope !== scope) throw new TimelineOwnerChanged();
    if (item.id !== job.id || item.mode !== job.mode) throw Error();
    const excerpt = resultExcerpt(item);
    return excerpt && { job, excerpt };
  }));
  const entries: TimelineEntry[] = [];
  let failed = false;
  for (const result of results) {
    if (result.status === 'rejected') {
      if (result.reason instanceof TimelineOwnerChanged) throw result.reason;
      failed = true;
    } else if (result.value) entries.push(result.value);
  }
  return { entries, failed };
}

/** 仕事が動いている間に、成果を読み直す間（候補）。同じ仕事が長く動く時は、30 秒 → 60 秒 → 120 秒と延ばす。 */
export const TIMELINE_POLL_MS = [30_000, 60_000, 120_000] as const;
export type TimelinePoll = { jobs: string; step: number };
/** 次に読み直すまでの間。待つ仕事が無ければ null（読み直さない）。待つ仕事が変わったら、30 秒から数え直す。 */
export function nextTimelinePoll(previous: TimelinePoll | null, asks: readonly Pick<NoahAskItem, 'id' | 'state'>[]): (TimelinePoll & { delay: number }) | null {
  const jobs = asks.filter(ask => ask.state === 'running' || ask.state === 'queued').map(ask => ask.id).sort().join('\n');
  if (!jobs) return null;
  const step = previous?.jobs === jobs ? Math.min(previous.step + 1, TIMELINE_POLL_MS.length - 1) : 0;
  return { jobs, step, delay: TIMELINE_POLL_MS[step] };
}
