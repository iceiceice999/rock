export const motorPollChoices = ['use', 'depends', 'skip'] as const;
export type MotorPollChoice = typeof motorPollChoices[number];
export type MotorPollResult = {
  counts: Record<MotorPollChoice, number>;
  choice: MotorPollChoice | null;
  signedIn: boolean;
};
export type ReleaseDownloadDay = { date: string; count: number | null };

type ActivityBucket = Pick<R2Bucket, 'get' | 'put'>;
const pollPrefix = 'noah-public-activity/v1/polls/motor-2026-12-05';
const shardCount = 8;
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

// The voter fingerprint is scoped to this question. R2 stores no raw account ID.
export async function motorPollVoter(owner: string) {
  const bytes = new TextEncoder().encode(pollPrefix + '\0' + owner);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

type Ballots = Record<string, MotorPollChoice>;
const shardKey = (shard: number) => `${pollPrefix}/${shard}.json`;
const voterShard = (voter: string) => Number.parseInt(voter.slice(0, 2), 16) % shardCount;

export async function saveMotorPollVote(bucket: ActivityBucket, voter: string, choice: MotorPollChoice) {
  await updateJson<Ballots>(bucket, shardKey(voterShard(voter)), () => ({}), previous =>
    previous[voter] === choice ? previous : { ...previous, [voter]: choice });
}

export async function readMotorPoll(bucket: ActivityBucket, voter?: string): Promise<MotorPollResult> {
  const shards = await Promise.all(Array.from({ length: shardCount }, async (_, shard): Promise<Ballots> => {
    const object = await bucket.get(shardKey(shard));
    return object ? object.json<Ballots>() : {};
  }));
  const counts = { use: 0, depends: 0, skip: 0 };
  for (const ballots of shards) {
    for (const choice of Object.values(ballots)) counts[choice]++;
  }
  return { counts, choice: voter ? shards[voterShard(voter)][voter] ?? null : null, signedIn: Boolean(voter) };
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
