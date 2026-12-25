/**
 * リンクのページ（/u/<名前>）から来た人の依頼が受け付けられた数（「使われた」。W-eve-link-page-2・R-eve-link-page-02）。
 * - 数えるのは、Agent への依頼が受け付けられた時だけ。つなぐだけ・開くだけ・断られた依頼は、呼ぶ側が渡さない。
 * - ブラウザーが送る印（見出し X-Noah-Link-Via）は、信じずに確かめる: 名前からページを引き、今その Agent が載っているか。
 * - 依頼の番号ごとに 1 回。二重を防ぐ表 noah_link_page_uses（drizzle/0107）と、日ごとの数（noah_link_page_stats の `used:<Agent の番号>`）を、1 回の書き込みで一緒に入れる。
 * - ページの持ち主が、自分のページから自分で使った分は数えない（その場で比べるだけ。結果も名前も残さない）。
 * - 使った人の番号・IP・Cookie・依頼の文は、どの表にも入れない。お金の計算はしない（R-eve-link-page-03）。
 * - 依頼の応答を待たせない。失敗しても、依頼は成功のまま（例外を外に出さない）。
 * 開いているのは、NOAH_LINK_USE_STATS === 'on' の時だけ。閉じている時は D1 にも R2 にも触らない。
 */
import { noahLinkStatsDay, parseNoahLinkVia } from './noah-link-page.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import { isMissingTable, NOAH_LINK_HITS_PER_MINUTE, withinMinuteLimit } from './noah-link-page-stats.ts';
import { NOAH_LINK_VIA_HEADER, NOAH_LINK_VIA_TTL_MS } from './noah-link-via.ts';

type Database = Pick<D1Database, 'prepare' | 'batch'>;

/** 二重を防ぐ指紋を持つ日数（候補）。 */
export const NOAH_LINK_USE_KEEP_DAYS = 40;
/** 定期の合図 1 回で消す行の数（候補）。 */
export const NOAH_LINK_USE_SWEEP_LIMIT = 500;

export const noahLinkUseOpen = (value: unknown): boolean => value === 'on';

/** サーバーの中だけで使う、数の名前。だれでも送れる口（hit）の検査（isNoahLinkStatsItem）は、この形を通さない。 */
export function noahLinkUseItem(agentId: string): string | null {
  return /^[^\s]{1,280}$/.test(agentId) ? `used:${agentId}` : null;
}

/** 受け付けた依頼。entry は依頼の入口の名前（入口ごとに番号の付け方が違うので、指紋を分ける）。 */
export type NoahLinkUse = {
  entry: 'launch' | 'delegation'; requestId: string; user: string;
  /** 頼んだ Agent の版。サーバーが持つ依頼の記録から渡す（ブラウザーが送った値を渡さない）。 */
  manifestSha256: string;
  /** 依頼を受け付けた時刻。印の時間より古い依頼の再送は数えない（指紋を消した後に、もう一度数えない）。 */
  acceptedAt: number;
};
export type NoahLinkUseRecorder = (request: Request, use: () => NoahLinkUse | null | Promise<NoahLinkUse | null>) => Promise<void>;

type Dependencies = {
  open: boolean;
  db: () => Database;
  readPage: (handle: string) => Promise<{ owner: string; ownerHash: string; countable: ReadonlySet<string> } | null>;
  /** 応答の後に続ける先。無い時（試験）は、その場で終える。 */
  waitUntil?: (work: Promise<unknown>) => void;
  now?: () => number;
};

/** 指紋と数を、1 回の書き込みで入れる。同じ指紋がもうあれば、どちらも変わらない（同時に 2 つ来ても 1 回だけ）。 */
export async function recordNoahLinkUse(db: Database, input: { ownerHash: string; item: string; useHash: string }, now: number) {
  const day = noahLinkStatsDay(now);
  await db.batch([
    db.prepare(`INSERT INTO noah_link_page_stats (owner_hash, day, item, count)
      SELECT ?, ?, ?, 1 WHERE NOT EXISTS (SELECT 1 FROM noah_link_page_uses WHERE use_hash = ?)
      ON CONFLICT(owner_hash, day, item) DO UPDATE SET count = noah_link_page_stats.count + 1`).bind(input.ownerHash, day, input.item, input.useHash),
    db.prepare('INSERT OR IGNORE INTO noah_link_page_uses (use_hash, day) VALUES (?, ?)').bind(input.useHash, day),
  ]);
}

export function createNoahLinkUseRecorder(deps: Dependencies): NoahLinkUseRecorder {
  async function record(handle: string, read: () => NoahLinkUse | null | Promise<NoahLinkUse | null>) {
    const use = await read(), now = deps.now?.() ?? Date.now();
    if (!use || now - use.acceptedAt >= NOAH_LINK_VIA_TTL_MS) return;
    const db = deps.db();
    const [page, row] = await Promise.all([
      deps.readPage(handle),
      db.prepare('SELECT tool_id AS agentId FROM sky_tool_packages WHERE manifest_sha256 = ? LIMIT 1').bind(use.manifestSha256).first<{ agentId: string }>(),
    ]);
    const item = row && noahLinkUseItem(row.agentId);
    if (!page || !item || !page.countable.has(`agent:${row.agentId}`) || page.owner === use.user) return;
    // 1 つの住所の 1 分の上限は、開いた・押した数と同じ。枠は分ける（ページを開く数の水増しで、使われた数を止められないように）。
    if (!await withinMinuteLimit(db, page.ownerHash, 'noah-link:use', NOAH_LINK_HITS_PER_MINUTE, now)) return;
    await recordNoahLinkUse(db, { ownerHash: page.ownerHash, item, useHash: await sha256Hex(`noah-link-use:${use.entry}:${use.requestId}`) }, now);
  }
  return async (request, read) => {
    if (!deps.open) return;
    const handle = parseNoahLinkVia(request.headers.get(NOAH_LINK_VIA_HEADER));
    if (!handle) return;
    const work = record(handle, read).catch(() => undefined);
    if (!deps.waitUntil) return await work;
    // 応答の後に続ける先が使えない時も、依頼は成功のまま。
    try { deps.waitUntil(work); } catch { /* 数えられないだけ。 */ }
  };
}

/** 二重を防ぐ表があるか（無い間、画面は「準備中」）。 */
export async function noahLinkUsesReady(db: Pick<D1Database, 'prepare'>) {
  try { await db.prepare('SELECT 1 FROM noah_link_page_uses LIMIT 1').first(); return true; }
  catch (error) { if (isMissingTable(error)) return false; throw error; }
}

/** 期限を過ぎた指紋を、少しずつ消す。数（noah_link_page_stats）は消さない。 */
export async function sweepNoahLinkUses(db: Pick<D1Database, 'prepare'>, now = Date.now()) {
  const before = noahLinkStatsDay(now - NOAH_LINK_USE_KEEP_DAYS * 24 * 60 * 60 * 1000);
  await db.prepare('DELETE FROM noah_link_page_uses WHERE use_hash IN (SELECT use_hash FROM noah_link_page_uses WHERE day < ? ORDER BY day LIMIT ?)')
    .bind(before, NOAH_LINK_USE_SWEEP_LIMIT).run();
}
