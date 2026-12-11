import { XAccountError, xAccountService } from './sky-x-account.ts';
import {
  dailyLikeDay,
  isEventAfterConsent,
  likeLimits,
  parseLikeEvent,
  X_LIKES_CONSENT,
  X_LIKES_TAG,
  type XLikeEvent,
} from './noah-x-likes.ts';
import { readXLikedPost, XLikeReadError } from './noah-x-likes-reader.ts';
import { saveNoahLikeDraft } from './noah-x-likes-draft.ts';
import { runNoahXLikesRunner } from './noah-x-likes-runner.ts';

type Db = Pick<D1Database, 'prepare' | 'batch'>;
type Env = Record<string, unknown>;
type Fetcher = typeof fetch;
type Subscription = {
  owner_id: string;
  x_user_id: string;
  subscription_id: string;
  consented_at: number;
  last_event_at: number;
  last_backfill_at: number;
  backfill_day: string;
  backfill_count: number;
  status: 'active' | 'revoked' | 'error';
  error_code: string | null;
  revision: number;
};

const api = 'https://api.x.com/2';
const stringValue = (value: unknown) => (typeof value === 'string' ? value : '');
const object = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

function base64Url(bytes: Uint8Array) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192)
    text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}

/** Stable, non-PII activity tag. It prevents a valid event for one owner from
 * being accepted by another owner's subscription row. */
export async function likeTagForOwner(owner: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${X_LIKES_TAG}:${owner}`),
  );
  return `${X_LIKES_TAG}:${base64Url(new Uint8Array(digest)).slice(0, 22)}`;
}

async function boundedJson(response: Response) {
  const text = await response.text();
  if (text.length > 256_000) throw new Error('response-too-large');
  try {
    return object(JSON.parse(text));
  } catch {
    throw new Error('invalid-response');
  }
}

export type XLikesService = ReturnType<typeof xLikesService>;

export function xLikesService(
  db: Db,
  owner: string,
  env: Env,
  origin: string,
  fetcher: Fetcher = fetch,
  clock = Date.now,
) {
  const account = xAccountService(db, owner, env, origin, fetcher, clock);
  const config = env as Record<string, unknown>;
  const webhookId = stringValue(config.NOAH_X_LIKES_WEBHOOK_ID);
  const row = () =>
    db
      .prepare('SELECT * FROM noah_x_like_subscriptions WHERE owner_id=?')
      .bind(owner)
      .first<Subscription>();
  const apiCall = async (
    path: string,
    token: string,
    init: RequestInit = {},
  ): Promise<Record<string, unknown> | null> => {
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    headers.set('Authorization', `Bearer ${token}`);
    const response = await fetcher(`${api}${path}`, {
      ...init,
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new XAccountError(
        response.status === 401 || response.status === 403
          ? 'reconnect-required'
          : response.status === 402
            ? 'provider-budget-required'
            : 'upstream-unavailable',
        response.status === 401 || response.status === 403 ? 401 : 503,
      );
    }
    if (response.status === 204) {
      await response.body?.cancel();
      return null;
    }
    return boundedJson(response);
  };
  async function status() {
    const [subscription, x] = await Promise.all([row(), account.status()]);
    return {
      enabled: config.NOAH_X_LIKES_ENABLED === '1',
      configured: !!webhookId && x.configured,
      connected: x.connected,
      likeReadConsented: x.likeReadConsented,
      active: subscription?.status === 'active',
      status: subscription?.status ?? 'revoked',
      consentedAt: subscription?.consented_at ?? 0,
      lastEventAt: subscription?.last_event_at ?? 0,
      backfill: {
        lastAt: subscription?.last_backfill_at ?? 0,
        count: subscription?.backfill_count ?? 0,
        daily: likeLimits.backfillDaily,
        batch: likeLimits.backfillBatch,
      },
      error: subscription?.error_code ?? null,
    };
  }
  async function begin(consent: unknown) {
    if (consent !== X_LIKES_CONSENT) throw new XAccountError('consent-required');
    if (!webhookId) throw new XAccountError('setup-required', 503);
    const access = await account.readAccessToken();
    const tag = await likeTagForOwner(owner);
    const payload = await apiCall('/activity/subscriptions', access.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: 'like.create',
        filter: { user_id: access.xUserId, direction: 'outbound' },
        webhook_id: webhookId,
        tag,
      }),
    });
    const data = object(payload?.data);
    const subscriptionId = stringValue(data?.id) || stringValue(data?.subscription_id);
    if (!subscriptionId) throw new XAccountError('invalid-response', 503);
    const now = clock();
    await db
      .prepare(
        `INSERT INTO noah_x_like_subscriptions
         (owner_id,x_user_id,subscription_id,consented_at,status,error_code,revision)
         VALUES(?,?,?,?, 'active',NULL,1)
         ON CONFLICT(owner_id) DO UPDATE SET x_user_id=excluded.x_user_id,
         subscription_id=excluded.subscription_id, consented_at=excluded.consented_at,
         status='active', error_code=NULL, revision=noah_x_like_subscriptions.revision+1`,
      )
      .bind(owner, access.xUserId, subscriptionId, now)
      .run();
    return status();
  }
  async function stop() {
    const subscription = await row();
    if (subscription?.status === 'active') {
      try {
        const access = await account.readAccessToken();
        await apiCall(`/activity/subscriptions/${subscription.subscription_id}`, access.token, {
          method: 'DELETE',
        });
      } catch (error) {
        if (!(error instanceof XAccountError && error.code === 'upstream-unavailable'))
          throw error;
      }
    }
    await db
      .prepare(
        "UPDATE noah_x_like_subscriptions SET status='revoked',error_code=NULL,revision=revision+1 WHERE owner_id=?",
      )
      .bind(owner)
      .run();
    return status();
  }
  async function revoke() {
    await db
      .prepare(
        "UPDATE noah_x_like_subscriptions SET status='revoked',error_code='oauth-revoked',revision=revision+1 WHERE owner_id=? AND status<>'revoked'",
      )
      .bind(owner)
      .run();
  }

  async function countToday(now: number) {
    const start = Date.parse(`${dailyLikeDay(now)}T00:00:00.000Z`);
    const result = await db
      .prepare(
        "SELECT COUNT(*) AS count FROM noah_x_like_jobs WHERE owner_id=? AND created_at>=? AND status<>'skipped'",
      )
      .bind(owner, start)
      .first<{ count: number }>();
    return Number(result?.count ?? 0);
  }
  async function saveSkipped(event: XLikeEvent, reason: string, now: number) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO noah_x_like_jobs
         (id,owner_id,like_id,post_id,post_url,liked_at,understanding,route,route_reason,status,error_code,created_at,updated_at,x_cost_micro_usd)
         VALUES(?,?,?,?,?,?,?,'wish',?,'skipped',?,?,?,1000)`,
      )
      .bind(
        crypto.randomUUID(), owner, event.eventId, event.likedTweetId,
        `https://x.com/i/status/${event.likedTweetId}`, event.likedAt, '', reason,
        reason, now, now,
      )
      .run();
    return { accepted: false, skipped: reason } as const;
  }
  async function recordWebhook(value: unknown, now = clock()) {
    const event = parseLikeEvent(value);
    if (!event) return { accepted: false, ignored: 'invalid-event' } as const;
    const subscriptions = await db
      .prepare("SELECT * FROM noah_x_like_subscriptions WHERE x_user_id=? AND status='active'")
      .bind(event.likingUserId)
      .all<Subscription>();
    for (const subscription of subscriptions.results) {
      if (event.tag !== await likeTagForOwner(subscription.owner_id)) continue;
      if (subscription.owner_id !== owner) continue;
      if (!isEventAfterConsent(event.likedAt, subscription.consented_at, now))
        return saveSkipped(event, 'before-consent-or-stale', now);
      if ((await countToday(now)) >= likeLimits.dailyJobs)
        return saveSkipped(event, 'daily-cap', now);
      const saved = await db
        .prepare(
          `INSERT OR IGNORE INTO noah_x_like_jobs
           (id,owner_id,like_id,post_id,post_url,liked_at,status,created_at,updated_at,x_cost_micro_usd)
           SELECT ?,?,?,?,?,?,'received',?,?,1000
           WHERE (SELECT COUNT(*) FROM noah_x_like_jobs WHERE owner_id=? AND created_at>=? AND status<>'skipped') < ?`,
        )
        .bind(
          crypto.randomUUID(), owner, event.eventId, event.likedTweetId,
          `https://x.com/i/status/${event.likedTweetId}`, event.likedAt, now, now,
          owner, Date.parse(`${dailyLikeDay(now)}T00:00:00.000Z`), likeLimits.dailyJobs,
        )
        .run();
      if (saved.meta.changes !== 1) {
        const duplicate = await db.prepare('SELECT id FROM noah_x_like_jobs WHERE owner_id=? AND post_id=?').bind(owner, event.likedTweetId).first();
        return duplicate
          ? ({ accepted: false, ignored: 'duplicate' } as const)
          : saveSkipped(event, 'daily-cap', now);
      }
      await db.prepare('UPDATE noah_x_like_subscriptions SET last_event_at=?,error_code=NULL WHERE owner_id=? AND revision=?').bind(event.likedAt, owner, subscription.revision).run();
      return { accepted: true, jobId: (await db.prepare('SELECT id FROM noah_x_like_jobs WHERE owner_id=? AND post_id=?').bind(owner, event.likedTweetId).first<{ id: string }>())?.id ?? null } as const;
    }
    return { accepted: false, ignored: 'unknown-subscription' } as const;
  }

  /** Process received jobs after an owner/revision claim.  Only the existing
   * draft API is wired by default; ingest and Work stay explicitly pending
   * until their reviewed adapters and proof are available. */
  async function tick() {
    if (config.NOAH_X_LIKES_ENABLED !== '1') return { processed: 0, skipped: 'disabled' };
    const subscription = await row();
    if (!subscription || subscription.status !== 'active') return { processed: 0, skipped: 'not-connected' };
    let access: { token: string };
    try { access = await account.readAccessToken(); } catch { return { processed: 0, skipped: 'reconnect-required' }; }
    const jobs = await db.prepare("SELECT * FROM noah_x_like_jobs WHERE owner_id=? AND status='received' ORDER BY created_at,id LIMIT 10").bind(owner).all<{ id: string; post_id: string; liked_at: number }>();
    let processed = 0;
    for (const job of jobs.results) {
      const claimed = await db
        .prepare(
          `UPDATE noah_x_like_jobs SET status='read',updated_at=?
           WHERE id=? AND owner_id=? AND status='received'
           AND EXISTS (SELECT 1 FROM noah_x_like_subscriptions WHERE owner_id=? AND status='active' AND revision=?)`,
        )
        .bind(clock(), job.id, owner, owner, subscription.revision)
        .run();
      if (claimed.meta.changes !== 1) continue;
      try {
        const read = await readXLikedPost({ postId: job.post_id, token: access.token, fetcher });
        const current = await row();
        if (!current || current.status !== 'active' || current.revision !== subscription.revision) {
          await db.prepare("UPDATE noah_x_like_jobs SET status='skipped',error_code='subscription-changed',updated_at=? WHERE id=? AND owner_id=? AND status='read'").bind(clock(), job.id, owner).run();
          continue;
        }
        const result = await runNoahXLikesRunner(
          {
            now: clock(),
            post: {
              id: read.postId,
              url: `https://x.com/i/status/${read.postId}`,
              text: read.text,
              urls: read.urls,
              sourceText: read.sourceText,
              quoted: config.NOAH_X_LIKES_FREE_AGENT === '1',
            },
          },
          {
            // A draft is the only default handoff: it uses owner scope, quota,
            // revision and command idempotency from lib/noah-drafts.ts.
            wish: async ({ understanding }) => {
              const saved = await saveNoahLikeDraft({ db, owner, jobId: job.id, understanding, now: clock() });
              return saved?.id ?? null;
            },
          },
        );
        await db
          .prepare("UPDATE noah_x_like_jobs SET read_at=?,understanding=?,route=?,route_reason=?,result_ref=?,status='routed',updated_at=?,error_code=? WHERE id=? AND owner_id=? AND status='read'")
          // A draft link is a durable handoff, not proof that a tool or Work
          // ran. Keep the review gate visible even when the draft was saved.
          .bind(clock(), result.understanding, result.route, result.reason, result.resultRef, clock(), 'review-required', job.id, owner)
          .run();
        processed += 1;
      } catch (error) {
        const code = error instanceof XLikeReadError ? error.code : 'read-failed';
        await db.prepare("UPDATE noah_x_like_jobs SET status='skipped',error_code=?,updated_at=? WHERE id=? AND owner_id=? AND status='read'").bind(code, clock(), job.id, owner).run();
      }
    }
    return { processed };
  }
  async function jobs() {
    const rows = await db.prepare('SELECT id,post_id,post_url,liked_at,read_at,understanding,route,route_reason,status,result_ref,error_code,created_at,updated_at FROM noah_x_like_jobs WHERE owner_id=? ORDER BY created_at DESC,id DESC LIMIT 50').bind(owner).all();
    return rows.results;
  }
  return { status, begin, stop, revoke, recordWebhook, tick, jobs };
}

