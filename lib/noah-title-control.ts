/**
 * 名義と一緒に、運用の権限を渡す（codex/tasks/223 の段 2。引き継ぎ書の判断 1・2。設計の読み取りは docs/noah/title-control-design.md）。
 * 名義の売り買いが終わった時（store の tradeFinish）に、名義の記録と同じ処理の中で呼ぶ。途中で止まっても、もう一度呼べば続きを書く。
 *
 * | 物 | する事 |
 * | 公開した包み（sky_tool_packages） | その tool_id の全部の版の user_id を、買った人に書き換える |
 * | 販売の条件（sky_commerce_offers） | 前の持ち主の条件を止める（active = 0）。受取先を自動で付け替えない |
 * | 進行中の注文と返金 | 触らない（注文の売り手は、注文の時に固定） |
 * | 載せた元の file（noah_agent_uploads） | owner_id は変えない。読み出しは、包みの持ち主にも許す（lib/noah-agent-store.ts） |
 * | Agent の設定（sky_agent_settings） | 買った人の分を、前の持ち主の設定から写す。つなぎ先（sky_connections）は写さない |
 * | 遺伝子の記録の maker・組み合わせの author | 変えない |
 * | 手入れの選び方 | 「自分でする」に戻す（前の持ち主の「任せる」を引き継がない） |
 */
import type { NoahAkiraStore } from './noah-akira-store.ts';
import { createNoahTitleCare } from './noah-title-care.ts';

export type NoahTitleTransfer = { agent_ref: string; seller_owner_id: string; buyer_owner_id: string | null; id: string };

/** 「tool_id@版」が、その tool_id の物か（LIKE の % と _ を避けるため、前の部分を比べる）。 */
const SAME_TOOL = (column: string) => `substr(${column}, 1, length(?) + 1) = ? || '@'`;

export function createNoahTitleControl(db: D1Database, now: () => number, care?: { reset: (agentRef: string, owner: string, actor: string) => Promise<unknown> } | null) {
  const run = async (query: string, ...args: unknown[]) => Number((await db.prepare(query).bind(...args).run()).meta?.changes ?? 0);

  async function transfer(trade: NoahTitleTransfer) {
    const buyer = trade.buyer_owner_id;
    if (!buyer) throw new Error('title_transfer_without_buyer');
    const tool = trade.agent_ref, seller = trade.seller_owner_id, at = now();
    const packages = await run('UPDATE sky_tool_packages SET user_id=?, updated_at=? WHERE tool_id=? AND user_id=?', buyer, at, tool, seller);
    const offers = await run(
      `UPDATE sky_commerce_offers SET active=0, updated_at=? WHERE seller_user_id=? AND active=1 AND ${SAME_TOOL('package_key')}`,
      at, seller, tool, tool,
    );
    const settings = await run(
      `INSERT OR IGNORE INTO sky_agent_settings (owner_user_id, id, source_tool, settings, revision, created_at, updated_at)
        SELECT ?, id, source_tool, settings, 0, ?, ? FROM sky_agent_settings
        WHERE owner_user_id=? AND json_valid(settings) AND json_extract(settings, '$.requirements.packageKey') IS NOT NULL
          AND ${SAME_TOOL("json_extract(settings, '$.requirements.packageKey')")}`,
      buyer, at, at, seller, tool, tool,
    );
    if (care) await care.reset(tool, buyer, `trade:${trade.id}`);
    return { packages, offers, settings };
  }

  return { transfer };
}

export type NoahTitleControl = ReturnType<typeof createNoahTitleControl>;

/**
 * 帳簿の保存（store）に渡す、終わりの口を作る（入口と通知の両方で使う）。store を作った後に bind で結ぶ。
 * 手入れの選び方を「自分でする」に戻す所は、store が要るので、呼ばれた時に作る。
 */
export function noahTitleDoneHook(db: D1Database, now: () => number, careOpen: () => boolean, uuid?: () => string) {
  let bound: NoahAkiraStore | null = null;
  return {
    bind(store: NoahAkiraStore) { bound = store; },
    hook: async (trade: NoahTitleTransfer) => {
      const care = bound ? createNoahTitleCare(bound, { db, now, uuid, open: careOpen }) : null;
      return createNoahTitleControl(db, now, care).transfer(trade);
    },
  };
}
