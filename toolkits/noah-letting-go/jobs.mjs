/**
 * Looks that run in the background (codex/tasks/277 D-3). A look over
 * thousands of files takes longer than one connector call (60 s), so it runs
 * here and the page reads it piece by piece:
 *
 *   start -> status { since } (up to 100 items, under 400,000 bytes) -> ... -> judged
 *   cancel -> the report keeps what was looked at, the rest is left out
 *
 * An item whose split changes on the second look is handed out again with
 * the same id; the page replaces it.
 */
import { randomUUID } from 'node:crypto';
import { CATEGORIES, hexToLetters } from './record.mjs';
import { PAGE_BYTES, PAGE_ITEMS, fitItems, lookOver, publicItem } from './judge.mjs';

/** Room left in one reply for everything that is not an item. */
const HEAD_BYTES = 20_000;
const COUNTED = [CATEGORIES.letGo, CATEGORIES.unsure, CATEGORIES.keep, CATEGORIES.protect, CATEGORIES.unjudged];

export function createJobs({ dir, clock = () => Date.now() } = {}) {
  const jobs = new Map();
  let running = null;

  function start({ roots, client, limits, deps, now, platform, remember, downloadCloud, release }) {
    if (running) return { jobId: running, already: true };
    const jobId = `job-${hexToLetters(randomUUID().replace(/-/g, '')).slice(0, 24)}`;
    const job = {
      state: 'running',
      startedAt: clock(),
      done: 0,
      total: 0,
      walk: null,
      published: [],
      latest: new Map(),
      stop: false,
      report: null,
      message: '',
      model: client ? client.spec : null,
    };
    jobs.set(jobId, job);
    running = jobId;
    job.promise = lookOver({
      roots,
      client,
      dir,
      limits,
      ...(deps ? { deps } : {}),
      ...(now ? { now } : {}),
      ...(platform ? { platform } : {}),
      ...(remember === undefined ? {} : { remember }),
      ...(downloadCloud ? { downloadCloud } : {}),
      shouldStop: () => job.stop,
      onWalk: (walk) => {
        job.walk = walk;
        job.total = walk.total;
      },
      onProgress: ({ done, total }) => {
        job.done = done;
        job.total = total;
      },
      onItem: (item) => {
        const shown = publicItem(item);
        job.published.push(shown);
        job.latest.set(shown.id, shown.category);
      },
    })
      .then((report) => {
        job.report = report;
        job.done = report.items.length;
        job.state = report.status === 'cancelled' ? 'cancelled' : 'judged';
        job.message = report.modelStopped
          ? 'この Mac の AI を起動してください。AI が止まったため、見分けを止めました。見終えた分は残っています。もう一度押すと、続きから見ます。'
          : job.state === 'cancelled'
            ? `止めました。見終えた ${report.items.length} 件を残しました。ファイルは動かしていません。`
            : `${report.items.length} 件を見ました。ファイルは動かしていません。${report.truncated ? '1 回に見る数の上限まで見ました。もう一度押すと、続きを見ます。' : ''}${report.placesGone?.length ? `「${report.placesGone.join('」「')}」が外れたので、そこは途中で止めました。` : ''}${report.driveBusy ? 'Google ドライブは、混んでいて持ち主を確かめられませんでした。' : ''}`;
      })
      .catch((error) => {
        job.state = 'failed';
        job.message = `見分けられませんでした（${String(error?.message ?? error).slice(0, 80)}）。`;
      })
      .finally(async () => {
        await release?.();
        if (running === jobId) running = null;
      });
    return { jobId, already: false };
  }

  function counts(job) {
    const out = Object.fromEntries(COUNTED.map((category) => [category, 0]));
    for (const category of job.latest.values()) out[category] = (out[category] ?? 0) + 1;
    return out;
  }

  /** One piece of a look: the items from `since`, the counts, and the speed. */
  function status(jobId, since = 0) {
    const job = jobs.get(jobId);
    if (!job) return null;
    const from = Math.max(0, Math.min(job.published.length, Math.trunc(Number(since) || 0)));
    const items = fitItems(job.published.slice(from), { limit: PAGE_ITEMS, maxBytes: PAGE_BYTES - HEAD_BYTES });
    const hours = (clock() - job.startedAt) / 3_600_000;
    const done = job.state === 'running' ? job.done : job.latest.size;
    return {
      status: job.state,
      done,
      total: job.total,
      counts: counts(job),
      perHour: hours > 10 / 3600 && done > 0 ? Math.round(done / hours) : null,
      items,
      next: from + items.length,
      more: from + items.length < job.published.length,
      model: job.model,
      bundles: job.walk?.bundles ?? [],
      bundleCount: job.walk?.bundleCount ?? 0,
      cloudOnlyCount: job.walk?.cloudOnlyCount ?? 0,
      cloudOnlyBytes: job.walk?.cloudOnlyBytes ?? 0,
      message: job.message,
      ...(job.report ? { reportId: job.report.reportId, truncated: job.report.truncated } : {}),
    };
  }

  /** Asks the look to stop and waits up to `waitMs` for the report. */
  async function cancel(jobId, { waitMs = 45_000 } = {}) {
    const job = jobs.get(jobId);
    if (!job) return null;
    job.stop = true;
    let timer;
    await Promise.race([job.promise, new Promise((done) => (timer = setTimeout(done, waitMs)))]);
    clearTimeout(timer);
    return { state: job.state, reportId: job.report?.reportId ?? null, message: job.message };
  }

  return { start, status, cancel, get running() { return running; }, jobs };
}
