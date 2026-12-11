#!/usr/bin/env node
/*
 * X likes backfill is deliberately closed unless X returns an explicit like
 * timestamp. `created_at` is the post's creation time and must not be used as
 * consent evidence. The worker can call the pure decision below in a reviewed
 * cron later; this file never talks to production by itself.
 */
import { likeLimits, dailyLikeDay } from '../lib/noah-x-likes.ts';

export function backfillDecision(subscription, now = Date.now()) {
  if (!subscription || subscription.status !== 'active') return { ok: false, reason: 'not-active' };
  if (!subscription.last_event_at || now - subscription.last_event_at < likeLimits.silenceMs) return { ok: false, reason: 'recent-events' };
  const day = dailyLikeDay(now);
  const count = subscription.backfill_day === day ? subscription.backfill_count : 0;
  if (count >= likeLimits.backfillDaily) return { ok: false, reason: 'daily-cap' };
  return { ok: true, day, count };
}

export function backfillItems(raw, consentedAt, now = Date.now()) {
  const rows = raw && typeof raw === 'object' && Array.isArray(raw.data) ? raw.data : [];
  const items = [];
  for (const item of rows.slice(0, likeLimits.backfillBatch)) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || typeof item.liked_tweet_id !== 'string') continue;
    // X's normal liked_tweets response only has post created_at. Do not infer
    // a like time from it; without an explicit event timestamp the item stays
    // out of the job ledger.
    const likedAt = typeof item.liked_at === 'number' ? item.liked_at : typeof item.liked_at === 'string' && /^\d{10,16}$/.test(item.liked_at) ? Number(item.liked_at) : 0;
    if (!likedAt || likedAt < consentedAt || likedAt > now + 120_000) continue;
    items.push({ likeId: item.id, postId: item.liked_tweet_id, likedAt });
  }
  return items;
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  // No CLI operation is enabled without an injected fixture. This avoids an
  // accidental production X call while retaining the cron-shaped module.
  console.log(JSON.stringify({ enabled: false, reason: 'fixture-only' }));
}

