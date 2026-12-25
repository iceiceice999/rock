/**
 * 応援の保存（作業票 284）。お金の行は、アキラ決済の明細の行（kind='purchase'、detail に support）。この file は、応援の記録（noah_supports）と、お礼のニューロンを持つ。
 * - 行と応援の記録は、1 つの batch で書く（store.addLine の with）。月の上限の確かめも、同じ batch の中で行う（同時に 2 つ来ても、上限を超えない）。
 * - 請求が済んだ（行が paid）応援を charged にし、お礼のニューロンを計算枠の台帳に渡す（grant。出どころ pool。運営の口 pool:treasury から渡した印を counterparty に書く）。
 * - お礼は、1 人 1 日（日本の暦の日）NOAH_SUPPORT_THANKS_DAILY_CAP まで。超えた分は、次の日以降に残りを渡す。同じ日に 2 回呼んでも、1 回だけ（操作の ref が日ごとに 1 つ）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { akiraMonthOf } from './noah-akira.ts';
import type { NoahAkiraStore } from './noah-akira-store.ts';
import { createPointsLedger } from './noah-compute-points.ts';
import { POOL_SYSTEM, jstDayKey, type PoolConfig } from './noah-compute-pool-config.ts';
import { createNoahPublicAgents } from './noah-public-agents.ts';
import { ownerScopeFor } from './owner-intent.ts';
import {
  NOAH_SUPPORT_MAX_MINOR, NOAH_SUPPORT_THANKS_DAILY_CAP, NOAH_SUPPORT_THANKS_REF, noahSupportChargeMinor, noahSupportThanksNeurons,
} from './noah-support.ts';

export type NoahSupportRow = {
  id: string; owner_id: string; family_key: string; creator_owner_id: string; amount_minor: number; line_id: string;
  state: 'pending' | 'charged' | 'cancelled'; thanks_neurons: number; thanks_given: number; thanks_at: number | null;
  created_at: number; settled_at: number | null;
};
/** charged_minor は請求する額（アキラ決済の行の額）。実費を上乗せした時だけ、応援の額 amount_minor より大きい。 */
export type NoahSupportCharged = NoahSupportRow & { charged_minor: number };

/** 作った人を知る口。名義の記録が無い時に使う（lib/noah-title-market-facts.ts の maker と companyRun）。 */
export type NoahSupportFacts = { agent: (agentRef: string) => Promise<{ maker: string | null; companyRun: boolean }> } | null;

const DAY_MS = 86_400_000;
const JST_MS = 9 * 3_600_000;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
/** 応援の行（アキラ決済の行の中の、応援の印）。 */
const SUPPORT_LINE = "kind='purchase' AND json_extract(detail, '$.support')=1";
/** 応援と、その行の額。 */
const WITH_CHARGE = 'SELECT s.*, COALESCE(l.amount_minor, s.amount_minor) AS charged_minor FROM noah_supports s LEFT JOIN noah_akira_lines l ON l.id=s.line_id';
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

/** 日本の暦の日の始まり（UTC のミリ秒）。 */
function jstDayStart(ms: number) {
  return Math.floor((ms + JST_MS) / DAY_MS) * DAY_MS - JST_MS;
}

export function noahSupportView(row: NoahSupportCharged) {
  return {
    id: row.id, agentRef: row.family_key, amountMinor: row.amount_minor, chargedMinor: row.charged_minor, state: row.state,
    thanksNeurons: row.thanks_neurons, thanksGiven: row.thanks_given, createdAt: row.created_at, settledAt: row.settled_at,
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
  const publicAgents = createNoahPublicAgents({ db, now });
  const ledger = deps.pool ? createPointsLedger(db, deps.pool) : null;

  async function ready() {
    const row = await one<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name='noah_supports'");
    return row?.name === 'noah_supports' && (await store.ready());
  }

  const byId = (id: string) => one<NoahSupportCharged>(`${WITH_CHARGE} WHERE s.id=?`, id);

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

  async function create(ownerId: string, input: { request: unknown; agentRef: unknown; amount: unknown; coverFee?: unknown }) {
    const id = requestIdOf(input.request);
    const agentRef = agentRefOf(input.agentRef);
    const amountMinor = amountOf(input.amount);
    if (input.coverFee !== undefined && typeof input.coverFee !== 'boolean') throw new NoahAgentError('決済の実費の持ち方を確かめてください。', 400);
    const coverFee = input.coverFee === true;
    const chargedMinor = noahSupportChargeMinor(amountMinor, coverFee);
    const prior = await byId(id);
    if (prior) {
      if (prior.owner_id !== ownerId || prior.family_key !== agentRef || prior.amount_minor !== amountMinor || prior.charged_minor !== chargedMinor) {
        throw new NoahAgentError('同じ番号の応援が、違う内容であります。', 409);
      }
      return { support: prior, duplicate: true };
    }
    const creator = await creatorOf(agentRef);
    if (!creator) throw new NoahAgentError('この Agent は、作った人がいないため、応援できません。', 403);
    if (creator === ownerId) throw new NoahAgentError('自分の Agent は、応援できません。', 403);
    // 実費の上乗せは、公益の印が付いた Agent だけ（R-noah-payments-04）。ほかの Agent への上乗せは W-noah-fees-5。
    if (coverFee && !(await publicAgents.marked(agentRef))) throw new NoahAgentError('この Agent では、決済の実費を上乗せできません。', 409);
    const me = await store.person(ownerId);
    if (me.capMinor === 0) throw new NoahAgentError('先に、後払いの月の上限を決めてください。', 409);
    const month = akiraMonthOf(now());
    const at = now();
    const thanks = noahSupportThanksNeurons(amountMinor);
    let result: Awaited<ReturnType<NoahAkiraStore['addLine']>>;
    try {
      result = await store.addLine({
        ownerId, kind: 'purchase', amountMinor: chargedMinor, reference: `support:${id}`, label: '応援', month,
        creatorOwnerId: creator, agentRef, detail: coverFee ? { support: true, coverFee: true, supportMinor: amountMinor } : { support: true },
      }, {
        with: (lineId, line) => [stmt(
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
    // 今日もう上限に当たった人の行は、取らない（その人の行が先頭を占めても、後ろの人が待たされない）。
    // 上限は、本人の範囲（ownerScopeFor。SQL では作れない）で数えるので、1 つの問い合わせでは外せない。
    // だから、取った 50 件で 1 件も渡せず、まだ後ろに行がある時は、上限に当たった人を外して、続きの 50 件へ進む（1 回の呼び出しで最大 SETTLE_PAGES 回）。
    const capped = new Set<string>();
    let after: { settledAt: number; id: string } | null = null;
    let thanked = 0;
    for (let page = 0; page < SETTLE_PAGES; page += 1) {
      const rows: NoahSupportRow[] = await all<NoahSupportRow>(
        `SELECT * FROM noah_supports WHERE state='charged' AND thanks_at IS NULL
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
          { sql: `${usedSql} + ? <= ?`, bind: [cohort, scope, dayStart, give, NOAH_SUPPORT_THANKS_DAILY_CAP] },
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

  /** その Agent の応援の合計・人数と、本人の合計（作業票 284 の 2.3）。合計の額は、使える範囲を広げる元になる（設計 6.2。門は作業票 285）。 */
  async function summary(agentRef: unknown, ownerId: string | null) {
    const ref = agentRefOf(agentRef);
    const total = await one<{ total: number; people: number }>(
      "SELECT COALESCE(SUM(amount_minor), 0) AS total, COUNT(DISTINCT owner_id) AS people FROM noah_supports WHERE family_key=? AND state IN ('pending', 'charged')",
      ref,
    );
    const mine = ownerId ? await all<NoahSupportCharged>(
      `${WITH_CHARGE} WHERE s.owner_id=? AND s.family_key=? AND s.state IN ('pending', 'charged') ORDER BY s.created_at DESC, s.id LIMIT 20`,
      ownerId, ref,
    ) : [];
    const creator = await creatorOf(ref);
    return {
      agentRef: ref,
      totalMinor: Number(total?.total ?? 0),
      people: Number(total?.people ?? 0),
      mineMinor: mine.reduce((sum, row) => sum + row.amount_minor, 0),
      mine: mine.map(noahSupportView),
      canSupport: !!ownerId && !!creator && creator !== ownerId,
      reason: !creator ? 'no_creator' : ownerId && creator === ownerId ? 'own_agent' : null,
      maxMinor: NOAH_SUPPORT_MAX_MINOR,
      publicGood: await publicAgents.marked(ref),
    };
  }

  return { ready, create, cancel, settle, summary, creatorOf };
}

export type NoahSupportStore = ReturnType<typeof createNoahSupportStore>;
