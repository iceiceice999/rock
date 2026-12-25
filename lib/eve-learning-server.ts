import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { createEveLearningCorpus } from './eve-learning-corpus.ts';
import { parseEveLearningFlags } from './eve-learning-flags.ts';
import { createEveLearningRun } from './eve-learning-run.ts';
import { createEveLearningStore } from './eve-learning-store.ts';
/** 学習の入口の API の依存（task 248）。環境変数を読むのは、ここだけ。設定が閉の時、表を読む口は呼ばれない。 */
export function eveLearningDependencies() {
  const config = env as unknown as Record<string, string | undefined>;
  return { gate: parseEveLearningFlags(config).gate, db: database, authenticate: requestUser };
}

/** 定期の合図の仕事（W-eve-own-llm-data-3）。設定が閉の時は、D1 に触らず { disabled: true } を返す。 */
export function eveLearningService() {
  return {
    async tick() {
      const { gate, db: open } = eveLearningDependencies();
      if (!gate) return { disabled: true as const };
      const db = open(), now = Date.now;
      // 評価用の問いの集まりは、まだ無い。集まりができたら、ここで読む。それまでは、どの工程も保存しない（空の Set を仮に入れない）。
      const examHashes = new Map<string, ReadonlySet<string>>();
      const judged = await createEveLearningRun({ db, now, store: createEveLearningStore({ db, now }), examHashes }).tick();
      // 置き場と束（W-eve-own-llm-data-4）。学習専用の R2（binding: EVE_LEARNING_BUCKET）が無い時は、表を書かず「準備中」を返す。
      // 1 件ごとに D1 と R2 を何回か呼ぶので、判定と同じ合図では 30 件（候補）までにする。失敗しても、判定の結果は変えない。
      const bucket = (env as unknown as { EVE_LEARNING_BUCKET?: R2Bucket }).EVE_LEARNING_BUCKET ?? null;
      const corpus = await createEveLearningCorpus({ db, bucket, now }).tick({ limit: 30 }).catch(() => null);
      return { judged, corpus };
    },
  };
}
