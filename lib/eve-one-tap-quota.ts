/**
 * 1 回押しで Agent を作る時の上限（W-eve-search-to-build-1 の「千人が使っても壊れない条件」）。
 * 1 日（UTC）の数は、ここに置かない。lib/eve-need-birth.ts の 2 つ（全体と、1 人あたり）だけを読む。同時に作れるのは 1 人 1 つ。
 *
 * 新しい表は作らない。lib/noah-browser-quota.ts と同じ、アカウントの回数表 rockstar_account_rate_limits を使う。
 * 本人の印は、指紋にして鍵に入れる。検索の言葉も設計も書かない。数えるのと書くのを 1 つの文にするので、同時に来ても越えない。
 * 表が読めない時は、上限を確かめられないので、作らずに誤りにする。
 */
import { EVE_NEED_DAILY_BUILDS, EVE_NEED_PERSONAL_PER_DAY } from './eve-need-birth.ts';
import { noahCloudDigest } from './noah-cloud-contract.ts';
import { noahQuotaWindow } from './noah-browser-quota.ts';

/** 作っている間の鍵の期限（秒）。作る処理の時間切れ（55 秒）より長くする。画面が閉じても、ここまでで開く。 */
export const EVE_ONE_TAP_LEASE_SECONDS = 90;
export const EVE_ONE_TAP_BUSY = 'ほかの Agent を作っています。終わってから、もう一度押してください。';
export const EVE_ONE_TAP_SAME = 'この Agent を作っている途中です。少し待ってから、もう一度押してください。';
export const EVE_ONE_TAP_FULL = '今日、自動で作れる数に達しました。日本時間の 9 時を過ぎたら、また作れます。';
export const EVE_ONE_TAP_CROWDED = '今日、みんなで自動で作れる数に達しました。日本時間の 9 時を過ぎたら、また作れます。';

/** 同時の 1 つを守る鍵の window。日で変わらず、アカウントの側の掃除（過ぎた分の行を消す）にも当たらない、ずっと先の分。 */
const LEASE_WINDOW = 2_000_000_000;
/** 鍵の数に、期限（秒）と、作っている Agent の番号の印を一緒に入れる（2 回目の求めが、同じ物かを見分けるため）。 */
const MARK = 2 ** 20;

export type EveOneTapSlot = { state: 'open'; close: (made: boolean) => Promise<void> } | { state: 'busy' | 'same' | 'full' | 'crowded' };

/** 入口ごとの上限。無い時は、1 回押しの数を使う。everyone が null の時は、全体の数を別に数えない。 */
export type EveOneTapLimits = { name: string; perPerson: number; everyone: number | null };
const ONE_TAP: EveOneTapLimits = { name: 'eve-one-tap', perPerson: EVE_NEED_PERSONAL_PER_DAY, everyone: EVE_NEED_DAILY_BUILDS };

export function createEveOneTapQuota(db: Pick<D1Database, 'prepare'>, now: () => number = Date.now, limits: EveOneTapLimits = ONE_TAP) {
  const table = 'rockstar_account_rate_limits';
  const take = async (key: string, window: number, cap: number) => !!await db.prepare(`INSERT INTO ${table}(request_key, window, attempts) VALUES (?, ?, 1)
    ON CONFLICT(request_key, window) DO UPDATE SET attempts = attempts + 1 WHERE ${table}.attempts < ? RETURNING attempts`).bind(key, window, cap).first();
  const giveBack = async (key: string, window: number) => {
    const down = await db.prepare(`UPDATE ${table} SET attempts = attempts - 1 WHERE request_key = ? AND window = ? AND attempts > 1`).bind(key, window).run();
    if (!down.meta.changes) await db.prepare(`DELETE FROM ${table} WHERE request_key = ? AND window = ? AND attempts = 1`).bind(key, window).run();
  };
  /** 1 つ分の枠を取る。取れたら、終わった時に呼ぶ関数（made=false なら、数を戻す）を返す。 */
  return async (owner: string, agentId: string): Promise<EveOneTapSlot> => {
    const digest = await noahCloudDigest(owner), window = noahQuotaWindow(now());
    const lease = `${limits.name}-lease:${digest}`, daily = `${limits.name}:${digest}`, everyone = `${limits.name}-all`;
    const mark = parseInt((await noahCloudDigest(agentId)).slice(0, 5), 16), at = Math.floor(now() / 1000);
    const held = (at + EVE_ONE_TAP_LEASE_SECONDS) * MARK + mark;
    const got = await db.prepare(`INSERT INTO ${table}(request_key, window, attempts) VALUES (?, ?, ?)
      ON CONFLICT(request_key, window) DO UPDATE SET attempts = excluded.attempts WHERE ${table}.attempts < ? RETURNING attempts`)
      .bind(lease, LEASE_WINDOW, held, (at + 1) * MARK).first();
    if (!got) {
      const other = await db.prepare(`SELECT attempts FROM ${table} WHERE request_key = ? AND window = ?`).bind(lease, LEASE_WINDOW).first<{ attempts: number }>();
      return { state: other && other.attempts % MARK === mark ? 'same' : 'busy' };
    }
    const release = () => db.prepare(`DELETE FROM ${table} WHERE request_key = ? AND window = ? AND attempts = ?`).bind(lease, LEASE_WINDOW, held).run();
    if (!await take(daily, window, limits.perPerson)) { await release(); return { state: 'full' }; }
    if (limits.everyone !== null && !await take(everyone, window, limits.everyone)) { await giveBack(daily, window); await release(); return { state: 'crowded' }; }
    return { state: 'open', async close(made) {
      if (!made) { await giveBack(daily, window); if (limits.everyone !== null) await giveBack(everyone, window); }
      await release();
    } };
  };
}

/**
 * Agent ではない物（負の周期表のマスの部品。W-eve-need-resolution-8）を 1 つ作る時の、みんなの 1 日の枠。
 * 上と同じ「eve-one-tap-all」の 20 の中で数える。取れない時は null。作れなかった時は、返した関数で数を戻す。
 */
export async function takeEveDailyBuild(db: Pick<D1Database, 'prepare'>, now: number): Promise<(() => Promise<void>) | null> {
  const window = noahQuotaWindow(now), key = 'eve-one-tap-all', table = 'rockstar_account_rate_limits';
  const got = await db.prepare(`INSERT INTO ${table}(request_key, window, attempts) VALUES (?, ?, 1)
    ON CONFLICT(request_key, window) DO UPDATE SET attempts = attempts + 1 WHERE ${table}.attempts < ? RETURNING attempts`).bind(key, window, EVE_NEED_DAILY_BUILDS).first();
  if (!got) return null;
  // この表は 0 を持てない（CHECK）。最後の 1 つは、行を消して戻す。
  return async () => {
    const down = await db.prepare(`UPDATE ${table} SET attempts = attempts - 1 WHERE request_key = ? AND window = ? AND attempts > 1`).bind(key, window).run();
    if (!down.meta.changes) await db.prepare(`DELETE FROM ${table} WHERE request_key = ? AND window = ? AND attempts = 1`).bind(key, window).run();
  };
}
