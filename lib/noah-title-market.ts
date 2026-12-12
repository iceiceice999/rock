/**
 * 名義の売り場（codex/tasks/222 の 2.1 の帳簿を読む所・2.3〜2.9）。設計: docs/noah/agent-market.md の 3.2・3.5・5.2・5.3・7 章。
 *
 * - 代金は、買い手が売り手へ、銀行振込で直接払う。Noah は代金を預からない（R22）。この file は、お金を動かさない。
 * - 口座の番号を受ける入力を作らない（R19）。申し出た人の ID を、持ち主に返さない（task 217 の決まり）。
 * - 公開チャートの試算では下・中・上の額と根拠だけを返す。売買の紙と一覧では試算を省く。
 * - Agent の外の記録（棚・遺伝子の記録・外の入金の証憑・会社が回す Agent か）は、入口の依存（agentFacts）から読む。無い時は、全部「満たさない」と読む（安全な側）。
 *
 * 関係者を見分ける印（2026-12-11、作業票 272 §6.1）:
 * - 同じ本人の印: 認証済みの account ID（この file へは入口が渡す）。
 * - 同じ支払い方法の印: Stripe が返した fingerprint を用途限定の SHA-256 mark にした物。生の fingerprint・cus_・pm_ は保存も返却もしない。現在の観測履歴と、帳簿行作成時の snapshot を分ける。
 * - 同じ端末の印: 現在は unknown。`noah_runner_devices.credential_sha256` は owner に
 *   紐づく接続認証値で、物理端末を owner 横断で証明する権威ではないため使わない。
 * 印が未保存・旧い表・未登録端末で欠ける時は「未知」として比較せず、別人だと断定しない。買い手本人確認（外部サービス）は作らない。
 * 本人の確認の有無は、読めない。作業票の決まりのとおり、その守りをあてず、unverifiedYen は 0、売り手の確認の条件は「見ていない」と出す。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { akiraAgentRef, akiraAmount, akiraMonthOf, akiraMonthStart } from './noah-akira.ts';
import type { NoahAkiraStore } from './noah-akira-store.ts';
import { AKIRA_TITLE_TERMS, type NoahAkiraTitle } from './noah-akira-title.ts';
import type { NoahGenome } from './noah-genome.ts';
import { noahTitleEligible, noahUnitOverlap, NOAH_TITLE_RULES, type NoahTitleCheck } from './noah-title-eligible.ts';
import { noahTitleIncome, noahTitleValuation, noahTitleValue, type NoahTitleIncome, type NoahTitleLine } from './noah-title-income.ts';
import { isNoahPartyMarksTableMissing, noahMarketPartyMarks, noahMarketRelatedParties, type NoahMarketPartyReader } from './noah-market-related-parties.ts';

/** 売り場が使う表（下書き docs/contracts/noah-akira-v1.sql の 10・11）。無い時は、売り場は閉じる。 */
export const NOAH_MARKET_TABLES = ['noah_akira_listings', 'noah_akira_wants'] as const;

/** 申し出の期限（設計書の 7.4。候補）。 */
export const NOAH_WANT_DAYS = 14;
const DAY_MS = 86_400_000;
/** 引き継ぎの紙の、1 つの欄の上限（設計書の 5.3・作業票 222 の 2.3）。 */
export const NOAH_HANDOVER_FIELD_MAX = 400;
export const NOAH_HANDOVER_FIELDS = ['work', 'keys', 'weak', 'reason'] as const;
/** 売った後の見張り（設計書の 3.5・作業票 222 の 2.8）。 */
const WATCH_DAYS = 90;
const WATCH_DROP = 0.3;
const WATCH_SHIFT = 0.3;
const WATCH_OVERLAP = 0.5;
const WATCH_OVERLAP_DAYS = 365;
const LIST_MAX = 60;

/** Agent の外の記録。入口の依存が読む。 */
export type NoahAgentFacts = {
  /** 画面に出す名前と分野。分からない時は null。 */
  name: string | null;
  topic: string | null;
  /** 入金が、全部 Noah の帳簿を通っている（外の入金の証憑が無い）。 */
  inside: boolean;
  /** 棚に載っている（公開した包みがある）。 */
  onShelf: boolean;
  /** 記録の検査（noahGenomeVerify）に通っている。記録が無い時は偽。 */
  genomeVerified: boolean;
  /** 働く単位を作った人（遺伝子の記録の maker）。分からない時は null。 */
  maker: string | null;
  /** 会社が回す Agent（作った人が Eve の組み合わせ）。 */
  companyRun: boolean;
  /** 遺伝子の記録（同じ物を出さない約束の見張りに使う）。無い時は null。 */
  genome: NoahGenome | null;
};
export type NoahAgentFactsPort = {
  agent: (agentRef: string) => Promise<NoahAgentFacts>;
  /** その人が since より後に載せた Agent（運営の見張り）。読めない時は空。 */
  laterBy?: (ownerId: string, since: number) => Promise<string[]>;
};

const UNKNOWN: NoahAgentFacts = { name: null, topic: null, inside: false, onShelf: false, genomeVerified: false, maker: null, companyRun: false, genome: null };

type ListingRow = {
  id: string; agent_ref: string; owner_id: string; mode: 'ask' | 'open'; ask_minor: number | null; deposit_minor: number | null;
  handover: string | null; state: 'active' | 'closed'; created_at: number;
};
type WantRow = {
  id: string; agent_ref: string; owner_id: string; price_minor: number; state: 'active' | 'cancelled' | 'accepted' | 'declined';
  trade_id: string | null; created_at: number; expires_at: number;
};

/** 買い手の数の段（作業票 222 の 2.3）。人数そのものは、紙と一覧に出さない。 */
export function noahBuyersBand(buyers: number): 'up_to_10' | 'up_to_100' | 'over_100' {
  return buyers <= 10 ? 'up_to_10' : buyers <= 100 ? 'up_to_100' : 'over_100';
}

/** 引き継ぎの紙を確かめる。4 つの欄、各 400 字まで。「売る理由」は空でもよい。ほかの 3 つは 1 字以上。 */
export function noahHandover(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new NoahAgentError('引き継ぎの紙を書いてください。');
  const keys = Object.keys(value);
  if (keys.length !== NOAH_HANDOVER_FIELDS.length || !NOAH_HANDOVER_FIELDS.every((key) => keys.includes(key))) throw new NoahAgentError('引き継ぎの紙の欄を確かめてください。');
  const out: Record<string, string> = {};
  for (const key of NOAH_HANDOVER_FIELDS) {
    const text = (value as Record<string, unknown>)[key];
    if (typeof text !== 'string') throw new NoahAgentError('引き継ぎの紙の欄を確かめてください。');
    const trimmed = text.trim();
    if (Array.from(trimmed).length > NOAH_HANDOVER_FIELD_MAX) throw new NoahAgentError(`引き継ぎの紙の 1 つの欄は、${NOAH_HANDOVER_FIELD_MAX} 字までです。`);
    if (key !== 'reason' && !trimmed) throw new NoahAgentError('引き継ぎの紙の欄を、全部書いてください（売る理由だけは、空でもよい）。');
    out[key] = trimmed;
  }
  return JSON.stringify(out);
}

export function createNoahTitleMarket(store: NoahAkiraStore, title: NoahAkiraTitle, deps: {
  db: D1Database; now: () => number; uuid?: () => string; facts?: NoahAgentFactsPort | null; partyReader?: NoahMarketPartyReader | null;
}) {
  const { db } = deps;
  const realm = store.realm;
  const now = () => deps.now();
  const uuid = deps.uuid ?? (() => crypto.randomUUID());
  const one = <T>(query: string, ...args: unknown[]) => db.prepare(query).bind(...args).first<T>();
  const all = async <T>(query: string, ...args: unknown[]) => (await db.prepare(query).bind(...args).all<T>()).results ?? [];
  const run = async (query: string, ...args: unknown[]) => Number((await db.prepare(query).bind(...args).run()).meta?.changes ?? 0);
  const partyReader: NoahMarketPartyReader = deps.partyReader ?? (async accountId => ({ accountId }));
  const relatedError = '関係者のため、この売り買いは成立できません。';
  const partyMarks = async (accountId: string) => noahMarketPartyMarks(await partyReader(accountId));
  const isRelated = async (sellerId: string, buyerId: string) => noahMarketRelatedParties(await partyReader(sellerId), await partyReader(buyerId)).related;
  const linePartyMarks = async (lineId: string): Promise<string[]> => {
    try {
      const rows = (await db.prepare("SELECT mark FROM noah_akira_party_marks WHERE realm=? AND line_id=? AND kind='payment'")
        .bind(realm, lineId).all<{ mark: string }>()).results ?? [];
      return rows
        .filter(row => /^[0-9a-f]{64}$/u.test(row.mark))
        .map(row => `payment:${row.mark}`);
    } catch (error) {
      // 0078 がまだ無い・古い行で印を記録していない時は unknown のままにする。
      if (!isNoahPartyMarksTableMissing(error)) throw error;
      return [];
    }
  };
  const addParty = async (set: Set<string>, accountId: string | null) => {
    if (!accountId) return;
    set.add(accountId);
    for (const mark of await partyMarks(accountId)) set.add(mark);
  };
  const agentFacts = async (agentRef: string): Promise<NoahAgentFacts> => {
    if (!deps.facts) return UNKNOWN;
    try {
      return { ...UNKNOWN, ...(await deps.facts.agent(agentRef)) };
    } catch {
      return UNKNOWN;
    }
  };

  async function ready() {
    const rows = await all<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type='table' AND name IN (${NOAH_MARKET_TABLES.map(() => '?').join(', ')})`, ...NOAH_MARKET_TABLES,
    );
    return rows.length === NOAH_MARKET_TABLES.length;
  }

  function ref(value: unknown) {
    if (typeof value !== 'string' || !value.trim()) throw new NoahAgentError('Agent を確かめてください。', 400);
    const agentRef = akiraAgentRef(value.trim());
    if (agentRef.length < 3 || agentRef.length > 300) throw new NoahAgentError('Agent を確かめてください。', 400);
    return agentRef;
  }

  const activeTrade = (agentRef: string) => one<{ id: string; buyer_owner_id: string | null; invited_owner_id: string | null }>(
    "SELECT id, buyer_owner_id, invited_owner_id FROM noah_akira_trades WHERE realm=? AND agent_ref=? AND state NOT IN ('done', 'cancelled') LIMIT 1", realm, agentRef,
  );

  /** 帳簿から、名義の行を読む（作業票 222 の 2.1）。月は、行の月（重要な事の紙の第 1 版と同じ数え方）。 */
  async function lines(agentRef: string, owner: string | null): Promise<NoahTitleLine[]> {
    const moves = await all<{ id: string; payer: string; month: string; kind: 'sale' | 'refund_sale'; ekind: string; amount: number }>(
      `SELECT l.id AS id, l.owner_id AS payer, l.month AS month, m.kind AS kind, e.kind AS ekind, SUM(m.amount_minor) AS amount
        FROM noah_akira_lines l JOIN noah_akira_moves m ON m.line_id=l.id JOIN noah_akira_entries e ON e.id=m.entry_id
        WHERE l.realm=? AND l.agent_ref=? AND e.state='posted' AND m.kind IN ('sale', 'refund_sale')
        GROUP BY l.id, l.owner_id, l.month, m.kind, e.kind`,
      realm, agentRef,
    );
    const pending = await all<{ id: string; payer: string; month: string }>(
      "SELECT id, owner_id AS payer, month FROM noah_akira_lines WHERE realm=? AND agent_ref=? AND creator_owner_id IS NOT NULL AND state='billed'",
      realm, agentRef,
    );
    // 持ち主が払った、その Agent の手入れの利用料（作業票 223 の段 2 が detail.upkeep を付けて足す行）。
    const upkeep = owner ? await all<{ id: string; month: string; amount: number }>(
      `SELECT id, month, amount_minor AS amount FROM noah_akira_lines
        WHERE realm=? AND agent_ref=? AND owner_id=? AND state='paid' AND json_extract(detail, '$.upkeep')=1`,
      realm, agentRef, owner,
    ) : [];
    const at = (month: string) => akiraMonthStart(month) + 1;
    const out: NoahTitleLine[] = [];
    for (const move of moves) {
      const amount = Number(move.amount);
      if (amount < 1) continue;
      out.push({
        id: `${move.id}:${move.kind}:${move.ekind}`, kind: move.kind, amountYen: amount, at: at(move.month), payer: move.payer,
        marks: await linePartyMarks(move.id), verified: null,
        ...(move.kind === 'refund_sale' ? { cause: move.ekind.startsWith('dispute') ? 'dispute' as const : 'refund' as const } : {}),
      });
    }
    for (const line of pending) out.push({ id: `${line.id}:pending`, kind: 'sale', amountYen: 1, at: at(line.month), payer: line.payer, marks: await linePartyMarks(line.id), verified: null, pending: true });
    for (const line of upkeep) out.push({ id: `${line.id}:upkeep`, kind: 'upkeep', amountYen: Number(line.amount), at: at(line.month), payer: owner, marks: await linePartyMarks(line.id), verified: null });
    return out;
  }

  /** 関係者の印（作業票 222 の 2.1 の 1〜3）。物理端末の trusted authority は未接続なので、端末印は使わない。 */
  async function related(agentRef: string, owner: string | null, facts: NoahAgentFacts) {
    const set = new Set<string>();
    await addParty(set, owner);
    await addParty(set, facts.maker);
    const trade = await activeTrade(agentRef);
    await addParty(set, trade?.buyer_owner_id ?? null);
    await addParty(set, trade?.invited_owner_id ?? null);
    return set;
  }

  async function income(agentRef: string, until = now(), knownFacts?: NoahAgentFacts) {
    const owner = await store.titleOwner(agentRef);
    const facts = knownFacts ?? await agentFacts(agentRef);
    const result = noahTitleIncome(await lines(agentRef, owner), await related(agentRef, owner, facts), until);
    return { owner, facts, income: result };
  }

  async function openDisputes(agentRef: string) {
    const row = await one<{ n: number }>(
      `SELECT COUNT(DISTINCT e.reference) AS n FROM noah_akira_entries e JOIN noah_akira_moves m ON m.entry_id=e.id JOIN noah_akira_lines l ON l.id=m.line_id
        WHERE e.realm=? AND e.kind='dispute_open' AND l.agent_ref=? AND NOT EXISTS (
          SELECT 1 FROM noah_akira_entries d WHERE d.realm=e.realm AND d.reference=e.reference AND d.kind IN ('dispute_won', 'dispute_lost'))`,
      realm, agentRef,
    );
    return Number(row?.n ?? 0);
  }

  /** 売りに出せるか（作業票 222 の 2.2）。評価額の中の数は、ここだけで使い、返さない。 */
  async function eligible(agentRef: string) {
    const { owner, facts, income: made } = await income(agentRef);
    const frozen = await one<{ n: number }>("SELECT COUNT(*) AS n FROM noah_akira_trades WHERE realm=? AND agent_ref=? AND state='frozen'", realm, agentRef);
    const value = noahTitleValue(made, null);
    const result = noahTitleEligible({
      inside: facts.inside, months: made.months.length, buyers: made.buyers, genomeVerified: facts.genomeVerified, onShelf: facts.onShelf,
      openDisputes: await openDisputes(agentRef), frozenTrades: Number(frozen?.n ?? 0), valueMidYen: value.midYen,
      sellerVerified: null, companyRun: facts.companyRun,
    }, NOAH_TITLE_RULES);
    return { owner, ok: result.ok, checks: result.checks };
  }

  /**
   * 重要な事の紙の第 2 版の項目（作業票 222 の 2.3）。第 1 版の項目（売り買いの file が作る）に足す。
   * 入れない物: 試算の評価額・利回り・元を取る月数・見込み。月ごとの行は、新しい 12 か月まで。
   */
  async function sheet(agentRef: string): Promise<Record<string, unknown>> {
    const { income: made } = await income(agentRef);
    const recent = made.months.slice(-12);
    return {
      monthsV2: recent.map((month) => ({ month: month.month, titleMinor: month.titleYen, relatedMinor: month.relatedYen, upkeepMinor: month.upkeepYen })),
      buyersBand: noahBuyersBand(made.buyers),
      topBuyerShare: made.topBuyerShare === null ? null : Math.round(made.topBuyerShare * 1000) / 1000,
      tenureMonths: noahTitleValue(made, null).tenureMonths,
      unverifiedMinor: made.unverifiedYen,
      // 持ち主の手間の記録は、まだ無い（null は「記録なし」と出す）。
      ownerMinutesPerMonth: null,
      relatedMarks: {
        account: 'authenticated_account',
        payment: 'opaque_provider_mark_history_or_unknown',
        device: 'unknown_until_physical_device_authority',
        rawValues: false,
      },
    };
  }

  const listing = (agentRef: string) => one<ListingRow>("SELECT * FROM noah_akira_listings WHERE realm=? AND agent_ref=? AND state='active'", realm, agentRef);

  async function close(agentRef: string, reason: string) {
    await run("UPDATE noah_akira_listings SET state='closed', closed_at=?, close_reason=? WHERE realm=? AND agent_ref=? AND state='active'", now(), reason, realm, agentRef);
  }

  /** 名義の持ち主が替わった行（done・運営の記録）は、読む時に閉じる。 */
  async function current(agentRef: string) {
    const row = await listing(agentRef);
    if (!row) return null;
    if ((await store.titleOwner(agentRef)) !== row.owner_id) {
      await close(agentRef, 'owner_changed');
      return null;
    }
    return row;
  }

  async function list(ownerId: string, input: { agentRef: unknown; mode: unknown; askMinor?: unknown; depositMinor?: unknown; handover: unknown }) {
    const agentRef = ref(input.agentRef);
    if (input.mode !== 'ask' && input.mode !== 'open') throw new NoahAgentError('売り方を確かめてください。');
    const ask = input.mode === 'ask' ? akiraAmount(input.askMinor) : null;
    const deposit = input.mode === 'ask' ? (input.depositMinor === 0 ? 0 : akiraAmount(input.depositMinor)) : null;
    if (input.mode === 'open' && (input.askMinor !== undefined || input.depositMinor !== undefined)) throw new NoahAgentError('申し出を受ける時は、値段を付けません。');
    if (ask !== null && deposit !== null && deposit > ask) throw new NoahAgentError('手付は、値段より少なくしてください。', 400);
    const handover = noahHandover(input.handover);
    const check = await eligible(agentRef);
    if (check.owner !== ownerId) throw new NoahAgentError('この Agent の名義の持ち主ではありません。', 403);
    if (!check.ok) throw Object.assign(new NoahAgentError('売りに出せる条件に、まだ届いていません。', 409), { checks: check.checks });
    if (await activeTrade(agentRef)) throw new NoahAgentError('この Agent には、進行中の売り買いがあります。', 409);
    const id = uuid();
    try {
      await run(
        `INSERT INTO noah_akira_listings (id, realm, agent_ref, owner_id, mode, ask_minor, deposit_minor, handover, state, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
        id, realm, agentRef, ownerId, input.mode, ask, deposit, handover, now(),
      );
    } catch {
      throw new NoahAgentError('この Agent は、もう売りに出ています。', 409);
    }
    return box(agentRef, ownerId);
  }

  async function unlist(ownerId: string, input: { agentRef: unknown }) {
    const agentRef = ref(input.agentRef);
    const row = await current(agentRef);
    if (!row || row.owner_id !== ownerId) throw new NoahAgentError('見つかりません。', 404);
    await close(agentRef, 'unlisted');
    return box(agentRef, ownerId);
  }

  /**
   * 「買いたい」（言い値。作業票 222 の 2.4）。その値段と手付で、持ち主の名前の売り買いを作る。紙は、この時に固定する。
   * 同意できるのは、押した人だけ。2 人が同時に押しても、売り出しの行を先に閉じた 1 人だけが進む。
   */
  async function buy(buyerId: string, input: { agentRef: unknown }) {
    const agentRef = ref(input.agentRef);
    const row = await current(agentRef);
    if (!row || row.mode !== 'ask' || row.ask_minor === null || row.deposit_minor === null) throw new NoahAgentError('今は、言い値で売りに出ていません。', 409);
    if (row.owner_id === buyerId) throw new NoahAgentError('自分の Agent は、買えません。', 409);
    if (await isRelated(row.owner_id, buyerId)) throw new NoahAgentError(relatedError, 409);
    const at = now();
    const taken = await run("UPDATE noah_akira_listings SET state='closed', closed_at=?, close_reason='trade' WHERE id=? AND state='active'", at, row.id);
    if (taken !== 1) throw new NoahAgentError('ほかの人が先に「買いたい」を押しました。', 409);
    try {
      const trade = await title.offer(row.owner_id, { agentRef, priceMinor: row.ask_minor, depositMinor: row.deposit_minor, terms: AKIRA_TITLE_TERMS },
        { invite: buyerId, handover: row.handover });
      return trade.id;
    } catch (error) {
      await run("UPDATE noah_akira_listings SET state='active', closed_at=NULL, close_reason=NULL WHERE id=? AND state='closed' AND close_reason='trade'", row.id);
      throw error;
    }
  }

  const wantRow = (id: unknown) => {
    if (typeof id !== 'string' || id.length < 8 || id.length > 64) throw new NoahAgentError('見つかりません。', 404);
    return one<WantRow>('SELECT * FROM noah_akira_wants WHERE id=? AND realm=?', id, realm);
  };

  /** 申し出（作業票 222 の 2.5）。本人の確認は、読めないので、あてない（PR 本文に書いた）。 */
  async function want(buyerId: string, input: { agentRef: unknown; priceMinor: unknown }) {
    const agentRef = ref(input.agentRef);
    const priceMinor = akiraAmount(input.priceMinor);
    const row = await current(agentRef);
    if (!row) throw new NoahAgentError('今は、申し出を受けていません。', 409);
    if (row.owner_id === buyerId) throw new NoahAgentError('自分の Agent には、申し出を出せません。', 409);
    if (await isRelated(row.owner_id, buyerId)) throw new NoahAgentError(relatedError, 409);
    const at = now();
    // 期限の過ぎた自分の申し出は、ここで閉じる（定期の呼び出しは作らない）。
    await run("UPDATE noah_akira_wants SET state='cancelled', closed_at=? WHERE realm=? AND agent_ref=? AND owner_id=? AND state='active' AND expires_at<=?", at, realm, agentRef, buyerId, at);
    const id = uuid();
    try {
      await run(
        `INSERT INTO noah_akira_wants (id, realm, agent_ref, owner_id, price_minor, state, created_at, expires_at) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
        id, realm, agentRef, buyerId, priceMinor, at, at + NOAH_WANT_DAYS * DAY_MS,
      );
    } catch {
      throw new NoahAgentError('この Agent への申し出は、1 人 1 つまでです。', 409);
    }
    return box(agentRef, buyerId);
  }

  async function wantCancel(buyerId: string, input: { want: unknown }) {
    const row = await wantRow(input.want);
    if (!row || row.owner_id !== buyerId) throw new NoahAgentError('見つかりません。', 404);
    if (await run("UPDATE noah_akira_wants SET state='cancelled', closed_at=? WHERE id=? AND state='active'", now(), row.id) !== 1) {
      throw new NoahAgentError('今の状態では、この操作はできません。', 409);
    }
    return box(row.agent_ref, buyerId);
  }

  async function wantDecide(ownerId: string, input: { want: unknown; depositMinor?: unknown }, accept: boolean) {
    const row = await wantRow(input.want);
    if (!row) throw new NoahAgentError('見つかりません。', 404);
    if ((await store.titleOwner(row.agent_ref)) !== ownerId) throw new NoahAgentError('見つかりません。', 404);
    const at = now();
    if (row.state !== 'active' || row.expires_at <= at) throw new NoahAgentError('この申し出は、もう受けられません（期限切れか、取り下げられました）。', 409);
    if (!accept) {
      await run("UPDATE noah_akira_wants SET state='declined', closed_at=? WHERE id=? AND state='active'", at, row.id);
      return { box: await box(row.agent_ref, ownerId), tradeId: null };
    }
    const depositMinor = input.depositMinor === 0 ? 0 : akiraAmount(input.depositMinor);
    const listed = await current(row.agent_ref);
    const trade = await title.offer(ownerId, { agentRef: row.agent_ref, priceMinor: row.price_minor, depositMinor, terms: AKIRA_TITLE_TERMS },
      { invite: row.owner_id, handover: listed?.handover ?? null });
    await run("UPDATE noah_akira_wants SET state='accepted', trade_id=?, closed_at=? WHERE id=? AND state='active'", trade.id, at, row.id);
    await close(row.agent_ref, 'trade');
    return { box: await box(row.agent_ref, ownerId), tradeId: trade.id };
  }

  /**
   * Agent の詳細の箱「この Agent の名義」（設計書の 7.2）。見る人ごとに、出す物を変える。
   * 申し出た人の ID は返さない。評価額・利回り・見込みは返さない。
   */
  async function box(agentRefInput: unknown, viewer: string | null) {
    const agentRef = ref(agentRefInput);
    const owner = await store.titleOwner(agentRef);
    if (!owner) return { agentRef, state: 'none' as const };
    const mine = viewer === owner;
    const at = now();
    const wants = mine
      ? (await all<WantRow>("SELECT * FROM noah_akira_wants WHERE realm=? AND agent_ref=? AND state='active' ORDER BY created_at DESC LIMIT 50", realm, agentRef))
        .map((row) => ({ id: row.id, priceMinor: row.price_minor, createdAt: row.created_at, expired: row.expires_at <= at }))
      : undefined;
    const own = viewer && !mine
      ? await one<WantRow>('SELECT * FROM noah_akira_wants WHERE realm=? AND agent_ref=? AND owner_id=? ORDER BY created_at DESC LIMIT 1', realm, agentRef, viewer)
      : null;
    const myWant = own ? {
      id: own.id, priceMinor: own.price_minor, state: own.state === 'active' && own.expires_at <= at ? 'expired' : own.state,
      tradeId: own.state === 'accepted' ? own.trade_id : null,
    } : null;
    const trade = await activeTrade(agentRef);
    if (trade) {
      const invited = viewer !== null && trade.invited_owner_id === viewer && !trade.buyer_owner_id;
      return { agentRef, state: 'trading' as const, mine, ...(invited || mine ? { tradeId: trade.id } : {}), myWant };
    }
    const row = await current(agentRef);
    if (row) {
      return {
        agentRef, state: row.mode === 'ask' ? 'ask' as const : 'open' as const, mine,
        askMinor: row.ask_minor, depositMinor: row.deposit_minor,
        handover: row.handover ? JSON.parse(row.handover) as Record<string, string> : null,
        wants, myWant,
      };
    }
    if (!mine) return { agentRef, state: 'none' as const, myWant };
    const check = await eligible(agentRef);
    return { agentRef, state: check.ok ? 'ready' as const : 'below' as const, mine, checks: check.checks as NoahTitleCheck[], wants };
  }

  async function chart(agentRefInput: unknown) {
    const agentRef = ref(agentRefInput);
    const facts = await agentFacts(agentRef);
    if (!facts.onShelf) return null;
    const at = now();
    const [{ income: made }, versions, transfers] = await Promise.all([
      income(agentRef, at, facts),
      all<{ at: number }>(`SELECT published_at AS at FROM sky_tool_packages
        WHERE tool_id=? AND status IN ('published_declared','verified') AND published_at IS NOT NULL
        AND published_at > (SELECT MIN(published_at) FROM sky_tool_packages
          WHERE tool_id=? AND status IN ('published_declared','verified') AND published_at IS NOT NULL)
        ORDER BY published_at DESC LIMIT 12`, agentRef, agentRef),
      all<{ at: number }>(`SELECT closed_at AS at FROM noah_akira_trades
        WHERE realm=? AND agent_ref=? AND state='done' AND closed_at IS NOT NULL
        ORDER BY closed_at DESC LIMIT 12`, realm, agentRef),
    ]);
    // 公開チャートに出す数字は設計書 9.2 の範囲に絞る。
    const valuation = facts.inside ? noahTitleValuation(made, null) : null;
    const estimate = valuation?.ok ? { low: valuation.lowYen, mid: valuation.midYen, high: valuation.highYen } : null;
    const [year, month] = akiraMonthOf(at).split('-');
    const from = `${Number(year) - 1}-${month}`;
    return {
      months: made.months.filter((row) => row.month >= from).map((row) => ({ month: row.month, amount: row.titleYen })),
      estimate,
      lastClosedMonth: akiraMonthOf(akiraMonthStart(akiraMonthOf(at)) - 1),
      versionDates: versions.map((row) => row.at),
      transferDates: transfers.map((row) => row.at),
      test: realm === 'test',
    };
  }

  /** 売り物の一覧（設計書の 7.3。作業票 222 の 2.7）。並べ方は 3 つ。運営のおすすめは作らない。 */
  async function market(sort: unknown) {
    const order = sort === 'tenure' || sort === 'price' ? sort : 'new';
    const rows = await all<ListingRow>("SELECT * FROM noah_akira_listings WHERE realm=? AND state='active' ORDER BY created_at DESC LIMIT ?", realm, LIST_MAX);
    const cards = [];
    for (const row of rows) {
      if ((await store.titleOwner(row.agent_ref)) !== row.owner_id) {
        await close(row.agent_ref, 'owner_changed');
        continue;
      }
      const { facts, income: made } = await income(row.agent_ref);
      cards.push({
        agentRef: row.agent_ref, name: facts.name, topic: facts.topic, mode: row.mode, askMinor: row.ask_minor, depositMinor: row.deposit_minor,
        listedAt: row.created_at,
        months: made.months.slice(-12).map((month) => ({ month: month.month, titleMinor: month.titleYen })),
        tenureMonths: noahTitleValue(made, null).tenureMonths,
        buyersBand: noahBuyersBand(made.buyers),
      });
    }
    if (order === 'tenure') cards.sort((a, b) => b.tenureMonths - a.tenureMonths || b.listedAt - a.listedAt);
    if (order === 'price') cards.sort((a, b) => (a.askMinor ?? Number.MAX_SAFE_INTEGER) - (b.askMinor ?? Number.MAX_SAFE_INTEGER) || b.listedAt - a.listedAt);
    return { sort: order, listings: cards };
  }

  /**
   * 運営の見張り（作業票 222 の 2.8・2.9）。読むだけ。自動で止めない。
   * - drops: 売って 90 日のうちに、名義に入る額（月の平均）が、紙の月の平均の 3 割より下になった売り買い。
   * - shifts: 売りに出す前の 90 日に、一番大きい買い手の割合が 0.3 以上変わった売り出し。
   * - overlaps: 売った人が、売ってから 12 か月の間に載せた Agent のうち、売った Agent と働く単位が 5 割以上重なる物。
   */
  async function watch() {
    const at = now();
    const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
    const done = await all<{ id: string; agent_ref: string; seller_owner_id: string; facts: string | null; closed_at: number }>(
      "SELECT id, agent_ref, seller_owner_id, facts, closed_at FROM noah_akira_trades WHERE realm=? AND state='done' AND closed_at>=? ORDER BY closed_at DESC LIMIT 200",
      realm, at - WATCH_OVERLAP_DAYS * DAY_MS,
    );
    const drops = [];
    const overlaps = [];
    for (const trade of done) {
      if (trade.closed_at >= at - WATCH_DAYS * DAY_MS) {
        const before = (JSON.parse(trade.facts ?? '{}') as { months?: { creatorShareMinor: number }[] }).months ?? [];
        const sheetMonthly = mean(before.map((month) => Number(month.creatorShareMinor) || 0));
        const sold = akiraMonthOf(trade.closed_at);
        const after = (await income(trade.agent_ref)).income.months.filter((month) => month.month > sold);
        const afterMonthly = mean(after.map((month) => month.titleYen));
        if (after.length && sheetMonthly > 0 && afterMonthly < WATCH_DROP * sheetMonthly) {
          drops.push({ tradeId: trade.id, agentRef: trade.agent_ref, sheetMonthlyMinor: Math.round(sheetMonthly), afterMonthlyMinor: Math.round(afterMonthly), afterMonths: after.length });
        }
      }
      if (deps.facts?.laterBy) {
        const sold = (await agentFacts(trade.agent_ref)).genome;
        if (!sold) continue;
        for (const other of await deps.facts.laterBy(trade.seller_owner_id, trade.closed_at).catch(() => [] as string[])) {
          if (other === trade.agent_ref) continue;
          const genome = (await agentFacts(other)).genome;
          const overlap = genome ? noahUnitOverlap(sold, genome) : 0;
          if (overlap >= WATCH_OVERLAP) overlaps.push({ tradeId: trade.id, soldRef: trade.agent_ref, laterRef: other, overlap: Math.round(overlap * 1000) / 1000 });
        }
      }
    }
    const shifts = [];
    for (const row of await all<ListingRow>("SELECT * FROM noah_akira_listings WHERE realm=? AND state='active' ORDER BY created_at DESC LIMIT ?", realm, LIST_MAX)) {
      const start = (await income(row.agent_ref, row.created_at - WATCH_DAYS * DAY_MS)).income.topBuyerShare;
      const end = (await income(row.agent_ref, row.created_at)).income.topBuyerShare;
      if (start !== null && end !== null && Math.abs(end - start) >= WATCH_SHIFT) {
        shifts.push({ agentRef: row.agent_ref, before: Math.round(start * 1000) / 1000, atListing: Math.round(end * 1000) / 1000 });
      }
    }
    return { drops, shifts, overlaps };
  }

  return {
    ready, income: (agentRef: string, until?: number) => income(ref(agentRef), until).then((value) => value.income as NoahTitleIncome),
    eligible: (agentRef: unknown) => eligible(ref(agentRef)), sheet, close: (agentRef: string, reason: string) => close(akiraAgentRef(agentRef), reason),
    list, unlist, buy, want, wantCancel, wantAccept: (owner: string, input: { want: unknown; depositMinor?: unknown }) => wantDecide(owner, input, true),
    wantDecline: (owner: string, input: { want: unknown }) => wantDecide(owner, input, false), box, chart, market, watch,
  };
}

export type NoahTitleMarket = ReturnType<typeof createNoahTitleMarket>;
