/**
 * 応援の保存（作業票 284）。お金の行は、アキラ決済の明細の行（kind='purchase'、detail に support）。この file は、応援の記録（noah_supports）と、お礼のニューロンを持つ。
 * - 上乗せ（W-noah-fees-5。R-noah-fees-06）: 応援する人が、決済の実費を上乗せで払う形を選べる。選んだ応援は、行の detail に surcharge と quote（押す前に見せた上乗せの額）を書き、
 *   同じ batch で、見せた額の「上乗せの行」を 1 つ置く（見せた合計が、そのまま月の上限に数えられる）。寄港日の明細を作る時に、アキラ決済の側が、まとめて 1 回の計算に置き換える。
 * - 返金（運営）: 応援の行と、その上乗せの行を、1 つのまとまりで返す（応援の番号からでも、どちらかの行の番号からでも同じ）。作った人は、受け取った額だけを返す。
 * - 行と応援の記録は、1 つの batch で書く（store.addLine の with）。月の上限の確かめも、同じ batch の中で行う（同時に 2 つ来ても、上限を超えない）。
 * - 請求が済んだ（行が paid）応援を charged にし、お礼のニューロンを計算枠の台帳に渡す（grant。出どころ pool。運営の口 pool:treasury から渡した印を counterparty に書く）。
 * - お礼は、1 人 1 日（日本の暦の日）NOAH_SUPPORT_THANKS_DAILY_CAP まで。超えた分は、次の日以降に残りを渡す。同じ日に 2 回呼んでも、1 回だけ（操作の ref が日ごとに 1 つ）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { akiraMonthOf } from './noah-akira.ts';
import { akiraSupportFeeRole, type NoahAkiraStore } from './noah-akira-store.ts';
import { createPointsLedger } from './noah-compute-points.ts';
import { POOL_SYSTEM, jstDayKey, type PoolConfig } from './noah-compute-pool-config.ts';
import { ownerScopeFor } from './owner-intent.ts';
import {
  NOAH_SUPPORT_FEE_LABEL, NOAH_SUPPORT_FEE_REF, NOAH_SUPPORT_MAX_MINOR, NOAH_SUPPORT_THANKS_DAILY_CAP, NOAH_SUPPORT_THANKS_REF,
  noahSupportFeeBps, noahSupportSurcharge, noahSupportThanksNeurons,
} from './noah-support.ts';

export type NoahSupportRow = {
  id: string; owner_id: string; family_key: string; creator_owner_id: string; amount_minor: number; line_id: string;
  state: 'pending' | 'charged' | 'cancelled'; thanks_neurons: number; thanks_given: number; thanks_at: number | null;
  created_at: number; settled_at: number | null;
};

/** 作った人を知る口。名義の記録が無い時に使う（lib/noah-title-market-facts.ts の maker と companyRun）。 */
export type NoahSupportFacts = { agent: (agentRef: string) => Promise<{ maker: string | null; companyRun: boolean }> } | null;

const DAY_MS = 86_400_000;
const JST_MS = 9 * 3_600_000;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
/** 応援の行（アキラ決済の行の中の、応援の印）。 */
const SUPPORT_LINE = "kind='purchase' AND json_extract(detail, '$.support')=1";
/** 返金していない応援（s は noah_supports）。返金は、応援の行の状態で見分ける（表の state は変えない）。 */
const NOT_REFUNDED = "NOT EXISTS (SELECT 1 FROM noah_akira_lines l WHERE l.id=s.line_id AND l.state='refunded')";
const SETTLE_BATCH = 50;
/** 1 回の settle で、続きの 50 件へ進む回数の上限（無限に回らない）。 */
const SETTLE_PAGES = 4;

function agentRefOf(value: unknown) {
  if (typeof value !== 'string') throw new NoahAgentError('Agent を確かめてください。', 400);
  const text = value.trim();
  if (text.length < 3 || text.length > 300) throw new NoahAgentError('Agent を確かめてください。', 400);
  return text;
}

function requestIdOf(value: unknown) {
  if (typeof value !== 'string' || !ID.test(value)) throw new NoahAgentError('応援の番号を確かめてください。', 400);
  return value;
}

function amountOf(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) throw new NoahAgentError('金額を確かめてください。', 400);
  if (value > NOAH_SUPPORT_MAX_MINOR) throw new NoahAgentError('1 回に応援できる額を超えています。', 409);
  return value;
}

/** 取り消した応援の番号の送り直し。画面も、同じ文を出す（components/noah-support-line.tsx）。 */
const CANCELLED = 'この応援は、取り消してあります。もう一度応援する時は、新しく押してください。';
/** 返金した応援の番号の送り直し。取り消した番号と同じ扱い。画面も、同じ文を出す。 */
const REFUNDED = 'この応援は、返金してあります。もう一度応援する時は、新しく押してください。';

/** 応援の行を返した後に、上乗せの行の返金が止まった時の、運営への文。もう一度押すと、残りの行だけを返す。 */
const FEE_LINE_LEFT = '応援の行は返しました。上乗せの行が残っています。もう一度押してください。';

/**
 * 行の返金の口（アキラ決済の側が渡す）。check は、その行を今返せるかを、何も書かずに確かめる（返せない時は 409 で理由を投げる）。
 * refund は、カードへ戻す所と、帳簿の取引。もう返した行は、何もしないで duplicate を真にする。
 */
export type NoahSupportRefundPort = {
  check: (lineId: string) => Promise<void>;
  refund: (lineId: string, actor: string) => Promise<{ duplicate: boolean }>;
};

type SupportMoneyLine = { id: string; kind: 'purchase'; state: string; statement_id: string | null; amount_minor: number; detail: string };

/** 日本の暦の日の始まり（UTC のミリ秒）。 */
function jstDayStart(ms: number) {
  return Math.floor((ms + JST_MS) / DAY_MS) * DAY_MS - JST_MS;
}

/** 上乗せの見え方。surcharge は、上乗せを選んだか。feeMinor は、今の上乗せの額（請求の前は見せた額、明細に入った後は割り当てた額）。 */
export type NoahSupportFee = { surcharge: boolean; feeMinor: number; refunded: boolean };

export function noahSupportView(row: NoahSupportRow, fee?: NoahSupportFee) {
  return {
    id: row.id, agentRef: row.family_key, amountMinor: row.amount_minor, state: row.state,
    thanksNeurons: row.thanks_neurons, thanksGiven: row.thanks_given, createdAt: row.created_at, settledAt: row.settled_at,
    ...(fee ? { surcharge: fee.surcharge, feeMinor: fee.feeMinor, refunded: fee.refunded } : {}),
  };
}

export function createNoahSupportStore(store: NoahAkiraStore, deps: {
  db: D1Database; now: () => number; facts?: NoahSupportFacts; pool?: PoolConfig | null;
}) {
  const { db } = deps;
  const realm = store.realm;
  const now = () => deps.now();
  const one = <T>(query: string, ...args: unknown[]) => db.prepare(query).bind(...args).first<T>();
  const all = async <T>(query: string, ...args: unknown[]) => (await db.prepare(query).bind(...args).all<T>()).results ?? [];
  const stmt = (query: string, ...args: unknown[]) => db.prepare(query).bind(...args);
  const ledger = deps.pool ? createPointsLedger(db, deps.pool) : null;

  async function ready() {
    const row = await one<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name='noah_supports'");
    return row?.name === 'noah_supports' && (await store.ready());
  }

  const byId = (id: string) => one<NoahSupportRow>('SELECT * FROM noah_supports WHERE id=?', id);

  /** 作った人。名義の記録が勝つ。無ければ、作った人の記録（会社が回す Agent と、作者の口が無い Agent は null）。 */
  async function creatorOf(agentRef: string): Promise<string | null> {
    const owner = await store.titleOwner(agentRef);
    if (owner) return owner;
    if (!deps.facts) return null;
    try {
      const facts = await deps.facts.agent(agentRef);
      return facts.companyRun ? null : facts.maker;
    } catch {
      return null;
    }
  }

  /** 応援の行（明細の行）と、生きている上乗せの行から、上乗せの見え方を読む。1 人の応援だけを渡す（その人の行だけを読む）。 */
  async function feesOf(ownerId: string, rows: readonly NoahSupportRow[]): Promise<Map<string, NoahSupportFee>> {
    const result = new Map<string, NoahSupportFee>();
    if (!rows.length) return result;
    const ids = JSON.stringify(rows.map(row => row.line_id));
    const lines = await all<{ id: string; kind: 'purchase'; state: string; amount_minor: number; detail: string }>(
      `SELECT id, kind, state, amount_minor, detail FROM noah_akira_lines WHERE realm=? AND owner_id=? AND ${SUPPORT_LINE} AND state<>'void'
        AND (id IN (SELECT value FROM json_each(?)) OR json_extract(detail, '$.supportFee') IN (SELECT value FROM json_each(?)))`,
      realm, ownerId, ids, ids,
    );
    const feeByBase = new Map<string, number>();
    for (const line of lines) {
      if (akiraSupportFeeRole(line) !== 'fee') continue;
      const base = String((JSON.parse(line.detail) as { supportFee: string }).supportFee);
      feeByBase.set(base, (feeByBase.get(base) ?? 0) + line.amount_minor);
    }
    for (const row of rows) {
      const line = lines.find(item => item.id === row.line_id);
      result.set(row.id, {
        surcharge: !!line && akiraSupportFeeRole(line) === 'base', feeMinor: feeByBase.get(row.line_id) ?? 0, refunded: line?.state === 'refunded',
      });
    }
    return result;
  }

  /** 1 つの応援の見え方（上乗せつき）。 */
  async function view(row: NoahSupportRow) {
    return noahSupportView(row, (await feesOf(row.owner_id, [row])).get(row.id));
  }

  /**
   * 応援する。surcharge が真の時は、決済の実費を上乗せで払う（W-noah-fees-5）。total は、画面が押す前に見せた合計（応援 + 上乗せ）。
   * 今の率で計算した合計と違う時は、受けない（見せた額と違う額を、請求しない）。同じ番号の送り直しは、率が変わっていても、前の応援を返す。
   */
  async function create(ownerId: string, input: { request: unknown; agentRef: unknown; amount: unknown; surcharge?: unknown; total?: unknown }) {
    const id = requestIdOf(input.request);
    const agentRef = agentRefOf(input.agentRef);
    const amountMinor = amountOf(input.amount);
    if (input.surcharge !== undefined && typeof input.surcharge !== 'boolean') throw new NoahAgentError('上乗せの選び方を確かめてください。', 400);
    if (input.total !== undefined && (typeof input.total !== 'number' || !Number.isSafeInteger(input.total) || input.total < 1)) {
      throw new NoahAgentError('合計の額を確かめてください。', 400);
    }
    const on = input.surcharge === true;
    const prior = await byId(id);
    if (prior) {
      const line = await store.lineByReference('purchase', `support:${id}`);
      const priorOn = !!line && akiraSupportFeeRole(line) === 'base';
      if (prior.owner_id !== ownerId || prior.family_key !== agentRef || prior.amount_minor !== amountMinor || priorOn !== on) {
        throw new NoahAgentError('同じ番号の応援が、違う内容であります。', 409);
      }
      // 取り消した応援と、返金した応援を「応援した」と答えない。返金は、応援の行の状態で見分ける（表の state は charged のまま）。
      if (prior.state === 'cancelled') throw new NoahAgentError(CANCELLED, 409);
      if (line?.state === 'refunded') throw new NoahAgentError(REFUNDED, 409);
      return { support: prior, duplicate: true };
    }
    // 押す前に見せた額の確かめ。上乗せが 0 になる時（率が 0・実費を会社が持つ決まり）は、上乗せを選べない。
    const quoteMinor = on ? noahSupportSurcharge(amountMinor, noahSupportFeeBps(store.rules)) : 0;
    if (on && quoteMinor === 0) throw new NoahAgentError('今は、決済の実費の上乗せを選べません。画面を更新して、もう一度確かめてください。', 409);
    if (on ? input.total !== amountMinor + quoteMinor : input.total !== undefined && input.total !== amountMinor) {
      throw new NoahAgentError('合計の額が変わりました。画面を更新して、もう一度確かめてください。', 409);
    }
    const creator = await creatorOf(agentRef);
    if (!creator) throw new NoahAgentError('この Agent は、作った人がいないため、応援できません。', 403);
    if (creator === ownerId) throw new NoahAgentError('自分の Agent は、応援できません。', 403);
    const me = await store.person(ownerId);
    if (me.capMinor === 0) throw new NoahAgentError('先に、後払いの月の上限を決めてください。', 409);
    const month = akiraMonthOf(now());
    const at = now();
    const thanks = noahSupportThanksNeurons(amountMinor);
    const feeLineId = crypto.randomUUID();
    const hasPartyMarks = on && (await one<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name='noah_akira_party_marks'"))?.name === 'noah_akira_party_marks';
    // 寄港日まで請求を待つ間は、まだ払っていない額と合わせて、月の上限まで（アキラ決済の行と同じ確かめ）。超える時は額を 0 にして、CHECK で batch ごと断る。
    const feeAmount = store.rules.portDayOnly ? `CASE WHEN ?2 + (
        SELECT COALESCE(SUM(amount_minor), 0) FROM noah_akira_lines WHERE realm=?7 AND owner_id=b.owner_id AND state IN ('open', 'billed') AND json_extract(detail, '$.contractDueAt') IS NULL
      ) <= COALESCE((SELECT monthly_cap_minor FROM noah_akira_people WHERE realm=?7 AND owner_id=b.owner_id), 0) THEN ?2 ELSE 0 END` : '?2';
    let result: Awaited<ReturnType<NoahAkiraStore['addLine']>>;
    try {
      result = await store.addLine({
        ownerId, kind: 'purchase', amountMinor, reference: `support:${id}`, label: '応援', month,
        creatorOwnerId: creator, agentRef, detail: on ? { support: true, surcharge: true, quote: quoteMinor } : { support: true },
      }, {
        with: (lineId, line) => [...(on ? [stmt(
          // 上乗せの行（押す前に見せた額）。作った人・Agent・仮の名義・率・実費の持ち方・月は、今入れた応援の行から写す。
          `INSERT INTO noah_akira_lines (id, realm, owner_id, kind, amount_minor, reference, label, month, creator_owner_id, agent_ref,
            title_trade_id, take_bps, psp_bearer, detail, state, created_at)
            SELECT ?1, b.realm, b.owner_id, b.kind, ${feeAmount}, ?3, ?4, b.month, b.creator_owner_id, b.agent_ref,
              b.title_trade_id, b.take_bps, b.psp_bearer, ?5, 'open', b.created_at
            FROM noah_akira_lines b WHERE b.id=?6 AND b.realm=?7 AND b.state='open'`,
          feeLineId, quoteMinor, `${NOAH_SUPPORT_FEE_REF}${lineId}:quote`, NOAH_SUPPORT_FEE_LABEL,
          JSON.stringify({ support: true, supportFee: lineId }), lineId, realm,
        ), ...(hasPartyMarks ? [stmt(
          `INSERT OR IGNORE INTO noah_akira_party_marks (realm, owner_id, line_id, kind, mark, active, observed_at)
            SELECT realm, owner_id, ?, kind, mark, active, observed_at FROM noah_akira_party_marks WHERE realm=? AND line_id=? AND kind='payment'`,
          feeLineId, realm, lineId,
        )] : [])] : []), stmt(
          // 月の上限: この月の、使った分の行と応援の行（今入れた行も含む）の合計が、その人の月の上限まで。超えたら額を 0 にして CHECK で batch ごと断る。
          `INSERT INTO noah_supports (id, owner_id, family_key, creator_owner_id, amount_minor, line_id, state, thanks_neurons, thanks_given, created_at)
            SELECT ?1, ?2, ?3, ?4, CASE WHEN (
              SELECT COALESCE(SUM(amount_minor), 0) FROM noah_akira_lines
               WHERE realm=?9 AND owner_id=?2 AND month=?10 AND state IN ('open', 'billed', 'paid')
                 AND COALESCE(json_extract(detail, '$.instant'), 0) = 0
                 AND (kind IN ('cloud_usage', 'agent_usage') OR (${SUPPORT_LINE}))
            ) <= COALESCE((SELECT monthly_cap_minor FROM noah_akira_people WHERE realm=?9 AND owner_id=?2), 0) THEN ?5 ELSE 0 END,
            ?6, 'pending', ?7, 0, ?8`,
          id, ownerId, agentRef, line.creatorOwnerId, amountMinor, lineId, thanks, at, realm, month,
        )],
      });
    } catch (error) {
      if (error instanceof Error && /CHECK constraint failed/iu.test(error.message)) {
        throw new NoahAgentError('後払いの月の上限を超えます。', 409);
      }
      throw error;
    }
    if (!result.ok) {
      if (result.reason === 'self_charge') throw new NoahAgentError('自分の Agent は、応援できません。', 403);
      if (result.reason === 'cap_exceeded') throw new NoahAgentError(store.rules.portDayOnly ? '後払いの月の上限を超えます。まだ払っていない分は、次の寄港日に請求します。' : '後払いの月の上限を超えます。', 409);
      throw new NoahAgentError('今は応援できません。支払い方法と月の上限を確かめてください。', 409);
    }
    const support = await byId(id);
    if (!support) throw new NoahAgentError('同じ番号の応援が、違う内容であります。', 409);
    if (support.state === 'cancelled') throw new NoahAgentError(CANCELLED, 409);
    return { support, duplicate: result.duplicate };
  }

  /** 取り消し。請求の手続き（明細）に入る前だけ。行を void にし、応援を cancelled にする（1 つの batch）。 */
  async function cancel(ownerId: string, input: { support: unknown }) {
    const id = requestIdOf(input.support);
    const row = await byId(id);
    if (!row || row.owner_id !== ownerId) throw new NoahAgentError('見つかりません。', 404);
    if (row.state === 'cancelled') return { support: row, duplicate: true };
    if (row.state === 'charged') throw new NoahAgentError('請求の後は、取り消せません。', 409);
    const at = now();
    await db.batch([
      stmt("UPDATE noah_akira_lines SET state='void', closed_at=?, close_reason='support_cancelled' WHERE id=? AND realm=? AND state='open'", at, row.line_id, realm),
      // 上乗せの行も、一緒に取り消す（応援の行が取り消せた時だけ）。
      stmt(
        `UPDATE noah_akira_lines SET state='void', closed_at=?, close_reason='support_cancelled'
          WHERE realm=? AND owner_id=? AND state='open' AND kind='purchase' AND json_extract(detail, '$.supportFee')=?
            AND EXISTS (SELECT 1 FROM noah_akira_lines b WHERE b.id=? AND b.state='void' AND b.close_reason='support_cancelled')`,
        at, realm, ownerId, row.line_id, row.line_id,
      ),
      stmt(
        `UPDATE noah_supports SET state='cancelled', settled_at=? WHERE id=? AND state='pending'
          AND EXISTS (SELECT 1 FROM noah_akira_lines WHERE id=? AND state='void' AND close_reason='support_cancelled')`,
        at, id, row.line_id,
      ),
    ]);
    const after = await byId(id);
    if (!after || after.state !== 'cancelled') throw new NoahAgentError('請求の手続きに入ったため、取り消せません。', 409);
    return { support: after, duplicate: false };
  }

  /** 請求が済んだ応援を charged にし、お礼のニューロンを渡す。何回呼んでも、同じ結果になる。 */
  async function settle() {
    const at = now();
    await db.prepare(
      `UPDATE noah_supports SET state='charged', settled_at=?,
          thanks_at=CASE WHEN thanks_neurons=0 THEN ? ELSE thanks_at END
        WHERE state='pending' AND line_id IN (SELECT id FROM noah_akira_lines WHERE realm=? AND state='paid')`,
    ).bind(at, at, realm).run();
    if (!ledger || !deps.pool) return { thanked: 0 };
    // 返金した応援は、お礼を止める印（thanks_at）がまだ付いていない間も、取らない。
    // 今日もう上限に当たった人の行は、取らない（その人の行が先頭を占めても、後ろの人が待たされない）。
    // 上限は、本人の範囲（ownerScopeFor。SQL では作れない）で数えるので、1 つの問い合わせでは外せない。
    // だから、取った 50 件で 1 件も渡せず、まだ後ろに行がある時は、上限に当たった人を外して、続きの 50 件へ進む（1 回の呼び出しで最大 SETTLE_PAGES 回）。
    const capped = new Set<string>();
    let after: { settledAt: number; id: string } | null = null;
    let thanked = 0;
    for (let page = 0; page < SETTLE_PAGES; page += 1) {
      const rows: NoahSupportRow[] = await all<NoahSupportRow>(
        `SELECT * FROM noah_supports s WHERE state='charged' AND thanks_at IS NULL AND ${NOT_REFUNDED}
            AND owner_id NOT IN (SELECT value FROM json_each(?))
            AND (? IS NULL OR settled_at > ? OR (settled_at = ? AND id > ?))
          ORDER BY settled_at, id LIMIT ?`,
        JSON.stringify([...capped]), after?.settledAt ?? null, after?.settledAt ?? null, after?.settledAt ?? null, after?.id ?? null, SETTLE_BATCH,
      );
      let given = 0;
      for (const row of rows) {
        if (capped.has(row.owner_id)) continue;
        const result = await giveThanks(row, at);
        given += result.given;
        if (result.capped) capped.add(row.owner_id);
      }
      thanked += given;
      const last = rows.at(-1);
      if (given > 0 || rows.length < SETTLE_BATCH || !last) break;
      after = { settledAt: Number(last.settled_at ?? 0), id: last.id };
    }
    return { thanked };
  }

  /** 1 つの応援のお礼を、今日の上限の中で渡す。渡した数と、その人が今日の上限に当たっているかを返す。 */
  async function giveThanks(row: NoahSupportRow, at: number): Promise<{ given: number; capped: boolean }> {
    if (!ledger || !deps.pool) return { given: 0, capped: false };
    const scope = await ownerScopeFor(row.owner_id);
    const cohort = deps.pool.cohort;
    const dayStart = jstDayStart(at);
    const ref = `${NOAH_SUPPORT_THANKS_REF}${row.id}:${jstDayKey(at)}`;
    const usedSql = `(SELECT COALESCE(SUM(amount), 0) FROM noah_compute_point_ops
      WHERE cohort=? AND owner_scope=? AND kind='grant' AND ref LIKE '${NOAH_SUPPORT_THANKS_REF}%' AND created_at>=?)`;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const used = Number((await one<{ n: number }>(`SELECT ${usedSql} AS n`, cohort, scope, dayStart))?.n ?? 0);
      if (used >= NOAH_SUPPORT_THANKS_DAILY_CAP) return { given: 0, capped: true };
      const give = Math.min(row.thanks_neurons - row.thanks_given, NOAH_SUPPORT_THANKS_DAILY_CAP - used);
      if (give <= 0) return { given: 0, capped: false };
      const opId = crypto.randomUUID();
      const [op] = await db.batch([
        ledger.opStatement(
          { id: opId, owner: scope, kind: 'grant', amount: give, ref, counterparty: POOL_SYSTEM.treasury, now: at },
          // 行を読んだ後に返金が入った応援には、書かない（お礼の数と、お礼を止める印も、そのまま残る）。
          { sql: `${usedSql} + ? <= ? AND NOT EXISTS (SELECT 1 FROM noah_akira_lines WHERE id=? AND state='refunded')`, bind: [cohort, scope, dayStart, give, NOAH_SUPPORT_THANKS_DAILY_CAP, row.line_id] },
        ),
        ...ledger.creditStatements(opId, {
          id: `support:${opId}`, owner: scope, source: 'pool', amount: give, giftable: false,
          expiresAt: at + deps.pool.earnedDays * DAY_MS, now: at,
        }),
        stmt(
          `UPDATE noah_supports SET thanks_given=thanks_given+?1, thanks_at=CASE WHEN thanks_given+?1>=thanks_neurons THEN ?2 ELSE NULL END
            WHERE id=?3 AND EXISTS (SELECT 1 FROM noah_compute_point_ops WHERE id=?4)`,
          give, at, row.id, opId,
        ),
      ]);
      if (op.meta.changes === 1) return { given: give, capped: used + give >= NOAH_SUPPORT_THANKS_DAILY_CAP };
      // 今日の分は、もう渡した（別の呼び出しが先に渡した）。
      if (await ledger.findOp(scope, 'grant', ref)) return { given: 0, capped: false };
      // 同じ人の別の応援が、同時に今日の上限を使った。数え直す。
    }
    return { given: 0, capped: false };
  }

  /**
   * その Agent の応援の合計・人数と、本人の合計（作業票 284 の 2.3）。合計の額は、使える範囲を広げる元になる（設計 6.2。門は作業票 285）。
   * 明細の行が返金・取り消しになった応援は、数えない（合計を、台帳の行と合わせる。W-company-capital-5）。
   */
  async function summary(agentRef: unknown, ownerId: string | null) {
    const ref = agentRefOf(agentRef);
    const live = `state IN ('pending', 'charged') AND NOT EXISTS (SELECT 1 FROM noah_akira_lines l
      WHERE l.id=noah_supports.line_id AND l.realm=? AND l.state IN ('refunded', 'void'))`;
    const total = await one<{ total: number; people: number }>(
      `SELECT COALESCE(SUM(amount_minor), 0) AS total, COUNT(DISTINCT owner_id) AS people FROM noah_supports WHERE family_key=? AND ${live}`,
      ref, realm,
    );
    const mine = ownerId ? await all<NoahSupportRow>(
      `SELECT * FROM noah_supports WHERE owner_id=? AND family_key=? AND ${live} ORDER BY created_at DESC, id LIMIT 20`,
      ownerId, ref, realm,
    ) : [];
    const creator = await creatorOf(ref);
    const fees = ownerId ? await feesOf(ownerId, mine) : new Map<string, NoahSupportFee>();
    return {
      agentRef: ref,
      totalMinor: Number(total?.total ?? 0),
      people: Number(total?.people ?? 0),
      mineMinor: mine.reduce((sum, row) => sum + row.amount_minor, 0),
      mine: mine.map(row => noahSupportView(row, fees.get(row.id))),
      canSupport: !!ownerId && !!creator && creator !== ownerId,
      reason: !creator ? 'no_creator' : ownerId && creator === ownerId ? 'own_agent' : null,
      maxMinor: NOAH_SUPPORT_MAX_MINOR,
      // 画面が、押す前に見せる額を計算する率（1 万分率）。0 の時は、上乗せを出さない。
      feeBps: noahSupportFeeBps(store.rules),
    };
  }

  const moneyLine = (id: string) => one<SupportMoneyLine>(
    `SELECT id, kind, state, statement_id, amount_minor, detail FROM noah_akira_lines WHERE id=? AND realm=? AND ${SUPPORT_LINE}`, id, realm,
  );

  /**
   * 応援の行と、その上乗せの行を、1 つのまとまりで返す。寄港日を待たない。同じ返金を 2 回送っても、1 回分。
   * 先に、返す行の全部を確かめる。1 つでも返せない時は、何も書かずに 409。行の返金の途中で決済の会社の答えが止まった時は、もう一度呼べば、残りの行から進む
   * （その間は、監査の J19 が 1 になる。上乗せの行で止まった時は、応援の行を返した事を、断りの文に書く）。
   * 応援の行を返した後に、応援の記録に、請求が済んだ印（まだ付いていなければ）を付け、まだ渡していないお礼を止める。渡した分は、そのまま。
   */
  async function refundPair(base: SupportMoneyLine, actor: string, port: NoahSupportRefundPort) {
    const fees = await all<SupportMoneyLine>(
      `SELECT id, kind, state, statement_id, amount_minor, detail FROM noah_akira_lines WHERE realm=? AND statement_id=? AND ${SUPPORT_LINE}
        AND json_extract(detail, '$.supportFee')=? AND state<>'void' ORDER BY id`,
      realm, base.statement_id, base.id,
    );
    const pair = [base, ...fees];
    for (const line of pair) if (line.state !== 'refunded') await port.check(line.id);
    let { duplicate } = await port.refund(base.id, actor);
    // 応援の行を返したら、すぐにお礼を止める（上乗せの行の返金が途中で止まっても、返した応援のお礼を渡さない）。応援の記録の表が無い DB では、行だけを返す。
    if ((await one<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name='noah_supports'"))?.name === 'noah_supports') {
      const at = now();
      await db.prepare(
        `UPDATE noah_supports SET state='charged', settled_at=COALESCE(settled_at, ?), thanks_at=COALESCE(thanks_at, ?) WHERE line_id=? AND state IN ('pending', 'charged')`,
      ).bind(at, at, base.id).run();
    }
    for (const line of fees) {
      try {
        if (!(await port.refund(line.id, actor)).duplicate) duplicate = false;
      } catch (error) {
        // ここでは、応援の行をもう返してある。断り（409）だけを、返した事が分かる文に替える。ほかの誤りは、そのまま投げる。
        if (error instanceof NoahAgentError && error.status === 409) throw new NoahAgentError(FEE_LINE_LEFT, 409);
        throw error;
      }
    }
    const feeMinor = fees.reduce((sum, line) => sum + line.amount_minor, 0);
    return { duplicate, refundedMinor: base.amount_minor + feeMinor, feeMinor };
  }

  /** 返金（運営。W-noah-fees-5）。応援の番号から。請求の前の応援は、返金ではなく、取り消し。 */
  async function refund(input: { support: unknown; actor: string }, port: NoahSupportRefundPort) {
    const id = requestIdOf(input.support);
    const row = await byId(id);
    if (!row) throw new NoahAgentError('見つかりません。', 404);
    const base = await moneyLine(row.line_id);
    if (!base || !base.statement_id || (base.state !== 'paid' && base.state !== 'refunded')) {
      throw new NoahAgentError(row.state === 'cancelled' ? 'この応援は、取り消してあります。' : '請求が済んだ応援だけ、返金できます。請求の前は、取り消してください。', 409);
    }
    const done = await refundPair(base, input.actor, port);
    return { support: (await byId(id)) ?? row, ...done };
  }

  /**
   * 返金（運営）。行の番号から。応援の行でも、上乗せの行でも、対の行と一緒に返す。応援に関わらない行の時は null（ほかの行と同じ、行ごとの返金へ）。
   */
  async function refundByLine(lineId: string, actor: string, port: NoahSupportRefundPort) {
    const line = await moneyLine(lineId);
    if (!line) return null;
    const base = akiraSupportFeeRole(line) === 'fee' ? await moneyLine(String((JSON.parse(line.detail) as { supportFee: string }).supportFee)) : line;
    const settled = (item: SupportMoneyLine | null) => !!item && !!item.statement_id && (item.state === 'paid' || item.state === 'refunded');
    // 請求の前・取り消した行と、応援の行が見つからない上乗せの行は、返せない。何も書かない。
    if (!base || !settled(line) || !settled(base) || base.statement_id !== line.statement_id) throw new NoahAgentError('この支払いは返金できません。', 409);
    return refundPair(base, actor, port);
  }

  /** 監査の J19。応援の行と、その上乗せの行の、片方だけが返金済みの数（合格の値は 0）。 */
  async function auditJ19() {
    const row = await one<{ n: number }>(
      `SELECT COUNT(*) AS n FROM (SELECT state, json_extract(detail, '$.supportFee') AS base_id FROM noah_akira_lines
          WHERE realm=?1 AND ${SUPPORT_LINE} AND json_extract(detail, '$.supportFee') IS NOT NULL AND state IN ('paid', 'refunded')) x
        JOIN noah_akira_lines b ON b.id=x.base_id AND b.realm=?1
        WHERE (b.state='refunded' AND x.state='paid') OR (b.state='paid' AND x.state='refunded')`, realm,
    );
    return Number(row?.n ?? 0);
  }

  return { ready, create, cancel, refund, refundByLine, auditJ19, settle, summary, creatorOf, view };
}

export type NoahSupportStore = ReturnType<typeof createNoahSupportStore>;
