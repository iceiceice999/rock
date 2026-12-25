/**
 * 1 回押しで Agent を作る時の、本人ごとの上限（W-eve-search-to-build-1 の「千人が使っても壊れない条件」）。
 * 1 日（UTC）に自動で作れるのは 5 つまで（候補）。同時に作れるのは 1 つ。
 *
 * 新しい表は作らない。lib/noah-browser-quota.ts と同じ、アカウントの回数表 rockstar_account_rate_limits を使う。
 * 本人の印は、指紋にして鍵に入れる。検索の言葉も設計も書かない。数えるのと書くのを 1 つの文にするので、同時に来ても越えない。
 * 表が読めない時は、上限を確かめられないので、作らずに誤りにする。
 */
import { noahCloudDigest } from './noah-cloud-contract.ts';
import { noahQuotaWindow } from './noah-browser-quota.ts';

export const EVE_ONE_TAP_DAILY = 5;
/** 作っている間の鍵の期限（秒）。作る処理の時間切れ（55 秒）より長くする。画面が閉じても、ここまでで開く。 */
export const EVE_ONE_TAP_LEASE_SECONDS = 90;
export const EVE_ONE_TAP_BUSY = 'ほかの Agent を作っています。終わってから、もう一度押してください。';
export const EVE_ONE_TAP_FULL = '自動で作れるのは 1 日 5 つまでです。日本時間の 9 時を過ぎたら、また作れます。';

export function createEveOneTapQuota(db: Pick<D1Database, 'prepare'>, now: () => number = Date.now) {
  const table = 'rockstar_account_rate_limits';
  /** 1 つ分の枠を取る。取れたら、終わった時に呼ぶ関数（made=false なら、数を戻す）を返す。 */
  return async (owner: string): Promise<{ state: 'open'; close: (made: boolean) => Promise<void> } | { state: 'busy' | 'full' }> => {
    const digest = await noahCloudDigest(owner), window = noahQuotaWindow(now());
    const lease = `eve-one-tap-lease:${digest}`, daily = `eve-one-tap:${digest}`;
    const at = Math.floor(now() / 1000), until = at + EVE_ONE_TAP_LEASE_SECONDS;
    const held = await db.prepare(`INSERT INTO ${table}(request_key, window, attempts) VALUES (?, ?, ?)
      ON CONFLICT(request_key, window) DO UPDATE SET attempts = excluded.attempts WHERE ${table}.attempts <= ? RETURNING attempts`)
      .bind(lease, window, until, at).first();
    if (!held) return { state: 'busy' };
    const release = () => db.prepare(`DELETE FROM ${table} WHERE request_key = ? AND window = ? AND attempts = ?`).bind(lease, window, until).run();
    const counted = await db.prepare(`INSERT INTO ${table}(request_key, window, attempts) VALUES (?, ?, 1)
      ON CONFLICT(request_key, window) DO UPDATE SET attempts = attempts + 1 WHERE ${table}.attempts < ? RETURNING attempts`)
      .bind(daily, window, EVE_ONE_TAP_DAILY).first();
    if (!counted) { await release(); return { state: 'full' }; }
    return { state: 'open', async close(made) {
      if (!made) {
        const down = await db.prepare(`UPDATE ${table} SET attempts = attempts - 1 WHERE request_key = ? AND window = ? AND attempts > 1`).bind(daily, window).run();
        if (!down.meta.changes) await db.prepare(`DELETE FROM ${table} WHERE request_key = ? AND window = ?`).bind(daily, window).run();
      }
      await release();
    } };
  };
}
