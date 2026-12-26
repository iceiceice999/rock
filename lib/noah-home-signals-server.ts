/**
 * ホームの数の入口（POST /api/noah/home-signal）と、R2 への読み書き（docs/noah/spec-250-first-look.md の 5 章）。
 * 依存（BUCKET・時計・waitUntil）は引数で受け取る（本物は app/api/noah/home-signal/route.ts が渡す）。
 * この file は cloudflare:workers を読まない（試験から直接呼ぶため）。
 *
 * 置き場所は R2 の 1 日 1 つの JSON（noah/home-signals/v1/<日本時間の日付>.json）。D1 の migration は足さない。
 * 本人の確認（cookie）は読まない。IP も残さない。残すのは数と分野の id だけ。
 */
import {
  NOAH_HOME_SIGNAL_MAX_BYTES, addNoahHomeSignalCounts, applyNoahHomeSignal, emptyNoahHomeSignalDay,
  noahHomeSignalDate, noahHomeSignalKey, noahHomeSignalRates,
  parseNoahHomeSignal, readNoahHomeSignalDay, type NoahHomeSignal, type NoahHomeSignalDay, type NoahHomeSignalsReport,
} from './noah-home-signals.ts';

/** R2 のうち、使う所だけ（試験では、Map で作った物を渡す）。put は、onlyIf が合わない時に null を返す。 */
export type NoahHomeSignalBucket = {
  get(key: string): Promise<{ etag: string; text(): Promise<string> } | null>;
  put(key: string, value: string, options: { onlyIf: { etagMatches: string } | { etagDoesNotMatch: string }; httpMetadata?: { contentType: string } }): Promise<unknown>;
};
export type NoahHomeSignalDeps = {
  bucket?: NoahHomeSignalBucket | null;
  now?: () => number;
  waitUntil?: (promise: Promise<unknown>) => void;
};

/** ぶつかった時のやり直しを含めて、同じ合計を書く回数の上限。 */
export const NOAH_HOME_SIGNAL_ATTEMPTS = 3;

async function writeCounts(bucket: NoahHomeSignalBucket, counts: NoahHomeSignalDay): Promise<boolean> {
  const key = noahHomeSignalKey(counts.date);
  for (let attempt = 0; attempt < NOAH_HOME_SIGNAL_ATTEMPTS; attempt++) {
    const object = await bucket.get(key);
    const day = addNoahHomeSignalCounts(readNoahHomeSignalDay(object ? await object.text() : null, counts.date), counts);
    const saved = await bucket.put(key, JSON.stringify(day), {
      onlyIf: object ? { etagMatches: object.etag } : { etagDoesNotMatch: '*' }, httpMetadata: { contentType: 'application/json' },
    });
    if (saved) return true;
  }
  return false;
}

type PendingCounts = { counts: NoahHomeSignalDay; events: number; completion: Promise<boolean> };
type DayWrites = { pending?: PendingCounts; active?: Promise<boolean> };
const writesByBucket = new WeakMap<NoahHomeSignalBucket, Map<string, DayWrites>>();

/** 同じ保存先と日の未送信分をまとめる。共有するのは日別の数と保存の成否だけ。 */
export function recordNoahHomeSignal(bucket: NoahHomeSignalBucket, signal: NoahHomeSignal, now: number): Promise<boolean> {
  const date = noahHomeSignalDate(now);
  let days = writesByBucket.get(bucket);
  if (!days) {
    days = new Map();
    writesByBucket.set(bucket, days);
  }
  let writes = days.get(date);
  if (!writes) {
    writes = {};
    days.set(date, writes);
  }
  if (writes.pending) {
    writes.pending.counts = applyNoahHomeSignal(writes.pending.counts, signal);
    writes.pending.events++;
    return writes.pending.completion;
  }
  const dayWrites = writes, bucketDays = days;
  const completion = Promise.resolve(dayWrites.active).then(async () => {
    delete dayWrites.pending;
    dayWrites.active = completion;
    try {
      if (await writeCounts(bucket, pending.counts)) return true;
      console.warn('noah_home_signals_unrecorded', { date, events: pending.events });
    } catch {
      // 結果が不明な書込を再送すると、同じ件数を 2 度入れるおそれがある。
      console.warn('noah_home_signals_unconfirmed', { date, events: pending.events });
    } finally {
      delete dayWrites.active;
      if (!dayWrites.pending) bucketDays.delete(date);
    }
    return false;
  });
  const pending = { counts: applyNoahHomeSignal(emptyNoahHomeSignalDay(date), signal), events: 1, completion };
  dayWrites.pending = pending;
  return completion;
}

/** 直近 days 日（今日を含む。日本時間）の数を読む。無い日は 0 の日。 */
export async function loadNoahHomeSignalDays(bucket: NoahHomeSignalBucket, now: number, days = 14): Promise<NoahHomeSignalDay[]> {
  const dates = Array.from({ length: days }, (_, index) => noahHomeSignalDate(now - index * 86_400_000));
  return Promise.all(dates.map(async date => {
    const object = await bucket.get(noahHomeSignalKey(date));
    return readNoahHomeSignalDay(object ? await object.text() : null, date);
  }));
}

/** 審査者の集計の「ホームの数」の節（直近 14 日）。BUCKET が無い・読めない時は null。 */
export async function noahHomeSignalsReport(bucket: NoahHomeSignalBucket | null | undefined, now: number, days = 14): Promise<NoahHomeSignalsReport | null> {
  if (!bucket) return null;
  try { return noahHomeSignalRates(await loadNoahHomeSignalDays(bucket, now, days)); } catch { return null; }
}

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });

/** 同じサイトからの呼び出しだけ受ける。Sec-Fetch-Site があれば same-origin だけ。無ければ Origin が自分の origin の時だけ。 */
function sameOrigin(request: Request) {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  return request.headers.get('origin') === new URL(request.url).origin;
}

/** 本文を 200 バイトまで読む。超えたら null。 */
async function readBody(request: Request): Promise<string | null> {
  const length = Number(request.headers.get('content-length') ?? '0');
  if (length > NOAH_HOME_SIGNAL_MAX_BYTES) return null;
  const bytes = new Uint8Array(await request.arrayBuffer());
  return bytes.byteLength > NOAH_HOME_SIGNAL_MAX_BYTES ? null : new TextDecoder().decode(bytes);
}

export function createNoahHomeSignalApi(deps: NoahHomeSignalDeps) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return Response.json({ error: 'method_not_allowed' }, { status: 405, headers: { ...headers, Allow: 'POST' } });
    if (!sameOrigin(request)) return fail('Noahの画面から送ってください。', 403);
    const text = await readBody(request).catch(() => null);
    if (text === null) return fail('本文が長すぎます。', 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return fail('本文の形を確認してください。', 400); }
    const signal = parseNoahHomeSignal(body);
    if (!signal) return fail('本文の形を確認してください。', 400);
    const bucket = deps.bucket;
    if (bucket) {
      // 書けなくても、画面には何も出さない（返事は同じ 204）。
      const write = recordNoahHomeSignal(bucket, signal, (deps.now ?? Date.now)()).catch(() => false);
      if (deps.waitUntil) deps.waitUntil(write); else await write;
    }
    return new Response(null, { status: 204, headers });
  };
}
