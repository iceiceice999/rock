export const NOAH_CAPACITY_WINDOW_MS = 60_000;
const NOAH_CAPACITY_MAX_WAIT_MS = 60 * NOAH_CAPACITY_WINDOW_MS;

export const NOAH_CAPACITY_RETRY = 'noah-capacity-before-dispatch';

export type NoahCapacityHint = {
  retry: typeof NOAH_CAPACITY_RETRY;
  retryAfterAt: number;
  retryAfterSeconds: number;
};

export function noahCapacityHint(now: number, notBefore: number): NoahCapacityHint {
  const retryAfterAt = Math.max(now + 1_000, notBefore);
  return { retry: NOAH_CAPACITY_RETRY, retryAfterAt, retryAfterSeconds: Math.ceil((retryAfterAt - now) / 1_000) };
}

/** Includes both the local handshake window and any Retry-After returned by the provider. */
export async function noahHandshakeRetryAt(db: Pick<D1Database, 'prepare'>, host: string, limit: number): Promise<number> {
  const busy = await db.prepare('SELECT not_before,user_window_at,user_count FROM noah_probe_hosts WHERE host=?')
    .bind(host).first<{ not_before: number; user_window_at: number; user_count: number }>();
  if (!busy) return 0;
  const windowEnds = busy.user_count >= limit ? busy.user_window_at + NOAH_CAPACITY_WINDOW_MS : 0;
  return Math.max(busy.not_before, windowEnds);
}

type CapacityReply = { status: number; body: {
  retry?: unknown; retryAfterSeconds?: unknown; ownerScope?: unknown; state?: unknown; revision?: unknown;
} };

function waitForCapacity(ms: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}

type CapacityVisibility = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;

function waitForVisibility(page: CapacityVisibility, ms: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  if (page.visibilityState !== 'hidden') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      page.removeEventListener('visibilitychange', visible);
      signal.removeEventListener('abort', abort);
      if (signal.aborted) reject(signal.reason);
      else resolve();
    };
    const visible = () => { if (page.visibilityState !== 'hidden') finish(); };
    const abort = () => finish();
    const timer = setTimeout(finish, ms);
    page.addEventListener('visibilitychange', visible);
    signal.addEventListener('abort', abort, { once: true });
  });
}

/** The backend marks only explicit pre-dispatch refusals. Network errors and unknown responses escape unchanged. */
export async function withNoahCapacityRetry<T extends CapacityReply>(
  send: (previous?: T) => Promise<T>,
  options: {
    ownerScope: string | null; signal: AbortSignal; connection?: boolean; onWait?: (until: number | null) => void;
    now?: () => number; random?: () => number; wait?: typeof waitForCapacity; page?: CapacityVisibility;
  },
): Promise<T> {
  const { signal, ownerScope, onWait, now = Date.now, random = Math.random, wait = waitForCapacity } = options;
  const page = options.page ?? (typeof document === 'undefined' ? undefined : document);
  const deadline = now() + NOAH_CAPACITY_MAX_WAIT_MS;
  let response: T | undefined;
  for (let retry = 0; ; retry++) {
    signal.throwIfAborted();
    response = await send(response);
    signal.throwIfAborted();
    const { body } = response;
    const refused = response.status === 429 || (options.connection && response.status === 200 && body.state === 'failed' && Number.isSafeInteger(body.revision));
    const seconds = body.retryAfterSeconds;
    if (!refused || !ownerScope || body.ownerScope !== ownerScope || body.retry !== NOAH_CAPACITY_RETRY ||
      typeof seconds !== 'number' || !Number.isSafeInteger(seconds) || seconds < 1) return response;

    // Retry promptly if one window was enough. With repeated congestion, spread the waiting clients
    // across several future windows so the same clients do not queue up at every reopening.
    const spread = retry < 2 ? 1_000 * 2 ** retry : Math.min(480_000, 120_000 * 2 ** (retry - 2));
    const jitter = Math.floor(random() * spread);
    const until = now() + seconds * 1_000 + jitter;
    if (until > deadline) return response;
    onWait?.(until);
    await wait(until - now(), signal);
    signal.throwIfAborted();
    if (page && now() < deadline) await waitForVisibility(page, deadline - now(), signal);
    if (now() >= deadline) return response;
    onWait?.(null);
  }
}
