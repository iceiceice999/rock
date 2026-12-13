/**
 * Cabin の売り買い（作業票 285）。ニューロンは、計算枠の台帳（lib/noah-compute-points.ts）の今ある操作だけで動かす。
 *
 * 台帳の「依頼 → 預かり口 → 支払い」と同じ形:
 *   1. 買い手の spend（参照 cabin:<取引の id>）。買い手の口から、期限の早い順に取り、預かり口 cabin:<取引の id> に入れる。
 *   2. 受け取る人ごとの earn（同じ参照。出どころ earned。期限は、受け取った日から 180 日）。預かり口から出す。
 *   3. 行き先の無い分（祖先がいない分・端数）は、タンクの tank_in（owner は pool:tank）。預かり口から出す。
 *   預かり口は、1 回の売り買いの中で 0 に戻る。どの操作も、仕訳の合計は 0（audit() の 2 つ目の式）。
 *
 * 1 回の売り買いは、D1 の 1 つの batch。最初の文が「その席が、その値段で、まだ売りに出ていて、買い手がその Agent の席を持っていなくて、
 * 買い手の台帳の残りが値段以上」の時だけ、取引の行を作る。後ろの文は、全部「その取引の行（と、この batch で作った spend の行）がある時だけ」動く。
 * だから、残りが足りない・値段が変わった・同時に 2 人が買った、の時は、何も変わらない。
 *
 * 守る事: ここは、台帳に今ある残りだけを使う。後払い（作業票 283）の関数は、呼ばない・import しない（円で Cabin を買う道になるため）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { POOL_FOREVER, POOL_SYSTEM, jstMonthKey, type PoolConfig } from './noah-compute-pool-config.ts';
import { createPointsLedger } from './noah-compute-points.ts';
import {
  NOAH_CABIN_HOLD_MS, noahCabinSplit, type NoahCabinPerks, type NoahLineageGenerations,
} from './noah-cabin.ts';

type Database = Pick<D1Database, 'prepare' | 'batch'>;
type Bind = string | number | null;

export type NoahCabinSeriesRow = {
  familyKey: string; creatorOwnerId: string; supply: number; priceNeurons: number; perks: NoahCabinPerks; state: 'open' | 'closed'; createdAt: number;
};
export type NoahCabinTradeRow = {
  id: string; cabinId: string; familyKey: string; sellerOwnerId: string; buyerOwnerId: string; priceNeurons: number;
  creatorNeurons: number; lineageNeurons: number; firstSale: boolean; createdAt: number;
};

const sha = async (text: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
};
/** 同じ人の同じ依頼番号は、同じ取引の id（2 回送っても 1 回だけ効く）。 */
export const noahCabinTradeId = async (buyer: string, requestId: string) => `ct_${(await sha(`${buyer}\n${requestId}`)).slice(0, 40)}`;
/** 席の id は「Agent の家族の鍵 # 通し番号」。 */
export const noahCabinId = (familyKey: string, serial: number) => `${familyKey}#${serial}`;

const TRADE_COLUMNS = `id, cabin_id AS cabinId, family_key AS familyKey, seller_owner_id AS sellerOwnerId, buyer_owner_id AS buyerOwnerId,
  price_neurons AS priceNeurons, creator_neurons AS creatorNeurons, lineage_neurons AS lineageNeurons, first_sale AS firstSale, created_at AS createdAt`;
const tradeOf = (row: Omit<NoahCabinTradeRow, 'firstSale'> & { firstSale: number }): NoahCabinTradeRow => ({ ...row, firstSale: row.firstSale === 1 });

export function createNoahCabinStore(db: Database, config: PoolConfig, deps: {
  /** 祖先の作者（代ごと）。無い時は「祖先はいない」（5% は全部タンク）。 */
  lineageCreators?: (familyKey: string) => Promise<NoahLineageGenerations>;
} = {}) {
  const ledger = createPointsLedger(db, config);
  const q = (sql: string, ...bind: Bind[]) => db.prepare(sql).bind(...bind);
  /** 祖先の作者。読めなかった時は、配り間違えないよう、買えない事にする（何も変わらない）。 */
  const lineageOf = async (familyKey: string) => {
    if (!deps.lineageCreators) return [];
    try { return await deps.lineageCreators(familyKey); } catch {
      throw new NoahAgentError('遺伝子の作者の記録を読めませんでした。時間をおいて、もう一度ためしてください。', 503);
    }
  };

  async function series(familyKey: string): Promise<NoahCabinSeriesRow | null> {
    const row = await q(
      `SELECT family_key AS familyKey, creator_owner_id AS creatorOwnerId, supply, price_neurons AS priceNeurons, perks, state, created_at AS createdAt
        FROM noah_cabin_series WHERE family_key=?`, familyKey,
    ).first<Omit<NoahCabinSeriesRow, 'perks'> & { perks: string }>();
    return row ? { ...row, perks: JSON.parse(row.perks) as NoahCabinPerks } : null;
  }

  async function trade(id: string) {
    const row = await q(`SELECT ${TRADE_COLUMNS} FROM noah_cabin_trades WHERE id=?`, id).first<Omit<NoahCabinTradeRow, 'firstSale'> & { firstSale: number }>();
    return row ? tradeOf(row) : null;
  }

  async function mine(familyKey: string, owner: string) {
    return q(
      `SELECT c.id, c.serial, c.acquired_at AS acquiredAt, l.price_neurons AS listedPrice
        FROM noah_cabins c LEFT JOIN noah_cabin_listings l ON l.cabin_id=c.id WHERE c.family_key=? AND c.owner_id=?`, familyKey, owner,
    ).first<{ id: string; serial: number; acquiredAt: number; listedPrice: number | null }>();
  }

  /** 板（GET）。売りに出ている席は値段の安い順、直近の取引は 20 件（新しい順）。 */
  async function board(familyKey: string, owner: string | null) {
    const head = await series(familyKey);
    if (!head) return { series: null, sold: 0, listings: [], trades: [], mine: null };
    const [sold, listings, trades, held] = await Promise.all([
      q('SELECT COUNT(*) AS n FROM noah_cabins WHERE family_key=?', familyKey).first<{ n: number }>(),
      q(
        `SELECT l.cabin_id AS cabinId, c.serial, l.price_neurons AS priceNeurons, l.listed_at AS listedAt, l.seller_owner_id=? AS own
          FROM noah_cabin_listings l JOIN noah_cabins c ON c.id=l.cabin_id
          WHERE c.family_key=? ORDER BY l.price_neurons, l.listed_at, l.cabin_id LIMIT 50`, owner, familyKey,
      ).all<{ cabinId: string; serial: number; priceNeurons: number; listedAt: number; own: number | null }>(),
      q(
        `SELECT t.price_neurons AS priceNeurons, t.first_sale AS firstSale, t.created_at AS createdAt, c.serial
          FROM noah_cabin_trades t LEFT JOIN noah_cabins c ON c.id=t.cabin_id
          WHERE t.family_key=? ORDER BY t.created_at DESC, t.rowid DESC LIMIT 20`, familyKey,
      ).all<{ priceNeurons: number; firstSale: number; createdAt: number; serial: number | null }>(),
      owner ? mine(familyKey, owner) : Promise.resolve(null),
    ]);
    return {
      series: head,
      sold: sold?.n ?? 0,
      listings: listings.results.map((row) => ({ cabinId: row.cabinId, serial: row.serial, priceNeurons: row.priceNeurons, listedAt: row.listedAt, own: row.own === 1 })),
      trades: trades.results.map((row) => ({ priceNeurons: row.priceNeurons, firstSale: row.firstSale === 1, createdAt: row.createdAt, serial: row.serial })),
      mine: held ? { cabinId: held.id, serial: held.serial, acquiredAt: held.acquiredAt, listedPrice: held.listedPrice, canListAt: held.acquiredAt + NOAH_CABIN_HOLD_MS } : null,
    };
  }

  async function createSeries(input: { familyKey: string; creator: string; supply: number; priceNeurons: number; perks: NoahCabinPerks; now: number }) {
    const result = await q(
      `INSERT INTO noah_cabin_series(family_key, creator_owner_id, supply, price_neurons, perks, state, created_at)
        VALUES (?, ?, ?, ?, ?, 'open', ?) ON CONFLICT(family_key) DO NOTHING`,
      input.familyKey, input.creator, input.supply, input.priceNeurons, JSON.stringify(input.perks), input.now,
    ).run();
    if (result.meta.changes !== 1) throw new NoahAgentError('この Agent の Cabin は、もうあります。数は後から増やせません。', 409);
    return series(input.familyKey);
  }

  /** 作った人だけが閉じる。閉じた後は、新しい売り買い・売りに出す事ができない。席の記録は残す。ニューロンは戻さない。 */
  async function close(familyKey: string, creator: string) {
    const [closed] = await db.batch([
      q("UPDATE noah_cabin_series SET state='closed' WHERE family_key=? AND creator_owner_id=? AND state='open'", familyKey, creator),
      q(
        `DELETE FROM noah_cabin_listings WHERE cabin_id IN (SELECT id FROM noah_cabins WHERE family_key=?)
          AND EXISTS(SELECT 1 FROM noah_cabin_series WHERE family_key=? AND state='closed')`, familyKey, familyKey,
      ),
    ]);
    if (closed.meta.changes !== 1) {
      const head = await series(familyKey);
      if (!head || head.creatorOwnerId !== creator) throw new NoahAgentError('見つかりません。', 404);
    }
    return series(familyKey);
  }

  /**
   * 1 回の売り買いの batch を流す。D1 の batch は 1 つの取引なので、1 つの文が落ちると全部が戻る。
   * UNIQUE・CHECK にぶつかって落ちた時は（同時の買いなど）、500 にせず 409 にする（何も変わっていない）。
   */
  async function settle(statements: D1PreparedStatement[]) {
    try { return await db.batch(statements); } catch (error) {
      if (error instanceof Error && /constraint/iu.test(error.message)) throw new NoahAgentError('今は買えませんでした。読み直してください。', 409);
      throw error;
    }
  }

  /** 台帳の文: spend → 預かり口 → earn（人ごと）→ tank_in。spendOpId の行が、この batch で書けた時だけ、後ろが動く。 */
  function ledgerStatements(input: { tradeId: string; buyer: string; price: number; payouts: { ownerId: string; neurons: number }[]; tank: number; now: number }) {
    const ref = `cabin:${input.tradeId}`;
    const escrow = `cabin:${input.tradeId}`;
    const spendOpId = crypto.randomUUID();
    const spent = { sql: 'EXISTS(SELECT 1 FROM noah_compute_point_ops WHERE id=?)', bind: [spendOpId] as Bind[] };
    const statements: D1PreparedStatement[] = [
      ledger.opStatement(
        { id: spendOpId, owner: input.buyer, kind: 'spend', amount: input.price, ref, counterparty: input.tradeId, now: input.now },
        // 取引の行が在り、その席の行が買い手の持ち物として在る時だけ（席の無いまま、ニューロンだけが動く事を止める）。
        {
          sql: `EXISTS(SELECT 1 FROM noah_cabin_trades t JOIN noah_cabins c ON c.id=t.cabin_id
            WHERE t.id=? AND c.owner_id=t.buyer_owner_id)`,
          bind: [input.tradeId],
        },
      ),
      ...ledger.debitStatements(spendOpId, input.buyer, input.price, input.now),
      ...ledger.creditStatements(spendOpId, ledger.escrowLot(escrow, input.price, input.now)),
    ];
    for (const payout of input.payouts) {
      const opId = crypto.randomUUID();
      statements.push(
        ledger.opStatement({ id: opId, owner: payout.ownerId, kind: 'earn', amount: payout.neurons, ref, counterparty: input.tradeId, now: input.now }, spent),
        ...ledger.debitLotStatements(opId, escrow, payout.neurons),
        ...ledger.creditStatements(opId, ledger.earnedLot(payout.ownerId, payout.neurons, input.now)),
      );
    }
    if (input.tank > 0) {
      const opId = crypto.randomUUID();
      statements.push(
        ledger.opStatement({ id: opId, owner: POOL_SYSTEM.tank, kind: 'tank_in', amount: input.tank, ref, counterparty: input.tradeId, now: input.now }, spent),
        ...ledger.debitLotStatements(opId, escrow, input.tank),
        ...ledger.creditStatements(opId, {
          id: `tank:${config.cohort}:${jstMonthKey(input.now)}`, owner: POOL_SYSTEM.tank, source: 'pool', amount: input.tank,
          giftable: false, expiresAt: POOL_FOREVER, now: input.now,
        }),
      );
    }
    return statements;
  }

  /** 買えなかった理由を、読み直して決める（何も変わっていない事は、batch が保証する）。 */
  async function refusal(input: { familyKey: string; buyer: string; price: number; now: number; listing?: { cabinId: string; seller: string } }): Promise<never> {
    const head = await series(input.familyKey);
    if (!head) throw new NoahAgentError('見つかりません。', 404);
    if (head.state !== 'open') throw new NoahAgentError('この Agent の Cabin は、閉じています。', 409);
    if (await mine(input.familyKey, input.buyer)) throw new NoahAgentError('この Agent の Cabin は、1 人 1 つまでです。', 409);
    if (input.listing) {
      const listed = await q('SELECT seller_owner_id AS seller, price_neurons AS price FROM noah_cabin_listings WHERE cabin_id=?', input.listing.cabinId)
        .first<{ seller: string; price: number }>();
      if (!listed || listed.seller !== input.listing.seller) throw new NoahAgentError('この席は、もう売りに出ていません。', 409);
      if (listed.price !== input.price) throw new NoahAgentError('値段が変わりました。読み直してください。', 409);
    } else {
      if (head.priceNeurons !== input.price) throw new NoahAgentError('値段が変わりました。読み直してください。', 409);
      const sold = await q('SELECT COUNT(*) AS n FROM noah_cabins WHERE family_key=?', input.familyKey).first<{ n: number }>();
      if ((sold?.n ?? 0) >= head.supply) throw new NoahAgentError('Cabin は、全部売れました。', 409);
    }
    const have = await ledger.balance(input.buyer, input.now);
    if (have.total < input.price) throw new NoahAgentError('ニューロンが足りません。今ある残りだけで買えます。', 409);
    throw new NoahAgentError('今は買えませんでした。読み直してください。', 409);
  }

  /** 前に同じ依頼番号で買えていたら、その取引を返す。別の人・別の中身なら 409。 */
  async function replay(id: string, buyer: string, cabinOrFamily: { familyKey: string; cabinId?: string }, price: number) {
    const prior = await trade(id);
    if (!prior) return null;
    if (prior.buyerOwnerId !== buyer || prior.familyKey !== cabinOrFamily.familyKey || prior.priceNeurons !== price
      || (cabinOrFamily.cabinId !== undefined && prior.cabinId !== cabinOrFamily.cabinId)) throw new NoahAgentError('同じ依頼番号の内容を変更できません。', 409);
    return { trade: prior, already: true };
  }

  /**
   * 最初の売り（作った人から買う）。買い手が作った人の時は、自分に払うので、ニューロンは動かない（取引の行は書く。台帳の文は無い）。
   */
  async function buyFirst(input: { familyKey: string; buyer: string; priceNeurons: number; requestId: string; now: number }) {
    const id = await noahCabinTradeId(input.buyer, input.requestId);
    const again = await replay(id, input.buyer, { familyKey: input.familyKey }, input.priceNeurons);
    if (again) return again;
    const head = await series(input.familyKey);
    if (!head) throw new NoahAgentError('見つかりません。', 404);
    const self = head.creatorOwnerId === input.buyer;
    const split = noahCabinSplit({
      price: input.priceNeurons, firstSale: true, sellerId: head.creatorOwnerId, creatorId: head.creatorOwnerId,
      generations: self ? [] : await lineageOf(input.familyKey),
    });
    const creatorNeurons = self ? split.price : split.creatorNeurons;
    const lineageNeurons = self ? 0 : split.lineageNeurons;
    const funds = self ? { sql: '1', bind: [] as Bind[] } : ledger.fundsCond(input.buyer, split.price, input.now);
    const [made] = await settle([
      q(
        `INSERT INTO noah_cabin_trades(id, cabin_id, family_key, seller_owner_id, buyer_owner_id, price_neurons, creator_neurons, lineage_neurons, first_sale, created_at)
          SELECT ?, s.family_key || '#' || ((SELECT COUNT(*) FROM noah_cabins WHERE family_key=s.family_key) + 1), s.family_key, s.creator_owner_id, ?, ?, ?, ?, 1, ?
          FROM noah_cabin_series s
          WHERE s.family_key=? AND s.state='open' AND s.price_neurons=? AND s.creator_owner_id=?
            AND (SELECT COUNT(*) FROM noah_cabins WHERE family_key=s.family_key) < s.supply
            AND NOT EXISTS(SELECT 1 FROM noah_cabins WHERE family_key=s.family_key AND owner_id=?)
            AND ${funds.sql}
          ON CONFLICT(id) DO NOTHING`,
        id, input.buyer, split.price, creatorNeurons, lineageNeurons, input.now,
        input.familyKey, split.price, head.creatorOwnerId, input.buyer, ...funds.bind,
      ),
      // 席の行。通し番号は取引の行の席の id から取る。黙って飲むのは、同じ依頼の送り直し（同じ席の id）だけ。
      // 通し番号・1 人 1 つの UNIQUE にぶつかった時は、誤りを投げて batch の全部を取り消す（ニューロンだけ動く事は起きない）。
      q(
        `INSERT INTO noah_cabins(id, family_key, serial, owner_id, acquired_at)
          SELECT t.cabin_id, t.family_key, CAST(substr(t.cabin_id, length(t.family_key) + 2) AS INTEGER), t.buyer_owner_id, t.created_at
          FROM noah_cabin_trades t WHERE t.id=? AND t.first_sale=1
          ON CONFLICT(id) DO NOTHING`, id,
      ),
      ...(self ? [] : ledgerStatements({ tradeId: id, buyer: input.buyer, price: split.price, payouts: split.payouts, tank: split.tankNeurons, now: input.now })),
    ]);
    if (made.meta.changes === 1) return { trade: (await trade(id))!, already: false };
    const raced = await replay(id, input.buyer, { familyKey: input.familyKey }, input.priceNeurons);
    if (raced) return raced;
    return refusal({ familyKey: input.familyKey, buyer: input.buyer, price: input.priceNeurons, now: input.now });
  }

  /** 転売を買う。自分の席は買えない。 */
  async function buy(input: { cabinId: string; buyer: string; priceNeurons: number; requestId: string; now: number }) {
    const cabin = await q('SELECT family_key AS familyKey FROM noah_cabins WHERE id=?', input.cabinId).first<{ familyKey: string }>();
    if (!cabin) throw new NoahAgentError('見つかりません。', 404);
    const id = await noahCabinTradeId(input.buyer, input.requestId);
    const again = await replay(id, input.buyer, { familyKey: cabin.familyKey, cabinId: input.cabinId }, input.priceNeurons);
    if (again) return again;
    const [head, listed] = await Promise.all([
      series(cabin.familyKey),
      q('SELECT seller_owner_id AS seller FROM noah_cabin_listings WHERE cabin_id=?', input.cabinId).first<{ seller: string }>(),
    ]);
    if (!head) throw new NoahAgentError('見つかりません。', 404);
    if (!listed) throw new NoahAgentError('この席は、もう売りに出ていません。', 409);
    if (listed.seller === input.buyer) throw new NoahAgentError('自分の席は、買えません。', 409);
    const split = noahCabinSplit({
      price: input.priceNeurons, firstSale: false, sellerId: listed.seller, creatorId: head.creatorOwnerId,
      generations: await lineageOf(cabin.familyKey),
    });
    const funds = ledger.fundsCond(input.buyer, split.price, input.now);
    const [made] = await settle([
      q(
        `INSERT INTO noah_cabin_trades(id, cabin_id, family_key, seller_owner_id, buyer_owner_id, price_neurons, creator_neurons, lineage_neurons, first_sale, created_at)
          SELECT ?, c.id, c.family_key, l.seller_owner_id, ?, l.price_neurons, ?, ?, 0, ?
          FROM noah_cabin_listings l JOIN noah_cabins c ON c.id=l.cabin_id JOIN noah_cabin_series s ON s.family_key=c.family_key
          WHERE l.cabin_id=? AND l.price_neurons=? AND l.seller_owner_id=? AND c.owner_id=l.seller_owner_id AND l.seller_owner_id<>?
            AND s.state='open' AND s.creator_owner_id=?
            AND NOT EXISTS(SELECT 1 FROM noah_cabins WHERE family_key=c.family_key AND owner_id=?)
            AND ${funds.sql}
          ON CONFLICT(id) DO NOTHING`,
        id, input.buyer, split.creatorNeurons, split.lineageNeurons, input.now,
        input.cabinId, split.price, listed.seller, input.buyer, head.creatorOwnerId, input.buyer, ...funds.bind,
      ),
      // 持ち主が売り手のままの時だけ替える（2 回目は何もしない）。
      q(
        `UPDATE noah_cabins SET owner_id=?, acquired_at=? WHERE id=? AND owner_id=?
          AND EXISTS(SELECT 1 FROM noah_cabin_trades WHERE id=? AND buyer_owner_id=? AND created_at=?)`,
        input.buyer, input.now, input.cabinId, listed.seller, id, input.buyer, input.now,
      ),
      q(
        `DELETE FROM noah_cabin_listings WHERE cabin_id=? AND seller_owner_id=?
          AND EXISTS(SELECT 1 FROM noah_cabins WHERE id=? AND owner_id=?)`,
        input.cabinId, listed.seller, input.cabinId, input.buyer,
      ),
      ...ledgerStatements({ tradeId: id, buyer: input.buyer, price: split.price, payouts: split.payouts, tank: split.tankNeurons, now: input.now }),
    ]);
    if (made.meta.changes === 1) return { trade: (await trade(id))!, already: false };
    const raced = await replay(id, input.buyer, { familyKey: cabin.familyKey, cabinId: input.cabinId }, input.priceNeurons);
    if (raced) return raced;
    return refusal({ familyKey: cabin.familyKey, buyer: input.buyer, price: input.priceNeurons, now: input.now, listing: { cabinId: input.cabinId, seller: listed.seller } });
  }

  /** 売りに出す（値段を変える時も同じ）。買ってから 30 日は、売りに出せない。 */
  async function list(input: { cabinId: string; seller: string; priceNeurons: number; now: number }) {
    const result = await q(
      `INSERT INTO noah_cabin_listings(cabin_id, seller_owner_id, price_neurons, listed_at)
        SELECT c.id, c.owner_id, ?, ? FROM noah_cabins c JOIN noah_cabin_series s ON s.family_key=c.family_key
        WHERE c.id=? AND c.owner_id=? AND c.acquired_at<=? AND s.state='open'
        ON CONFLICT(cabin_id) DO UPDATE SET price_neurons=excluded.price_neurons, listed_at=excluded.listed_at
          WHERE noah_cabin_listings.seller_owner_id=excluded.seller_owner_id`,
      input.priceNeurons, input.now, input.cabinId, input.seller, input.now - NOAH_CABIN_HOLD_MS,
    ).run();
    if (result.meta.changes === 1) return { ok: true };
    const cabin = await q(
      'SELECT c.owner_id AS owner, c.acquired_at AS acquiredAt, s.state FROM noah_cabins c JOIN noah_cabin_series s ON s.family_key=c.family_key WHERE c.id=?',
      input.cabinId,
    ).first<{ owner: string | null; acquiredAt: number; state: string }>();
    if (!cabin || cabin.owner !== input.seller) throw new NoahAgentError('見つかりません。', 404);
    if (cabin.state !== 'open') throw new NoahAgentError('この Agent の Cabin は、閉じています。', 409);
    throw new NoahAgentError('買ってから 30 日は、売りに出せません。', 409);
  }

  async function unlist(input: { cabinId: string; seller: string }) {
    await q('DELETE FROM noah_cabin_listings WHERE cabin_id=? AND seller_owner_id=?', input.cabinId, input.seller).run();
    return { ok: true };
  }

  /** 範囲の門（lib/noah-cloud-api.ts）が読む: この人が、どれかの家族の鍵で持っている席と、その物差し。 */
  async function holding(owner: string, familyKeys: readonly string[]) {
    if (!familyKeys.length) return null;
    const row = await q(
      `SELECT s.perks FROM noah_cabins c JOIN noah_cabin_series s ON s.family_key=c.family_key
        WHERE c.owner_id=? AND c.family_key IN (SELECT value FROM json_each(?)) ORDER BY c.acquired_at LIMIT 1`,
      owner, JSON.stringify(familyKeys.slice(0, 20)),
    ).first<{ perks: string }>();
    return row ? { perks: JSON.parse(row.perks) as NoahCabinPerks } : null;
  }

  return { series, board, createSeries, close, buyFirst, buy, list, unlist, holding, trade, ledger };
}
export type NoahCabinStore = ReturnType<typeof createNoahCabinStore>;
