import test from 'node:test';
import assert from 'node:assert/strict';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readReleaseDownloads, recordReleaseDownload } from '../lib/noah-public-activity.ts';

async function activityBucket(t) {
  const worker = new Miniflare(convertV4MiniflareOptions({
    modules: true,
    script: 'export default { fetch: () => new Response() }',
    r2Buckets: ['BUCKET'],
  }));
  t.after(() => worker.dispose());
  return worker.getR2Bucket('BUCKET');
}

await test('downloads keep exact release identity, count parallel requests and roll over in Japan time', async t => {
  const bucket = await activityBucket(t);
  const digest = 'a'.repeat(64), other = 'b'.repeat(64);
  const beforeMidnight = Date.parse('2026-12-05T14:59:59Z');
  const afterMidnight = Date.parse('2026-12-05T15:00:01Z');
  assert.equal((await readReleaseDownloads(bucket, digest, afterMidnight)).every(day => day.count === null), true);
  await Promise.all([
    recordReleaseDownload(bucket, digest, beforeMidnight), recordReleaseDownload(bucket, digest, beforeMidnight),
  ]);
  await recordReleaseDownload(bucket, digest, afterMidnight);
  const days = await readReleaseDownloads(bucket, digest, afterMidnight + 86_400_000);
  assert.equal(days.length, 30);
  assert.deepEqual(days.slice(-4), [
    { date: '2026-12-04', count: null },
    { date: '2026-12-05', count: 2 },
    { date: '2026-12-06', count: 1 },
    { date: '2026-12-07', count: 0 },
  ]);
  assert.equal((await readReleaseDownloads(bucket, other, afterMidnight)).every(day => day.count === null), true);
});
