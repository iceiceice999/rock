import handler from 'vinext/server/fetch-handler';
import { purgeExpiredEveComputeInputs } from './lib/noah-shared-compute-store';
import { CSV_RETENTION_CRON, purgeExpiredCsvJobs } from './lib/csv-retention';
import { readPoolConfig } from './lib/noah-compute-pool-config';
import { createComputePoolStore } from './lib/noah-compute-pool-store';
import { noahSnsService } from './lib/noah-sns-server';
import { handleNoahInboundMail, NOAH_MAIL_MAX_BYTES } from './lib/noah-sns-mail';

async function readNoahMailRaw(raw: ReadableStream<Uint8Array>, maxBytes: number): Promise<Uint8Array | null> {
  const reader = raw.getReader(), chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      const chunk = next.value;
      total += chunk.byteLength;
      if (total > maxBytes) { await reader.cancel('mail-too-large'); return null; }
      chunks.push(chunk);
    }
  } finally { reader.releaseLock(); }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.byteLength; }
  return output;
}

// Canonical deployments apply drizzle migrations before serving traffic. This
// entrypoint deliberately does not bootstrap or alter an existing database.
export default {
  fetch: handler.fetch,
  /**
   * Cloudflare Email Routing's envelope/authentication result is the only
   * inbound mail boundary. No mailbox is read and no outbound mail is sent
   * here; the SNS engine receives an authenticated event and applies the
   * existing approval/Broker gates.
   */
  async email(message: { from: string; to: string; raw: ReadableStream<Uint8Array>; rawSize?: number }, env: Record<string, unknown>, ctx: { waitUntil(work: Promise<unknown>): void }) {
    const service = noahSnsService();
    // Cloudflare supplies rawSize before raw is consumed. Reject first, then
    // keep the fallback reader bounded when rawSize is absent in a fixture.
    if (typeof message.rawSize === 'number' && message.rawSize > NOAH_MAIL_MAX_BYTES) return;
    const raw = await readNoahMailRaw(message.raw, NOAH_MAIL_MAX_BYTES);
    if (!raw) return;
    const result = await handleNoahInboundMail(raw, { from: message.from, to: message.to }, {
      domain: typeof env.NOAH_MAIL_INBOUND_DOMAIN === 'string' ? env.NOAH_MAIL_INBOUND_DOMAIN : undefined,
      lookupRecipient: (token) => service.mailAccountFor(token),
    });
    if (result.status !== 'event') return;
    const work = service.receive('mail', [result.event]);
    ctx.waitUntil(work);
  },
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
