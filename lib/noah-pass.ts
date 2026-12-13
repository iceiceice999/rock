/**
 * Pass（つなげると付く番号つきの券。codex/tasks/279-noah-pass.md、docs/noah/pass-cabin-ark-20261213.md の 6 章）。
 *
 * 番号は、「その Agent に、何番目につなげた人か」。元の記録は、今ある接続の表 noah_connections だけ（表も列も足さない）。
 * - 同じ系列（family_key）の行を、owner_id ごとにまとめ、その人の一番古い connected_at を「最初につなげた時」とする。
 * - 番号 = 自分より「最初につなげた時」が早い人の数 + 1。同じ時刻の時は、その人の一番古い行の id の文字の順。
 * - 切った接続（disconnected_at がある行）も数える。だから、外しても番号は変わらず、戻っても同じ番号になる。
 * - connected_at が無い行（つなぐ途中・失敗のまま）は、まだつないでいないので数えない。
 * - 枚数 = owner_id の種類の数（今つながっている人の数とは別）。
 * Pass は、売れない・譲れない・値段が無い。ここに、売り買いの道は作らない。
 */

/** 接続の表の 1 行から、Pass に要る 3 つだけ。 */
export type NoahPassRow = { ownerId: string; connectedAt: number | null; id: string };
export type NoahPass = { number: number | null; holders: number };

type First = { connectedAt: number; id: string };
const before = (a: First, b: First) => a.connectedAt < b.connectedAt || (a.connectedAt === b.connectedAt && a.id < b.id);

/** 人ごとの「最初の行」（connected_at の早い順、同じ時刻なら id の文字の順）。つないだ事の無い行は除く。 */
function firstRows(rows: readonly NoahPassRow[]): Map<string, First> {
  const first = new Map<string, First>();
  for (const row of rows) {
    if (row.connectedAt === null) continue;
    const next = { connectedAt: row.connectedAt, id: row.id }, old = first.get(row.ownerId);
    if (!old || before(next, old)) first.set(row.ownerId, next);
  }
  return first;
}

/** その人の Pass の番号。つないだ事が無い人は null。 */
export function noahPassNumber(rows: readonly NoahPassRow[], ownerId: string): number | null {
  const first = firstRows(rows), mine = first.get(ownerId);
  if (!mine) return null;
  let earlier = 0;
  for (const other of first.values()) if (before(other, mine)) earlier += 1;
  return earlier + 1;
}

/** その Agent の Pass の枚数（つないだ事のある人の数）。 */
export const noahPassCount = (rows: readonly NoahPassRow[]): number => firstRows(rows).size;

/**
 * 1 つの系列について、枚数と、本人の番号を、1 回の問い合わせで出す（?1 = 系列、?2 = 本人。索引 noah_connections_family を使う）。
 * 並びの決め方は、上の純関数と同じ。本人が分からない（?2 が null）時は、mine が 0 になり、番号は null。
 * 並べ替えも、人ごとの行の組み立てもしない。数だけを数える（接続が 10 万行ある Agent でも、一時の表を作らない）:
 * - me = 本人の最初の行（本人と系列で絞る。1 行）。
 * - 自分より早い人の数 = 自分の最初の行より早い行を 1 つでも持つ人の数（その人の最初の行は、その行より早いか同じなので、これで足りる。本人の行は、本人の最初の行より早くならない）。
 */
export const NOAH_PASS_SQL = `WITH me AS (
  SELECT connected_at, id FROM noah_connections
   WHERE owner_id = ?2 AND family_key = ?1 AND connected_at IS NOT NULL
   ORDER BY connected_at, id LIMIT 1
)
SELECT (SELECT COUNT(DISTINCT owner_id) FROM noah_connections WHERE family_key = ?1 AND connected_at IS NOT NULL) AS holders,
  (SELECT COUNT(DISTINCT c.owner_id) + 1 FROM noah_connections c, me
    WHERE c.family_key = ?1 AND c.connected_at IS NOT NULL
      AND (c.connected_at < me.connected_at OR (c.connected_at = me.connected_at AND c.id < me.id))) AS number,
  EXISTS (SELECT 1 FROM me) AS mine`;

/** SQL の 1 行を、Pass の形にする（本人が first に居ない時は number を null にする）。 */
export function noahPassFromRow(row: { holders?: unknown; number?: unknown; mine?: unknown } | null | undefined): NoahPass {
  const whole = (value: unknown, min: number): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= min;
  return { number: Number(row?.mine) === 1 && whole(row?.number, 1) ? row.number : null, holders: whole(row?.holders, 0) ? row.holders : 0 };
}
