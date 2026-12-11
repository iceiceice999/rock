import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { parseEveLearningFlags } from './eve-learning-flags.ts';
/** 学習の入口の API の依存（task 248）。環境変数を読むのは、ここだけ。設定が閉の時、表を読む口は呼ばれない。 */
export function eveLearningDependencies() {
  const config = env as unknown as Record<string, string | undefined>;
  return { gate: parseEveLearningFlags(config).gate, db: database, authenticate: requestUser };
}
