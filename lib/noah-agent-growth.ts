/**
 * 一覧の Agent の成長（作業票 202。設計は docs/noah/agent-genome.md の 5・6 章）。式は lib/noah-agent-worth.ts の物だけを使い、新しい式は作らない。
 * 数えるのは、Noah で頼まれて、終わりを確かめた記録だけ。止めた・分からない・まだ途中の回は数えない。使っていない人の王冠も数えない。
 * 「最後まで動いた」は、Jev の合格ではない（画面にも、そう書く）。
 */
import { noahEarnedGear, noahLevel, noahRecordProblems, noahStats, NOAH_RECORD_EMPTY, type NoahRecord } from './noah-agent-worth.ts';
import { NOAH_PIN_RANK } from './noah-pins.ts';

/** D1 の中で数え終えた数。だれが使ったかは、外へ出さない。 */
export type NoahUseCounts = { accepted: number; failed: number; users: number; again: number; endorsed: number };
export type NoahGrowthBar = { value: number; of: number; score: number };
export type NoahAgentGrowth = {
  level: number;
  /** 次のレベルまでの、あと何回。一番上の時は null。 */
  left: number | null;
  sure: NoahGrowthBar; lasting: NoahGrowthBar; liked: NoahGrowthBar;
  /** 飾りの段（0 はまだ）。 */
  medal: number; scarf: number;
};

export function noahGrowthRecord(counts: NoahUseCounts): NoahRecord {
  return { ...NOAH_RECORD_EMPTY, kind: 'rating', runs: counts.accepted + counts.failed, accepted: counts.accepted, users: counts.users, returning: counts.again, endorsed: counts.endorsed };
}
/** 画面に出す成長。使った人が 5 人より少ない間と、数が合わない時は null（人数・王冠の数と同じ線。少ない時に、だれが使ったかを推し量れないように）。 */
export function noahAgentGrowth(counts: NoahUseCounts): NoahAgentGrowth | null {
  const record = noahGrowthRecord(counts);
  if (noahRecordProblems(record).length || record.users < NOAH_PIN_RANK.minPeople || record.accepted < record.users) return null;
  const { level, next } = noahLevel(record.accepted), { gear } = noahEarnedGear(record);
  const score = (id: string) => Math.round(noahStats(record).find((stat) => stat.id === id)!.score);
  return {
    level, left: next === null ? null : next - record.accepted,
    sure: { value: record.accepted, of: record.runs, score: score('sure') },
    lasting: { value: record.returning, of: record.users, score: score('lasting') },
    liked: { value: record.endorsed, of: record.users, score: score('outcome') },
    medal: gear.medal ?? 0, scarf: gear.scarf ?? 0,
  };
}

/**
 * 使われた記録を数える（読むだけ。新しい表も索引も要らない）。
 * また使った人は、最初に終わった回の後、30 日以内の別の日（UTC）に、もう 1 回終わった人。
 */
export async function readNoahUseCounts(db: Pick<D1Database, 'prepare'>, agentId: string, families: readonly string[]): Promise<NoahUseCounts | null> {
  if (!families.length) return null;
  const row = await db.prepare(`WITH runs AS MATERIALIZED (
      SELECT a.owner_id AS owner, a.state AS state, a.finished_at AS at FROM noah_connections c JOIN noah_asks a ON a.owner_id=c.owner_id AND a.connection_id=c.id
      WHERE c.family_key IN (SELECT value FROM json_each(?)) AND a.state IN ('succeeded','failed')
    ), firsts AS MATERIALIZED (SELECT owner, MIN(at) AS first_at FROM runs WHERE state='succeeded' GROUP BY owner)
    SELECT (SELECT COUNT(*) FROM runs WHERE state='succeeded') AS accepted, (SELECT COUNT(*) FROM runs WHERE state='failed') AS failed,
      (SELECT COUNT(*) FROM firsts) AS users,
      (SELECT COUNT(DISTINCT r.owner) FROM runs r JOIN firsts f ON f.owner=r.owner WHERE r.state='succeeded' AND r.at/86400000>f.first_at/86400000 AND r.at<=f.first_at+2592000000) AS again,
      (SELECT COUNT(*) FROM noah_agent_crowns k JOIN firsts f ON f.owner=k.owner_id WHERE k.agent_id=? AND k.enabled=1) AS endorsed`)
    .bind(JSON.stringify(families), agentId).first<Record<keyof NoahUseCounts, number>>();
  return row ? { accepted: Number(row.accepted), failed: Number(row.failed), users: Number(row.users), again: Number(row.again), endorsed: Number(row.endorsed) } : null;
}
