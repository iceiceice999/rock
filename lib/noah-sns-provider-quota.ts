import { sha256Hex } from './noah-connect-requirements.ts';
import { snsHmac } from './noah-sns-meta.ts';
import { YOUTUBE_COMMENT_BUDGET } from './noah-sns-youtube.ts';
import type { YouTubeQuota } from './noah-sns-youtube.ts';

const pacificDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
});
const encoder = new TextEncoder();

/** 上限が戻る時刻が分からない時の、待つ時間（候補）。 */
const RETRY_MS = 15 * 60_000;
/**
 * 外の会社（か運営の枠）の上限に当たった返事を、次に試す時刻。1 日の枠は、その枠の日付が変わる時まで待つ。
 * YouTube の枠は太平洋時間の日付、X の運営の枠は UTC の日付で数えている（下の 2 つの関数）。
 */
export function noahSnsRetryAt(provider: string, reason: 'quota' | 'budget', now: number): number {
  if (provider === 'x' && reason === 'budget') return (Math.floor(now / 86_400_000) + 1) * 86_400_000;
  if (provider !== 'youtube') return now + RETRY_MS;
  const today = pacificDate.format(now);
  let at = (Math.floor(now / 3_600_000) + 1) * 3_600_000;
  while (pacificDate.format(at) === today) at += 3_600_000;
  return at;
}

type Charge = { scope: string; units: number; max: number };

/** All checks and increments run in the same SQLite statement. */
async function charge(db: D1Database | null, provider: string, day: string, first: Charge, second?: Charge) {
  if (!db) return false;
  const charges = second ? [first, second] : [first];
  const parameters = charges.flatMap(({ scope, units, max }) => [scope, units, max]);
  try {
    const result = await db.prepare(`
      WITH wanted(scope, units, limit_value) AS (VALUES ${charges.map(() => '(?, ?, ?)').join(', ')})
      INSERT INTO noah_sns_provider_quota(provider, day, scope, used)
      SELECT ?, ?, w.scope, w.units FROM wanted w
      WHERE NOT EXISTS (
        SELECT 1 FROM wanted check_w
        LEFT JOIN noah_sns_provider_quota q
          ON q.provider = ? AND q.day = ? AND q.scope = check_w.scope
        WHERE COALESCE(q.used, 0) + check_w.units > check_w.limit_value
      )
      ON CONFLICT(provider, day, scope) DO UPDATE SET used = noah_sns_provider_quota.used + excluded.used
    `).bind(...parameters, provider, day, provider, day).run();
    return result.meta.changes === charges.length;
  } catch {
    // The migration, database, or budget can be unavailable. Do not send without a reservation.
    return false;
  }
}

/** 使わなかった分を返す（本人の任せ方で送らなかった時）。返せなくても、枠が少なく残るだけ。 */
async function refund(db: D1Database | null, provider: string, day: string, charges: { scope: string; units: number }[]) {
  if (!db) return;
  try {
    await db.batch(charges.map(({ scope, units }) => db.prepare('UPDATE noah_sns_provider_quota SET used = used - ? WHERE provider = ? AND day = ? AND scope = ? AND used >= ?').bind(units, provider, day, scope, units)));
  } catch { /* 数え過ぎは、送り過ぎにならない。 */ }
}

const ownerScope = async (owner: string, account?: string) =>
  `owner:${await sha256Hex(JSON.stringify([owner, account ?? null]))}`;

export function xSnsBudget(db: D1Database | null, now: () => number) {
  return async (owner: string) => charge(db, 'x', new Date(now()).toISOString().slice(0, 10),
    { scope: 'total', units: 1, max: 500 }, { scope: await ownerScope(owner), units: 1, max: 20 });
}

export function xSnsBudgetRelease(db: D1Database | null, now: () => number) {
  return async (owner: string) => refund(db, 'x', new Date(now()).toISOString().slice(0, 10), [{ scope: 'total', units: 1 }, { scope: await ownerScope(owner), units: 1 }]);
}

export function youTubeSnsQuota(db: D1Database | null, now: () => number): YouTubeQuota {
  return async ({ ownerId, accountId, operation }) => {
    const day = pacificDate.format(now());
    const budget = YOUTUBE_COMMENT_BUDGET;
    if (operation === 'release') {
      await refund(db, 'youtube', day, [{ scope: 'send', units: budget.sendCost }, { scope: await ownerScope(ownerId, accountId), units: 1 }]);
      return true;
    }
    if (operation === 'read') {
      return charge(db, 'youtube', day, { scope: 'read', units: budget.readCost, max: budget.readUnits });
    }
    return charge(db, 'youtube', day, { scope: 'send', units: budget.sendCost, max: budget.sendUnits },
      { scope: await ownerScope(ownerId, accountId), units: 1, max: budget.sendsPerAccount });
  };
}

export function xSnsOptOut(db: D1Database | null, secret: string | undefined, now: () => number) {
  return async ({ ownerId, accountId, actorId, suppress }: { ownerId: string; accountId: string; actorId: string; suppress: boolean }): Promise<boolean> => {
    if (!db || !secret) throw Error('x-opt-out-unavailable');
    const digest = await snsHmac(secret, encoder.encode(JSON.stringify(['noah-x-sns-opt-out/1', ownerId, accountId, actorId])));
    const mark = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
    if (suppress) {
      await db.prepare('INSERT OR IGNORE INTO noah_sns_x_opt_outs(owner_id, account_id, actor_mark, stopped_at) VALUES (?, ?, ?, ?)')
        .bind(ownerId, accountId, mark, now()).run();
      return true;
    }
    return !!await db.prepare('SELECT 1 FROM noah_sns_x_opt_outs WHERE owner_id=? AND account_id=? AND actor_mark=?')
      .bind(ownerId, accountId, mark).first();
  };
}
