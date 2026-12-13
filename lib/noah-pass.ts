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
 */
export const NOAH_PASS_SQL = `WITH ranked AS (
  SELECT owner_id, connected_at, id, ROW_NUMBER() OVER (PARTITION BY owner_id ORDER BY connected_at, id) AS rn
    FROM noah_connections WHERE family_key = ?1 AND connected_at IS NOT NULL
), first AS (SELECT owner_id, connected_at, id FROM ranked WHERE rn = 1)
SELECT (SELECT COUNT(*) FROM first) AS holders,
  (SELECT COUNT(*) + 1 FROM first x, first me
    WHERE me.owner_id = ?2 AND (x.connected_at < me.connected_at OR (x.connected_at = me.connected_at AND x.id < me.id))) AS number,
  EXISTS (SELECT 1 FROM first WHERE owner_id = ?2) AS mine`;

/** SQL の 1 行を、Pass の形にする（本人が first に居ない時は number を null にする）。 */
export function noahPassFromRow(row: { holders?: unknown; number?: unknown; mine?: unknown } | null | undefined): NoahPass {
  const whole = (value: unknown, min: number): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= min;
  return { number: Number(row?.mine) === 1 && whole(row?.number, 1) ? row.number : null, holders: whole(row?.holders, 0) ? row.holders : 0 };
}
