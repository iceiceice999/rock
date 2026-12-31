import { noahAllowed } from './noah-flags.ts';
import { createNoahPackageRunService, type NoahPackageRunDependencies } from './noah-package-run-api.ts';
import { isNoahPackageRun, NOAH_PACKAGE_RUN_SCHEMA, NOAH_PACKAGE_RUN_TEMPLATE } from './noah-package-run.ts';
import { noahShelfOptions } from './noah-shelf.ts';
import { workStore } from './work-store.ts';

// The queue and checkpoint are one revisioned row. No enqueue/commit gap.
// A claim fences the coordinator only. Each external call has its own durable
// noah_asks identity and lease. An expired claim never authorizes replay.
export async function sweepNoahPackages(deps: NoahPackageRunDependencies, isReviewer = async (owner: string) => deps.reviewers.includes(owner)) {
  const now = deps.now ?? Date.now, at = now(), jobs = workStore(deps.db);
  const rows = await deps.db.prepare(`SELECT id,user_id,revision FROM work_jobs
    WHERE json_extract(payload,'$.status')='active' AND json_extract(payload,'$.templateId')=?
      AND json_extract(payload,'$.noahPackageRun.schema')=?
      AND json_extract(payload,'$.noahPackageRun.state')='running'
      AND json_extract(payload,'$.noahPackageRun.queue.due') BETWEEN 1 AND ?
      AND coalesce(json_extract(payload,'$.noahPackageRun.queue.expires'),0)<=?
    ORDER BY json_extract(payload,'$.noahPackageRun.queue.due'),id LIMIT 4`)
    .bind(NOAH_PACKAGE_RUN_TEMPLATE, NOAH_PACKAGE_RUN_SCHEMA, at, at)
    .all<{ id: string; user_id: string; revision: number }>();
  const counts = { claimed: 0, errors: 0 };
  await Promise.all(rows.results.map(async ({ id, user_id: owner, revision }) => {
    try {
      const job = await jobs.get(owner, id);
      if (!isNoahPackageRun(job) || job.status !== 'active' || job.revision !== revision) return;
      const run = job.noahPackageRun, queue = run.queue;
      if (!queue || run.state !== 'running' || queue.due > now() || (queue.expires ?? 0) > now()) return;
      const reviewer = await isReviewer(owner);
      const allowed = noahAllowed(deps.flags, 'ask', reviewer) && noahAllowed(deps.flags, 'list', reviewer)
        && noahShelfOptions(deps.shelfFlags, { reviewer, deviceOnline: false, recommendations: false }).visible;
      const lease = crypto.randomUUID(), expires = now() + 90_000;
      const claim = allowed ? { ...queue, lease, expires, claims: queue.claims + 1 } : { ...queue, due: expires };
      if (!await jobs.update(owner, { ...job, revision: revision + 1, updatedAt: new Date(now()).toISOString(),
        noahPackageRun: { ...run, queue: claim } }, revision) || !allowed) return;
      counts.claimed++;
      const service = createNoahPackageRunService({ ...deps, workerLease: lease });
      await service.drive(owner, reviewer, id, now() + 10_000);
      const latest = await jobs.get(owner, id);
      // A late worker must not release or postpone a claim after its lease expires.
      if (!isNoahPackageRun(latest) || latest.noahPackageRun.queue?.lease !== lease
        || (latest.noahPackageRun.queue.expires ?? 0) <= now()) return;
      const pending = latest.noahPackageRun.queue;
      await jobs.update(owner, { ...latest, revision: latest.revision + 1, updatedAt: new Date(now()).toISOString(),
        noahPackageRun: { ...latest.noahPackageRun, queue: { claims: pending.claims, due: Math.max(pending.due, now() + 10_000) } } }, latest.revision);
    } catch { counts.errors++; } // one corrupt or interrupted row cannot abort other owners
  }));
  return counts;
}
