import { NoahAgentError, noahSha256 } from './noah-agent-upload.ts';
import {
  POOL_FOREVER,
  POOL_SYSTEM,
  jstMonthEnd,
  jstMonthKey,
  jstMonthStart,
  type PoolConfig,
} from './noah-compute-pool-config.ts';

// The points ledger of the shared compute pool.
//
// - A "lot" holds points of one origin with one expiry. Spending takes the lot that
//   expires first.
// - An "op" is one business operation with an idempotency key (cohort, owner, kind, ref).
// - An "entry" is one signed change of one lot made by one op. Entries are only added.
// - Every statement of an op runs in ONE D1 batch. Later statements are guarded by
//   "the op row of this batch exists", so a replay or a failed precondition changes nothing.
// Invariants (checked by audit()): lot.remaining = sum of its entries; transfers sum to
// zero; total remaining = issued (grant, mint) - destroyed (expire).

type Database = Pick<D1Database, 'prepare' | 'batch'>;
type Bind = string | number | null;
export type PointOpKind =
  | 'grant'
  | 'mint'
  | 'spend'
  | 'earn'
  | 'fee'
  | 'refund'
  | 'gift'
  | 'redeem'
  | 'gift_return'
  | 'tank_in'
  | 'tank_out'
  | 'expire';
export type PointSource =
  | 'base'
  | 'starter'
  | 'earned'
  | 'gift'
  | 'tank'
  | 'refund'
  | 'escrow'
  | 'pool';
type Cond = { sql: string; bind: Bind[] };
type Op = {
  id: string;
  owner: string;
  kind: PointOpKind;
  amount: number;
  ref: string;
  counterparty?: string | null;
  now: number;
};
type Credit = {
  id: string;
  owner: string;
  source: PointSource;
  amount: number;
  giftable: boolean;
  expiresAt: number;
  now: number;
};

const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const OP_EXISTS = 'EXISTS(SELECT 1 FROM noah_compute_point_ops WHERE id=?)';
const hash = (text: string) => noahSha256(new TextEncoder().encode(text));

export function wholePoints(value: unknown, min: number, max: number) {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  )
    throw new NoahAgentError(
      `計算枠は${min}〜${max}の整数で指定してください。`,
    );
  return value;
}

/** 16 characters of Crockford base32 = 80 bits, shown as XXXX-XXXX-XXXX-XXXX. */
export function newGiftCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const raw = Array.from(bytes, (b) => CODE_ALPHABET[b & 31]).join('');
  return raw.replace(/(.{4})(?=.)/g, '$1-');
}
export function readGiftCode(value: unknown) {
  if (typeof value !== 'string' || value.length > 40) return null;
  // Crockford: letters that look like digits are read as the digit.
  const raw = value
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0');
  return /^[0-9A-HJKMNP-TV-Z]{16}$/.test(raw) ? raw : null;
}

export function createPointsLedger(db: Database, config: PoolConfig) {
  const cohort = config.cohort;
  const q = (sql: string, ...bind: Bind[]) => db.prepare(sql).bind(...bind);

  // ---- statement builders (compose them into one batch) ----
  function opStatement(op: Op, cond: Cond = { sql: '1', bind: [] }) {
    return q(
      `INSERT INTO noah_compute_point_ops(id,cohort,owner_scope,kind,amount,ref,counterparty,created_at)
      SELECT ?,?,?,?,?,?,?,? WHERE ${cond.sql}
      ON CONFLICT(cohort,owner_scope,kind,ref) DO NOTHING`,
      op.id,
      cohort,
      op.owner,
      op.kind,
      op.amount,
      op.ref,
      op.counterparty ?? null,
      op.now,
      ...cond.bind,
    );
  }
  const spendable = (giftableOnly: boolean) =>
    `cohort=? AND owner_scope=? AND remaining>0 AND expires_at>?${giftableOnly ? ' AND giftable=1' : ''}`;
  function fundsCond(
    owner: string,
    amount: number,
    now: number,
    giftableOnly = false,
  ): Cond {
    return {
      sql: `(SELECT COALESCE(SUM(remaining),0) FROM noah_compute_point_lots WHERE ${spendable(giftableOnly)})>=?`,
      bind: [cohort, owner, now, amount],
    };
  }
  /** Take `amount` from the owner's lots, earliest expiry first. No-op unless the op exists. */
  function debitStatements(
    opId: string,
    owner: string,
    amount: number,
    now: number,
    giftableOnly = false,
  ) {
    return [
      q(
        `INSERT INTO noah_compute_point_entries(op_id,lot_id,delta)
        SELECT ?,id,-take FROM (
          SELECT id,min(remaining,?-COALESCE(SUM(remaining) OVER (
            ORDER BY expires_at,id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0)) AS take
          FROM noah_compute_point_lots WHERE ${spendable(giftableOnly)}
        ) WHERE take>0 AND ${OP_EXISTS}`,
        opId,
        amount,
        cohort,
        owner,
        now,
        opId,
      ),
      applyStatement(opId),
    ];
  }
  /** Apply every entry of the op to its lot. Call once, before adding credit entries. */
  function applyStatement(opId: string) {
    return q(
      `UPDATE noah_compute_point_lots SET remaining=remaining+(
        SELECT e.delta FROM noah_compute_point_entries e
        WHERE e.op_id=? AND e.lot_id=noah_compute_point_lots.id)
      WHERE id IN (SELECT lot_id FROM noah_compute_point_entries WHERE op_id=?)`,
      opId,
      opId,
    );
  }
  /** Take `amount` from one named lot (an escrow lot). The CHECK on remaining stops overdrafts. */
  function debitLotStatements(opId: string, lotId: string, amount: number) {
    return [
      q(
        `INSERT INTO noah_compute_point_entries(op_id,lot_id,delta) SELECT ?,?,? WHERE ${OP_EXISTS}`,
        opId,
        lotId,
        -amount,
        opId,
      ),
      q(
        `UPDATE noah_compute_point_lots SET remaining=remaining-? WHERE id=? AND ${OP_EXISTS}`,
        amount,
        lotId,
        opId,
      ),
    ];
  }
  /** Add points to a lot, creating it or topping up an aggregated one. No-op unless the op exists. */
  function creditStatements(opId: string, lot: Credit) {
    return [
      q(
        `INSERT INTO noah_compute_point_lots(id,cohort,owner_scope,source,amount,remaining,giftable,expires_at,created_at)
        SELECT ?,?,?,?,?,?,?,?,? WHERE ${OP_EXISTS}
        ON CONFLICT(id) DO UPDATE SET amount=amount+excluded.amount,remaining=remaining+excluded.amount`,
        lot.id,
        cohort,
        lot.owner,
        lot.source,
        lot.amount,
        lot.amount,
        Number(lot.giftable),
        lot.expiresAt,
        lot.now,
        opId,
      ),
      q(
        `INSERT INTO noah_compute_point_entries(op_id,lot_id,delta) SELECT ?,?,? WHERE ${OP_EXISTS}`,
        opId,
        lot.id,
        lot.amount,
        opId,
      ),
    ];
  }
  const escrowLot = (id: string, amount: number, now: number): Credit => ({
    id,
    owner: POOL_SYSTEM.escrow,
    source: 'escrow',
    amount,
    giftable: false,
    expiresAt: POOL_FOREVER,
    now,
  });
  function earnedLot(owner: string, amount: number, now: number): Credit {
    const day = Math.floor(now / 86_400_000);
    return {
      id: `earned:${cohort}:${owner}:${day}`,
      owner,
      source: 'earned',
      amount,
      giftable: true,
      expiresAt: (day + 1 + config.earnedDays) * 86_400_000,
      now,
    };
  }
  function treasuryLot(amount: number, now: number): Credit {
    return {
      id: `treasury:${cohort}:${jstMonthKey(now)}`,
      owner: POOL_SYSTEM.treasury,
      source: 'pool',
      amount,
      giftable: false,
      expiresAt: POOL_FOREVER,
      now,
    };
  }
  async function findOp(owner: string, kind: PointOpKind, ref: string) {
    return q(
      'SELECT id,amount,created_at AS createdAt FROM noah_compute_point_ops WHERE cohort=? AND owner_scope=? AND kind=? AND ref=?',
      cohort,
      owner,
      kind,
      ref,
    ).first<{ id: string; amount: number; createdAt: number }>();
  }
  function replayed(prior: { amount: number }, amount: number) {
    if (prior.amount !== amount)
      throw new NoahAgentError('同じ番号の内容を変更できません。', 409);
  }

  // ---- reads ----
  async function balance(owner: string, now: number) {
    const rows = await q(
      `SELECT source,giftable,remaining,expires_at AS expiresAt FROM noah_compute_point_lots
      WHERE cohort=? AND owner_scope=? AND remaining>0 AND expires_at>? ORDER BY expires_at,id LIMIT 200`,
      cohort,
      owner,
      now,
    ).all<{
      source: PointSource;
      giftable: number;
      remaining: number;
      expiresAt: number;
    }>();
    const sources: Partial<Record<PointSource, number>> = {};
    let total = 0,
      giftable = 0;
    const groups = new Map<
      string,
      {
        source: PointSource;
        giftable: boolean;
        expiresAt: number;
        amount: number;
      }
    >();
    for (const row of rows.results) {
      total += row.remaining;
      if (row.giftable) giftable += row.remaining;
      sources[row.source] = (sources[row.source] ?? 0) + row.remaining;
      // Show one line per origin and expiry day.
      const day = Math.floor(row.expiresAt / 86_400_000);
      const key = `${row.source}/${row.giftable}/${day}`;
      const group = groups.get(key);
      if (group) group.amount += row.remaining;
      else
        groups.set(key, {
          source: row.source,
          giftable: !!row.giftable,
          expiresAt: row.expiresAt,
          amount: row.remaining,
        });
    }
    const lots = [...groups.values()];
    const monthEnd = jstMonthEnd(now);
    return {
      total,
      giftable,
      sources,
      expiringThisMonth: lots
        .filter((lot) => lot.expiresAt <= monthEnd)
        .reduce((sum, lot) => sum + lot.amount, 0),
      lots: lots.slice(0, 24),
    };
  }
  async function history(owner: string, limit = 30) {
    const rows = await q(
      `SELECT kind,amount,created_at AS at FROM noah_compute_point_ops
      WHERE cohort=? AND owner_scope=? ORDER BY created_at DESC,rowid DESC LIMIT ?`,
      cohort,
      owner,
      limit,
    ).all<{ kind: PointOpKind; amount: number; at: number }>();
    return rows.results;
  }

  // ---- issuance ----
  function mintWithinDailyCap(amount: number, now: number, company: boolean): Cond {
    return {
      sql: `(SELECT COALESCE(SUM(amount),0) FROM noah_compute_point_ops
        WHERE cohort=? AND kind='mint' AND owner_scope${company ? '=' : '<>'}? AND created_at>=?)+?<=?`,
      bind: [cohort, POOL_SYSTEM.company, now - 86_400_000, amount, company ? config.companyMintDaily : config.mintDailyCap],
    };
  }

  async function grant(input: {
    owner: string;
    amount: number;
    source: 'base' | 'starter';
    ref: string;
    giftable: boolean;
    expiresAt: number;
    now: number;
  }) {
    if (input.amount <= 0) return false;
    const id = crypto.randomUUID();
    const [op] = await db.batch([
      opStatement({
        id,
        owner: input.owner,
        kind: 'grant',
        amount: input.amount,
        ref: input.ref,
        now: input.now,
      }),
      ...creditStatements(id, {
        id: `grant:${id}`,
        owner: input.owner,
        source: input.source,
        amount: input.amount,
        giftable: input.giftable,
        expiresAt: input.expiresAt,
        now: input.now,
      }),
    ]);
    return op.meta.changes === 1;
  }

  /**
   * 会社が出す賞の計算枠（作業票 287 の予測の賞）。操作は発行（grant）なので、audit() の 3 つ目の式に入る。
   * 口は「もらった枠」と同じ性質: 出どころ gift・送れない（giftable=0。おすそわけにもタンクにも入らない）・期限は expiresAt。
   * 同じ持ち主・同じ ref の操作は 1 回だけ（表の UNIQUE）。cond が偽の時も何も書かない。
   * 呼ぶ側が、ほかの文と 1 つの batch にまとめる（文の組み立てだけを返す）。
   */
  function awardStatements(
    input: { id: string; owner: string; amount: number; ref: string; expiresAt: number; now: number },
    cond: Cond = { sql: '1', bind: [] },
  ) {
    wholePoints(input.amount, 1, 10_000_000);
    return [
      opStatement({ id: input.id, owner: input.owner, kind: 'grant', amount: input.amount, ref: input.ref, now: input.now }, cond),
      ...creditStatements(input.id, {
        id: `award:${input.id}`,
        owner: input.owner,
        source: 'gift',
        amount: input.amount,
        giftable: false,
        expiresAt: input.expiresAt,
        now: input.now,
      }),
    ];
  }

  // ---- gifts ----
  async function giftCreate(
    owner: string,
    amount: number,
    requestId: string,
    now: number,
  ) {
    wholePoints(amount, config.giftMin, config.giftMaxPerGift);
    const id = crypto.randomUUID(),
      code = newGiftCode(),
      codeExpiresAt = Math.min(now + config.giftCodeMs, jstMonthEnd(now));
    const funds = fundsCond(owner, amount, now, true);
    const [op] = await db.batch([
      opStatement(
        { id, owner, kind: 'gift', amount, ref: requestId, now },
        {
          sql: `${funds.sql} AND (SELECT COALESCE(SUM(amount),0) FROM noah_compute_point_gifts
            WHERE cohort=? AND sender_scope=? AND created_at>=? AND status<>'returned')+?<=?`,
          bind: [
            ...funds.bind,
            cohort,
            owner,
            jstMonthStart(now),
            amount,
            config.giftMonthlyCap,
          ],
        },
      ),
      ...debitStatements(id, owner, amount, now, true),
      ...creditStatements(id, escrowLot(`gift:${id}`, amount, now)),
      q(
        `INSERT INTO noah_compute_point_gifts(id,cohort,sender_scope,code_hash,amount,created_at,code_expires_at,status)
        SELECT ?,?,?,?,?,?,?,'open' WHERE ${OP_EXISTS}`,
        id,
        cohort,
        owner,
        await hash(readGiftCode(code)!),
        amount,
        now,
        codeExpiresAt,
        id,
      ),
    ]);
    if (op.meta.changes === 1)
      return { giftId: id, code, amount, codeExpiresAt };
    const prior = await findOp(owner, 'gift', requestId);
    if (prior) {
      replayed(prior, amount);
      // The code is shown once. A lost reply is recovered by cancelling the open gift.
      return { giftId: prior.id, code: null, amount, codeExpiresAt: null };
    }
    const have = await balance(owner, now);
    if (have.giftable < amount)
      throw new NoahAgentError(
        '送れる計算枠が足りません。もらった枠・タンクから出した枠・はじめの枠は送れません。',
        409,
      );
    throw new NoahAgentError(
      `今月おすそわけできる上限（${config.giftMonthlyCap}）を超えます。`,
      429,
    );
  }

  async function giftRedeem(owner: string, codeText: unknown, now: number) {
    const code = readGiftCode(codeText);
    if (!code)
      throw new NoahAgentError('おすそわけコードを確認してください。', 400);
    const gift = await q(
      `SELECT id,sender_scope AS sender,amount,status,code_expires_at AS codeExpiresAt,receiver_scope AS receiver
      FROM noah_compute_point_gifts WHERE code_hash=? AND cohort=?`,
      await hash(code),
      cohort,
    ).first<{
      id: string;
      sender: string;
      amount: number;
      status: string;
      codeExpiresAt: number;
      receiver: string | null;
    }>();
    if (!gift)
      throw new NoahAgentError('おすそわけコードが見つかりません。', 404);
    const expiresAt = jstMonthEnd(now, 1);
    if (gift.status === 'redeemed' && gift.receiver === owner)
      return { amount: gift.amount, expiresAt, already: true };
    if (gift.sender === owner)
      throw new NoahAgentError(
        '自分で作ったおすそわけは受け取れません。取り消すと元の枠に戻ります。',
        409,
      );
    if (gift.status !== 'open' || gift.codeExpiresAt <= now)
      throw new NoahAgentError(
        'このおすそわけコードは期限切れか、使用済みです。',
        410,
      );
    const id = crypto.randomUUID();
    const [claimed] = await db.batch([
      q(
        `UPDATE noah_compute_point_gifts SET status='redeemed',receiver_scope=?,closed_at=?
        WHERE id=? AND status='open' AND code_expires_at>? AND sender_scope<>?`,
        owner,
        now,
        gift.id,
        now,
        owner,
      ),
      opStatement(
        {
          id,
          owner,
          kind: 'redeem',
          amount: gift.amount,
          ref: gift.id,
          counterparty: gift.sender,
          now,
        },
        {
          sql: `EXISTS(SELECT 1 FROM noah_compute_point_gifts WHERE id=? AND status='redeemed' AND receiver_scope=?)`,
          bind: [gift.id, owner],
        },
      ),
      ...debitLotStatements(id, `gift:${gift.id}`, gift.amount),
      ...creditStatements(id, {
        id: `giftin:${gift.id}`,
        owner,
        source: 'gift',
        amount: gift.amount,
        giftable: false,
        expiresAt,
        now,
      }),
    ]);
    if (claimed.meta.changes === 1)
      return { amount: gift.amount, expiresAt, already: false };
    // A second tap by the same person may have won the race: that is still a success.
    const again = await q(
      'SELECT receiver_scope AS receiver FROM noah_compute_point_gifts WHERE id=?',
      gift.id,
    ).first<{ receiver: string | null }>();
    if (again?.receiver === owner)
      return { amount: gift.amount, expiresAt, already: true };
    throw new NoahAgentError(
      'このおすそわけコードは期限切れか、使用済みです。',
      410,
    );
  }

  /** Give an open gift back to its sender: on the sender's request, or after the code expired. */
  async function giftReturn(owner: string | null, giftId: string, now: number) {
    const gift = await q(
      `SELECT sender_scope AS sender,amount,status,code_expires_at AS codeExpiresAt
      FROM noah_compute_point_gifts WHERE id=? AND cohort=?`,
      giftId,
      cohort,
    ).first<{
      sender: string;
      amount: number;
      status: string;
      codeExpiresAt: number;
    }>();
    if (!gift || (owner !== null && gift.sender !== owner))
      throw new NoahAgentError('おすそわけが見つかりません。', 404);
    if (gift.status === 'returned') return { ok: true, amount: gift.amount };
    if (gift.status !== 'open' || (owner === null && gift.codeExpiresAt > now))
      throw new NoahAgentError(
        'このおすそわけは受け取り済みのため、取り消せません。',
        409,
      );
    const id = crypto.randomUUID();
    const [closed] = await db.batch([
      q(
        `UPDATE noah_compute_point_gifts SET status='returned',closed_at=? WHERE id=? AND status='open'`,
        now,
        giftId,
      ),
      opStatement(
        {
          id,
          owner: gift.sender,
          kind: 'gift_return',
          amount: gift.amount,
          ref: giftId,
          now,
        },
        {
          sql: `EXISTS(SELECT 1 FROM noah_compute_point_gifts WHERE id=? AND status='returned' AND closed_at=?)`,
          bind: [giftId, now],
        },
      ),
      // Reverse the sender's own entries of the gift op, lot by lot. An already expired
      // lot gets its points back and stays expired: a gift cannot extend an expiry.
      q(
        `INSERT INTO noah_compute_point_entries(op_id,lot_id,delta)
        SELECT ?,lot_id,-delta FROM noah_compute_point_entries WHERE op_id=? AND ${OP_EXISTS}`,
        id,
        giftId,
        id,
      ),
      applyStatement(id),
    ]);
    if (closed.meta.changes !== 1)
      throw new NoahAgentError(
        'このおすそわけは受け取り済みのため、取り消せません。',
        409,
      );
    return { ok: true, amount: gift.amount };
  }

  async function gifts(owner: string) {
    const rows = await q(
      `SELECT id,amount,status,created_at AS createdAt,code_expires_at AS codeExpiresAt
      FROM noah_compute_point_gifts WHERE cohort=? AND sender_scope=? ORDER BY created_at DESC,rowid DESC LIMIT 20`,
      cohort,
      owner,
    ).all<{
      id: string;
      amount: number;
      status: 'open' | 'redeemed' | 'returned';
      createdAt: number;
      codeExpiresAt: number;
    }>();
    return rows.results;
  }

  // ---- shared tank ----
  async function tankDeposit(
    owner: string,
    amount: number,
    requestId: string,
    now: number,
  ) {
    wholePoints(amount, config.tankMin, config.giftMaxPerGift);
    const id = crypto.randomUUID();
    const [op] = await db.batch([
      opStatement(
        { id, owner, kind: 'tank_in', amount, ref: requestId, now },
        fundsCond(owner, amount, now, true),
      ),
      ...debitStatements(id, owner, amount, now, true),
      ...creditStatements(id, {
        id: `tank:${cohort}:${jstMonthKey(now)}`,
        owner: POOL_SYSTEM.tank,
        source: 'pool',
        amount,
        giftable: false,
        expiresAt: POOL_FOREVER,
        now,
      }),
    ]);
    if (op.meta.changes === 1) return { ok: true, amount };
    const prior = await findOp(owner, 'tank_in', requestId);
    if (prior) {
      replayed(prior, amount);
      return { ok: true, amount };
    }
    throw new NoahAgentError(
      'タンクに入れられる計算枠が足りません。もらった枠・タンクから出した枠・はじめの枠は入れられません。',
      409,
    );
  }

  async function tank(owner: string, now: number) {
    const [stock, used] = await Promise.all([
      q(
        `SELECT COALESCE(SUM(remaining),0) AS n FROM noah_compute_point_lots WHERE cohort=? AND owner_scope=? AND remaining>0`,
        cohort,
        POOL_SYSTEM.tank,
      ).first<{ n: number }>(),
      q(
        `SELECT COALESCE(SUM(amount),0) AS n FROM noah_compute_point_ops
        WHERE cohort=? AND owner_scope=? AND kind='tank_out' AND created_at>=?`,
        cohort,
        owner,
        jstMonthStart(now),
      ).first<{ n: number }>(),
    ]);
    return {
      stock: stock?.n ?? 0,
      withdrawnThisMonth: used?.n ?? 0,
      monthlyCap: config.tankMonthlyCap,
      needBelow: config.tankNeedBelow,
      min: config.tankMin,
    };
  }

  async function tankWithdraw(
    owner: string,
    amount: number,
    requestId: string,
    now: number,
  ) {
    wholePoints(amount, config.tankMin, config.tankMonthlyCap);
    const id = crypto.randomUUID();
    const stock = fundsCond(POOL_SYSTEM.tank, amount, now);
    const [op] = await db.batch([
      opStatement(
        { id, owner, kind: 'tank_out', amount, ref: requestId, now },
        {
          sql: `${stock.sql}
            AND (SELECT COALESCE(SUM(remaining),0) FROM noah_compute_point_lots WHERE ${spendable(false)})<?
            AND (SELECT COALESCE(SUM(amount),0) FROM noah_compute_point_ops
              WHERE cohort=? AND owner_scope=? AND kind='tank_out' AND created_at>=?)+?<=?`,
          bind: [
            ...stock.bind,
            cohort,
            owner,
            now,
            config.tankNeedBelow,
            cohort,
            owner,
            jstMonthStart(now),
            amount,
            config.tankMonthlyCap,
          ],
        },
      ),
      ...debitStatements(id, POOL_SYSTEM.tank, amount, now),
      ...creditStatements(id, {
        id: `tankout:${id}`,
        owner,
        source: 'tank',
        amount,
        giftable: false,
        expiresAt: jstMonthEnd(now, 1),
        now,
      }),
    ]);
    if (op.meta.changes === 1) return { ok: true, amount };
    const prior = await findOp(owner, 'tank_out', requestId);
    if (prior) {
      replayed(prior, amount);
      return { ok: true, amount };
    }
    const [mine, state] = await Promise.all([
      balance(owner, now),
      tank(owner, now),
    ]);
    if (mine.total >= config.tankNeedBelow)
      throw new NoahAgentError(
        `タンクから出せるのは、自分の残りが${config.tankNeedBelow}より少ない時だけです。`,
        409,
      );
    if (state.withdrawnThisMonth + amount > config.tankMonthlyCap)
      throw new NoahAgentError(
        `今月タンクから出せる上限（${config.tankMonthlyCap}）を超えます。`,
        429,
      );
    throw new NoahAgentError(
      'タンクの残りが足りません。誰かが入れるまで待ってください。',
      409,
    );
  }

  // ---- housekeeping ----
  /** Write off the owner's expired points so the journal shows where they went. */
  async function expire(owner: string, now: number) {
    const expired = `cohort=? AND owner_scope=? AND remaining>0 AND expires_at<=?`;
    const due = await q(
      `SELECT COALESCE(SUM(remaining),0) AS n FROM noah_compute_point_lots WHERE ${expired}`,
      cohort,
      owner,
      now,
    ).first<{ n: number }>();
    if (!due?.n) return 0;
    const id = crypto.randomUUID();
    const [op] = await db.batch([
      opStatement(
        { id, owner, kind: 'expire', amount: due.n, ref: id, now },
        {
          sql: `(SELECT COALESCE(SUM(remaining),0) FROM noah_compute_point_lots WHERE ${expired})=?`,
          bind: [cohort, owner, now, due.n],
        },
      ),
      q(
        `INSERT INTO noah_compute_point_entries(op_id,lot_id,delta)
        SELECT ?,id,-remaining FROM noah_compute_point_lots WHERE ${expired} AND ${OP_EXISTS}`,
        id,
        cohort,
        owner,
        now,
        id,
      ),
      applyStatement(id),
    ]);
    return op.meta.changes === 1 ? due.n : 0;
  }
  /** Return gifts whose code expired unredeemed. Bounded work per call. */
  async function returnExpiredGifts(
    now: number,
    owner: string | null = null,
    limit = 20,
  ) {
    const rows = await q(
      `SELECT id FROM noah_compute_point_gifts WHERE status='open' AND code_expires_at<=? AND cohort=?
      ${owner ? 'AND sender_scope=?' : ''} ORDER BY code_expires_at LIMIT ?`,
      now,
      cohort,
      ...(owner ? [owner] : []),
      limit,
    ).all<{ id: string }>();
    let returned = 0;
    for (const { id } of rows.results) {
      try {
        await giftReturn(null, id, now);
        returned++;
      } catch (error) {
        // Redeemed or returned by a concurrent request: nothing left to do for this gift.
        if (!(error instanceof NoahAgentError)) throw error;
      }
    }
    return returned;
  }

  async function audit() {
    const one = async (sql: string, ...bind: Bind[]) =>
      (await q(sql, ...bind).first<{ n: number }>())?.n ?? 0;
    const [remaining, entries, issued, destroyed, brokenLots, brokenOps] =
      await Promise.all([
        one(
          'SELECT COALESCE(SUM(remaining),0) AS n FROM noah_compute_point_lots WHERE cohort=?',
          cohort,
        ),
        one(
          `SELECT COALESCE(SUM(e.delta),0) AS n FROM noah_compute_point_entries e
          JOIN noah_compute_point_lots l ON l.id=e.lot_id WHERE l.cohort=?`,
          cohort,
        ),
        one(
          `SELECT COALESCE(SUM(amount),0) AS n FROM noah_compute_point_ops WHERE cohort=? AND kind IN ('grant','mint')`,
          cohort,
        ),
        one(
          `SELECT COALESCE(SUM(amount),0) AS n FROM noah_compute_point_ops WHERE cohort=? AND kind='expire'`,
          cohort,
        ),
        one(
          `SELECT count(*) AS n FROM noah_compute_point_lots l WHERE l.cohort=? AND l.remaining<>(
            SELECT COALESCE(SUM(delta),0) FROM noah_compute_point_entries WHERE lot_id=l.id)`,
          cohort,
        ),
        one(
          `SELECT count(*) AS n FROM noah_compute_point_ops o WHERE o.cohort=? AND (
            SELECT COALESCE(SUM(delta),0) FROM noah_compute_point_entries WHERE op_id=o.id)<>
            CASE WHEN o.kind IN ('grant','mint') THEN o.amount WHEN o.kind='expire' THEN -o.amount ELSE 0 END`,
          cohort,
        ),
      ]);
    return {
      remaining,
      entries,
      issued,
      destroyed,
      brokenLots,
      brokenOps,
      balanced:
        remaining === entries &&
        remaining === issued - destroyed &&
        brokenLots === 0 &&
        brokenOps === 0,
    };
  }

  return {
    config,
    // builders for the pool store
    opStatement,
    fundsCond,
    debitStatements,
    debitLotStatements,
    creditStatements,
    applyStatement,
    escrowLot,
    earnedLot,
    treasuryLot,
    findOp,
    mintWithinDailyCap,
    // account operations
    balance,
    history,
    grant,
    awardStatements,
    giftCreate,
    giftRedeem,
    giftReturn,
    gifts,
    tankDeposit,
    tankWithdraw,
    tank,
    expire,
    returnExpiredGifts,
    audit,
  };
}
export type PointsLedger = ReturnType<typeof createPointsLedger>;
