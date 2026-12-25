import { NoahAgentError } from './noah-agent-upload.ts';
import { NOAH_BUNSHIN_LIMITS as L, NOAH_BUNSHIN_POINTS_MARK as MARK, type BunshinDecision, type BunshinGateTopic, type BunshinOutcome, type BunshinReason, type BunshinSourceKind, type BunshinTopic, type BunshinVerdict, type BunshinStatementKind, type BunshinStatementState } from './noah-bunshin.ts';
import { bunshinTickSize, NOAH_BUNSHIN_INTAKE as INTAKE } from './noah-bunshin-intake.ts';

export type BunshinOwner = {
  owner_id: string; state: 'on' | 'resting' | 'frozen'; rest_reason: string | null; min_rate: number;
  answer_decided: number; answer_provisional: number; revoke_window_ms: number; revision: number; last_seen_at: number;
};
export type BunshinPair = {
  id: string; owner_id: string; asker_id: string | null; state: 'invited' | 'active' | 'ended';
  owner_label_cipher: string; asker_label_cipher: string | null; expires_at: number; revision: number;
};
export type BunshinSource = {
  id: string; owner_id: string; kind: BunshinSourceKind; body_cipher: string | null;
  body_sha256: string; given_kind: BunshinStatementKind | null; recorded_at: number; received_at: number;
  audience: string; state: 'pending' | 'done' | 'empty' | 'failed'; processed_at: number | null;
  attempts: number; statements: number; dropped_lines: number;
};
export type BunshinStatement = {
  id: string; owner_id: string; source_id: string; kind: BunshinStatementKind; state: BunshinStatementState; text_cipher: string | null;
  other_id: string | null; said_at: number; confirmed_at: number | null; private_forced: number; audience: string; revision: number;
  created_at: number; updated_at: number;
};
export type BunshinCheck = {
  id: string; owner_id: string; kind: 'conflict' | 'aging'; statement_id: string; other_id: string | null;
  day: string; state: 'open' | 'answered' | 'skipped'; revision: number;
};

export type BunshinGate = {
  owner_id: string; topic: BunshinGateTopic; decided_open: number; provisional_open: number; revision: number;
  decided_closed_reason: 'owner' | 'auto_miss' | null; provisional_closed_reason: 'owner' | 'auto_miss' | 'auto_undo' | null;
};
export type BunshinGateOpening = { owner_id: string; topic: 'work' | 'plan'; opened_by: 'rate' | 'owner_early'; opened_at: number };
export type BunshinQuestion = {
  id: string; pair_id: string; owner_id: string; asker_id: string; topic_asked: BunshinTopic; topic_effective: BunshinTopic;
  question_cipher: string; undo_cipher: string | null; reversible_claim: number; shadow: number;
  predicted_kind: BunshinDecision['kind']; predicted_value: 'ok' | 'no' | null; predicted_reason: BunshinReason | null;
  answer_kind: BunshinDecision['kind']; answer_value: 'ok' | 'no' | null; answer_reason: BunshinReason | null;
  evidence: string; quotes_cipher: string | null; owner_verdict: BunshinVerdict | null; owner_note_cipher: string | null;
  verdict_at: number | null; outcome: BunshinOutcome | null;
  state: 'waiting' | 'answered' | 'expired' | 'given' | 'provisional' | 'confirmed' | 'revoked' | 'settled' | 'unseen' | 'withdrawn';
  ask_expires_at: number | null; valid_until: number | null; revoke_until: number | null; seen_at: number | null;
  undo_state: 'needed' | 'undone' | 'cannot' | null; undo_note_cipher: string | null;
  created_at: number; updated_at: number; revision: number;
};

export type BunshinPointRow = {
  statement_id: string; owner_id: string; point_id: string; speaker: 'unknown' | 'owner' | 'other';
  point_kind: 'decision' | 'instruction' | 'rejection'; reading_cipher: string | null; replaces: string; made_at: number;
};

type Value = string | number | null;
type Fields = Record<string, Value>;
type Table = 'owners' | 'pairs' | 'sources' | 'statements' | 'checks' | 'questions' | 'gates' | 'gate_openings' | 'question_askers' | 'statement_points' | 'source_speakers';
type Put = { table: Table; fields: Fields; where?: Fields; guard?: { sql: string; values: Value[] } };

type QuestionNotice = { id: string; asker_id: string };
const openProvisionals = "state IN ('provisional','settled','unseen') AND owner_verdict IS NULL";
const noticeKinds = "answer_kind IN ('ask','provisional')";
const live = "'candidate','new','active','held'";
// 貼った会話は、話し手の数の行があり、1 人だけの物に限る。行が無い物は、分からないので入れない。辞書の言葉は、辞書の側が話し手を選んでいる。
const batchSource = `m.kind='conversation' AND m.dropped_lines=0 AND (
  EXISTS (SELECT 1 FROM noah_bunshin_source_speakers k WHERE k.source_id=m.id AND k.speakers<2)
  OR EXISTS (SELECT 1 FROM noah_bunshin_statement_points p WHERE p.statement_id=s.id))`;
// 辞書の取り込みの途中の印は、読む本文が無い。モデルの列・受領票・速さには出さない。
const notMark = `body_sha256<>'${MARK}'`;
const missing = (error: unknown) => error instanceof Error && /no such table: noah_bunshin_/i.test(error.message);
const changed = (result: D1Result) => (result.meta.changes ?? 0) > 0;

export function createNoahBunshinStore({ db }: { db: D1Database }) {
  const bind = (sql: string, values: Value[]) => db.prepare(sql).bind(...values);
  async function rows<T>(sql: string, ...values: Value[]): Promise<T[]> {
    try { return (await bind(sql, values).all<T>()).results; } catch (error) {
      if (missing(error)) return [];
      throw error;
    }
  }
  async function first<T>(sql: string, ...values: Value[]): Promise<T | null> {
    return (await rows<T>(sql, ...values))[0] ?? null;
  }
  async function write(sql: string, ...values: Value[]) {
    try { return changed(await bind(sql, values).run()); } catch (error) {
      if (missing(error)) throw new NoahAgentError('setup-required', 503);
      if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) return false;
      throw error;
    }
  }
  function where(fields: Fields) {
    return Object.keys(fields).map((name) => `${name} IS ?`).join(' AND ');
  }
  function prepare(put: Put) {
    const table = 'noah_bunshin_' + put.table;
    const columns = Object.keys(put.fields);
    const values = Object.values(put.fields);
    if (!put.where) {
      const target = `INSERT INTO ${table}(${columns.join(',')})`;
      const args = columns.map(() => '?').join(',');
      return put.guard ? bind(`${target} SELECT ${args} WHERE ${put.guard.sql}`, [...values, ...put.guard.values])
        : bind(`${target} VALUES (${args})`, values);
    }
    const update = columns.map((key) => `${key} = ?`).join(',');
    return bind(`UPDATE ${table} SET ${update} WHERE ${where(put.where)}`, [...values, ...Object.values(put.where)]);
  }
  const assertion = (table: Table, fields: Fields) => bind(
    `SELECT CASE WHEN EXISTS (SELECT 1 FROM noah_bunshin_${table} WHERE ${where(fields)}) THEN 1 ELSE abs(-9223372036854775808) END`, Object.values(fields));
  async function atomic(puts: Put[], guards: { table: Table; where: Fields }[] = [], guard?: { sql: string; values: Value[] }) {
    try {
      const assertions = guards.map((guard) => assertion(guard.table, guard.where));
      if (guard) assertions.push(bind(`SELECT CASE WHEN ${guard.sql} THEN 1 ELSE abs(-9223372036854775808) END`, guard.values));
      const results = await db.batch([...assertions, ...puts.map(prepare)]);
      return results.slice(assertions.length).every(changed);
    } catch (error) {
      if (missing(error)) throw new NoahAgentError('setup-required', 503);
      if (error instanceof Error && /integer overflow|UNIQUE constraint failed/i.test(error.message)) return false;
      throw error;
    }
  }
  const revoke = (scope: string, value: Value, now: number) => bind(
    `UPDATE noah_bunshin_questions SET state='revoked',undo_state='needed',updated_at=?,revision=revision+1
      WHERE ${openProvisionals} AND (${scope}) RETURNING id,asker_id`, [now, value]);
  return {
    atomic,
    owner: (owner: string) => first<BunshinOwner>('SELECT * FROM noah_bunshin_owners WHERE owner_id = ?', owner),
    pairs: (owner: string, now: number) => rows<BunshinPair>('SELECT * FROM noah_bunshin_pairs WHERE (owner_id=? OR asker_id=?) AND state<>\'ended\' AND expires_at>? ORDER BY invited_at DESC', owner, owner, now),
    pair: (id: string, owner: string) => first<BunshinPair>('SELECT * FROM noah_bunshin_pairs WHERE id=? AND (owner_id=? OR asker_id=?)', id, owner, owner),
    issuedInvite: (hash: string, now: number) => first<BunshinPair>("SELECT * FROM noah_bunshin_pairs WHERE invite_sha256=? AND state='invited' AND expires_at>?", hash, now),
    activePair: (owner: string, asker: string, now: number) => first<BunshinPair>("SELECT * FROM noah_bunshin_pairs WHERE owner_id=? AND asker_id=? AND state='active' AND expires_at>?", owner, asker, now),
    invite: (fields: Fields, owner: string, now: number) => atomic([{
      table: 'pairs', fields,
      guard: { sql: "(SELECT COUNT(*) FROM noah_bunshin_pairs WHERE owner_id=? AND state<>'ended' AND expires_at>?) < ?", values: [owner, now, L.pairsPerOwner] },
    }]),
    expirePairs: async (now: number) => {
      const result = await db.batch<QuestionNotice>([
        bind("UPDATE noah_bunshin_pairs SET state='ended',end_reason='expired',ended_at=?,invite_sha256=NULL,revision=revision+1 WHERE state<>'ended' AND expires_at<=?", [now, now]),
        bind("UPDATE noah_bunshin_questions SET valid_until=?,updated_at=?,revision=revision+1 WHERE state='given' AND valid_until>? AND pair_id IN (SELECT id FROM noah_bunshin_pairs WHERE expires_at<=?)", [now, now, now, now]),
        revoke('pair_id IN (SELECT id FROM noah_bunshin_pairs WHERE expires_at<=?)', now, now),
      ]);
      return result[2].results;
    },
    restIdle: (now: number) => rows<{ owner_id: string }>(
      "UPDATE noah_bunshin_owners SET state='resting',rest_reason='idle',updated_at=?,revision=revision+1 WHERE state='on' AND last_seen_at<=? RETURNING owner_id", now, now - L.idleRestMs),
    ownerPage: (after: string) => rows<BunshinOwner>('SELECT * FROM noah_bunshin_owners WHERE owner_id>? ORDER BY owner_id LIMIT 200', after),
    gates: (owner: string) => rows<BunshinGate>('SELECT * FROM noah_bunshin_gates WHERE owner_id=?', owner),
    gate: (owner: string, topic: BunshinGateTopic) => first<BunshinGate>('SELECT * FROM noah_bunshin_gates WHERE owner_id=? AND topic=?', owner, topic),
    // 仮の OK を開けた理由（0103）。行が無い種類と、表がまだ無い時は、割合の道として扱う。
    openings: (owner: string) => rows<BunshinGateOpening>('SELECT * FROM noah_bunshin_gate_openings WHERE owner_id=?', owner),
    opening: (owner: string, topic: BunshinTopic) => first<BunshinGateOpening>('SELECT * FROM noah_bunshin_gate_openings WHERE owner_id=? AND topic=?', owner, topic),
    given: (owner: string) => rows<BunshinQuestion>(
      "SELECT * FROM noah_bunshin_questions WHERE owner_id=? AND answer_kind='decided' ORDER BY created_at DESC, rowid DESC LIMIT ?", owner, L.listRows),
    actualOutcomes: (owner: string, topic: BunshinTopic, answer: 'decided' | 'provisional', corrected: string) => rows<{ id: string; outcome: 'hit' | 'miss' | null }>(
      "SELECT id,outcome FROM noah_bunshin_questions WHERE owner_id=? AND topic_effective=? AND answer_kind=? AND (outcome IN ('hit','miss') OR id=?) ORDER BY created_at DESC, rowid DESC LIMIT ?",
      owner, topic, answer, corrected, L.autoCloseWindow),
    provisionals: (owner: string) => rows<BunshinQuestion>(
      `SELECT * FROM noah_bunshin_questions WHERE owner_id=? AND (${openProvisionals} OR state IN ('confirmed','revoked'))
        AND answer_kind='provisional' ORDER BY CASE WHEN owner_verdict IS NULL AND state<>'revoked' THEN 0 ELSE 1 END,created_at DESC,rowid DESC LIMIT ?`, owner, L.listRows),
    provisionalCount: async (owner: string) => (await first<{ n: number }>(
      `SELECT COUNT(*) AS n FROM noah_bunshin_questions WHERE owner_id=? AND ${openProvisionals}`, owner))?.n ?? 0,
    provisionalCapacity: (owner: string, start: number, end: number, openMax: number = L.provisionalOpenMax) => ({
      sql: `(SELECT COUNT(*) FROM noah_bunshin_questions WHERE owner_id=? AND ${openProvisionals}) < ?
        AND (SELECT COUNT(*) FROM noah_bunshin_questions WHERE owner_id=? AND ${noticeKinds} AND created_at>=? AND created_at<?) < ?`,
      values: [owner, openMax, owner, start, end, L.pushPerOwnerDaily],
    }),
    // The inclusive seen-at boundary matches bunshinSettle. Updating only pending rows claims each notification once.
    settleProvisionals: (now: number, actor: string | null = null) => rows<QuestionNotice & { state: 'settled' | 'unseen' }>(
      `UPDATE noah_bunshin_questions SET state=CASE WHEN seen_at<=revoke_until THEN 'settled' ELSE 'unseen' END,updated_at=?,revision=revision+1
        WHERE state='provisional' AND revoke_until<=? AND (? IS NULL OR owner_id=? OR asker_id=?) RETURNING id,asker_id,state`,
      now, now, actor, actor, actor),
    seeGiven: (owner: string, ids: string[], now: number) => write(
      `UPDATE noah_bunshin_questions SET seen_at=? WHERE owner_id=? AND answer_kind<>'ask' AND seen_at IS NULL AND id IN (${ids.map(() => '?').join(',')})`,
      now, owner, ...ids),
    endPair: async (pair: BunshinPair, actor: string, now: number) => {
      try {
        const result = await db.batch<QuestionNotice>([
          bind("SELECT CASE WHEN EXISTS (SELECT 1 FROM noah_bunshin_pairs WHERE id=? AND revision=? AND state<>'ended' AND expires_at>?) THEN 1 ELSE abs(-9223372036854775808) END", [pair.id, pair.revision, now]),
          bind("UPDATE noah_bunshin_pairs SET state='ended',end_reason=?,ended_at=?,invite_sha256=NULL,revision=revision+1 WHERE id=?", [pair.owner_id === actor ? 'owner' : 'asker', now, pair.id]),
          bind("UPDATE noah_bunshin_questions SET state='expired',updated_at=?,revision=revision+1 WHERE pair_id=? AND state='waiting'", [now, pair.id]),
          bind("UPDATE noah_bunshin_questions SET valid_until=?,updated_at=?,revision=revision+1 WHERE pair_id=? AND state='given' AND valid_until>?", [now, now, pair.id, now]),
          revoke('pair_id=?', pair.id, now),
        ]);
        return result[4].results;
      } catch (error) {
        if (error instanceof Error && /integer overflow/i.test(error.message)) return false;
        throw error;
      }
    },
    panic: async (owner: string, revision: number, now: number) => {
      try {
        const result = await db.batch<QuestionNotice>([
          bind("SELECT CASE WHEN EXISTS (SELECT 1 FROM noah_bunshin_owners WHERE owner_id=? AND revision=? AND state<>'frozen') THEN 1 ELSE abs(-9223372036854775808) END", [owner, revision]),
          bind("UPDATE noah_bunshin_owners SET state='resting',rest_reason='panic',answer_decided=0,answer_provisional=0,updated_at=?,revision=revision+1 WHERE owner_id=? AND revision=?", [now, owner, revision]),
          bind("UPDATE noah_bunshin_gates SET decided_open=0,provisional_open=0,decided_closed_reason='owner',provisional_closed_reason=CASE WHEN provisional_closed_reason IN ('auto_miss','auto_undo') THEN provisional_closed_reason ELSE 'owner' END,updated_at=?,revision=revision+1 WHERE owner_id=?", [now, owner]),
          bind("UPDATE noah_bunshin_pairs SET state='ended',end_reason='panic',ended_at=?,invite_sha256=NULL,revision=revision+1 WHERE owner_id=? AND state<>'ended'", [now, owner]),
          bind("UPDATE noah_bunshin_questions SET state=CASE WHEN state='waiting' THEN 'expired' ELSE 'given' END,valid_until=MIN(valid_until,?),updated_at=?,revision=revision+1 WHERE owner_id=? AND state IN ('waiting','given')", [now, now, owner]),
          revoke('owner_id=?', owner, now),
        ]);
        return result[5].results;
      } catch (error) {
        if (error instanceof Error && /integer overflow/i.test(error.message)) return false;
        throw error;
      }
    },
    seen: (owner: string, now: number) => write('UPDATE noah_bunshin_owners SET last_seen_at=? WHERE owner_id=? AND last_seen_at<=?', now, owner, now - 3_600_000),
    source: (id: string, owner: string) => first<BunshinSource>('SELECT * FROM noah_bunshin_sources WHERE id=? AND owner_id=?', id, owner),
    matchingSource: (owner: string, hash: string) => first<BunshinSource>('SELECT * FROM noah_bunshin_sources WHERE owner_id=? AND body_sha256=?', owner, hash),
    lastSource: (owner: string) => first<BunshinSource>(`SELECT * FROM noah_bunshin_sources WHERE owner_id=? AND ${notMark} ORDER BY received_at DESC, rowid DESC LIMIT 1`, owner),
    // 本人ごとに 1 件ずつ回す。最近順番が回った人は、その時刻に並び直す（合図をまたいでも、1 人が列を占めない）。
    // givenOnly は、モデルが要らない材料（種類つき）だけを見る。枠が無い回に使う。
    due: async (now: number, givenOnly = false) => {
      const free = `FROM noah_bunshin_sources s LEFT JOIN noah_bunshin_source_claims c ON c.source_id=s.id
        WHERE s.state='pending' AND s.${notMark} AND (c.claim_until IS NULL OR c.claim_until<=?)${givenOnly ? ' AND s.given_kind IS NOT NULL' : ''}`;
      const waiting = (await first<{ n: number }>(`SELECT COUNT(*) AS n ${free}`, now))?.n ?? 0;
      if (!waiting) return [];
      return rows<{ id: string; owner_id: string }>(`WITH served AS (
          SELECT s.owner_id,MAX(c.claimed_at) AS served_at FROM noah_bunshin_source_claims c JOIN noah_bunshin_sources s ON s.id=c.source_id
          WHERE c.claim_until>? GROUP BY s.owner_id
        ), waiting AS (
          SELECT s.id,s.owner_id,s.received_at,s.rowid AS seq,ROW_NUMBER() OVER (PARTITION BY s.owner_id ORDER BY s.received_at,s.rowid) AS turn ${free}
        ) SELECT w.id,w.owner_id FROM waiting w LEFT JOIN served v ON v.owner_id=w.owner_id
          ORDER BY w.turn,MAX(w.received_at,COALESCE(v.served_at,0)),w.received_at,w.seq LIMIT ?`,
      now - INTAKE.roundMs, now, bunshinTickSize(waiting));
    },
    // 1 文の更新で、期限つきの印を付ける。取れた時だけ期限を返す。
    claimSource: async (id: string, now: number) => {
      const until = now + INTAKE.claimMs;
      return await write(`INSERT INTO noah_bunshin_source_claims(source_id,claim_until,claimed_at) VALUES (?,?,?)
        ON CONFLICT(source_id) DO UPDATE SET claim_until=excluded.claim_until,claimed_at=excluded.claimed_at WHERE claim_until<=?`, id, until, now, now) ? until : null;
    },
    // 終わらなかった材料は、次の合図が取れるように、自分の印だけを外す。claimed_at は順番のために残す。
    releaseSource: (id: string, until: number, now: number) => write(
      'UPDATE noah_bunshin_source_claims SET claim_until=? WHERE source_id=? AND claim_until=?', now, id, until),
    pending: (owner: string) => first<{ id: string }>("SELECT id FROM noah_bunshin_sources WHERE owner_id=? AND state='pending' LIMIT 1", owner),
    history: (owner: string) => rows<{ receivedAt: number; processedAt: number }>(`SELECT received_at AS receivedAt,processed_at AS processedAt FROM noah_bunshin_sources WHERE owner_id=? AND state='done' AND ${notMark} ORDER BY received_at DESC LIMIT ?`, owner, L.listRows),
    // 数は、足す時に限る（remaining）。取り消しの「だめ」だけは上限を超えるので、ここで切ると、比べる相手がそろわず new のまま止まる。
    statements: (owner: string) => rows<BunshinStatement>(`SELECT * FROM noah_bunshin_statements WHERE owner_id=? AND state IN (${live}) ORDER BY said_at DESC, rowid DESC`, owner),
    recent: (owner: string) => rows<BunshinStatement>('SELECT * FROM noah_bunshin_statements WHERE owner_id=? AND text_cipher IS NOT NULL ORDER BY said_at DESC, rowid DESC LIMIT ?', owner, L.listRows),
    statement: (id: string, owner: string) => first<BunshinStatement>('SELECT * FROM noah_bunshin_statements WHERE id=? AND owner_id=?', id, owner),
    // 取り込んだ人の比べ直しが遅れないよう、いつも取り込みの上限まで見る（続ける時間は合図の側で限る）。
    // waiting は、待っている本人の全部の数。順番は、最後に足した・見た時刻の古い人から。
    newOwners: () => rows<{ owner_id: string; waiting: number }>(
      "SELECT owner_id,COUNT(*) OVER () AS waiting FROM noah_bunshin_statements WHERE state='new' GROUP BY owner_id ORDER BY MAX(updated_at) LIMIT ?", INTAKE.tickMax),
    // 見ても進まなかった本人を、列の後ろへ回す。new の 1 行の updated_at だけを進める（中身は変わらないので revision は変えない）。
    passNew: (owner: string, now: number) => write(
      "UPDATE noah_bunshin_statements SET updated_at=? WHERE id=(SELECT id FROM noah_bunshin_statements WHERE owner_id=? AND state='new' LIMIT 1)", now, owner),
    liveCount: async (owner: string) => (await first<{ n: number }>(`SELECT COUNT(*) n FROM noah_bunshin_statements WHERE owner_id=? AND state IN (${live})`, owner))?.n ?? 0,
    consistent: (owner: string, snapshot: BunshinStatement[]) => ({
      sql: `COALESCE((SELECT group_concat(id || ':' || revision) FROM (
        SELECT id, revision FROM noah_bunshin_statements WHERE owner_id=? AND state IN (${live}) ORDER BY id
      )), '') = ?`,
      values: [owner, snapshot.map(({ id, revision }) => id + ':' + revision).sort().join(',')],
    }),
    remaining: (owner: string, size: number) => ({
      // 足す言葉が 0 の時は、いつも通す（取り消しで上限を超えた本人の空の材料が、pending のまま残らないように）。
      sql: `(? = 0 OR (SELECT COUNT(*) FROM noah_bunshin_statements WHERE owner_id=? AND state IN (${live})) + ? <= ?)`,
      values: [size, owner, size, L.statementsPerOwner],
    }),
    // 発言の辞書の写し（0103 の noah_bunshin_statement_points）。
    points: (owner: string) => rows<BunshinPointRow>('SELECT * FROM noah_bunshin_statement_points WHERE owner_id=?', owner),
    point: (statement: string, owner: string) => first<BunshinPointRow>('SELECT * FROM noah_bunshin_statement_points WHERE statement_id=? AND owner_id=?', statement, owner),
    // 写しに文が残っている、辞書の言葉の数。
    pointCount: async (owner: string) => (await first<{ n: number }>(`SELECT COUNT(*) n FROM noah_bunshin_statement_points p
      JOIN noah_bunshin_statements s ON s.id=p.statement_id WHERE p.owner_id=? AND s.text_cipher IS NOT NULL`, owner))?.n ?? 0,
    // 辞書に無い番号の言葉を、全部やめる。前に渡した辞書より古い物では、何も変えない（null）。
    // mark は「取り込みの途中」の印。同じ 1 回で書くので、番号の一覧だけが新しくなる時が無い。guard は、読んだ印が変わっていない事。
    keepPoints: async (owner: string, revision: number, ids: string[], madeAt: number, now: number, mark: Put, guard: Fields | null) => {
      const gone = 'SELECT statement_id FROM noah_bunshin_statement_points WHERE owner_id=? AND point_id NOT IN (SELECT value FROM json_each(?))';
      const kept = JSON.stringify(ids);
      try {
        const result = await db.batch([
          bind(`SELECT CASE WHEN EXISTS (SELECT 1 FROM noah_bunshin_owners WHERE owner_id=? AND revision=? AND state<>'frozen')
            AND NOT EXISTS (SELECT 1 FROM noah_bunshin_statement_points WHERE owner_id=? AND made_at>?) THEN 1 ELSE abs(-9223372036854775808) END`, [owner, revision, owner, madeAt]),
          bind(`UPDATE noah_bunshin_statements SET state='new',other_id=NULL,updated_at=?,revision=revision+1
            WHERE owner_id=? AND state='held' AND other_id IN (${gone}) AND id NOT IN (${gone})`, [now, owner, owner, kept, owner, kept]),
          bind(`UPDATE noah_bunshin_statements SET state='withdrawn',text_cipher=NULL,other_id=NULL,updated_at=?,revision=revision+1
            WHERE owner_id=? AND state NOT IN ('withdrawn','rejected') AND id IN (${gone})`, [now, owner, owner, kept]),
          bind(`UPDATE noah_bunshin_statement_points SET reading_cipher=NULL,updated_at=?
            WHERE reading_cipher IS NOT NULL AND statement_id IN (${gone})`, [now, owner, kept]),
          bind('UPDATE noah_bunshin_statement_points SET made_at=? WHERE owner_id=?', [madeAt, owner]),
          ...(guard ? [assertion('sources', guard)] : []),
          prepare(mark),
        ]);
        return result[2].meta.changes ?? 0;
      } catch (error) {
        if (missing(error)) throw new NoahAgentError('setup-required', 503);
        if (error instanceof Error && /integer overflow|UNIQUE constraint failed/i.test(error.message)) return null;
        throw error;
      }
    },
    // 比べる相手が無い言葉を、1 文でまとめて使えるようにする。読んだ後に言葉が変わっていれば、何もしない。
    activate: async (owner: string, ids: string[], now: number, guard: { sql: string; values: Value[] }) => write(
      `UPDATE noah_bunshin_statements SET state='active',usable_at=?,other_id=NULL,updated_at=?,revision=revision+1
        WHERE owner_id=? AND state='new' AND id IN (SELECT value FROM json_each(?)) AND ${guard.sql}`, now, now, owner, JSON.stringify(ids), ...guard.values),
    // まとめて確かめてよい候補: 会話の材料で、名前の付いた行（ほかの人）が混ざっていない物。書き起こしは入らない。
    batchable: async (owner: string) => new Set((await rows<{ id: string }>(
      `SELECT s.id FROM noah_bunshin_statements s JOIN noah_bunshin_sources m ON m.id=s.source_id
        WHERE s.owner_id=? AND s.state='candidate' AND ${batchSource}`, owner)).map(({ id }) => id)),
    // 「私の言葉です」と「ちがいます」を、1 回でまとめて書く。1 つでも変わっていれば、全部やめる。
    settleCandidates: async (owner: string, revision: number, confirm: { id: string; revision: number }[], reject: { id: string; revision: number }[], now: number) => {
      const listed = JSON.stringify([...confirm, ...reject]);
      const ids = 'SELECT value FROM json_each(?)';
      const yes = JSON.stringify(confirm.map(({ id }) => id)), no = JSON.stringify(reject.map(({ id }) => id));
      try {
        await db.batch([
          bind(`SELECT CASE WHEN EXISTS (SELECT 1 FROM noah_bunshin_owners WHERE owner_id=? AND revision=? AND state<>'frozen')
            AND (SELECT COUNT(*) FROM json_each(?) j JOIN noah_bunshin_statements s ON s.id=json_extract(j.value,'$.id') AND s.revision=json_extract(j.value,'$.revision')
              JOIN noah_bunshin_sources m ON m.id=s.source_id WHERE s.owner_id=? AND s.state='candidate' AND ${batchSource})=? THEN 1 ELSE abs(-9223372036854775808) END`,
          [owner, revision, listed, owner, confirm.length + reject.length]),
          bind(`UPDATE noah_bunshin_statements SET state='new',updated_at=?,revision=revision+1 WHERE owner_id=? AND id IN (${ids})`, [now, owner, yes]),
          bind(`UPDATE noah_bunshin_statements SET state='rejected',text_cipher=NULL,updated_at=?,revision=revision+1 WHERE owner_id=? AND id IN (${ids})`, [now, owner, no]),
          bind(`UPDATE noah_bunshin_statement_points SET speaker='owner',updated_at=? WHERE owner_id=? AND statement_id IN (${ids})`, [now, owner, yes]),
          bind(`UPDATE noah_bunshin_statement_points SET speaker='other',reading_cipher=NULL,updated_at=? WHERE owner_id=? AND statement_id IN (${ids})`, [now, owner, no]),
        ]);
        return true;
      } catch (error) {
        if (missing(error)) throw new NoahAgentError('setup-required', 503);
        if (error instanceof Error && /integer overflow/i.test(error.message)) return false;
        throw error;
      }
    },
    question: (id: string, actor: string) => first<BunshinQuestion>('SELECT * FROM noah_bunshin_questions WHERE id=? AND (owner_id=? OR asker_id=?)', id, actor, actor),
    questionWindow: (pair: string, since: number) => rows<BunshinQuestion>(
      'SELECT * FROM noah_bunshin_questions WHERE pair_id=? AND created_at>=? ORDER BY created_at DESC, rowid DESC', pair, since),
    revokedQuestions: (pair: string) => rows<BunshinQuestion>(
      "SELECT * FROM noah_bunshin_questions WHERE pair_id=? AND state='revoked' AND owner_verdict='no' ORDER BY created_at DESC,rowid DESC",
      pair),
    consistentQuestions: (pair: string, since: number, snapshot: BunshinQuestion[]) => ({
      sql: `COALESCE((SELECT group_concat(id || ':' || revision) FROM (
        SELECT id,revision FROM noah_bunshin_questions WHERE pair_id=? AND created_at>=? ORDER BY id)), '') = ?`,
      values: [pair, since, snapshot.map(({ id, revision }) => id + ':' + revision).sort().join(',')],
    }),
    questionNotices: (owner: string, start: number, end: number) => rows<{ id: string }>(
      `SELECT id FROM noah_bunshin_questions WHERE owner_id=? AND ${noticeKinds} AND created_at>=? AND created_at<? ORDER BY created_at, rowid LIMIT ?`,
      owner, start, end, L.pushPerOwnerDaily),
    waitingQuestions: (owner: string, now: number) => rows<BunshinQuestion>(
      "SELECT * FROM noah_bunshin_questions WHERE owner_id=? AND state='waiting' AND ask_expires_at>? ORDER BY created_at DESC, rowid DESC LIMIT ?", owner, now, L.listRows),
    askedQuestions: (asker: string) => rows<BunshinQuestion>(
      'SELECT * FROM noah_bunshin_questions WHERE asker_id=? ORDER BY created_at DESC, rowid DESC LIMIT ?', asker, L.listRows),
    rating: (owner: string, topic: BunshinTopic, kind: 'decided' | 'provisional') => rows<{ outcome: 'hit' | 'miss' }>(
      "SELECT outcome FROM noah_bunshin_questions WHERE owner_id=? AND topic_effective=? AND predicted_kind=? AND outcome IN ('hit','miss') ORDER BY verdict_at DESC, rowid DESC LIMIT ?",
      owner, topic, kind, L.rateWindow),
    overAsk: async (owner: string, topic: BunshinTopic) => (await first<{ n: number }>(
      "SELECT COUNT(*) AS n FROM noah_bunshin_questions WHERE owner_id=? AND topic_effective=? AND outcome='over_ask'", owner, topic))?.n ?? 0,
    expireQuestions: (now: number, pair: string | null = null) => write(`UPDATE noah_bunshin_questions SET state='expired',updated_at=?,revision=revision+1
      WHERE state='waiting' AND (? IS NULL OR pair_id=?)
      AND (ask_expires_at<=? OR pair_id IN (SELECT id FROM noah_bunshin_pairs WHERE state='ended' OR expires_at<=?))`, now, pair, pair, now, now),
    // 1 文で「枠があれば 1 増やす」。行が返った時だけ、モデルを呼んでよい（表が無い時も呼ばない）。
    takeModelCall: async (day: string, limit: number, now: number) => (await rows<{ calls: number }>(
      `INSERT INTO noah_bunshin_model_days(day,calls,updated_at) SELECT ?,1,? WHERE ?>0
        ON CONFLICT(day) DO UPDATE SET calls=calls+1,updated_at=excluded.updated_at WHERE calls<? RETURNING calls`,
      day, now, limit, limit)).length === 1,
    check: (owner: string) => first<BunshinCheck>("SELECT * FROM noah_bunshin_checks WHERE owner_id=? AND state='open'", owner),
    today: (owner: string, day: string) => first<{ id: string }>('SELECT id FROM noah_bunshin_checks WHERE owner_id=? AND day=? AND auto=1', owner, day),
    skipPrevious: (owner: string, day: string) => write("UPDATE noah_bunshin_checks SET state='skipped',revision=revision+1 WHERE owner_id=? AND day<? AND state='open'", owner, day),
  };
}

export type NoahBunshinStore = ReturnType<typeof createNoahBunshinStore>;
export type BunshinPut = Put;
