/**
 * 名義の売り買い（task 217 に task 221 の差分を当てた形）。設計: docs/noah/agent-market.md の 4 章、docs/noah/akira-payment-design.md の 4.7。
 * - 代金は、買い手が売り手へ、銀行振込で直接払う。Noah は代金を預からない（R22）。帳簿で動かすのは、手数料と、仮の名義の間の作者の分だけ。
 * - 手数料は、申し出の時に固定する（率・払う人。R6）。売り手が払う形では、買い手が残金を送る前に払う（fee_paid）。
 * - 口座の番号を受ける入力を作らない（R19）。相手の本人の ID を返さない。利回り・見込みを出さない。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { akiraAgentRef, akiraAmount, akiraBrokerFeeTiered, akiraLineageShares, akiraMonthOf } from './noah-akira.ts';
import type { AkiraTradeRow, NoahAkiraStore } from './noah-akira-store.ts';
import type { NoahMarketPartyReader } from './noah-market-related-parties.ts';
import { noahMarketRelatedParties } from './noah-market-related-parties.ts';

/** 売り買いの同意の文の版。 */
export const AKIRA_TITLE_TERMS = 'akira-title-1';
const FEE_MAX_MINOR = 99_999_999;
const FACTS_MAX = 4000;
const FACTS_MONTHS = 12;
const NOTE_MIN = 10;
/** 16% の遺伝子の作者の分を受け取る人の上限（行の中身は 2,000 字まで。lib/noah-akira-store.ts の addLine）。 */
export const AKIRA_LINEAGE_OWNERS_MAX = 20;
/** 代の中で作者がいない分を受ける印（本物の owner の id にならない形。行には書かない）。 */
const TANK = '\u0000tank';

type Actor = 'seller' | 'buyer' | 'operator';
type Action = 'title.agree' | 'title.deposit.sent' | 'title.deposit.received' | 'title.balance.sent' | 'title.balance.received' | 'title.cancel' | 'title.freeze';

const BAD_STATE = '今の状態では、この操作はできません。';
const FREEZABLE = ['agreed', 'deposit_sent', 'deposit_received', 'fee_paid', 'balance_sent', 'balance_received'];

async function sha256(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** 決まった並びの JSON（鍵を並べ替える）。 */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** 売り場（task 222）が、申し出の時に足す物。紙の第 2 版の項目・同意できる 1 人・引き継ぎの紙。 */
export type AkiraTitleOfferExtra = { sheet?: Record<string, unknown> | null; invite?: string | null; handover?: string | null };

export function createNoahAkiraTitle(store: NoahAkiraStore, deps: {
  db: D1Database; now: () => number; uuid?: () => string; refund?: (lineId: string, actor: string) => Promise<unknown>;
  /** 売り場が開いている時だけ渡す。重要な事の紙の第 2 版の項目（task 222 の 2.3）。評価額・利回り・見込みは入れない。 */
  sheet?: ((agentRef: string) => Promise<Record<string, unknown> | null>) | null;
  /** 売り場の招待と公開・直売の同意を、成立直前にも関係者印で再確認する。 */
  partyReader?: NoahMarketPartyReader | null;
  /**
   * 売られた名義（agentRef）の、代ごとの遺伝子の作者と血の割合（[0] が 1 代前）。task 278 の 1.4。
   * 入口（lib/noah-akira-api.ts）は、親と子を結ぶ表から引く関数（lib/noah-lineage-creators.ts。task 290）を渡す。
   * 渡さない時・記録が無い時は、遺伝子の作者へ渡す分は全部タンク（会社の口に残る。行の detail.lineage.tankMinor に額）。
   */
  lineage?: ((agentRef: string) => Promise<readonly (readonly { ownerId: string; weight: number }[])[]>) | null;
}) {
  const { db } = deps;
  const rules = store.rules;
  const realm = store.realm;
  const now = () => deps.now();
  const uuid = deps.uuid ?? (() => crypto.randomUUID());
  const one = <T>(query: string, ...args: unknown[]) => db.prepare(query).bind(...args).first<T>();
  const all = async <T>(query: string, ...args: unknown[]) => (await db.prepare(query).bind(...args).all<T>()).results ?? [];
  const run = async (query: string, ...args: unknown[]) => Number((await db.prepare(query).bind(...args).run()).meta?.changes ?? 0);

  function roleOf(trade: AkiraTradeRow, ownerId: string, reviewer = false): Actor | null {
    if (trade.seller_owner_id === ownerId) return 'seller';
    if (trade.buyer_owner_id === ownerId) return 'buyer';
    return reviewer ? 'operator' : null;
  }

  async function load(tradeId: unknown) {
    if (typeof tradeId !== 'string' || tradeId.length < 8 || tradeId.length > 64) throw new NoahAgentError('見つかりません。', 404);
    const trade = await store.tradeById(tradeId);
    if (!trade) throw new NoahAgentError('見つかりません。', 404);
    return trade;
  }

  /** 重要な事の紙（帳簿の実数だけ。終わった月だけ）。見込み・平均・利回りは入れない。 */
  async function facts(agentRef: string, priceMinor: number, feeMinor: number, payer: 'seller' | 'buyer') {
    const current = akiraMonthOf(now());
    const months = await all<{ month: string; share: number }>(
      `SELECT l.month AS month,
          COALESCE(SUM(CASE WHEN m.kind='sale' THEN m.amount_minor WHEN m.kind='refund_sale' THEN -m.amount_minor ELSE 0 END), 0) AS share
        FROM noah_akira_lines l JOIN noah_akira_moves m ON m.line_id=l.id JOIN noah_akira_entries e ON e.id=m.entry_id
        WHERE l.realm=? AND l.agent_ref=? AND e.state='posted' AND l.month<? AND m.kind IN ('sale', 'refund_sale')
        GROUP BY l.month ORDER BY l.month DESC LIMIT ?`,
      realm, agentRef, current, FACTS_MONTHS,
    );
    const counts = await one<{ paid: number; refunded: number }>(
      `SELECT SUM(CASE WHEN state IN ('paid', 'refunded') THEN 1 ELSE 0 END) AS paid, SUM(CASE WHEN state='refunded' THEN 1 ELSE 0 END) AS refunded
        FROM noah_akira_lines WHERE realm=? AND agent_ref=?`,
      realm, agentRef,
    );
    const disputes = await one<{ n: number }>(
      `SELECT COUNT(DISTINCT e.id) AS n FROM noah_akira_entries e JOIN noah_akira_moves m ON m.entry_id=e.id JOIN noah_akira_lines l ON l.id=m.line_id
        WHERE e.realm=? AND e.kind='dispute_open' AND l.agent_ref=?`,
      realm, agentRef,
    );
    const since = await one<{ effective_at: number }>(
      'SELECT effective_at FROM noah_akira_titles WHERE realm=? AND agent_ref=? ORDER BY effective_at DESC LIMIT 1', realm, agentRef,
    );
    // 売り手の手取りと、買い手が払う合計（noahDeal と同じ式。評価額の file を、売り買いの側から読まないため）。
    const deal = {
      buyerPaysYen: priceMinor + (payer === 'buyer' ? feeMinor : 0),
      sellerGetsYen: Math.max(0, priceMinor - (payer === 'seller' ? feeMinor : 0)),
    };
    return {
      agentRef,
      months: months.reverse().map(row => ({ month: row.month, creatorShareMinor: Number(row.share) })),
      paidLines: Number(counts?.paid ?? 0), refundedLines: Number(counts?.refunded ?? 0), disputes: Number(disputes?.n ?? 0),
      ownerSince: since?.effective_at ?? null,
      // task 221 の 3.4 の 9: 手数料と、売り手の手取り。利回りと、元を取る月数は出さない。
      feeMinor, feePayer: payer, sellerGetsMinor: deal.sellerGetsYen, buyerPaysMinor: deal.buyerPaysYen,
    };
  }

  /**
   * 16% のうち遺伝子の作者の分（task 290）。代ごとの重みの合計が 1 に足りない分（作者の owner が無い親）は、タンクの印で受けて、タンクに入れる。
   * 決まりの率が 0 の時は、祖先を引かない（今までと同じ動き）。作者は AKIRA_LINEAGE_OWNERS_MAX 人まで。それより少ない受け取りの人の分はタンク（行の中身の大きさの上限のため）。
   */
  async function lineageSplit(trade: AkiraTradeRow) {
    const shareBps = rules.brokerLineageShareBps;
    const found = shareBps > 0 && deps.lineage ? await deps.lineage(trade.agent_ref) : [];
    const generations = found.map((members) => {
      const rest = 1 - members.reduce((sum, member) => sum + member.weight, 0);
      return rest * 1_000_000 >= 0.5 ? [...members, { ownerId: TANK, weight: rest }] : members;
    });
    const shares = akiraLineageShares({ feeMinor: trade.fee_minor, shareBps, generations });
    const ranked = shares.toOwners.filter((row) => row.ownerId !== TANK)
      .sort((a, b) => b.minor - a.minor || (a.ownerId < b.ownerId ? -1 : a.ownerId > b.ownerId ? 1 : 0));
    const owners = ranked.slice(0, AKIRA_LINEAGE_OWNERS_MAX);
    const ownersMinor = owners.reduce((sum, row) => sum + row.minor, 0);
    const tankMinor = trade.fee_minor - shares.companyMinor - ownersMinor;
    return {
      shareBps, tankMinor, companyMinor: shares.companyMinor, ownersMinor, booked: owners.length > 0,
      ...(owners.length ? { owners: owners.map((row) => [row.ownerId, row.minor]) } : {}),
      ...(ranked.length > owners.length ? { cut: ranked.length - owners.length } : {}),
    };
  }

  /** 手数料の行と、その行だけの明細（相殺は、本人が止めていなければ使う）。相殺だけで足りれば、その場で入金にする。 */
  async function feeLine(trade: AkiraTradeRow) {
    const payer = trade.fee_payer === 'seller' ? trade.seller_owner_id : trade.buyer_owner_id;
    if (!payer) throw new NoahAgentError(BAD_STATE, 409);
    if (trade.fee_minor === 0) {
      await store.tradeFeePaid(trade.id);
      return;
    }
    // 16% の内訳（task 278 の 1.4・task 290）。祖先の作者の分は、手数料の入金の時に、同じ取引の中で作者の口へ書く（lib/noah-akira-store.ts の markPaid）。
    // 額は、ここで 1 回だけ決めて行に書く（入金の時に記録が変わっても、額は変わらない）。タンクと会社の分は、会社の口に残る。
    const lineage = await lineageSplit(trade);
    const added = await store.addLine({
      ownerId: payer, kind: 'broker_fee', amountMinor: trade.fee_minor, reference: `broker:${trade.id}`, label: '名義の仲介の手数料',
      month: akiraMonthOf(now()), instant: true,
      detail: { tradeId: trade.id, lineage },
    });
    if (!added.ok) throw new NoahAgentError('手数料の請求を作れませんでした。', 409);
    await run('UPDATE noah_akira_trades SET fee_line_id=?, updated_at=? WHERE id=? AND fee_line_id IS NULL', added.line.id, now(), trade.id);
    if (added.line.state !== 'open') return;
    const formed = await store.formStatement({ ownerId: payer, cause: 'instant', lineIds: [added.line.id] });
    if (formed.statement && formed.statement.collect_minor === 0 && formed.statement.state === 'open') await store.payByBalance(formed.statement.id);
  }

  async function move(trade: AkiraTradeRow, from: string[], to: AkiraTradeRow['state'], extra = '') {
    const changed = await run(
      `UPDATE noah_akira_trades SET state=?, updated_at=?${extra} WHERE id=? AND state IN (${from.map(() => '?').join(', ')})`,
      to, now(), trade.id, ...from,
    );
    if (changed !== 1) throw new NoahAgentError(BAD_STATE, 409);
    return load(trade.id);
  }

  /** 紙を作る。売り場が開いていれば、第 2 版の項目を足す。4,000 字を超える時は、月ごとの行を古い方から外す。 */
  async function sheetFor(agentRef: string, priceMinor: number, feeMinor: number, payer: 'seller' | 'buyer') {
    const base = await facts(agentRef, priceMinor, feeMinor, payer);
    const extra = deps.sheet ? await deps.sheet(agentRef) : null;
    const sheet: Record<string, unknown> & { months: unknown[] } = extra ? { ...base, facts_version: 2, ...extra } : base;
    const monthly = extra && Array.isArray(sheet.monthsV2) ? sheet.monthsV2 as unknown[] : null;
    while (stable(sheet).length > FACTS_MAX && (sheet.months.length || monthly?.length)) {
      if (sheet.months.length) sheet.months.shift();
      if (monthly?.length) monthly.shift();
    }
    return sheet;
  }

  async function offer(ownerId: string, input: { agentRef: unknown; priceMinor: unknown; depositMinor: unknown; terms: unknown }, extra: AkiraTitleOfferExtra = {}) {
    if (typeof input.agentRef !== 'string') throw new NoahAgentError('Agent を確かめてください。', 400);
    const agentRef = akiraAgentRef(input.agentRef.trim());
    const priceMinor = akiraAmount(input.priceMinor);
    const depositMinor = input.depositMinor === 0 ? 0 : akiraAmount(input.depositMinor);
    if (depositMinor > priceMinor) throw new NoahAgentError('手付は、値段より少なくしてください。', 400);
    if (input.terms !== AKIRA_TITLE_TERMS) throw new NoahAgentError('同意の文が新しくなりました。画面を更新して、もう一度確かめてください。', 409);
    if ((await store.titleOwner(agentRef)) !== ownerId) throw new NoahAgentError('この Agent の名義の持ち主ではありません。', 403);
    const feeMinor = akiraBrokerFeeTiered(priceMinor, rules.brokerFeeTiers, rules.brokerFeeMinMinor);
    if (feeMinor > FEE_MAX_MINOR) throw new NoahAgentError('この額の売り買いは、今は受けられません。', 409);
    const payer = rules.brokerFeePayer;
    if (extra.invite === ownerId) throw new NoahAgentError('自分の Agent は、買えません。', 409);
    if (extra.invite && deps.partyReader) {
      const related = noahMarketRelatedParties(await deps.partyReader(ownerId), await deps.partyReader(extra.invite)).related;
      if (related) throw new NoahAgentError('関係者のため、この売り買いは成立できません。', 409);
    }
    const sheet = await sheetFor(agentRef, priceMinor, feeMinor, payer);
    const text = stable(sheet);
    const id = uuid();
    const at = now();
    try {
      await run(
        `INSERT INTO noah_akira_trades (id, realm, agent_ref, seller_owner_id, buyer_owner_id, price_minor, deposit_minor, fee_minor, fee_payer,
          facts_digest, facts, terms_version, state, created_at, updated_at, invited_owner_id, handover) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 'offered', ?, ?, ?, ?)`,
        id, realm, agentRef, ownerId, priceMinor, depositMinor, feeMinor, payer, await sha256(text), text, AKIRA_TITLE_TERMS, at, at,
        extra.invite ?? null, extra.handover ?? null,
      );
    } catch {
      throw new NoahAgentError('この Agent には、進行中の売り買いがあります。', 409);
    }
    return load(id);
  }

  /**
   * 売りに出す前の見積もり（画面の「確かめる」。task 217 の手順 13）。何も保存しない。
   * 手数料・払う人・重要な事の紙を、申し出（offer）と同じ計算で返す。画面は、ここで返した額だけを出す（R29）。
   */
  async function quote(ownerId: string, input: { agentRef: unknown; priceMinor: unknown; depositMinor: unknown }) {
    if (typeof input.agentRef !== 'string') throw new NoahAgentError('Agent を確かめてください。', 400);
    const agentRef = akiraAgentRef(input.agentRef.trim());
    const priceMinor = akiraAmount(input.priceMinor);
    const depositMinor = input.depositMinor === 0 ? 0 : akiraAmount(input.depositMinor);
    if (depositMinor > priceMinor) throw new NoahAgentError('手付は、値段より少なくしてください。', 400);
    if ((await store.titleOwner(agentRef)) !== ownerId) throw new NoahAgentError('この Agent の名義の持ち主ではありません。', 403);
    const feeMinor = akiraBrokerFeeTiered(priceMinor, rules.brokerFeeTiers, rules.brokerFeeMinMinor);
    if (feeMinor > FEE_MAX_MINOR) throw new NoahAgentError('この額の売り買いは、今は受けられません。', 409);
    const payer = rules.brokerFeePayer;
    const sheet = await sheetFor(agentRef, priceMinor, feeMinor, payer);
    return { agentRef, priceMinor, depositMinor, feeMinor, feePayer: payer, facts: sheet, terms: AKIRA_TITLE_TERMS };
  }

  async function act(ownerId: string, action: Action, input: { trade: unknown; factsDigest?: unknown; terms?: unknown }, reviewer = false) {
    let trade = await load(input.trade);
    const role = action === 'title.agree' ? (trade.seller_owner_id === ownerId ? 'seller' : 'buyer') : roleOf(trade, ownerId, reviewer && action === 'title.freeze');
    if (!role) throw new NoahAgentError('見つかりません。', 404);
    const need = (who: Actor[]) => { if (!who.includes(role)) throw new NoahAgentError('この操作は、相手の方が押します。', 403); };
    const sellerPays = trade.fee_payer === 'seller';
    switch (action) {
      case 'title.agree': {
        need(['buyer']);
        if (trade.state !== 'offered') throw new NoahAgentError(BAD_STATE, 409);
        // 売り場から作った売り買いは、押した人・申し出た人だけが同意できる（task 222 の 2.4・2.5）。
        if (trade.invited_owner_id && trade.invited_owner_id !== ownerId) throw new NoahAgentError('見つかりません。', 404);
        if (input.factsDigest !== trade.facts_digest) throw new NoahAgentError('内容が変わりました。もう一度確かめてください。', 409);
        if (input.terms !== trade.terms_version) throw new NoahAgentError('同意の文が新しくなりました。画面を更新して、もう一度確かめてください。', 409);
        // 公開・直売の申し出は買い手がこの時点で初めて確定する。市場入口で
        // 見た印が変わっていても、状態更新や手数料行より前にもう一度止める。
        if (deps.partyReader) {
          const related = noahMarketRelatedParties(
            await deps.partyReader(trade.seller_owner_id),
            await deps.partyReader(ownerId),
          ).related;
          if (related) throw new NoahAgentError('関係者のため、この売り買いは成立できません。', 409);
        }
        const changed = await run(
          "UPDATE noah_akira_trades SET buyer_owner_id=?, state='agreed', updated_at=? WHERE id=? AND state='offered' AND buyer_owner_id IS NULL",
          ownerId, now(), trade.id,
        );
        if (changed !== 1) throw new NoahAgentError(BAD_STATE, 409);
        trade = await load(trade.id);
        if (sellerPays && trade.deposit_minor === 0) await feeLine(trade);
        return load(trade.id);
      }
      case 'title.deposit.sent':
        need(['buyer']);
        if (trade.deposit_minor === 0) throw new NoahAgentError(BAD_STATE, 409);
        return move(trade, ['agreed'], 'deposit_sent');
      case 'title.deposit.received': {
        need(['seller']);
        trade = await move(trade, ['deposit_sent'], 'deposit_received');
        if (sellerPays) await feeLine(trade);
        return load(trade.id);
      }
      case 'title.balance.sent':
        need(['buyer']);
        if (sellerPays) {
          if (trade.state !== 'fee_paid') {
            throw new NoahAgentError(['deposit_received', 'agreed'].includes(trade.state)
              ? '売り手が、まだ Noah の手数料を払っていません。払われるまで、残金を送らないでください。' : BAD_STATE, 409);
          }
          return move(trade, ['fee_paid'], 'balance_sent');
        }
        if (trade.state === 'agreed' && trade.deposit_minor > 0) throw new NoahAgentError(BAD_STATE, 409);
        return move(trade, ['deposit_received', 'agreed'], 'balance_sent');
      case 'title.balance.received': {
        need(['seller']);
        if (trade.state !== 'balance_sent') throw new NoahAgentError(BAD_STATE, 409);
        if (sellerPays) return store.tradeFinish(trade.id);
        trade = await move(trade, ['balance_sent'], 'balance_received');
        await feeLine(trade);
        trade = await load(trade.id);
        return trade.fee_minor === 0 ? store.tradeFinish(trade.id) : trade;
      }
      case 'title.cancel':
        need(['seller', 'buyer']);
        if (!['offered', 'agreed', 'deposit_sent'].includes(trade.state)) throw new NoahAgentError(BAD_STATE, 409);
        return store.tradeCancel(trade.id, `cancel:${role}`, ownerId);
      case 'title.freeze':
        if (!FREEZABLE.includes(trade.state)) throw new NoahAgentError(BAD_STATE, 409);
        return move(trade, [trade.state], 'frozen', `, frozen_from='${trade.state}'`);
      default:
        throw new NoahAgentError('対応しない操作です。');
    }
  }

  /** 運営が止めた売り買いを決める。元に戻すか、取りやめる。取りやめで、払った手数料を返すかを選ぶ（既定は返す）。 */
  async function resolve(actor: string, input: { trade: unknown; to: unknown; refundFee?: unknown; reason: unknown }) {
    const trade = await load(input.trade);
    if (trade.state !== 'frozen' || !trade.frozen_from) throw new NoahAgentError(BAD_STATE, 409);
    const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
    if (Array.from(reason).length < NOTE_MIN) throw new NoahAgentError(`理由を ${NOTE_MIN} 字以上で書いてください。`, 400);
    if (input.to === 'restore') {
      const changed = await run(
        "UPDATE noah_akira_trades SET state=frozen_from, frozen_from=NULL, updated_at=? WHERE id=? AND state='frozen'", now(), trade.id,
      );
      if (changed !== 1) throw new NoahAgentError(BAD_STATE, 409);
      return load(trade.id);
    }
    if (input.to !== 'cancelled') throw new NoahAgentError('決め方を確かめてください。');
    const refundFee = input.refundFee === undefined ? true : input.refundFee === true;
    const cancelled = await store.tradeCancel(trade.id, `resolve:${reason}`, actor);
    if (refundFee && trade.fee_line_id) {
      const fee = await one<{ state: string }>('SELECT state FROM noah_akira_lines WHERE id=?', trade.fee_line_id);
      if (fee?.state === 'paid') {
        if (deps.refund) await deps.refund(trade.fee_line_id, actor);
        else await store.refundLine(trade.fee_line_id, actor);
      }
    }
    return cancelled;
  }

  /** 次に押せる操作（画面の 1 つだけのボタン）。 */
  function next(trade: AkiraTradeRow, role: Actor | null): Action | null {
    const sellerPays = trade.fee_payer === 'seller';
    if (role === 'buyer') {
      // 売り場から作った売り買いで、まだ同意していない人（招かれた人）。
      if (trade.state === 'offered' && !trade.buyer_owner_id) return 'title.agree';
      if (trade.state === 'agreed' && trade.deposit_minor > 0) return 'title.deposit.sent';
      if (sellerPays ? trade.state === 'fee_paid' : (trade.state === 'deposit_received' || (trade.state === 'agreed' && trade.deposit_minor === 0))) return 'title.balance.sent';
    }
    if (role === 'seller') {
      if (trade.state === 'deposit_sent') return 'title.deposit.received';
      if (trade.state === 'balance_sent') return 'title.balance.received';
    }
    if (!role && trade.state === 'offered') return 'title.agree';
    return null;
  }

  /** 1 件の見え方。相手の本人の ID は返さない。 */
  async function view(tradeId: unknown, ownerId: string | null, reviewer = false) {
    const trade = await load(tradeId);
    const role = ownerId ? roleOf(trade, ownerId, reviewer) : null;
    if (!role && trade.state !== 'offered') throw new NoahAgentError('見つかりません。', 404);
    if (!role && trade.invited_owner_id && trade.invited_owner_id !== ownerId) throw new NoahAgentError('見つかりません。', 404);
    if (!ownerId) throw new NoahAgentError('サインインしてください。', 401);
    const fee = trade.fee_line_id ? await one<{ state: string; statement_id: string | null }>('SELECT state, statement_id FROM noah_akira_lines WHERE id=?', trade.fee_line_id) : null;
    return {
      id: trade.id, agentRef: trade.agent_ref, priceMinor: trade.price_minor, depositMinor: trade.deposit_minor, feeMinor: trade.fee_minor,
      feePayer: trade.fee_payer, state: trade.state, frozenFrom: trade.frozen_from, role: role === 'operator' ? 'operator' : role,
      facts: trade.facts ? JSON.parse(trade.facts) as unknown : null, factsDigest: trade.facts_digest, terms: trade.terms_version,
      handover: trade.handover ? JSON.parse(trade.handover) as unknown : null,
      feeState: fee?.state ?? null, feeStatementId: role === (trade.fee_payer === 'seller' ? 'seller' : 'buyer') ? fee?.statement_id ?? null : null,
      next: next(trade, role === 'operator' ? null : role),
      createdAt: trade.created_at,
    };
  }

  async function mine(ownerId: string) {
    const trades = await all<AkiraTradeRow>(
      'SELECT * FROM noah_akira_trades WHERE realm=? AND (seller_owner_id=? OR buyer_owner_id=? OR (invited_owner_id=? AND state IN (\'offered\', \'cancelled\'))) ORDER BY created_at DESC LIMIT 20',
      realm, ownerId, ownerId, ownerId,
    );
    const titles = await all<{ agent_ref: string }>(
      `SELECT t.agent_ref FROM noah_akira_titles t WHERE t.realm=? AND t.owner_id=? AND t.effective_at = (
        SELECT MAX(t2.effective_at) FROM noah_akira_titles t2 WHERE t2.realm=t.realm AND t2.agent_ref=t.agent_ref) LIMIT 200`,
      realm, ownerId,
    );
    return {
      trades: trades.map(trade => ({
        id: trade.id, agentRef: trade.agent_ref, priceMinor: trade.price_minor, state: trade.state,
        role: trade.seller_owner_id === ownerId ? 'seller' : 'buyer', next: next(trade, trade.seller_owner_id === ownerId ? 'seller' : 'buyer'),
      })),
      titles: titles.map(row => row.agent_ref),
    };
  }

  async function active(after?: string) {
    const rows = await all<AkiraTradeRow>(
      "SELECT * FROM noah_akira_trades WHERE realm=? AND state NOT IN ('done', 'cancelled') AND id>? ORDER BY id LIMIT 201", realm, after ?? '',
    );
    return {
      trades: rows.slice(0, 200).map(trade => ({ id: trade.id, agentRef: trade.agent_ref, priceMinor: trade.price_minor, feeMinor: trade.fee_minor, feePayer: trade.fee_payer, state: trade.state, frozenFrom: trade.frozen_from })),
      next: rows.length > 200 ? rows[199].id : null,
    };
  }

  return { offer, quote, act, resolve, view, mine, active, record: store.titleRecord, owner: store.titleOwner };
}

export type NoahAkiraTitle = ReturnType<typeof createNoahAkiraTitle>;
