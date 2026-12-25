/**
 * ホームの並び「ランキング」の数え方（docs/precedents/rulings/noah-home.md の R-noah-home-06・W-noah-home-5）。
 * 直近 30 日（候補）につないだ人の数を、系列ごとに数えて、表（drizzle/0143_noah_rank_counts.sql）に置く。
 * - 画面を開くたびには数えない。1 日に数回（候補: 6 時間ごと）、その回の 1 つの要求だけが数える（lib/noah-boards-store.ts の rollupIfDue と同じ作り）。
 * - 同じ人が同じ Agent に 2 回つないでも 1 人。運営者（登録した ID と本人の印）の接続は数えない。
 * - 数えるのは、サインインした人だけ。ブラウザだけの本人（noah-browser:。lib/noah-browser-quota.ts）は、Cookie を捨てるだけで何人でも作れるので数えない。
 * - 表に置くのは数だけ。人の ID は置かない。人の順位は作らない（Agent の順位だけ）。値段の順も作らない（R-noah-home-12）。
 * - 一覧は、数え終えた回の行だけを読む。数えている途中の数や、途中で止まった回の数は読まない。
 */
import type { IntakeDb } from './noah-intake-db.ts';
import type { DirectoryEntry } from './noah-agent-directory.ts';
import { noahOwnerKinds } from './noah-stats.ts';
import { ownerScopeFor } from './owner-intent.ts';

const DAY_MS = 86_400_000;
/**
 * 数字は候補（変えるのは本人）。windowDays: 何日の間につないだ人を数えるか。slotsPerDay: 1 日に何回まとめるか（24 を割り切る数）。
 * retryMs: 途中で止まった回を、ほかの要求がやり直してよくなるまでの時間。
 */
export const NOAH_RANK = { windowDays: 30, slotsPerDay: 4, retryMs: 10 * 60_000 } as const;
const SLOT_MS = DAY_MS / NOAH_RANK.slotsPerDay;

export type NoahRankDependencies = { db: IntakeDb; now?: () => number;
  /** 運営者（数えない人）。ids は NOAH_REVIEWER_USER_IDS、scopes は NOAH_REVIEWER_OWNER_SCOPES と同じ書き方（コンマ区切り）。 */
  operators?: { ids?: string; scopes?: string } };

/** その時刻の回。名前は、回が始まる UTC の時刻（例: 2026-12-25T06:00）。 */
export function noahRankSlot(now: number): { slot: string; startsAt: number } {
  const startsAt = Math.floor(now / SLOT_MS) * SLOT_MS;
  return { slot: new Date(startsAt).toISOString().slice(0, 16), startsAt };
}

const marks = (count: number) => Array.from({ length: count }, () => '?').join(',');
const chunk = <T>(values: readonly T[], size: number) => Array.from({ length: Math.ceil(values.length / size) }, (_, index) => values.slice(index * size, (index + 1) * size));
// この実行環境が、その回をもう試した DB。again は、もう一度試してよくなる時刻。
// この実行環境が数え終えたら、同じ回の間は聞き直さない。失敗した・ほかの要求が数えている・表がまだ無い時は、retryMs の後に、もう一度試す。
const tried = new WeakMap<object, { slot: string; again: number }>();

/**
 * 数え直す時が来ていれば、数える。一覧を返した後（waitUntil）で呼ぶ。数えなかった時は counted が null。
 * 数える範囲は、回の始まりまでの windowDays 日（回の途中でやり直しても、同じ数になる）。
 */
export async function rollupNoahRankIfDue(deps: NoahRankDependencies): Promise<{ counted: number | null }> {
  const { db } = deps, at = (deps.now ?? Date.now)(), { slot, startsAt } = noahRankSlot(at);
  const last = tried.get(db);
  if (last?.slot === slot && at < last.again) return { counted: null };
  tried.set(db, { slot, again: at + NOAH_RANK.retryMs });
  const prepare = (sql: string, ...args: (string | number)[]) => db.prepare(sql).bind(...args);
  // その回の 1 つ目の要求だけが数える。数え終えていない回は、始めてから retryMs たてば、ほかの要求がやり直せる（途中で止まった時のため）。
  const claimed = await prepare(`INSERT INTO noah_rank_rollups(id, slot, started_at) VALUES('connected', ?, ?)
    ON CONFLICT(id) DO UPDATE SET slot = excluded.slot, started_at = excluded.started_at
    WHERE noah_rank_rollups.slot <> excluded.slot
      OR (noah_rank_rollups.ready_slot IS NOT excluded.slot AND noah_rank_rollups.started_at <= excluded.started_at - ?) RETURNING slot`,
  slot, at, NOAH_RANK.retryMs).first<{ slot: string }>();
  if (!claimed) return { counted: null };

  const from = startsAt - NOAH_RANK.windowDays * DAY_MS;
  // 数える接続の条件（下の 3 つの問い合わせの全部に効く）: 期間の中で、サインインした本人の物。
  const WINDOW = "connected_at >= ? AND connected_at < ? AND owner_id NOT LIKE 'noah-browser:%'";
  // 系列ごとの、つないだ人（接続が通った本人）の数。同じ人の 2 回目は数えない（DISTINCT）。
  const totals = (await prepare(`SELECT family_key AS family, COUNT(DISTINCT owner_id) AS people FROM noah_connections WHERE ${WINDOW} GROUP BY family_key`, from, startsAt)
    .all<{ family: string; people: number }>()).results;
  // 運営者を見分ける。本人の印（scopes）で登録している時は、期間の中の本人の ID から印を計算して比べる（本番は印だけが入っている）。
  const ids = deps.operators?.ids ?? '', scopes = deps.operators?.scopes ?? '';
  const candidates = scopes.trim()
    ? (await prepare(`SELECT DISTINCT owner_id AS owner FROM noah_connections WHERE ${WINDOW}`, from, startsAt).all<{ owner: string }>()).results.map(row => row.owner)
    : ids.split(',').map(value => value.trim()).filter(Boolean);
  const kindOf = await noahOwnerKinds(candidates, ids, scopes, ownerScopeFor);
  const operators = [...new Set(candidates)].filter(owner => kindOf(owner) === 'reviewer');
  // 運営者の分を、系列ごとに引く（運営者とほかの人は重ならないので、引き算で、運営者を除いた人数になる）。
  const minus = new Map<string, number>();
  for (const part of chunk(operators, 80)) {
    const rows = (await prepare(`SELECT family_key AS family, COUNT(DISTINCT owner_id) AS people FROM noah_connections
      WHERE ${WINDOW} AND owner_id IN (${marks(part.length)}) GROUP BY family_key`, from, startsAt, ...part).all<{ family: string; people: number }>()).results;
    for (const row of rows) minus.set(row.family, (minus.get(row.family) ?? 0) + Number(row.people));
  }
  const counts = totals.map(row => ({ family: row.family, people: Number(row.people) - (minus.get(row.family) ?? 0) })).filter(row => row.people >= 1);

  // 書いてよいのは、その回を今も自分が受け持っていて、まだ数え終わっていない間だけ。長く止まっていた要求が後から動いても、
  // ほかの要求が受け持ち直した回・数え終えた回・次の回の行を、消したり書き直したりしない。確かめるのは、書き込みと同じ 1 文の中。
  // 受け持ちの印は started_at（受け持つたびに変わる。次の回が始まった時も、同じ回をやり直す時も）。
  const MINE = "EXISTS (SELECT 1 FROM noah_rank_rollups WHERE id = 'connected' AND started_at = ? AND ready_slot IS NOT ?)";
  const mine = [at, slot] as const;
  // 前に途中で止まった、同じ回の行を消してから書く（やり直しても、行が残らない）。
  await prepare(`DELETE FROM noah_rank_counts WHERE slot = ? AND ${MINE}`, slot, ...mine).run();
  if (!await prepare(`SELECT 1 AS mine WHERE ${MINE}`, ...mine).first()) return { counted: null };
  const writes = chunk(counts, 500).map(part => prepare(`INSERT INTO noah_rank_counts(slot, family_key, people)
    SELECT ?, json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?) WHERE ${MINE}`,
  slot, JSON.stringify(part.map(row => [row.family, row.people])), ...mine));
  for (const part of chunk(writes, 40)) await db.batch(part);
  // 数え終えた回を、一覧が読む回にする（1 回の書き込みで切り替わる）。切り替わった時だけ、古い回の行を消す。
  // 数えている間に、次の回が始まっていたら・ほかの要求が受け持ち直していたら、切り替えない（新しい方の数え直しに任せる）。
  const [ready] = await db.batch([
    prepare("UPDATE noah_rank_rollups SET ready_slot = ? WHERE id = 'connected' AND started_at = ?", slot, at),
    prepare("DELETE FROM noah_rank_counts WHERE slot <> ? AND EXISTS (SELECT 1 FROM noah_rank_rollups WHERE id = 'connected' AND ready_slot = ?)", slot, slot),
  ]);
  // 追い越されて、切り替えられなかった時は、数え終えたと覚えない（追い越した側も途中で止まった時に、retryMs の後に、やり直せるように）。
  if (Number(ready?.meta?.changes ?? 0) !== 1) return { counted: null };
  tried.set(db, { slot, again: Infinity });
  return { counted: counts.length };
}

/** 一覧が読む回の、系列ごとの人数。表がまだ無い・読めない時は空（順位を出さないだけで、一覧は止めない）。 */
export async function readNoahRankPeople(db: IntakeDb): Promise<Map<string, number>> {
  try {
    const rows = (await db.prepare(`SELECT c.family_key AS family, c.people FROM noah_rank_counts c
      JOIN noah_rank_rollups r ON r.id = 'connected' AND r.ready_slot = c.slot`).all<{ family: string; people: number }>()).results;
    return new Map(rows.map(row => [row.family, Number(row.people)]));
  } catch { return new Map(); }
}

/** 一覧の 1 件ごとに人数を入れる。系列が 2 つ以上ある 1 件は、多い方の数を使う（足さない。同じ人を 2 回数えないため）。 */
export function withNoahRankPeople(entries: DirectoryEntry[], people: ReadonlyMap<string, number>): DirectoryEntry[] {
  if (!people.size) return entries;
  return entries.map(entry => {
    const count = entry.families.reduce((most, id) => Math.max(most, people.get(id) ?? 0), 0);
    return count > 0 ? { ...entry, people: count } : entry;
  });
}

/**
 * 並んだ一覧（人数の多い順）に順位を付ける。鍵はカードの ID（feedbackId、無ければ id）。
 * 同じ人数は同じ順位で、次の順位はその分だけ飛ぶ（1・2・2・4）。つないだ人がいない物には付けない。
 */
export function noahRankNumbers(ordered: readonly DirectoryEntry[]): Map<string, number> {
  const ranks = new Map<string, number>();
  let position = 0, rank = 0, last = Infinity;
  for (const entry of ordered) {
    const people = entry.people ?? 0;
    if (people < 1) continue;
    position += 1;
    if (people !== last) { rank = position; last = people; }
    ranks.set(entry.card.feedbackId ?? entry.card.id, rank);
  }
  return ranks;
}
