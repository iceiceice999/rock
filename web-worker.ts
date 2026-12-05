import handler from 'vinext/server/fetch-handler';
import { purgeExpiredEveComputeInputs } from './lib/noah-shared-compute-store';
import { CSV_RETENTION_CRON, purgeExpiredCsvJobs } from './lib/csv-retention';
import { readPoolConfig } from './lib/noah-compute-pool-config';
import { createComputePoolStore } from './lib/noah-compute-pool-store';

// Canonical deployments apply drizzle migrations before serving traffic. This
// entrypoint deliberately does not bootstrap or alter an existing database.
export default {
  fetch: handler.fetch,
  async scheduled(controller: ScheduledController, env: { DB: D1Database; BUCKET: R2Bucket }) {
    if (controller.cron !== CSV_RETENTION_CRON) return;
    const [summary] = await Promise.all([
      purgeExpiredCsvJobs(env.DB, env.BUCKET),
      purgeExpiredEveComputeInputs(env.DB, Date.now()),
    ]);
    // The shared compute pool closes overdue requests and returns unused points here too.
    const pool = readPoolConfig(env as unknown as Record<string, unknown>);
    if (pool) await createComputePoolStore(env.DB, pool).sweep(Date.now(), 50);
    console.info(JSON.stringify({ event: 'csv-retention', ...summary }));
    if (summary.failed) throw new Error(`CSV retention incomplete: ${summary.failed} failed`);
  },
};
