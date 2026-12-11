/**
 * 奥の入口の「たずね役」（task 260。決まりの正本は docs/noah/spec-260-deep-bridge.md の 5 章）。
 *
 * 接続口（lib/noah-deep-connectors.ts）に、決まりを守った 1 回の通信（get）を渡して、場所ごとにたずねる。
 * たずねるのは本人の端末（頁、または拡張の裏側）で、言葉は Noah のサーバーを通らない。
 *
 * 決まり:
 *  1. 送る相手は、接続口の hosts にある host の https: の URL だけ（名前・パスワード・番号の口が無い物）。ほかは送らずに blocked。
 *  2. GET・転送を追わない・Cookie を送らない・送り元の頁を伝えない。付けるヘッダーは Accept だけ
 *     （ほかを付けると、ブラウザーが先に確かめの通信をして、相手の負担が増える）。
 *  3. 同じ場所への通信は同時に 1 本だけ。次の通信は、前の通信が「終わった」時刻から spacingMs を空ける。違う場所は同時に進む。
 *  4. 1 回の通信は 8 秒まで。5. 中身は 512 KiB まで。
 *  7. found と empty は、同じ場所・同じ言葉で 10 分だけ、この画面の記憶に置く（30 件まで）。失敗は置かない。保存先には置かない。
 *  9. 0 件なら、最後の言葉を 1 つずつ外してたずね直す。見つかった時か最後の 1 語まで。
 *
 * 時計（now）と待ち（sleep）と通信（fetch）は、呼ぶ側が渡す。ここは自分で時計・保存・記録を持たない。
 * ask と wayback は、例外を投げない（失敗は結果の形で返す）。
 */

import {
  NOAH_DEEP_CONNECTORS, NOAH_DEEP_PER_PLACE, NOAH_DEEP_WAYBACK_HOSTS, NoahDeepShapeError, NoahDeepStatusError, noahDeepRecordProblems, noahDeepWaybackParse, noahDeepWaybackUrl,
  type NoahDeepConnector, type NoahDeepGet, type NoahDeepRecord,
} from './noah-deep-connectors.ts';
import { noahDeepPlace, noahDeepQuery, noahDeepWordLimit } from './noah-deep-places.ts';
import { noahDeepTermOk, type NoahDeepTerms } from './noah-deep-terms.ts';

/** 1 回の通信の上限（ミリ秒）。 */
export const NOAH_DEEP_TIMEOUT_MS = 8000;
/** 読む中身の上限（バイト）。 */
export const NOAH_DEEP_BODY_MAX = 512 * 1024;
/** found と empty を覚えておく時間（ミリ秒）。 */
export const NOAH_DEEP_CACHE_MS = 600_000;
/** 覚えておく数。 */
export const NOAH_DEEP_CACHE_MAX = 30;
/** 保存された写しへの、続けてたずねる時の間隔（spec に無い。ほかの場所と同じく 1 本ずつ、1 秒空ける）。 */
const WAYBACK_SPACING_MS = 1000;

/** 失敗の理由。 */
export type NoahDeepFailure = 'timeout' | 'network' | 'status' | 'shape' | 'blocked';
export const NOAH_DEEP_FAILURES: readonly NoahDeepFailure[] = Object.freeze(['timeout', 'network', 'status', 'shape', 'blocked']);

/** 1 つの場所の結果。used ＝実際にたずねた言葉。narrowed ＝言葉を減らしてたずね直した時だけ true。 */
export type NoahDeepPlaceResult =
  | { place: string; state: 'found'; records: NoahDeepRecord[]; used: string[]; narrowed: boolean }
  | { place: string; state: 'empty'; used: string[]; narrowed: boolean }
  | { place: string; state: 'failed'; reason: NoahDeepFailure };

/** fetch が返す物のうち、ここで使う所。 */
export type NoahDeepResponse = {
  status: number;
  redirected?: boolean;
  type?: string;
  body?: ReadableStream<Uint8Array> | null;
  text?: () => Promise<string>;
};

/** 呼ぶ側が渡す物。sleep は、signal が止められたら早く終わってよい（終わらなくてもよい）。 */
export type NoahDeepEnv = {
  fetch: (url: string, init: RequestInit) => Promise<NoahDeepResponse>;
  now: () => number;
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
};

export type NoahDeepRunner = {
  ask(placeId: string, terms: NoahDeepTerms): Promise<NoahDeepPlaceResult>;
  wayback(pageUrl: string): Promise<{ url: string; date: string } | null>;
};

/**
 * 画面と拡張が NoahDeepEnv の sleep に渡す待ち。signal が止められたら、時計を片付けて、すぐ断る
 * （通信が先に終わった時に、8 秒の時計を残さないため）。
 */
export function noahDeepSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) { reject(new Error('待ちを止めました。')); return; }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('待ちを止めました。')); }, { once: true });
  });
}

/** たずね役の中だけで使う失敗。理由だけを持つ（言葉や URL を持たない）。 */
class Failure extends Error {
  reason: NoahDeepFailure;
  constructor(reason: NoahDeepFailure) {
    super(`たずねるのに失敗しました（${reason}）。`);
    this.name = 'NoahDeepFailure';
    this.reason = reason;
  }
}

/** 送ってよい URL か。https:・host が hosts にある・名前とパスワードと番号の口が無い。 */
function allowed(url: unknown, hosts: readonly string[]): url is string {
  if (typeof url !== 'string') return false;
  let parsed: URL;
  try { parsed = new URL(url); } catch { return false; }
  return parsed.protocol === 'https:' && hosts.includes(parsed.hostname) && !parsed.username && !parsed.password && parsed.port === '';
}

/** 中身を 512 KiB まで読む。超えたら読むのをやめて shape。 */
async function readBounded(response: NoahDeepResponse): Promise<string> {
  const body = response.body;
  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > NOAH_DEEP_BODY_MAX) {
        reader.cancel().catch(() => undefined);
        throw new Failure('shape');
      }
      chunks.push(value);
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
    return new TextDecoder().decode(merged);
  }
  if (typeof response.text === 'function') {
    const text = await response.text();
    if (typeof text !== 'string' || new TextEncoder().encode(text).byteLength > NOAH_DEEP_BODY_MAX) throw new Failure('shape');
    return text;
  }
  throw new Failure('shape');
}

/** 失敗を、結果の理由にする。 */
function reasonOf(error: unknown): NoahDeepFailure {
  if (error instanceof Failure) return error.reason;
  if (error instanceof NoahDeepStatusError) return 'status';
  if (error instanceof NoahDeepShapeError) return 'shape';
  return 'shape';
}

/** 資料を、形の確かめに通った物だけ、5 件までにする（接続口が確かめた後でも、もう一度確かめる）。 */
const keep = (records: unknown): NoahDeepRecord[] =>
  (Array.isArray(records) ? records : []).filter((record) => noahDeepRecordProblems(record).length === 0).slice(0, NOAH_DEEP_PER_PLACE) as NoahDeepRecord[];

/** 結果の写し（覚えておいた物を、呼ぶ側が書き換えても困らないように）。 */
const copy = (result: NoahDeepPlaceResult): NoahDeepPlaceResult =>
  result.state === 'found' ? { ...result, records: result.records.map((record) => ({ ...record })), used: [...result.used] }
    : result.state === 'empty' ? { ...result, used: [...result.used] } : { ...result };

/**
 * たずね役を作る。画面ごとに 1 つ作る（間隔と記憶は、作った物の中だけにある）。
 * connectors は試験のためだけに替えられる（決まった相手でない所へ送ろうとする接続口を、ここが止める事を確かめるため）。
 * 替えても、場所の一覧（間隔）と、資料の確かめ（本物の接続口の linkHosts）は変わらない。
 */
export function noahDeepRunner(env: NoahDeepEnv, connectors: Readonly<Record<string, NoahDeepConnector>> = NOAH_DEEP_CONNECTORS): NoahDeepRunner {
  /** 場所ごとの列。前の通信が終わるまで待ち、終わった時刻を覚える。 */
  const lanes = new Map<string, { tail: Promise<unknown>; lastEnd: number | null }>();
  /** 覚えておく結果。Map は入れた順なので、先頭が一番古い。 */
  const cache = new Map<string, { at: number; result: NoahDeepPlaceResult }>();

  function inLane<T>(key: string, spacingMs: number, task: () => Promise<T>): Promise<T> {
    const lane = lanes.get(key) ?? { tail: Promise.resolve(), lastEnd: null };
    lanes.set(key, lane);
    const run = lane.tail.then(async () => {
      if (lane.lastEnd !== null) {
        const wait = lane.lastEnd + spacingMs - env.now();
        if (wait > 0) await env.sleep(wait);
      }
      try { return await task(); } finally { lane.lastEnd = env.now(); }
    });
    lane.tail = run.catch(() => undefined);
    return run;
  }

  /** 8 秒で止める。待ちは渡された sleep で作り、通信は AbortController で止める。 */
  async function withTimeout<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const request = new AbortController();
    const timer = new AbortController();
    let timedOut = false;
    const timeout = env.sleep(NOAH_DEEP_TIMEOUT_MS, timer.signal).then(
      () => { timedOut = true; request.abort(); throw new Failure('timeout'); },
      // 待ちが止められた（通信が先に終わった）時は、何もしない。
      () => new Promise<never>(() => undefined),
    );
    timeout.catch(() => undefined);
    try {
      return await Promise.race([work(request.signal), timeout]);
    } catch (error) {
      if (timedOut) throw new Failure('timeout');
      throw error;
    } finally {
      timer.abort();
    }
  }

  /** 決まりを守った 1 回の通信を作る（場所ごと）。 */
  function getFor(key: string, hosts: readonly string[], spacingMs: number): NoahDeepGet {
    return async (url, accept) => {
      if (!allowed(url, hosts)) throw new Failure('blocked');
      return inLane(key, spacingMs, () => withTimeout(async (signal) => {
        let response: NoahDeepResponse;
        try {
          response = await env.fetch(url, {
            method: 'GET',
            headers: { Accept: String(accept) },
            redirect: 'error',
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
            mode: 'cors',
            signal,
          });
        } catch {
          throw new Failure('network');
        }
        // 転送された物・中身の見えない物は、読まない。
        if (!response || typeof response.status !== 'number' || response.redirected === true || response.type === 'opaqueredirect' || response.type === 'opaque')
          throw new Failure('network');
        try {
          return { status: response.status, text: await readBounded(response) };
        } catch (error) {
          throw error instanceof Failure ? error : new Failure('network');
        }
      }));
    };
  }

  async function ask(placeId: string, terms: NoahDeepTerms): Promise<NoahDeepPlaceResult> {
    const id = typeof placeId === 'string' ? placeId : '';
    const place = noahDeepPlace(id);
    const connector = Object.hasOwn(connectors, id) ? connectors[id] : null;
    if (!place || !connector) return { place: id, state: 'failed', reason: 'blocked' };
    let words: string[];
    try { words = noahDeepQuery(place, terms); } catch { words = []; }
    // 言葉が空なのは、呼ぶ側の誤り（画面は noahDeepPlan で先に分ける）。たずねない。
    if (!words.length) return { place: id, state: 'failed', reason: 'blocked' };

    // 覚えておく物の見出しは、元の言葉（減らす前）で作る。
    const key = `${id}\u0000${words.join('\u0000')}`;
    const hit = cache.get(key);
    if (hit && env.now() - hit.at < NOAH_DEEP_CACHE_MS) return copy(hit.result);
    if (hit) cache.delete(key);

    const get = getFor(id, connector.hosts, place.spacingMs);
    let result: NoahDeepPlaceResult;
    try {
      let used = words;
      let records = keep(await connector.run(used, get));
      while (!records.length && used.length > 1) {
        used = used.slice(0, -1);
        records = keep(await connector.run(used, get));
      }
      const narrowed = used.length < words.length;
      result = records.length ? { place: id, state: 'found', records, used: [...used], narrowed } : { place: id, state: 'empty', used: [...used], narrowed };
    } catch (error) {
      return { place: id, state: 'failed', reason: reasonOf(error) };
    }
    cache.delete(key);
    cache.set(key, { at: env.now(), result: copy(result) });
    while (cache.size > NOAH_DEEP_CACHE_MAX) cache.delete(cache.keys().next().value as string);
    return result;
  }

  async function wayback(pageUrl: string): Promise<{ url: string; date: string } | null> {
    if (typeof pageUrl !== 'string') return null;
    let parsed: URL;
    try { parsed = new URL(pageUrl); } catch { return null; }
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.username || parsed.password) return null;
    try {
      const response = await getFor('wayback', NOAH_DEEP_WAYBACK_HOSTS, WAYBACK_SPACING_MS)(noahDeepWaybackUrl(parsed.href), 'application/json');
      if (!(response.status >= 200 && response.status < 300)) return null;
      return noahDeepWaybackParse(response.text);
    } catch {
      return null;
    }
  }

  return { ask, wayback };
}

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/**
 * 拡張から返った結果を、頁の側で確かめ直す。誤りを文の一覧で返す（誤りが無ければ空）。
 * place を渡すと、たずねた場所と同じかも確かめる。
 */
export function noahDeepResultProblems(value: unknown, place?: string): string[] {
  if (!isObject(value)) return ['結果の形が違います。'];
  const problems: string[] = [];
  const id = value.place;
  if (typeof id !== 'string' || !Object.hasOwn(NOAH_DEEP_CONNECTORS, id)) problems.push('場所の id が、接続口のある場所ではありません。');
  if (place !== undefined && id !== place) problems.push('場所の id が、たずねた場所と違います。');
  const resultPlace = typeof id === 'string' ? noahDeepPlace(id) : null;
  const wordLimit = resultPlace ? noahDeepWordLimit(resultPlace) : 0;
  const checkUsed = () => {
    const used = value.used;
    if (!Array.isArray(used) || used.length < 1 || used.length > wordLimit || !used.every(noahDeepTermOk)) problems.push('used は、場所の上限内の言葉の配列です。');
    if (typeof value.narrowed !== 'boolean') problems.push('narrowed は true か false です。');
    else if (value.narrowed && Array.isArray(used) && used.length >= wordLimit) problems.push('言葉を減らした時、used は場所の上限より少なくなります。');
  };
  if (value.state === 'found') {
    const records = value.records;
    if (!Array.isArray(records) || records.length < 1 || records.length > NOAH_DEEP_PER_PLACE) problems.push(`records は、1〜${NOAH_DEEP_PER_PLACE} 件の配列です。`);
    else records.forEach((record, index) => {
      for (const problem of noahDeepRecordProblems(record)) problems.push(`資料 ${index + 1}: ${problem}`);
      if (isObject(record) && record.place !== id) problems.push(`資料 ${index + 1}: 場所の id が、結果の場所と違います。`);
    });
    checkUsed();
  } else if (value.state === 'empty') {
    checkUsed();
  } else if (value.state === 'failed') {
    if (!NOAH_DEEP_FAILURES.includes(value.reason as NoahDeepFailure)) problems.push('失敗の理由が違います。');
  } else {
    problems.push('state は found・empty・failed のどれかです。');
  }
  return problems;
}
