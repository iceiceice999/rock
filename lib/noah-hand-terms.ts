/**
 * 委任状の範囲と期限（W-noah-job-fetch-16。R-noah-job-fetch-01・15）。表は drizzle/0140_noah_hand_applications.sql。
 * 委任状の範囲は 5 つ: Agent・売り場・仕事の種類・金額の上限・期限。前からある表（noah_mandates）が持つのは、Agent・売り場（destinations）・期限。
 * ここは、足りなかった 2 つ（仕事の種類・1 件の金額の上限）と、期限を延ばす操作と、期限の知らせを持つ。
 * - 範囲の行（noah_hand_mandate_scopes）は、委任状 1 つに 1 行。足すだけで、消さない・書き換えない。
 * - 延ばす: 委任状の行は書き換えられない（表の trigger）。だから、同じ範囲の新しい委任状を 1 つ足し、前の物に止めた時刻を入れる。
 *   2 つは root_id（最初の委任状の ID）でつながり、term（何期目か）は root_id ごとに 1 つしか入らない。2 回押しても、延びるのは 1 回分。
 *   延ばせるのは、期限の知らせが出る幅（候補 30 日）に入ってから。文の版（委任状の文・売り場の注意の文）か設計が変わった委任状は、延ばさずに、出し直してもらう。
 * - 出し直し: 文の版・Agent の設計・範囲の行のどれかが今と合わない委任状は、延ばせない（mandateNeedsReagree）。画面は同意の欄を出し、知らせは出し直しを案内する。
 * - 文の版の知らせ: 委任状の文の版が上がると、期限に関係なく手が止まる。止まった事と出し直しを、委任状ごとに 1 回だけ知らせる（注意の版だけが上がった時は、手は止まらないので知らせない）。切れた知らせと、Agent が起きた時の知らせとも、鍵は同じ（mandateStoppedKey）。
 * - 知らせ: 期限の 30 日前・7 日前（候補）と、切れた時。期限までが 31 日以下（候補）の委任状には、30 日前を知らせない。送った印（noah_hand_mandate_notices）は、委任状と種類ごとに 1 行。
 * 表がまだ無い時（migration を当てる前）は、ready() が false を返し、入口と画面は前と同じ形のまま動く。
 */
import { NOAH_EARN_CAPS, mandateNoticeWindowMs } from './noah-hand-caps.ts';
import { NOAH_HANDS_LIMITS, NOAH_MANDATE_ACK_VERSION, NOAH_MANDATE_TEXT_VERSION, handMonthsLater, type HandMandate } from './noah-hands.ts';
import { SKY_GIG_OFFERS } from './sky-gig-offers.ts';

/** 委任状の範囲のうち、範囲の行が持つ物。rootId は延ばす前の最初の委任状の ID（延ばしていない時は自分）。term は何期目か。months は 1 期の長さ。 */
export type HandMandateScope = { workKinds: string[]; priceCapYen: number; rootId: string; term: number; months: number };
/**
 * 範囲の行がある委任状は scope を持つ。
 * null: 範囲の表はあるのに、この委任状の行が無い（表を足す前に同意した物）。応募は、同意し直すまで送らない（安全な側）。
 * undefined（鍵が無い）: 範囲の表がまだ無い（migration を当てる前）。仕事の種類と金額を見ない（前と同じ動き）。
 */
export type ScopedMandate = HandMandate & { scope?: HandMandateScope | null };

export const NOAH_MANDATE_TERMS = Object.freeze({
  /** 1 件の金額の上限の、初めの値（円。候補）。仕事を取ってくる Agent の決まりの表には無い数字で、この実装が置いた。変えるのは本人。 */
  priceCapYenDefault: 100_000,
  /** 範囲の外が続いた時に、範囲を広げる案を 1 つ出すまでの回数（候補）。 */
  widenStreak: 3,
  /** 同意した時から期限までが、この日数以下（候補）の委任状には、いちばん早い知らせ（30 日前）を出さない。1 か月の委任状で、同意の翌日に鳴らさないため。 */
  shortTermDays: 31,
  /** 1 回の見回りで知らせる委任状の数（候補）。 */
  sweepRows: 50,
});
const DAY_MS = 86_400_000;

/** 仕事の種類（売る型。lib/sky-gig-offers.ts）。委任状で選べるのは、この一覧の ID だけ。 */
export const mandateWorkKinds = (): { id: string; label: string }[] => SKY_GIG_OFFERS.map((o) => ({ id: o.id, label: o.name }));

/**
 * 「仕事の種類」と「金額の上限」を確かめる。省いた時は、今ある種類の全部と、初めの値（入口は、省いた同意をここへ渡す前に 409 で返す）。
 * 合わない時は null（種類は 1 つ以上・重なりなし・一覧に在る物だけ。金額は 1 円から、応募の引数の上限まで）。種類は、一覧の順に並べる。
 */
export function mandateScopeInput(workKinds: unknown, priceCapYen: unknown): Pick<HandMandateScope, 'workKinds' | 'priceCapYen'> | null {
  const all = mandateWorkKinds().map((k) => k.id);
  let kinds = all;
  if (workKinds !== undefined) {
    if (!Array.isArray(workKinds) || !workKinds.length || new Set(workKinds).size !== workKinds.length || !workKinds.every((k) => typeof k === 'string' && all.includes(k))) return null;
    kinds = all.filter((id) => workKinds.includes(id));
  }
  const cap = priceCapYen === undefined ? NOAH_MANDATE_TERMS.priceCapYenDefault : priceCapYen;
  if (!Number.isSafeInteger(cap) || (cap as number) < 1 || (cap as number) > NOAH_HANDS_LIMITS.priceMaxYen) return null;
  return { workKinds: kinds, priceCapYen: cap as number };
}

/** 応募が、委任状の「仕事の種類」と「金額の上限」の中か。範囲の表があるのに行が無い委任状は、いつも外（false）。表がまだ無い時は、見ない（true）。 */
export function mandateCoversProposal(mandate: ScopedMandate, proposal: { offer: string; priceYen: number }): boolean {
  const scope = mandate.scope;
  if (scope === null) return false;
  return !scope || (scope.workKinds.includes(proposal.offer) && proposal.priceYen <= scope.priceCapYen);
}

/** 延ばせる時か（止めていない・範囲の行がある・期限の知らせが出る幅に入っている）。切れた後も、本人が 1 回押せば延びる。 */
export function mandateRenewable(mandate: ScopedMandate, now: number): boolean {
  return !!mandate.scope && mandate.permanent !== true && mandate.revokedAt === null && mandate.expiresAt - now <= mandateNoticeWindowMs();
}

/**
 * 出し直しが要るか。委任状の文の版・注意の文の版・Agent の設計・範囲の行の、どれかが今と合わない。延ばす操作（extend）が断る物と同じ。
 * designDigest は、今の Agent の設計の digest（Agent が無い時・読めない時は null。その時も、出し直しに倒す）。
 */
export function mandateNeedsReagree(mandate: Pick<ScopedMandate, 'scope' | 'textVersion' | 'acks' | 'designDigest'>, designDigest: string | null): boolean {
  return mandate.scope === null || mandate.textVersion !== NOAH_MANDATE_TEXT_VERSION || !ackVersionsCurrent(mandate.acks) || mandate.designDigest !== designDigest;
}

export type MandateNoticeKind = 'expired' | `soon-${number}` | `soon-v${string}`;
/**
 * 文の版が上がって手が止まった知らせの種類。今の版（NOAH_MANDATE_TEXT_VERSION の / より後ろ）を入れるので、送った印は、版ごとに置く（鳴るのは、鍵が同じなので、委任状ごとに 1 回）。
 * 先頭の soon- と、全部で 20 文字までは、送った印の表（drizzle/0140 の noah_hand_mandate_notices）の kind の決まりに合わせた物。
 */
export const mandateTextNoticeKind = (textVersion: string = NOAH_MANDATE_TEXT_VERSION): `soon-v${string}` => `soon-v${textVersion.slice(textVersion.lastIndexOf('/') + 1).slice(-14)}`;
const isTextNotice = (kind: MandateNoticeKind) => kind.startsWith('soon-v');
/** 知らせの符号（components/noah-standing.tsx の standingCodeText が文にする）。出し直しが要る委任状は、「期限を延ばす」ではなく、出し直しを案内する。 */
export const mandateNoticeCode = (kind: MandateNoticeKind, reagree = false) => isTextNotice(kind) ? 'hands:mandate-reagree' : `${kind === 'expired' ? 'hands:mandate-expired' : 'hands:mandate-soon'}${reagree ? '-reagree' : ''}`;
/**
 * 委任状が使えなくなって、手が止まった知らせの鍵（切れた・文の版が上がった）。Agent が起きた時の知らせ（lib/noah-hands-runner.ts の stopped）と、下の見回りが同じ鍵を使う。
 * だから、どちらが先でも、理由が 2 つ重なっても、同じ委任状で 2 回は鳴らない。
 */
export const mandateStoppedKey = (mandateId: string) => `hands:mandate:${mandateId}`;
/** 同じ委任状・同じ種類の知らせは 1 回だけ（続けて任せるの知らせの表が、この鍵で 1 行にする）。切れる前の知らせは、日数ごとに別の鍵。 */
export const mandateNoticeKey = (mandateId: string, kind: MandateNoticeKind) => (kind === 'expired' || isTextNotice(kind) ? mandateStoppedKey(mandateId) : `${mandateStoppedKey(mandateId)}:${kind}`);

export const termsMissing = (error: unknown) => error instanceof Error && /no such table: noah_hand_mandate_(?:scopes|notices)/u.test(error.message);
type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const changes = (r: { meta?: { changes?: number } } | undefined) => Number(r?.meta?.changes ?? 0);
function scopeOf(r: Row): HandMandateScope {
  let kinds: unknown = [];
  try { kinds = JSON.parse(str(r.work_kinds)); } catch { kinds = []; }
  return {
    workKinds: Array.isArray(kinds) ? kinds.filter((k): k is string => typeof k === 'string') : [],
    priceCapYen: Number(r.price_cap_yen), rootId: str(r.root_id), term: Number(r.term), months: Number(r.months),
  };
}

/** 注意への同意が、全部、今の版の物か。同意が 1 つも無い時は true。形の合わない物は false（出し直してもらう）。 */
const ackVersionsCurrent = (acks: unknown): boolean => Array.isArray(acks) && acks.every((a: { version?: unknown } | null) => a?.version === NOAH_MANDATE_ACK_VERSION);
/** 委任状の行の acks（JSON）を、上の関数で見る。 */
function acksCurrent(json: unknown): boolean {
  try { return ackVersionsCurrent(JSON.parse(str(json))); } catch { return false; }
}

/** 範囲の行を足す文（委任状を足す文と、同じまとまりで流す）。その委任状が、今入った生きている行の時だけ入る。 */
export function mandateScopeStatement(db: D1Database, input: { mandateId: string; scope: Pick<HandMandateScope, 'workKinds' | 'priceCapYen'>; months: number; now: number }): D1PreparedStatement {
  return db.prepare(`INSERT INTO noah_hand_mandate_scopes (mandate_id, root_id, term, months, work_kinds, price_cap_yen, created_at)
      SELECT id, id, 1, ?, ?, ?, ? FROM noah_mandates WHERE id = ? AND revoked_at IS NULL`)
    .bind(input.months, JSON.stringify(input.scope.workKinds), input.scope.priceCapYen, input.now, input.mandateId);
}

/** 委任状に、範囲の行を付ける。行が無い委任状は scope を null にする。表がまだ無い時は、付けずに返す（missing が true）。 */
export async function attachMandateScopes<T extends HandMandate>(db: D1Database, mandates: T[]): Promise<{ mandates: (T & { scope?: HandMandateScope | null })[]; missing: boolean }> {
  if (!mandates.length) return { mandates, missing: false };
  try {
    const rows = await db.prepare(`SELECT mandate_id, root_id, term, months, work_kinds, price_cap_yen FROM noah_hand_mandate_scopes WHERE mandate_id IN (${mandates.map(() => '?').join(', ')})`)
      .bind(...mandates.map((m) => m.id)).all<Row>();
    const byId = new Map((rows.results ?? []).map((r) => [str(r.mandate_id), scopeOf(r)]));
    return { mandates: mandates.map((m) => ({ ...m, scope: byId.get(m.id) ?? null })), missing: false };
  } catch (error) { if (termsMissing(error)) return { mandates, missing: true }; throw error; }
}

/**
 * 延ばした結果。extended: 今回延びた。already: その委任状は、もう延ばしてある（2 回目。何も変えない）。early: まだ延ばせる幅に入っていない。
 * text: 委任状の文か、同意した売り場の注意の文の、版が変わった（前の版の同意を、次の期へ写さない）。design: Agent の設計が変わった（どちらも、読み直して出し直す）。none: 延ばせる委任状が無い。
 */
export type MandateExtendOutcome = 'extended' | 'already' | 'early' | 'text' | 'design' | 'none';
/** reagree: 文の版か範囲の行が今と合わない（出し直しが要る）。設計が変わったかは、designDigest を今の設計と比べて見る（sweepMandateNotices）。 */
export type MandateDue = { mandateId: string; ownerId: string; agentId: string; expiresAt: number; kind: MandateNoticeKind; reagree: boolean; designDigest: string };

export type NoahHandTerms = ReturnType<typeof createNoahHandTerms>;
export function createNoahHandTerms(deps: { db: D1Database }) {
  const { db } = deps;
  let known: boolean | null = null;
  /** 範囲と知らせの表が、両方ある。 */
  async function ready(): Promise<boolean> {
    if (known !== null) return known;
    try {
      await db.prepare('SELECT 1 FROM noah_hand_mandate_scopes LIMIT 1').first();
      await db.prepare('SELECT 1 FROM noah_hand_mandate_notices LIMIT 1').first();
      known = true;
    } catch (error) { if (!termsMissing(error)) throw error; known = false; }
    return known;
  }
  const one = (sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args).first<Row>();

  return {
    ready,
    scopeStatement: (input: Parameters<typeof mandateScopeStatement>[1]) => mandateScopeStatement(db, input),

    /**
     * 期限を 1 期ぶん延ばす。textVersion は今の委任状の文の版、designDigest は今の Agent の設計の digest。newId は、新しい委任状の ID。
     * 条件は、範囲の行を足す 1 つの文の中でもう一度見る（生きている・幅に入っている・版と設計が同じ）。前の委任状を止めるのも、新しい委任状を足すのも、
     * その行が今入った時だけ。同時に 2 回来ても、root_id と term の一意の索引で、2 つ目は入らない。
     */
    async extend(input: { ownerId: string; agentId: string; mandateId: string; newId: string; textVersion: string; designDigest: string; now: number }): Promise<MandateExtendOutcome> {
      if (!await ready()) return 'none';
      const read = () => one(`SELECT m.revoked_at, m.expires_at, m.text_version, m.acks, m.design_digest, s.root_id, s.term, s.months
          FROM noah_mandates m JOIN noah_hand_mandate_scopes s ON s.mandate_id = m.id WHERE m.id = ? AND m.owner_id = ? AND m.agent_id = ?`, input.mandateId, input.ownerId, input.agentId);
      /** 次の期の委任状が、もう在る。 */
      const succeeded = async (rootId: string, term: number) => !!await one(`SELECT 1 FROM noah_hand_mandate_scopes s JOIN noah_mandates n ON n.id = s.mandate_id
          WHERE s.root_id = ? AND s.term = ? AND n.owner_id = ? AND n.agent_id = ?`, rootId, term + 1, input.ownerId, input.agentId);
      const row = await read();
      if (!row) return 'none';
      const rootId = str(row.root_id), term = Number(row.term);
      if (row.revoked_at !== null) return await succeeded(rootId, term) ? 'already' : 'none';
      if (str(row.text_version) !== input.textVersion || !acksCurrent(row.acks)) return 'text';
      if (str(row.design_digest) !== input.designDigest) return 'design';
      const until = input.now + mandateNoticeWindowMs();
      if (Number(row.expires_at) > until) return 'early';
      // 切れる前に押した時は、今の期限から 1 期。切れた後に押した時は、押した時から 1 期。
      const expiresAt = handMonthsLater(Math.max(input.now, Number(row.expires_at)), Number(row.months));
      const made = 'EXISTS (SELECT 1 FROM noah_hand_mandate_scopes WHERE mandate_id = ?)';
      const [scope] = await db.batch([
        db.prepare(`INSERT INTO noah_hand_mandate_scopes (mandate_id, root_id, term, months, work_kinds, price_cap_yen, created_at)
            SELECT ?, p.root_id, p.term + 1, p.months, p.work_kinds, p.price_cap_yen, ? FROM noah_hand_mandate_scopes p JOIN noah_mandates m ON m.id = p.mandate_id
            WHERE p.mandate_id = ? AND m.owner_id = ? AND m.agent_id = ? AND m.revoked_at IS NULL AND m.expires_at <= ? AND m.text_version = ? AND m.design_digest = ?
            ON CONFLICT DO NOTHING`).bind(input.newId, input.now, input.mandateId, input.ownerId, input.agentId, until, input.textVersion, input.designDigest),
        db.prepare(`UPDATE noah_mandates SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL AND ${made}`).bind(input.now, input.mandateId, input.newId),
        db.prepare(`INSERT INTO noah_mandates (id, owner_id, agent_id, design_digest, hands, level, destinations, future, sends_per_day, signups_per_month, mode, acks, text_version, agreed_at, expires_at, revoked_at)
            SELECT ?, owner_id, agent_id, design_digest, hands, level, destinations, future, sends_per_day, signups_per_month, mode, acks, text_version, ?, ?, NULL
            FROM noah_mandates WHERE id = ? AND ${made}`).bind(input.newId, input.now, expiresAt, input.mandateId, input.newId),
      ]);
      if (changes(scope) > 0) return 'extended';
      // 同時に来た別の操作（延ばす・止める）が先に入った。今の様子を読み直して答える。
      const after = await read();
      return after && after.revoked_at !== null && await succeeded(rootId, term) ? 'already' : 'none';
    },

    /**
     * 今、知らせる委任状（止めていない物だけ。期限の近い順）。1 つの委任状につき、いちばん急ぐ 1 種類だけを返す。
     * 切れた → expired。切れる前で、文の版が今と違う（手が止まっている）→ 期限に関係なく、文の版の知らせ。まだ知らせていない時だけで、知らせた後は、下の期限の知らせに戻る。
     * 切れる前 → 候補の日数（7 日・30 日）のうち、もう過ぎた一番短い物。同意した時にもう幅の中だった日数は、知らせない。
     * いちばん早い知らせ（30 日前）は、期限までが shortTermDays 以下の委任状には出さない。
     */
    async due(now: number, limit: number = NOAH_MANDATE_TERMS.sweepRows): Promise<MandateDue[]> {
      if (!await ready()) return [];
      const days = [...NOAH_EARN_CAPS.mandateNoticeDays].sort((a, b) => a - b);
      const textKind = mandateTextNoticeKind();
      const whens = days.map(() => 'WHEN m.expires_at <= ? AND m.agreed_at < m.expires_at - ? THEN ?').join(' ');
      /** その日数の知らせを出す、同意した時から期限までの日数（これより長い時だけ）。 */
      const longerThan = (d: number) => (d === days.at(-1) ? Math.max(d, NOAH_MANDATE_TERMS.shortTermDays) : d);
      const rows = await db.prepare(`SELECT d.*, EXISTS (SELECT 1 FROM noah_hand_mandate_scopes s WHERE s.mandate_id = d.id) AS scoped FROM (
            SELECT m.id, m.owner_id, m.agent_id, m.expires_at, m.text_version, m.acks, m.design_digest, CASE WHEN m.expires_at <= ? THEN 'expired'
                WHEN m.text_version <> ? AND NOT EXISTS (SELECT 1 FROM noah_hand_mandate_notices v WHERE v.mandate_id = m.id AND v.kind = ?) THEN ? ${whens} END AS kind
            FROM noah_mandates m WHERE m.revoked_at IS NULL AND (m.expires_at <= ? OR m.text_version <> ?)) d
          WHERE d.kind IS NOT NULL AND NOT EXISTS (SELECT 1 FROM noah_hand_mandate_notices n WHERE n.mandate_id = d.id AND n.kind = d.kind)
          ORDER BY d.expires_at, d.id LIMIT ?`)
        .bind(now, NOAH_MANDATE_TEXT_VERSION, textKind, textKind, ...days.flatMap((d) => [now + d * DAY_MS, longerThan(d) * DAY_MS, `soon-${d}`]), now + mandateNoticeWindowMs(), NOAH_MANDATE_TEXT_VERSION, limit).all<Row>();
      return (rows.results ?? []).map((r) => ({ mandateId: str(r.id), ownerId: str(r.owner_id), agentId: str(r.agent_id), expiresAt: Number(r.expires_at), kind: str(r.kind) as MandateNoticeKind,
        reagree: Number(r.scoped) === 0 || str(r.text_version) !== NOAH_MANDATE_TEXT_VERSION || !acksCurrent(r.acks), designDigest: str(r.design_digest) }));
    },

    /**
     * 知らせた印を置く。より遠い日数の知らせも、済んだ事にする（7 日前を知らせた後に、30 日前を知らせない）。
     * 文の版の知らせの時は、もう幅に入っている日数の知らせも済んだ事にする（同じ出し直しの案内を、続けて 2 回出さない）。
     */
    async mark({ mandateId, kind, expiresAt }: Pick<MandateDue, 'mandateId' | 'kind' | 'expiresAt'>, now: number): Promise<void> {
      const past = (d: number) => (kind === 'expired' ? true : isTextNotice(kind) ? expiresAt - now <= d * DAY_MS : d > Number(kind.slice('soon-'.length)));
      const kinds: string[] = [kind, ...NOAH_EARN_CAPS.mandateNoticeDays.filter(past).map((d) => `soon-${d}`)];
      await db.batch(kinds.map((k) => db.prepare('INSERT INTO noah_hand_mandate_notices (mandate_id, kind, sent_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(mandateId, k, now)));
    },
  };
}

/**
 * 知らせが、続けて任せるの知らせの表（noah_standing_messages）に入ったか。
 * true: 入っている。null: その Agent は続けて任せていない（知らせる先が無い）。false: 入っていない（次の見回りでもう一度入れる）。
 */
export async function mandateNoticeDelivered(db: D1Database, ownerId: string, agentId: string, dedupeKey: string): Promise<boolean | null> {
  if (await db.prepare('SELECT 1 FROM noah_standing_messages WHERE owner_id = ? AND agent_id = ? AND dedupe_key = ?').bind(ownerId, agentId, dedupeKey).first()) return true;
  return await db.prepare('SELECT 1 FROM noah_standing_agents WHERE owner_id = ? AND agent_id = ?').bind(ownerId, agentId).first() ? false : null;
}

/**
 * 期限の知らせの見回り。知らせを入れ、表に入った事を確かめてから、送った印を置く。
 * 途中で止まった時・入れられなかった時は、印を置かない（次の見回りで、もう一度入れる。同じ鍵の知らせは 1 行にしかならない）。
 * notice は、続けて任せるの知らせを足す関数（lib/noah-standing-engine.ts の handNotice）。delivered は、上の mandateNoticeDelivered。
 * designDigest は、その Agent の今の設計の digest（無い時・読めない時は null）。「期限を延ばす」が押せない委任状に、押すように案内しないために見る。省くと、設計は見ない。
 * 返すのは、今回、新しく印を置いた数。
 */
export async function sweepMandateNotices(deps: {
  terms: Pick<NoahHandTerms, 'due' | 'mark'>;
  notice: (ownerId: string, agentId: string, code: string, dedupeKey: string) => Promise<unknown>;
  delivered: (ownerId: string, agentId: string, dedupeKey: string) => Promise<boolean | null>;
  designDigest?: (ownerId: string, agentId: string) => Promise<string | null>;
  now: () => number;
}): Promise<number> {
  let marked = 0;
  for (const due of await deps.terms.due(deps.now())) {
    try {
      const key = mandateNoticeKey(due.mandateId, due.kind);
      const reagree = due.reagree || isTextNotice(due.kind) || (!!deps.designDigest && await deps.designDigest(due.ownerId, due.agentId).catch(() => null) !== due.designDigest);
      await deps.notice(due.ownerId, due.agentId, mandateNoticeCode(due.kind, reagree), key);
      if (await deps.delivered(due.ownerId, due.agentId, key) === false) continue;
      await deps.terms.mark(due, deps.now());
      marked += 1;
    } catch { /* 次の見回りで、もう一度。 */ }
  }
  return marked;
}
