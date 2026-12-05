export type ReleaseDownloadDay = { date: string; count: number | null };

type ActivityBucket = Pick<R2Bucket, 'get' | 'put'>;
const releasePrefix = 'noah-public-activity/v1/release-downloads';
const dayMs = 86_400_000;
const japanOffsetMs = 9 * 3_600_000;
const japanDate = (time: number) => new Date(time + japanOffsetMs).toISOString().slice(0, 10);

async function updateJson<T>(
  bucket: ActivityBucket,
  key: string,
  empty: () => T,
  update: (previous: T) => T,
) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const object = await bucket.get(key);
    const previous = object ? await object.json<T>() : empty();
    const next = update(previous);
    if (next === previous) return;
    const saved = await bucket.put(key, JSON.stringify(next), {
      onlyIf: object ? { etagMatches: object.etag } : { etagDoesNotMatch: '*' },
      httpMetadata: { contentType: 'application/json' },
    });
    if (saved) return;
  }
  throw new Error('ACTIVITY_WRITE_CONFLICT');
}

type DownloadHistory = { firstDay: string; daily: Record<string, number> };
const downloadKey = (manifest: string) => `${releasePrefix}/${manifest}.json`;

export async function recordReleaseDownload(bucket: ActivityBucket, manifest: string, now = Date.now()) {
  const date = japanDate(now);
  const cutoff = japanDate(now - 29 * dayMs);
  await updateJson<DownloadHistory>(bucket, downloadKey(manifest), () => ({ firstDay: date, daily: {} }), previous => ({
    firstDay: date < previous.firstDay ? date : previous.firstDay,
    daily: {
      ...Object.fromEntries(Object.entries(previous.daily).filter(([day]) => day >= cutoff)),
      [date]: (previous.daily[date] ?? 0) + 1,
    },
  }));
}

export async function readReleaseDownloads(bucket: ActivityBucket, manifest: string, now = Date.now()): Promise<ReleaseDownloadDay[]> {
  const object = await bucket.get(downloadKey(manifest));
  const history = await object?.json<DownloadHistory>();
  return Array.from({ length: 30 }, (_, i) => {
    const date = japanDate(now - (29 - i) * dayMs);
    return { date, count: history && date >= history.firstDay ? history.daily[date] ?? 0 : null };
  });
}
