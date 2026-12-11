import { env } from 'cloudflare:workers';
import { database } from './fund-store';
import { xLikesService } from './noah-x-likes-service';

/** Automation wiring for S. It never creates a subscription or enables the
 * feature; it only advances owner-approved rows when the explicit flag is on. */
export function noahXLikesService() {
  const db = database();
  const config = env as unknown as Record<string, unknown>;
  const origin = typeof config.NOAH_ORIGIN === 'string' ? config.NOAH_ORIGIN : 'https://avoado.si';
  return {
    async tick() {
      const rows = await db.prepare("SELECT owner_id FROM noah_x_like_subscriptions WHERE status='active' LIMIT 100").all<{ owner_id: string }>();
      const results = [];
      for (const row of rows.results)
        results.push(await xLikesService(db, row.owner_id, config, origin).tick());
      return { owners: rows.results.length, results };
    },
  };
}

