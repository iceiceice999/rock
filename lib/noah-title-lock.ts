/**
 * Agent の通し番号と、名義が売り買いで替わった後のロック（codex/tasks/417 の E4。3.11。下書きは docs/noah/drafts/agent-market-main-and-support-flow-20261211.md の 5.3）。
 *
 * - 通し番号は、最初の公開の時に台帳（noah_agent_serials）で 1 つ取る。取るのは DB の trigger で、この file は読むだけ。
 * - ロックは「買って、急に壊す」事への守り。期限までは、値段を変える事と、公開をやめる事ができない。不具合の直し（新しい版）は出せる。
 * - 見るのは、名義の記録の一番新しい行だけ。それが売り買い（trade）の時だけ、かかる。運営が名義を直した後は、かからない。
 * - 販売を止める保存は、いつでも通す（急いで止める道を残す）。運営が公開を取り消す道も、そのまま。
 * - 設定 lockOpen が偽の間は、何も止めない。
 */
import { parseAkiraFlags, parseAkiraRules } from './noah-akira-config.ts';
import { parseNoahMarketRules, type NoahMarketRules } from './noah-market-config.ts';

const DAY_MS = 86_400_000;
/** 日本の日付。画面と断りの文で、同じ日を出す。 */
export const noahLockDay = (until: number) => new Date(until + 9 * 3_600_000).toISOString().slice(0, 10);
type Database = Pick<D1Database, 'prepare'>;

/** 1 つの Agent のロックの終わりの時刻。かかっていない時は null。 */
export type NoahTitleLock = (toolId: string) => Promise<number | null>;

const missing = (error: unknown) => error instanceof Error && /no such table/u.test(error.message);

/** 名義の記録から、ロックの終わりを読む。閉じている時は null を返す口。 */
export function noahTitleLock(db: Database, input: { realm: string; titleOpen: boolean; market: NoahMarketRules; now: () => number }): NoahTitleLock {
  const { market } = input;
  return async (toolId) => {
    if (!input.titleOpen || !market.lockOpen || market.invalid) return null;
    let last: { cause: string; effective_at: number } | null;
    try {
      last = await db.prepare('SELECT cause, effective_at FROM noah_akira_titles WHERE realm=? AND agent_ref=? ORDER BY effective_at DESC, created_at DESC LIMIT 1')
        .bind(input.realm, toolId).first<{ cause: string; effective_at: number }>();
    } catch (error) {
      // 名義の表が無い DB には、売り買いも無い。ほかの誤りは、そのまま上げる（読めないのに「かかっていない」と答えない）。
      if (missing(error)) return null;
      throw error;
    }
    if (last?.cause !== 'trade') return null;
    const until = Number(last.effective_at) + market.lockDays * DAY_MS;
    return until > input.now() ? until : null;
  };
}

/** 環境の値から、ロックを読む口を作る（公開の入口と、販売の条件の入口が使う）。 */
export function noahTitleLockFrom(db: Database, config: Record<string, string | undefined>, now: () => number = Date.now): NoahTitleLock {
  const rules = parseAkiraRules(config.NOAH_AKIRA_RULES);
  return noahTitleLock(db, { realm: parseAkiraFlags(config).realm, titleOpen: rules.titleOpen && !rules.invalid, market: parseNoahMarketRules(config.NOAH_MARKET_RULES), now });
}

/** 台帳の通し番号。まだ公開していない Agent と、表が無い DB では null。 */
export async function noahAgentSerial(db: Database, toolId: string): Promise<number | null> {
  try {
    const row = await db.prepare('SELECT serial FROM noah_agent_serials WHERE tool_id=?').bind(toolId).first<{ serial: number }>();
    return row ? Number(row.serial) : null;
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
}

/**
 * ロックの間に、その値段を付けてよいか。替わる前の値段と同じ時だけ、よい。
 * 替わる前の値段は、今の持ち主ではない人が付けた販売の条件のうち、一番新しい行の物。1 つも無い（売っていなかった）時は、どの値段も付けられない。
 * 今の持ち主の行は見ない（止めた行に別の値段を書いておいて、後で売り始める抜け道を作らないため）。
 */
export async function noahLockedPriceSame(db: Database, input: { toolId: string; ownerId: string; mode: string; amountMinor: number; currency: string }): Promise<boolean> {
  const row = await db.prepare(`SELECT 1 AS ok FROM sky_commerce_offers o WHERE o.mode=?1 AND o.seller_user_id<>?5 AND substr(o.package_key, 1, length(?2) + 1) = ?2 || '@'
      AND o.amount_minor=?3 AND o.currency=?4
      AND o.updated_at=(SELECT MAX(l.updated_at) FROM sky_commerce_offers l WHERE l.mode=?1 AND l.seller_user_id<>?5 AND substr(l.package_key, 1, length(?2) + 1) = ?2 || '@') LIMIT 1`)
    .bind(input.mode, input.toolId, input.amountMinor, input.currency, input.ownerId).first<{ ok: number }>();
  return !!row;
}
