/**
 * 手入れの選び方（codex/tasks/223 の段 2。引き継ぎ書の判断 3。設計は docs/noah/agent-market.md の 6 章）。
 *
 * - 既定は「自分でする」（'self'）。持ち主だけが変えられる。持ち主が替わったら 'self' に戻す。
 * - 「Eve に任せる」（'eve'）は、設定 careOpen が真の時だけ選べる。
 * - 2026-12-25: 請求の入口（care.charge）は閉じている（409。R-noah-fees-02）。今はお金はかからない。下の計算は残す。
 * - 任せた時に払う物は、Eve を使った分だけ。入金の何% という取り方は作らない。
 *   利用料の行は、帳簿の今ある種類 agent_usage で足す（新しい種類を増やさない。アキラ決済の月の上限が、そのまま効く）。
 *   行の中身に { upkeep: true, care: true } を入れる。名義の純収入の「持ち主の費用」（lib/noah-title-market.ts の upkeep）の元になる。
 * - 任せた時の月の上限の最初の値は 3,000 円（アキラ決済の capDefaultMinor と同じ。候補）。超える手入れは、持ち主に聞く（行を足さない）。
 * - Eve は、自分が作った物を合格にしない。入れ替えは、Jev が合格にした物だけ（AGENTS.md §7）。noahCareDecide が決める。
 * - Eve がした事は、全部、持ち主が読める記録に残す（いつ・何を・なぜ・いくら）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { akiraAgentRef, akiraAmount, akiraLabel, akiraMonthOf, akiraReference } from './noah-akira.ts';
import type { NoahAkiraStore } from './noah-akira-store.ts';

export const NOAH_CARE_TABLES = ['noah_akira_care', 'noah_akira_care_log'] as const;
export type NoahCareMode = 'self' | 'eve';
/** Eve の動き。設計書の 6 章の表と、docs/noah/title-control-design.md の 7 章。 */
export type NoahCareAction = 'propose' | 'trial' | 'adopt' | 'price' | 'withdraw' | 'sell' | 'stop' | 'over_cap';
export type NoahCareDecision = 'allowed' | 'ask_owner' | 'refuse';

/** 持ち主に、必ず聞く事（任せていても）。 */
const ALWAYS_ASK: readonly NoahCareAction[] = ['price', 'withdraw', 'sell', 'stop', 'over_cap'];

/**
 * Eve が、持ち主に聞かずにしてよいか（通信しない）。
 * - 止める・売る・値段を決める・公開をやめる・月の上限を超える事は、いつも持ち主に聞く。
 * - 自分でする（self）の時は、Eve は、持ち主が頼んだ時だけ動く。だから、全部「持ち主に聞く」。
 * - 任せた（eve）時、案を作る・試運転するは、してよい。入れ替え（adopt）は、Jev の合格がある時だけ。合格が無ければ、断る（Eve は自分で合格にしない）。
 */
export function noahCareDecide(mode: NoahCareMode, action: NoahCareAction, input: { jevPassed?: boolean } = {}): NoahCareDecision {
  if (ALWAYS_ASK.includes(action)) return 'ask_owner';
  if (mode !== 'eve') return 'ask_owner';
  if (action === 'adopt') return input.jevPassed === true ? 'allowed' : 'refuse';
  return 'allowed';
}

type CareRow = { agent_ref: string; owner_id: string; mode: NoahCareMode; cap_minor: number; updated_at: number };
type LogRow = { id: string; kind: string; mode: string | null; cap_minor: number | null; amount_minor: number | null; note: string; actor: string; created_at: number };

export function createNoahTitleCare(store: NoahAkiraStore, deps: { db: D1Database; now: () => number; uuid?: () => string; open: () => boolean }) {
  const { db } = deps;
  const realm = store.realm;
  const rules = store.rules;
  const now = () => deps.now();
  const uuid = deps.uuid ?? (() => crypto.randomUUID());
  const one = <T>(query: string, ...args: unknown[]) => db.prepare(query).bind(...args).first<T>();
  const all = async <T>(query: string, ...args: unknown[]) => (await db.prepare(query).bind(...args).all<T>()).results ?? [];
  const run = async (query: string, ...args: unknown[]) => Number((await db.prepare(query).bind(...args).run()).meta?.changes ?? 0);

  async function ready() {
    const rows = await all<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type='table' AND name IN (${NOAH_CARE_TABLES.map(() => '?').join(', ')})`, ...NOAH_CARE_TABLES,
    );
    return rows.length === NOAH_CARE_TABLES.length;
  }

  function ref(value: unknown) {
    if (typeof value !== 'string' || !value.trim()) throw new NoahAgentError('Agent を確かめてください。', 400);
    return akiraAgentRef(value.trim());
  }

  async function log(agentRef: string, owner: string, entry: { kind: 'mode' | 'reset' | 'charge' | 'ask'; mode?: NoahCareMode | null; capMinor?: number | null; amountMinor?: number | null; lineId?: string | null; note?: string; actor: string }) {
    await run(
      `INSERT INTO noah_akira_care_log (id, realm, agent_ref, owner_id, kind, mode, cap_minor, amount_minor, line_id, note, actor, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      uuid(), realm, agentRef, owner, entry.kind, entry.mode ?? null, entry.capMinor ?? null, entry.amountMinor ?? null, entry.lineId ?? null,
      (entry.note ?? '').slice(0, 200), entry.actor, now(),
    );
  }

  /** 今の選び方。行が無い・持ち主が替わった行は「自分でする」と読む。 */
  async function current(agentRef: string, owner: string) {
    const row = await one<CareRow>('SELECT * FROM noah_akira_care WHERE realm=? AND agent_ref=?', realm, agentRef);
    if (!row || row.owner_id !== owner) return { mode: 'self' as NoahCareMode, capMinor: rules.capDefaultMinor };
    return { mode: deps.open() ? row.mode : 'self' as NoahCareMode, capMinor: row.cap_minor };
  }

  /** この月に、任せた手入れで足した額。 */
  async function usedThisMonth(agentRef: string, owner: string) {
    const row = await one<{ total: number | null }>(
      `SELECT SUM(amount_minor) AS total FROM noah_akira_lines WHERE realm=? AND agent_ref=? AND owner_id=? AND month=? AND state<>'void'
        AND json_extract(detail, '$.care')=1`,
      realm, agentRef, owner, akiraMonthOf(now()),
    );
    return Number(row?.total ?? 0);
  }

  async function view(ownerId: string, agentRefInput: unknown) {
    const agentRef = ref(agentRefInput);
    if ((await store.titleOwner(agentRef)) !== ownerId) throw new NoahAgentError('見つかりません。', 404);
    const state = await current(agentRef, ownerId);
    const bought = await one<{ trade_id: string }>(
      "SELECT trade_id FROM noah_akira_titles WHERE realm=? AND agent_ref=? AND owner_id=? AND cause='trade' ORDER BY effective_at DESC LIMIT 1", realm, agentRef, ownerId,
    );
    const history = await all<LogRow>(
      'SELECT id, kind, mode, cap_minor, amount_minor, note, actor, created_at FROM noah_akira_care_log WHERE realm=? AND agent_ref=? AND owner_id=? ORDER BY created_at DESC LIMIT 20',
      realm, agentRef, ownerId,
    );
    return {
      agentRef, mode: state.mode, capMinor: state.capMinor, capMaxMinor: rules.capMaxMinor, usedMinor: await usedThisMonth(agentRef, ownerId),
      careOpen: deps.open(),
      // 買った Agent は、前の持ち主のつなぎ先を引き継いでいない。入れ直すまで、その工程は止まる（判断 2）。
      reconnect: !!bought,
      log: history.map((row) => ({
        kind: row.kind, mode: row.mode, capMinor: row.cap_minor, amountMinor: row.amount_minor, note: row.note, at: row.created_at,
        byEve: row.actor === 'eve',
      })),
    };
  }

  /** 選び方を変える（持ち主だけ）。'eve' は careOpen が真の時だけ。 */
  async function set(ownerId: string, input: { agentRef: unknown; mode: unknown; capMinor: unknown }) {
    const agentRef = ref(input.agentRef);
    if ((await store.titleOwner(agentRef)) !== ownerId) throw new NoahAgentError('この Agent の名義の持ち主ではありません。', 403);
    if (input.mode !== 'self' && input.mode !== 'eve') throw new NoahAgentError('手入れの仕方を確かめてください。');
    if (input.mode === 'eve' && !deps.open()) throw new NoahAgentError('Eve に任せる手入れは、まだ始まっていません。', 409);
    const cap = input.capMinor === 0 ? 0 : akiraAmount(input.capMinor);
    if (cap > rules.capMaxMinor) throw new NoahAgentError('月の上限が大きすぎます。', 400);
    await run(
      `INSERT INTO noah_akira_care (realm, agent_ref, owner_id, mode, cap_minor, updated_at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(realm, agent_ref) DO UPDATE SET owner_id=excluded.owner_id, mode=excluded.mode, cap_minor=excluded.cap_minor, updated_at=excluded.updated_at`,
      realm, agentRef, ownerId, input.mode, cap, now(),
    );
    await log(agentRef, ownerId, { kind: 'mode', mode: input.mode, capMinor: cap, actor: ownerId });
    return view(ownerId, agentRef);
  }

  /** 持ち主が替わった時（名義の売り買いの終わり）。「自分でする」に戻す。2 回呼んでも同じ。 */
  async function reset(agentRef: string, owner: string, actor: string) {
    if (!(await ready())) return;
    const before = await one<CareRow>('SELECT * FROM noah_akira_care WHERE realm=? AND agent_ref=?', realm, agentRef);
    if (before && before.owner_id === owner && before.mode === 'self') return;
    await run(
      `INSERT INTO noah_akira_care (realm, agent_ref, owner_id, mode, cap_minor, updated_at) VALUES (?, ?, ?, 'self', ?, ?)
        ON CONFLICT(realm, agent_ref) DO UPDATE SET owner_id=excluded.owner_id, mode='self', cap_minor=excluded.cap_minor, updated_at=excluded.updated_at`,
      realm, agentRef, owner, rules.capDefaultMinor, now(),
    );
    await log(agentRef, owner, { kind: 'reset', mode: 'self', capMinor: rules.capDefaultMinor, actor, note: 'owner_changed' });
  }

  /**
   * Eve が、任された手入れで使った分を、持ち主への請求の行にする（運営・Eve の側から呼ぶ）。
   * 任されていない時は 409。月の上限を超える時は、行を足さず、持ち主に聞く（{ needs: 'owner' }。記録に残す）。
   */
  async function charge(input: { agentRef: unknown; amount: unknown; label: unknown; reference: unknown; note: unknown }) {
    const agentRef = ref(input.agentRef);
    const owner = await store.titleOwner(agentRef);
    if (!owner) throw new NoahAgentError('見つかりません。', 404);
    const state = await current(agentRef, owner);
    if (state.mode !== 'eve') throw new NoahAgentError('この Agent の手入れは、Eve に任されていません。', 409);
    const amount = akiraAmount(input.amount);
    const label = akiraLabel(input.label);
    const reference = akiraReference(input.reference);
    const note = typeof input.note === 'string' ? input.note.trim() : '';
    if (Array.from(note).length < 4) throw new NoahAgentError('何をしたか（なぜか）を書いてください。', 400);
    const used = await usedThisMonth(agentRef, owner);
    if (used + amount > state.capMinor) {
      await log(agentRef, owner, { kind: 'ask', amountMinor: amount, actor: 'eve', note: `over_cap: ${note}` });
      return { needs: 'owner' as const, usedMinor: used, capMinor: state.capMinor };
    }
    const added = await store.addLine({
      ownerId: owner, kind: 'agent_usage', amountMinor: amount, reference: `care:${reference}`, label, month: akiraMonthOf(now()), agentRef,
      detail: { upkeep: true, care: true },
    });
    if (!added.ok) return { needs: added.reason };
    if (!added.duplicate) await log(agentRef, owner, { kind: 'charge', amountMinor: amount, lineId: added.line.id, actor: 'eve', note });
    return { needs: null, lineId: added.line.id, duplicate: added.duplicate };
  }

  return { ready, view, set, reset, charge };
}

export type NoahTitleCare = ReturnType<typeof createNoahTitleCare>;
