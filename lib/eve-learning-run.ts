/**
 * 検収が終わった仕事を、定期の合図ごとに少しずつ判定へ渡す（W-eve-own-llm-data-3）。
 *
 * - 対象は、status が completed で、Jev の検収の印（payload.eveLearning.jev）があり、今の判定の版の行がまだ無い仕事だけ。
 *   review の仕事・自動の検査・本人の「受け取った」を、Jev の検収の代わりにしない。
 * - 記録を組み立てられない仕事は、判定も保存もしない（数えるだけ）。評価用の問いの集まりが無い工程も、保存しない。
 * - 保存できないと分かっている仕事は、検査（Spider）まで流さない。問いの集まりが 1 つも無ければ、D1 への問い合わせもしない。
 * - 返すのは数だけ。本文・本人の番号・仕事の番号を、返り値にもログにも出さない。
 *
 * 読む範囲（表を足さずに、詰まりを防ぐ方法）:
 * work_jobs には status の列も、更新の時刻だけの索引も無い。そこで、主キー（id）の順に、1 回 EVE_LEARNING_SCAN_LIMIT 行までを見て、
 * その中だけで payload の JSON を読む。始める位置は、合図の時刻（分）に黄金比を掛けた小数の部分から作る。
 * この並びは、続けて送るほど番号の全体へ均等に散る。だから、判定の行が残らない仕事（読めない仕事）が何件あっても、同じ所で止まらない。
 * 限界: ① 仕事が古い順には進まない。② 全部を見終わるまでの合図の数は、「仕事の行の数 ÷ 2,000」か「残る候補の数 ÷ 100」の大きい方の、2 倍ほど（計算での見積もり）。
 * ③ 番号が散っている事（crypto.randomUUID）が前提。読めない仕事の番号が 100 件より多く連番で並ぶと、そのすぐ後ろの仕事は遅れる。
 */
import { EVE_LEARNING_GATE_VERSION, type LearningRecord } from './eve-learning-gate.ts';
import { inspectLearningText } from './eve-learning-inspect.ts';
import { learningRecordFromWork, learningTextFromWork, matchesCompletedLearningWork, unsupportedLearningSource, type LearningField, type LearningInspection } from './eve-learning-record.ts';
import type { createEveLearningStore } from './eve-learning-store.ts';
import { readLearningMarks } from './eve-learning-work.ts';
import { ownerScopeFor, readOwnerScope } from './owner-intent.ts';

/** 1 回の合図で判定へ渡す仕事の数の上限（候補）。残りは次の合図へ回す。 */
export const EVE_LEARNING_TICK_LIMIT = 100;
/** 1 回の合図で見る work_jobs の行の数の上限（候補）。 */
export const EVE_LEARNING_SCAN_LIMIT = 2_000;
/** 1 回の合図に使う時間の上限（候補）。過ぎたら、残りは次の合図へ回す。 */
export const EVE_LEARNING_TICK_MS = 20_000;
/** payload をまとめて読む数。100 件の本文を、同時にメモリーに置かない。 */
const CHUNK = 10;
/** 仕事の番号（UUID）の、始めの字の範囲。'g' は 16 進の字のすぐ後ろ。 */
const FIRST_ID = '0', AFTER_LAST_ID = 'g';

type Saved = Exclude<Awaited<ReturnType<ReturnType<typeof createEveLearningStore>['saveDecisions']>>, 'missing'>;
export type EveLearningRunDependencies = {
  db: Pick<D1Database, 'prepare'>;
  now: () => number;
  store: Pick<ReturnType<typeof createEveLearningStore>, 'saveDecisions'>;
  /** 工程ごとの、評価用の問いの本文の hash。集まりの無い工程は、鍵を置かない（空の集まりで代わりにしない）。 */
  examHashes: ReadonlyMap<string, ReadonlySet<string>>;
  inspect?: (text: string) => Promise<LearningInspection>;
  limit?: number;
};
// 該当する最初の理由だけを数える。識別子・本文・モデル名を返さない。
type UnreadableReason = 'workMismatch' | 'cloudOnly' | 'mixedExecutions' | 'modelUnknown' | 'missingFields' | 'missingText' | 'inspection';
export type EveLearningTick =
  | { state: 'preparing' }
  | { state: 'no-exam-sets' } // 評価用の問いの集まりが 1 つも無い。どの工程も保存できないので、D1 に問い合わせず、何も読んでいない
  | {
    state: 'done';
    read: number;        // payload を読んだ仕事
    records: number;     // 記録になった仕事
    unreadable: number;  // 欄が足りず、記録にならなかった仕事
    unreadableReasons?: Partial<Record<UnreadableReason, number>>;
    failed: number;      // 例外で止まった仕事
    timedOut: boolean;   // 時間の上限で、残りを次へ回した
    decisions: Saved;
  };

/** 検査の結果から来る欄。検査の前に欠けていてよいのは、この 3 つだけ。 */
const INSPECTED: readonly LearningField[] = ['spiderFindings', 'spiderComplete', 'textSha256'];

const missingTable = (error: unknown) => error instanceof Error && /no such table/i.test(error.message);

/** 合図の時刻から、見始める番号（16 進 8 文字）を作る。 */
export function eveLearningScanStart(now: number): string {
  const position = (Math.floor(now / 60_000) * ((Math.sqrt(5) - 1) / 2)) % 1;
  return Math.floor(position * 0x1_0000_0000).toString(16).padStart(8, '0');
}

// 始める位置から後ろを見て、足りなければ先頭へ戻る。JSON を読むのは、この範囲の、印の字がある行だけ（壊れた JSON は候補にしない）。
const CANDIDATES = `SELECT id FROM (
    SELECT * FROM (SELECT id, payload FROM work_jobs WHERE id >= ? AND id < '${AFTER_LAST_ID}' ORDER BY id LIMIT ${EVE_LEARNING_SCAN_LIMIT})
    UNION ALL
    SELECT * FROM (SELECT id, payload FROM work_jobs WHERE id >= '${FIRST_ID}' AND id < ? ORDER BY id LIMIT ${EVE_LEARNING_SCAN_LIMIT})
    LIMIT ${EVE_LEARNING_SCAN_LIMIT}
  ) AS job
  WHERE CASE WHEN instr(payload, '"eveLearning"') = 0 THEN 0 WHEN NOT json_valid(payload) THEN 0
      ELSE json_extract(payload, '$.status') = 'completed' AND json_type(payload, '$.eveLearning.jev') = 'object' END
    AND NOT EXISTS (SELECT 1 FROM eve_learning_decisions WHERE work_id = job.id AND gate_version = ?)
  LIMIT ?`;

export function createEveLearningRun({ db, now, store, examHashes, inspect = inspectLearningText, limit = EVE_LEARNING_TICK_LIMIT }: EveLearningRunDependencies) {
  async function recordOf(row: { id: string; user_id: string; payload: string }): Promise<LearningRecord | UnreadableReason | 'noExamSet'> {
    const job: unknown = JSON.parse(row.payload);
    if (!matchesCompletedLearningWork(job, row.id)) return 'workMismatch';
    const unsupported = unsupportedLearningSource(job);
    if (unsupported) return unsupported;
    const ownerScope = readOwnerScope(await ownerScopeFor(row.user_id));
    if (!ownerScope) throw new Error('owner-scope');
    // 検査は重いので、先に、検査のほかの欄がそろっているか・その工程の問いの集まりがあるかを見る。
    const before = learningRecordFromWork(job, ownerScope);
    if (before.state !== 'unreadable') return 'missingFields';
    if (before.missing.includes('modelUnfiltered')) return 'modelUnknown';
    if (!before.missing.every(field => INSPECTED.includes(field))) return 'missingFields';
    const { stepRef } = readLearningMarks(job);
    if (stepRef === undefined || !examHashes.has(stepRef)) return 'noExamSet';
    const text = learningTextFromWork(job);
    if (text === null) return 'missingText';
    const built = learningRecordFromWork(job, ownerScope, await inspect(text));
    return built.state === 'record' ? built.record : 'inspection';
  }

  async function tick(): Promise<EveLearningTick> {
    if (!examHashes.size) return { state: 'no-exam-sets' };
    const startedAt = now(), start = eveLearningScanStart(startedAt);
    const late = () => now() - startedAt >= EVE_LEARNING_TICK_MS;
    const decisions: Saved = { saved: 0, kept: 0, unreadable: 0, noExamSet: 0, unreadableConsents: 0 };
    const reasons: Partial<Record<UnreadableReason, number>> = {};
    const result = { state: 'done' as const, read: 0, records: 0, unreadable: 0, failed: 0, timedOut: false, decisions };
    try {
      const found = await db.prepare(CANDIDATES).bind(start, start, EVE_LEARNING_GATE_VERSION, Math.min(limit, EVE_LEARNING_TICK_LIMIT)).all<{ id: string }>();
      const ids = found.results.map(row => row.id);
      for (let at = 0; at < ids.length && !result.timedOut; at += CHUNK) {
        if (late()) { result.timedOut = true; break; }
        const part = ids.slice(at, at + CHUNK);
        const records = [];
        try {
          const rows = await db.prepare(`SELECT id, user_id, payload FROM work_jobs WHERE id IN (${part.map(() => '?').join(',')})`)
            .bind(...part).all<{ id: string; user_id: string; payload: string }>();
          for (const row of rows.results) {
            if (late()) { result.timedOut = true; break; }
            result.read++;
            try {
              const record = await recordOf(row);
              if (record === 'noExamSet') decisions.noExamSet++;
              else if (typeof record === 'string') {
                result.unreadable++;
                reasons[record] = (reasons[record] ?? 0) + 1;
              } else records.push(record);
            } catch { result.failed++; }
          }
        } catch (error) {
          if (missingTable(error)) throw error;
          result.failed += part.length;
          continue;
        }
        result.records += records.length;
        if (!records.length) continue;
        try {
          const saved = await store.saveDecisions(records, examHashes);
          if (saved === 'missing') return { state: 'preparing' };
          for (const key of Object.keys(decisions) as (keyof Saved)[]) decisions[key] += saved[key];
        } catch { result.failed += records.length; } // 行が残らなかった仕事は、後の合図でもう一度候補になる。
      }
      return result.unreadable ? { ...result, unreadableReasons: reasons } : result;
    } catch (error) {
      if (missingTable(error)) return { state: 'preparing' };
      throw error;
    }
  }

  return { tick };
}
