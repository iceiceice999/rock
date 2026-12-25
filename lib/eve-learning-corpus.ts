/**
 * 門を通った記録の本文を、R2 の学習専用の置き場に置く・取り消しで消す・月ごとの束にする（W-eve-own-llm-data-4・5）。
 *
 * - D1・R2・時刻は引数で受け取る。環境変数を読まない。R2 の口が無い（null）時と、表が無い時は「準備中」を返し、何も書かない。
 * - 本文は表に入れない。置き場の鍵とファイルの中身に、本人の印（owner_scope・user_id・仕事の番号・同意の番号）を入れない。
 * - 「置く予定」は判定の行そのもの: eligible=1・object_key が NULL・removed_at が NULL。置けたら object_key を書く。
 * - 学習を始める所は、ここに無い。束を読む側は、必ず eve_learning_batches の行から入り、一番新しい束だけを使う
 *   （束は毎月、その時に有効な記録の全部で作り直す。古い束には、後から取り消した人の hash が残りうる）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { EVE_LEARNING_STEPS } from './eve-learning-contract.ts';
import { EVE_LEARNING_GATE_VERSION, learningBatchDigest } from './eve-learning-gate.ts';
import { inspectLearningText } from './eve-learning-inspect.ts';
import { learningTextFromWork } from './eve-learning-record.ts';
import { ownerScopeFor } from './owner-intent.ts';

/** 1 回の合図で置く・消す記録の上限（候補）。 */
export const EVE_LEARNING_CORPUS_LIMIT = 100;
/** 1 人の記録が束に占めてよい割合（百分率。候補: 5%）。 */
export const EVE_LEARNING_OWNER_SHARE_PERCENT = 5;
/** 束にする記録の下の数（候補）。設計書 3.4「候補が 400 件たまったら束にします。足りない月は、束を作りません」。 */
export const EVE_LEARNING_BATCH_MIN_RECORDS = 400;
/** 1 つの束に入れる記録の上の数（候補）。1 つの文に渡す番号の一覧が、D1 の値の上限（2MB）に収まる数。 */
export const EVE_LEARNING_BATCH_MAX_RECORDS = 10_000;
/** 土台の版。学習をまだ動かさず、土台が決まっていない事を表す（設計書に書き方の決まりは無い）。 */
export const EVE_LEARNING_BASE_UNASSIGNED = 'unassigned';
/** 束を書く直前に取り消しなどで中身が変わった時、作り直す回数（候補）。超えたら次の合図に回す。 */
const BATCH_ATTEMPTS = 3;

/**
 * 学習を始めてよい、束の中の記録の数（候補）。
 * 出どころ: docs/noah/model-shelf-design-20261211.md 7 章「工程ごとに数千件たまった後」。数字は無いので、下の端の 2,000 を置く。
 */
export const EVE_LEARNING_TRAINING_MIN_RECORDS = 2_000;
/** 工程の、一番新しい束の record_count を渡す。足りない間・数でない値は false。学習を始める所は、まだ作らない。 */
export function learningTrainingReady(recordCount: number): boolean {
  return Number.isSafeInteger(recordCount) && recordCount >= EVE_LEARNING_TRAINING_MIN_RECORDS;
}

type Db = Pick<D1Database, 'prepare'>;
export type EveLearningBucket = Pick<R2Bucket, 'put' | 'delete' | 'head'>;
export type EveLearningCorpusDependencies = { db: Db; bucket: EveLearningBucket | null; now: () => number };

export type LearningPlaceResult = { state: 'ran'; placed: number; unmatched: number; withdrawn: number; failed: number };
export type LearningSweepResult = { state: 'ran'; erased: number; failed: number };
export type LearningBatchResult =
  | { state: 'created' | 'exists'; id: string; recordCount: number; recordsSha256: string }
  | { state: 'too-few'; recordCount: number }
  | { state: 'retry' };
export type LearningPreparing = { state: 'preparing' };
export type LearningCorpusTick = {
  sweep: LearningSweepResult | LearningPreparing | { state: 'failed' };
  place: LearningPlaceResult | LearningPreparing | { state: 'failed' };
  batch: { created: number; exists: number; tooFew: number; retry: number; preparing: number; failed: number };
};

type Target = { work_id: string; step_ref: string; gate_version: string; owner_scope: string; text_sha256: string };
type BatchRow = { id: string; record_count: number; records_sha256: string };

const PREPARING: LearningPreparing = Object.freeze({ state: 'preparing' });
const missingTable = (error: unknown) => error instanceof Error && /no such table/i.test(error.message);
const hexDigest = async (text: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
};
const uuidShape = (hex: string) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;

/** 本文の置き場の鍵。工程と本文の hash だけで決まるので、何回置いても同じ鍵・同じ中身になる。 */
export const learningTextKey = (stepRef: string, textSha256: string) => `learning/v1/${stepRef}/${textSha256}.txt`;
/** 束の中身の一覧の鍵。束の行の id と records_sha256 から決まる。 */
export const learningManifestKey = (batchId: string, recordsSha256: string) => `learning/v1/batches/${batchId}/${recordsSha256}.json`;
/** 束の番号。工程・判定の版・月から決まる 36 文字（SHA-256 を UUID の版 8 の形にした物）。 */
export async function learningBatchId(stepRef: string, month: string): Promise<string> {
  return uuidShape(await hexDigest(`eve-learning-batch\n${stepRef}\n${EVE_LEARNING_GATE_VERSION}\n${month}`));
}

/**
 * 1 人あたり何件まで入れるか。counts は、人ごとの候補の数。
 * 返す k は「1 人 k 件までに切った後の合計」の 5% 以下になる、一番大きい数（切る前の合計で測ると、切った後に 5% を超える）。
 * 5% が 1 件に満たない小さい束では、1 人 1 件まで（この時だけ、1 件が 5% を超える。0 件にすると、小さい束が作れない）。
 */
export function learningOwnerCap(counts: readonly number[]): number {
  const total = counts.reduce((sum, n) => sum + n, 0);
  for (let k = Math.floor(total * EVE_LEARNING_OWNER_SHARE_PERCENT / 100); k > 1; k--) {
    const kept = counts.reduce((sum, n) => sum + Math.min(n, k), 0);
    if (k * 100 <= kept * EVE_LEARNING_OWNER_SHARE_PERCENT) return k;
  }
  return 1;
}

/** 'YYYY-MM' の月の終わり（次の月の始まり。UTC。設計書に時間帯の決まりが無いので UTC にした）。 */
function monthRange(month: string): { start: number; end: number } {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) throw new NoahAgentError('月は YYYY-MM の形で渡してください。');
  return { start: Date.UTC(Number(match[1]), Number(match[2]) - 1), end: Date.UTC(Number(match[1]), Number(match[2])) };
}
/** 今より 1 つ前の月（UTC）。 */
function closedMonth(at: number): string {
  const date = new Date(at);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1)).toISOString().slice(0, 7);
}

/** 同意 c が、行 d の本人の物で、取り消されていず、期間の中である。? は今の時刻を 2 回。 */
const LIVE_CONSENT = 'c.id=d.consent_id AND c.owner_scope=d.owner_scope AND c.revoked_at IS NULL AND c.starts_at<=? AND ?<c.ends_at';
const ROW = 'work_id=? AND step_ref=? AND gate_version=?';

export function createEveLearningCorpus({ db, bucket, now }: EveLearningCorpusDependencies) {
  /** R2 の口が無い・表が無い時は「準備中」。ほかの失敗は、そのまま投げる。 */
  async function whenReady<T>(run: (store: EveLearningBucket) => Promise<T>): Promise<T | LearningPreparing> {
    if (!bucket) return PREPARING;
    try { return await run(bucket); } catch (error) {
      if (missingTable(error)) return PREPARING;
      throw error;
    }
  }

  /**
   * 詰まりを防ぐ読み方: 仕事の番号の並びの、合図ごとに変わる位置（今の時刻の hash）から読み、端まで来たら先頭へ回る。
   * 置けない行が先頭に何百件あっても、後ろの行に順番が来る。位置を覚える列が要らず、合図の間隔にもよらない。
   * 限界: 順番は確率で来る。残り N 件のうち 1 回に選ばれる見込みは、およそ 上限 ÷ N。置けない行が増えるほど、遅くなる。
   */
  async function rotating(query: (range: string) => string, binds: readonly unknown[], limit: number): Promise<Target[]> {
    const start = uuidShape(await hexDigest(`eve-learning-turn\n${now()}`));
    const read = async (range: string, count: number) =>
      (await db.prepare(`${query(range)} ORDER BY d.work_id, d.step_ref, d.gate_version LIMIT ?`).bind(...binds, start, count).all<Target>()).results;
    const rows = await read('d.work_id>=?', limit);
    return rows.length < limit ? [...rows, ...await read('d.work_id<?', limit - rows.length)] : rows;
  }

  /**
   * 行 row の本文を置き場から消す。同じ本文を、ほかの生きている行（取り消されていない同意の行）が置いて使っている時は、消さない。
   * 消した時・ファイルが無い時は、同じ鍵を指す生きている行の object_key を NULL に戻す（次の合図で置き直す）。
   * 「使っている行を見る」と「消す」の間に、別の人が同じ本文を置いた時に、無いファイルを指したままにしないため。
   */
  async function dropText(store: EveLearningBucket, row: Target): Promise<void> {
    const key = learningTextKey(row.step_ref, row.text_sha256);
    const user = await db.prepare(`SELECT 1 AS used FROM eve_learning_decisions d JOIN eve_learning_consents c ON c.id=d.consent_id
      WHERE d.object_key=? AND d.eligible=1 AND d.removed_at IS NULL AND c.revoked_at IS NULL
        AND NOT (d.work_id=? AND d.step_ref=? AND d.gate_version=?) LIMIT 1`)
      .bind(key, row.work_id, row.step_ref, row.gate_version).first<{ used: number }>();
    if (user && await store.head(key)) return;
    if (!user) await store.delete(key);
    await db.prepare('UPDATE eve_learning_decisions SET object_key=NULL WHERE object_key=? AND removed_at IS NULL').bind(key).run();
  }

  async function placeOne(store: EveLearningBucket, row: Target): Promise<'placed' | 'unmatched' | 'withdrawn' | 'failed'> {
    // 本文は表に無いので、仕事から作り直す。
    const work = await db.prepare('SELECT user_id, payload FROM work_jobs WHERE id=?').bind(row.work_id).first<{ user_id: string; payload: string }>();
    if (!work || await ownerScopeFor(work.user_id) !== row.owner_scope) return 'unmatched';
    let job: unknown;
    try { job = JSON.parse(work.payload); } catch { return 'unmatched'; }
    const inspected = await inspectLearningText(learningTextFromWork(job));
    if (!inspected.spiderComplete || inspected.spiderFindings !== 0 || inspected.text === null || inspected.textSha256 !== row.text_sha256) return 'unmatched';

    // 置く直前に、同意をもう一度読む。
    const pk = [row.work_id, row.step_ref, row.gate_version], before = now();
    const live = await db.prepare(`SELECT 1 AS live FROM eve_learning_decisions d JOIN eve_learning_consents c ON ${LIVE_CONSENT}
      WHERE d.work_id=? AND d.step_ref=? AND d.gate_version=? AND d.eligible=1 AND d.removed_at IS NULL`).bind(before, before, ...pk).first<{ live: number }>();
    if (!live) return 'withdrawn';

    const key = learningTextKey(row.step_ref, row.text_sha256);
    await store.put(key, inspected.text, { httpMetadata: { contentType: 'text/plain; charset=utf-8' } });
    // 表に書く文の中でも、同意が生きている事を確かめる（置いている間の取り消しに負けない）。
    const after = now();
    const written = await db.prepare(`UPDATE eve_learning_decisions AS d SET object_key=?
      WHERE d.work_id=? AND d.step_ref=? AND d.gate_version=? AND d.eligible=1 AND d.object_key IS NULL AND d.removed_at IS NULL
        AND EXISTS (SELECT 1 FROM eve_learning_consents c WHERE ${LIVE_CONSENT})`).bind(key, ...pk, after, after).run();
    if (written.meta.changes === 1) {
      if (await store.head(key)) return 'placed';
      // 同じ本文の別の行の片付けが、今置いた物を消した。置く予定に戻し、次の合図で置き直す（dropText の説明）。
      await db.prepare(`UPDATE eve_learning_decisions SET object_key=NULL WHERE ${ROW} AND removed_at IS NULL`).bind(...pk).run();
      return 'failed';
    }
    // 同時に動いた別の合図が、同じ行を先に置いた時は、それでよい。
    const current = await db.prepare(`SELECT object_key, removed_at FROM eve_learning_decisions WHERE ${ROW}`).bind(...pk)
      .first<{ object_key: string | null; removed_at: number | null }>();
    if (current?.object_key === key && current.removed_at === null) return 'placed';
    // 取り消し・期限切れとぶつかった。今置いたファイルを消す。
    try { await dropText(store, row); } catch (error) {
      // 本文が残ったまま「消した」と書かれていると、二度と片付かない。印を戻し、次の合図の sweep に任せる。
      await db.prepare(`UPDATE eve_learning_decisions SET removed_at=NULL WHERE ${ROW}`).bind(...pk).run();
      throw error;
    }
    return 'withdrawn';
  }

  /**
   * 1. 置く。placed=置いた、unmatched=仕事が無い・変わった・検査で落ちた、withdrawn=同意が無くなった、failed=R2 か D1 の失敗（次の合図でやり直す）。
   * 1 件の失敗は、ほかの行を止めない。
   */
  async function place({ limit = EVE_LEARNING_CORPUS_LIMIT }: { limit?: number } = {}) {
    return whenReady<LearningPlaceResult>(async store => {
      const result: LearningPlaceResult = { state: 'ran', placed: 0, unmatched: 0, withdrawn: 0, failed: 0 }, at = now();
      const rows = await rotating(range => `SELECT d.work_id, d.step_ref, d.gate_version, d.owner_scope, d.text_sha256
        FROM eve_learning_decisions d JOIN eve_learning_consents c ON ${LIVE_CONSENT}
        WHERE d.eligible=1 AND d.object_key IS NULL AND d.removed_at IS NULL AND d.gate_version=? AND ${range}`, [at, at, EVE_LEARNING_GATE_VERSION], limit);
      for (const row of rows) {
        try { result[await placeOne(store, row)]++; } catch (error) {
          if (missingTable(error)) throw error;
          result.failed++;
        }
      }
      return result;
    });
  }

  /**
   * 2. 取り消しの片付け。同意が取り消された行の本文を消し、removed_at を書く。期限切れは取り消しではないので、消さない。
   * - 同意の行そのものが無い時も消す（同意を確かめられない本文を、置き場に残さない）。
   * - object_key が NULL の行も、鍵を計算して消す（R2 に置けたが表に書けなかった後の取り消しで、本文を残さない）。
   * - object_key は NULL にする。「R2 の置き場の鍵」の列なので、本文が無い行に鍵を残さない。hash は text_sha256 に残る。
   * - R2 の削除に失敗したら removed_at を書かない（次の合図でやり直す）。
   */
  async function sweep({ limit = EVE_LEARNING_CORPUS_LIMIT }: { limit?: number } = {}) {
    return whenReady<LearningSweepResult>(async store => {
      const result: LearningSweepResult = { state: 'ran', erased: 0, failed: 0 };
      const rows = await rotating(range => `SELECT d.work_id, d.step_ref, d.gate_version, d.owner_scope, d.text_sha256
        FROM eve_learning_decisions d LEFT JOIN eve_learning_consents c ON c.id=d.consent_id
        WHERE d.eligible=1 AND d.removed_at IS NULL AND (c.id IS NULL OR c.revoked_at IS NOT NULL) AND ${range}`, [], limit);
      for (const row of rows) {
        try {
          await dropText(store, row);
          await db.prepare(`UPDATE eve_learning_decisions SET object_key=NULL, removed_at=? WHERE ${ROW} AND removed_at IS NULL`)
            .bind(now(), row.work_id, row.step_ref, row.gate_version).run();
          result.erased++;
        } catch (error) {
          if (missingTable(error)) throw error;
          result.failed++;
        }
      }
      return result;
    });
  }

  const readBatch = (id: string) => db.prepare('SELECT id, record_count, records_sha256 FROM eve_learning_batches WHERE id=?').bind(id).first<BatchRow>();
  const existing = (row: BatchRow): LearningBatchResult => ({ state: 'exists', id: row.id, recordCount: row.record_count, recordsSha256: row.records_sha256 });

  /** 束に入れる記録を選ぶ。同じ本文は 1 つ、1 人の上限まで、decided_at・work_id の順に先の物から。 */
  async function chooseRecords(stepRef: string, before: number): Promise<{ work_id: string; text_sha256: string }[]> {
    const at = now();
    // 読む段でも 1 人の数を切り、人ごとに 1 件ずつ順に読む（1 人の大量の記録が、読む上限を埋めない）。
    const rows = await db.prepare(`WITH live AS (
        SELECT d.work_id, d.owner_scope, d.text_sha256, d.decided_at,
          ROW_NUMBER() OVER (PARTITION BY d.text_sha256 ORDER BY d.decided_at, d.work_id) AS copy
        FROM eve_learning_decisions d JOIN eve_learning_consents c ON ${LIVE_CONSENT}
        WHERE d.step_ref=? AND d.gate_version=? AND d.eligible=1 AND d.object_key IS NOT NULL AND d.removed_at IS NULL AND d.decided_at<?
      ), turns AS (
        SELECT work_id, owner_scope, text_sha256, decided_at,
          ROW_NUMBER() OVER (PARTITION BY owner_scope ORDER BY decided_at, work_id) AS turn FROM live WHERE copy=1
      ) SELECT work_id, owner_scope, text_sha256 FROM turns WHERE turn<=? ORDER BY turn, decided_at, work_id LIMIT ?`)
      .bind(at, at, stepRef, EVE_LEARNING_GATE_VERSION, before, Math.floor(EVE_LEARNING_BATCH_MAX_RECORDS * EVE_LEARNING_OWNER_SHARE_PERCENT / 100), EVE_LEARNING_BATCH_MAX_RECORDS)
      .all<{ work_id: string; owner_scope: string; text_sha256: string }>();
    const counts = new Map<string, number>();
    for (const row of rows.results) counts.set(row.owner_scope, (counts.get(row.owner_scope) ?? 0) + 1);
    const cap = learningOwnerCap([...counts.values()]), taken = new Map<string, number>();
    return rows.results.filter(row => {
      const n = (taken.get(row.owner_scope) ?? 0) + 1;
      taken.set(row.owner_scope, n);
      return n <= cap;
    });
  }

  /**
   * 3. 束。工程ごと・月ごとに 1 つ（番号が工程・判定の版・月から決まる）。今ある束は作り直さない。
   *
   * 中身は、その月の終わりまでに通った記録のうち、今も有効な物の全部から選ぶ。前の束に入った記録も、もう一度入れる。
   * 設計書 3.4 が「取り消した人を次の束から外す」「取り消しの後に作る差分は、その人の記録なしで学習し直す」と書くため。
   * 1 人の上限を超えた分も捨てず、次の月に束が大きくなれば入る。
   *
   * 取り消しとの競争: 束の行を書く INSERT の中で、入れる記録の全部について、同意が生きていて本文が消されていない事を数え、
   * 数が合う時だけ書く。D1 の 1 つの文の間に、別の書き込みは入らない。だから、確かめた後・書く前の取り消しが起きない。
   * 合わなければ選び直す。INSERT の後の取り消しは、次の束から外れる（同意の注意の文のとおり）。
   * 一覧のファイルは、行より先に置く（行があれば必ず一覧がある）。鍵に指紋が入るので、同時に動いた別の束の一覧を上書きしない。
   * 行を書けなかった一覧は消す。その間に止まると、行の無い一覧（hash と鍵だけ）が残りうるので、読む側は行から入る。
   */
  async function batch({ stepRef, month, minRecords = EVE_LEARNING_BATCH_MIN_RECORDS }: { stepRef: string; month: string; minRecords?: number }) {
    if (!EVE_LEARNING_STEPS.some(step => step.ref === stepRef)) throw new NoahAgentError('工程を確かめてください。');
    const { start, end } = monthRange(month);
    if (now() < start) throw new NoahAgentError('まだ始まっていない月の束は作れません。');
    return whenReady<LearningBatchResult>(async store => {
      const id = await learningBatchId(stepRef, month);
      const found = await readBatch(id);
      if (found) return existing(found);
      for (let attempt = 0; attempt < BATCH_ATTEMPTS; attempt++) {
        const records = await chooseRecords(stepRef, end);
        if (records.length < Math.max(1, minRecords)) return { state: 'too-few', recordCount: records.length };
        const hashes = records.map(record => record.text_sha256).sort(), recordsSha256 = await learningBatchDigest(hashes);
        const manifestKey = learningManifestKey(id, recordsSha256);
        await store.put(manifestKey, JSON.stringify({
          batchId: id, stepRef, gateVersion: EVE_LEARNING_GATE_VERSION, month, recordCount: hashes.length, recordsSha256,
          records: hashes.map(textSha256 => ({ textSha256, objectKey: learningTextKey(stepRef, textSha256) })),
        }), { httpMetadata: { contentType: 'application/json' } });
        const at = now();
        const written = await db.prepare(`INSERT OR IGNORE INTO eve_learning_batches(id,step_ref,gate_version,record_count,records_sha256,base_ref,adapter_sha256,jev_accepted,created_at)
          SELECT ?,?,?,?,?,?,NULL,NULL,? WHERE (SELECT COUNT(*) FROM json_each(?) j
            JOIN eve_learning_decisions d ON d.work_id=j.value AND d.step_ref=? AND d.gate_version=?
            JOIN eve_learning_consents c ON ${LIVE_CONSENT}
            WHERE d.eligible=1 AND d.object_key IS NOT NULL AND d.removed_at IS NULL)=?`)
          .bind(id, stepRef, EVE_LEARNING_GATE_VERSION, hashes.length, recordsSha256, EVE_LEARNING_BASE_UNASSIGNED, at,
            JSON.stringify(records.map(record => record.work_id)), stepRef, EVE_LEARNING_GATE_VERSION, at, at, hashes.length).run();
        if (written.meta.changes === 1) return { state: 'created', id, recordCount: hashes.length, recordsSha256 };
        const winner = await readBatch(id);
        if (winner?.records_sha256 !== recordsSha256) await store.delete(manifestKey);
        if (winner) return existing(winner);
      }
      return { state: 'retry' };
    });
  }

  /**
   * 4. 1 回の合図。片付け → 置く → 束の順。1 つの失敗が、ほかを止めない。返すのは数と状態だけ。
   * limit は、片付けと置くの、それぞれの上限。1 件で D1 と R2 を合わせて、置く時は 5 回、片付ける時は 3 回か 4 回呼ぶ。
   * 束は、終わった月（今の 1 つ前の月。UTC）の分だけを作る。途中の月で作ると、残りの日の記録が入らないため。
   */
  async function tick({ limit = EVE_LEARNING_CORPUS_LIMIT }: { limit?: number } = {}) {
    const attempt = async <T>(run: () => Promise<T>): Promise<T | { state: 'failed' }> => {
      try { return await run(); } catch { return { state: 'failed' }; }
    };
    const result: LearningCorpusTick = {
      sweep: await attempt(() => sweep({ limit })), place: await attempt(() => place({ limit })),
      batch: { created: 0, exists: 0, tooFew: 0, retry: 0, preparing: 0, failed: 0 },
    };
    const month = closedMonth(now());
    for (const step of EVE_LEARNING_STEPS) {
      const { state } = await attempt(() => batch({ stepRef: step.ref, month }));
      result.batch[state === 'too-few' ? 'tooFew' : state]++;
    }
    return result;
  }

  return { place, sweep, batch, tick };
}
