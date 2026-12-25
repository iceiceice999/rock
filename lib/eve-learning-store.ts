/**
 * 学習の入口の記録を読む・書く（D1。task 248。設計: docs/noah/model-shelf-design-20261211.md の 3 章）。
 *
 * - 同意（eve_learning_consents）: 本人が、目的「専門家の学習」に、工程と期間を決めて同意する・取り消す。
 *   成果データの提供（noah_result_contributions）とは別の表で、別の同意。その同意を読まない。
 * - 判定（eve_learning_decisions）: decideLearning の結果を 1 行で残す。本文は入れない（hash だけ）。object_key は NULL で書く。
 *   本文を R2 の学習専用の置き場に置いて object_key を書く所・取り消しで消す所・束にする所は、lib/eve-learning-corpus.ts。
 * - 表が無い D1（移行 0074 を本番に当てる前）では「準備中」（null・'missing'）として扱い、ほかの機能を止めない
 *   （lib/eve-fund-store.ts と同じ扱い）。
 * - 本人の範囲（ownerScope）で絞る。他人の同意を読めない・変えられない。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import {
  decideLearning, readLearningConsent, readLearningRecord, EVE_LEARNING_GATE_VERSION, EVE_LEARNING_PURPOSE,
  type LearningConsent, type LearningReason,
} from './eve-learning-gate.ts';
import {
  EVE_LEARNING_CONSENT_LIMIT, EVE_LEARNING_NOTICE_VERSION, EVE_LEARNING_PERIODS, EVE_LEARNING_REASON_LABELS,
  EVE_LEARNING_RECORD_PAGE, EVE_LEARNING_STEPS, eveLearningPeriodMs,
  type EveLearningConsentView, type EveLearningRecordView,
} from './eve-learning-contract.ts';
import { learningRecordFromWork, type LearningField } from './eve-learning-record.ts';
import { ownerScopeFor, readOwnerScope } from './owner-intent.ts';

type Db = Pick<D1Database, 'prepare'>;

export type EveLearningConsentRow = {
  id: string; owner_scope: string; purpose: string; step_refs_json: string; notice_version: string;
  third_party_free: number; starts_at: number; ends_at: number; revoked_at: number | null; created_at: number;
};
type DecisionRow = { work_id: string; step_ref: string; gate_version: string; eligible: number; reasons_json: string; decided_at: number };

const missingTable = (error: unknown) => error instanceof Error && /no such table/i.test(error.message);
function fail(message: string, status = 400): never { throw new NoahAgentError(message, status); }
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
const STEP_REFS = EVE_LEARNING_STEPS.map(step => step.ref);
const PERIOD_DAYS = EVE_LEARNING_PERIODS.map(period => period.days);
const REASONS = Object.keys(EVE_LEARNING_REASON_LABELS) as LearningReason[];

/** 表の行を、本人に見せる形にする。 */
function present(row: EveLearningConsentRow, now: number): EveLearningConsentView {
  let steps: string[] = [];
  try { const parsed: unknown = JSON.parse(row.step_refs_json); if (Array.isArray(parsed)) steps = parsed.filter((s): s is string => typeof s === 'string'); } catch { steps = []; }
  return {
    id: row.id, stepRefs: steps, noticeVersion: row.notice_version, thirdPartyFree: row.third_party_free === 1,
    startsAt: row.starts_at, endsAt: row.ends_at, revokedAt: row.revoked_at, createdAt: row.created_at,
    state: row.revoked_at !== null ? 'revoked' : now < row.starts_at || now >= row.ends_at ? 'expired' : 'active',
  };
}
/** 表の行を、判定に渡す同意にする。形の違う行は null（判定に使わない）。 */
function consentFromRow(row: EveLearningConsentRow): LearningConsent | null {
  let stepRefs: unknown;
  try { stepRefs = JSON.parse(row.step_refs_json); } catch { return null; }
  return readLearningConsent({
    id: row.id, ownerScope: row.owner_scope, purpose: row.purpose, stepRefs,
    startsAt: row.starts_at, endsAt: row.ends_at,
    thirdPartyFree: row.third_party_free === 1 ? true : row.third_party_free === 0 ? false : null,
    revokedAt: row.revoked_at,
  });
}
function presentDecision(row: DecisionRow): EveLearningRecordView {
  let codes: LearningReason[] = [];
  try { const parsed: unknown = JSON.parse(row.reasons_json); if (Array.isArray(parsed)) codes = parsed.filter((r): r is LearningReason => REASONS.includes(r as LearningReason)); } catch { codes = []; }
  return {
    workId: row.work_id, stepRef: row.step_ref, gateVersion: row.gate_version, eligible: row.eligible === 1,
    reasons: codes.map(code => ({ code, label: EVE_LEARNING_REASON_LABELS[code] })), decidedAt: row.decided_at,
  };
}

/** 同意する時の入力を読む。知らない鍵・形の違う値は 400。 */
function readConsentInput(input: Record<string, unknown>) {
  const keys = ['action', 'id', 'noticeVersion', 'stepRefs', 'days', 'thirdPartyFree'];
  if (Object.keys(input).length !== keys.length || !Object.keys(input).every(key => keys.includes(key))) fail('同意の内容を確かめてください。');
  if (!uuid(input.id)) fail('操作の番号を確かめてください。読み直してから、もう一度同意してください。');
  if (input.noticeVersion !== EVE_LEARNING_NOTICE_VERSION) fail('注意の文が新しくなりました。読み直して、もう一度確かめてください。', 409);
  const steps = input.stepRefs;
  if (!Array.isArray(steps) || steps.length < 1 || steps.length > STEP_REFS.length || !steps.every(step => typeof step === 'string' && STEP_REFS.includes(step)) || new Set(steps).size !== steps.length) {
    fail('対象の工程を 1 つ以上選んでください。');
  }
  if (typeof input.days !== 'number' || !PERIOD_DAYS.includes(input.days)) fail('期間を選んでください。');
  if (input.thirdPartyFree !== true) fail('入力に、自分以外の人が権利を持つ文章が入っていない事を確かめてください。');
  // 並びを決めておく（同じ選び方なら、同じ行の中身になる）。
  const stepRefs = STEP_REFS.filter(step => (steps as string[]).includes(step));
  return { id: input.id, stepRefs, days: input.days };
}

export type EveLearningStoreDependencies = { db: Db; now: () => number };

export function createEveLearningStore({ db, now }: EveLearningStoreDependencies) {
  /** 本人の同意（新しい順）。表が無ければ null（準備中）。 */
  async function consents(ownerScope: string): Promise<EveLearningConsentView[] | null> {
    try {
      const rows = await db.prepare('SELECT * FROM eve_learning_consents WHERE owner_scope=? ORDER BY created_at DESC, id LIMIT ?')
        .bind(ownerScope, EVE_LEARNING_CONSENT_LIMIT).all<EveLearningConsentRow>();
      const at = now();
      return rows.results.map(row => present(row, at));
    } catch (error) {
      if (missingTable(error)) return null;
      throw error;
    }
  }

  /** 本人の記録の判定（新しい順）。表が無ければ null（準備中）。 */
  async function records(ownerScope: string): Promise<EveLearningRecordView[] | null> {
    try {
      const rows = await db.prepare(`SELECT work_id, step_ref, gate_version, eligible, reasons_json, decided_at FROM eve_learning_decisions
        WHERE owner_scope=? ORDER BY decided_at DESC, work_id, step_ref LIMIT ?`).bind(ownerScope, EVE_LEARNING_RECORD_PAGE).all<DecisionRow>();
      return rows.results.map(presentDecision);
    } catch (error) {
      if (missingTable(error)) return null;
      throw error;
    }
  }

  /**
   * 同意する。同じ操作の番号（id）での再送は、中身が同じなら今の行を返し、2 重に作らない。中身が違えば 409。
   * 他人の同意の番号を送っても、その同意は読めず・変えられない（409）。表が無ければ 'missing'（準備中）。
   */
  async function consent(ownerScope: string, raw: Record<string, unknown>): Promise<EveLearningConsentView | 'missing'> {
    const input = readConsentInput(raw);
    const stepsJson = JSON.stringify(input.stepRefs), period = eveLearningPeriodMs(input.days);
    const same = (row: EveLearningConsentRow) => row.owner_scope === ownerScope && row.step_refs_json === stepsJson
      && row.notice_version === EVE_LEARNING_NOTICE_VERSION && row.third_party_free === 1 && row.ends_at - row.starts_at === period;
    try {
      const previous = await db.prepare('SELECT * FROM eve_learning_consents WHERE id=?').bind(input.id).first<EveLearningConsentRow>();
      if (previous) {
        if (!same(previous)) fail('同じ操作の内容は変えられません。読み直してから、もう一度同意してください。', 409);
        return present(previous, now());
      }
      const at = now();
      // 本人あたりの上限は、書く文の中で数える（数えてから書くまでの間に、別の書き込みが入っても超えない）。
      await db.prepare(`INSERT OR IGNORE INTO eve_learning_consents(id,owner_scope,purpose,step_refs_json,notice_version,third_party_free,starts_at,ends_at,revoked_at,created_at)
        SELECT ?,?,?,?,?,1,?,?,NULL,? WHERE (SELECT COUNT(*) FROM eve_learning_consents WHERE owner_scope=?)<?`)
        .bind(input.id, ownerScope, EVE_LEARNING_PURPOSE, stepsJson, EVE_LEARNING_NOTICE_VERSION, at, at + period, at, ownerScope, EVE_LEARNING_CONSENT_LIMIT).run();
      const saved = await db.prepare('SELECT * FROM eve_learning_consents WHERE id=?').bind(input.id).first<EveLearningConsentRow>();
      if (!saved) fail(`同意は 1 人 ${EVE_LEARNING_CONSENT_LIMIT} 件までです。`, 409);
      if (!same(saved)) fail('同じ操作の内容は変えられません。読み直してから、もう一度同意してください。', 409);
      return present(saved, now());
    } catch (error) {
      if (missingTable(error)) return 'missing';
      throw error;
    }
  }

  /** 取り消す。本人の同意だけ。2 回目は、今の行をそのまま返す。無ければ 404。表が無ければ 'missing'。 */
  async function revoke(ownerScope: string, id: unknown): Promise<EveLearningConsentView | 'missing'> {
    if (!uuid(id)) fail('取り消す同意を選び直してください。');
    try {
      await db.prepare('UPDATE eve_learning_consents SET revoked_at=? WHERE owner_scope=? AND id=? AND revoked_at IS NULL').bind(now(), ownerScope, id).run();
      const row = await db.prepare('SELECT * FROM eve_learning_consents WHERE owner_scope=? AND id=?').bind(ownerScope, id).first<EveLearningConsentRow>();
      if (!row) fail('同意が見つかりません。読み直してください。', 404);
      return present(row, now());
    } catch (error) {
      if (missingTable(error)) return 'missing';
      throw error;
    }
  }

  /** 本人の操作（同意・取り消し）。 */
  async function mutate(ownerScope: string, input: unknown) {
    if (!object(input)) fail('操作の内容を確かめてください。');
    if (input.action === 'revoke') {
      if (Object.keys(input).length !== 2) fail('取り消す同意を選び直してください。');
      return revoke(ownerScope, input.id);
    }
    if (input.action === 'consent') return consent(ownerScope, input);
    fail('対応しない操作です。');
  }

  /**
   * 判定して、判定の表に 1 行ずつ残す。
   * - values: 組み立て済みの記録（unknown）。readLearningRecord で読めない物は保存せず unreadable に数える。
   * - examHashes: 工程ごとの、評価用の問いの本文の hash。その工程の集まりが無い記録は、C8 を確かめられないので保存せず noExamSet に数える。
   * - 同意は、記録の本人の物だけを表から読む（取り消した物も渡す。decideLearning が consent-revoked を返すため）。
   * - 同じ (work_id, step_ref, gate_version) の行が既にあれば、書き換えない（kept）。
   * 表が無ければ 'missing'（何も書かない）。
   */
  async function saveDecisions(values: readonly unknown[], examHashes: ReadonlyMap<string, ReadonlySet<string>>) {
    if (!Array.isArray(values) || values.length > 1000) fail('判定する記録は、1 回に 1,000 件までです。', 413);
    const result = { saved: 0, kept: 0, unreadable: 0, noExamSet: 0, unreadableConsents: 0 };
    const owners = new Map<string, LearningConsent[]>();
    try {
      for (const value of values) {
        const record = readLearningRecord(value);
        if (!record) { result.unreadable++; continue; }
        const exams = examHashes.get(record.stepRef);
        if (!exams) { result.noExamSet++; continue; }
        let mine = owners.get(record.ownerScope);
        if (!mine) {
          const rows = await db.prepare('SELECT * FROM eve_learning_consents WHERE owner_scope=? ORDER BY created_at, id LIMIT ?')
            .bind(record.ownerScope, EVE_LEARNING_CONSENT_LIMIT).all<EveLearningConsentRow>();
          mine = [];
          for (const row of rows.results) {
            const read = consentFromRow(row);
            if (read) mine.push(read); else result.unreadableConsents++;
          }
          owners.set(record.ownerScope, mine);
        }
        const decision = decideLearning(record, mine, exams, now());
        const saved = await db.prepare(`INSERT OR IGNORE INTO eve_learning_decisions(work_id,step_ref,owner_scope,gate_version,eligible,reasons_json,consent_id,text_sha256,object_key,decided_at,removed_at)
          VALUES(?,?,?,?,?,?,?,?,NULL,?,NULL)`).bind(
          record.workId, record.stepRef, record.ownerScope, EVE_LEARNING_GATE_VERSION, decision.eligible ? 1 : 0,
          JSON.stringify(decision.eligible ? [] : decision.reasons), decision.eligible ? decision.consentId : null, record.textSha256, now(),
        ).run();
        if (saved.meta.changes === 1) result.saved++; else result.kept++;
      }
      return result;
    } catch (error) {
      if (missingTable(error)) return 'missing' as const;
      throw error;
    }
  }

  /**
   * 検収が終わった本人の仕事を 1 件読み、記録を組み立てて判定し、残す。
   * 今の仕事の記録から取れない欄があれば、判定も保存もせず、足りない欄を返す（勝手に値を入れない）。
   */
  async function judgeWork(owner: string, workId: string, examHashes: ReadonlyMap<string, ReadonlySet<string>>):
    Promise<{ state: 'not-found' | 'not-finished' } | { state: 'unreadable'; missing: LearningField[] } | { state: 'judged'; result: Awaited<ReturnType<typeof saveDecisions>> }> {
    if (typeof workId !== 'string' || workId.length < 1 || workId.length > 200) fail('仕事を選び直してください。');
    const row = await db.prepare('SELECT payload FROM work_jobs WHERE user_id=? AND id=?').bind(owner, workId).first<{ payload: string }>();
    if (!row) return { state: 'not-found' };
    let job: unknown;
    try { job = JSON.parse(row.payload); } catch { return { state: 'unreadable', missing: [] }; }
    const ownerScope = readOwnerScope(await ownerScopeFor(owner));
    if (!ownerScope) fail('本人を確かめられません。', 503);
    const built = learningRecordFromWork(job, ownerScope);
    if (built.state !== 'record') return built;
    return { state: 'judged', result: await saveDecisions([built.record], examHashes) };
  }

  return { consents, records, consent, revoke, mutate, saveDecisions, judgeWork };
}
