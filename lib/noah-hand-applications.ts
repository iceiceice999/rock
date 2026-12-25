/**
 * 応募の鍵（R-noah-job-fetch-01 の「同じ募集に 2 回応募しない」）。表は drizzle/0103_noah_hand_applications.sql の noah_hand_applications。
 * 鍵は（本人・売り場・募集の番号）。主キーなので、同じ組は 1 行しか入らない。行は足すだけで、消さない・書き換えない。
 * 鍵は、応募を箱（noah_hand_dispatches）へ入れる前、手の記録に claimed を足すのと同じ 1 つのまとまりで取る（lib/noah-hands-store.ts の claim）。
 * 数の上限（売り場ごとの 24 時間の数・同じ募集に応募できる人数）も、同じ文の中で見る。「読んでから書く」の間に、別の応募が割り込めない。
 * 上限に当たった応募は、鍵を取らない（手の記録は skipped になり、次の日にまた出せる）。数字は lib/noah-hand-caps.ts の表から引く。
 * 送らずに閉じた応募（手の記録が failed）は、人数にも、24 時間の数にも数えない。鍵は残るので、その本人が同じ募集に 2 回目を出す事は、変わらず無い。
 * 表がまだ無い時（migration を当てる前）は、どの関数も「無い」と答え、手の動きは前と同じになる。
 */
import { NOAH_EARN_CAPS } from './noah-hand-caps.ts';
import { noahVenue } from './noah-hands.ts';

export type ApplicationKey = { venue: string; posting: string };
/** 門（lib/noah-hand-gate.ts）に渡す、鍵と数の今の様子。 */
export type HandApplicationUse = {
  /** その本人が、その募集の鍵をもう持っている。 */
  held: boolean;
  /** その募集の鍵を持っている、ほかの人の数（送らずに閉じた人は数えない）。 */
  owners: number;
  /** その本人が、その売り場で直前の 24 時間に取った鍵の数（送らずに閉じた物は数えない）。 */
  venueTaken: number;
  /** その本人が、その売り場で最初に鍵を取った時刻（まだ無ければ null）。 */
  venueFirstAt: number | null;
};

/**
 * 鍵の（売り場・募集の番号）。売り場は、売り場の印の ID（同じ売り場に読み方が 2 つできても、同じ鍵になる）。
 * 番号は、募集の ID の最初の `_` より後ろ（`coconala_100` なら `100`）。売り場の表に無い相手と、番号を読めない ID は null。
 */
export function applicationKey(destination: string, postingId: string): ApplicationKey | null {
  const venue = noahVenue(destination);
  const at = postingId.indexOf('_');
  const posting = at < 0 ? postingId : postingId.slice(at + 1);
  return venue && posting.length >= 1 && posting.length <= 120 ? { venue: venue.account, posting } : null;
}

export const applicationsMissing = (error: unknown) => error instanceof Error && /no such table: noah_hand_applications/u.test(error.message);
type Row = Record<string, unknown>;
/** 送っていないと決まった応募（手の記録が failed）の鍵を除く条件。結果不明（unknown）は、送ったかもしれないので数える。a は、鍵の表の別名。 */
const COUNTED = "NOT EXISTS (SELECT 1 FROM noah_hand_calls x WHERE x.id = a.call_id AND x.state = 'failed')";

/** 鍵と数の今の様子を読む。表がまだ無い時は null（門は、前と同じに動く）。 */
export async function applicationUse(db: D1Database, ownerId: string, key: ApplicationKey, now: number): Promise<HandApplicationUse | null> {
  try {
    const row = await db.prepare(`SELECT
        (SELECT count(*) FROM noah_hand_applications WHERE owner_id = ? AND venue = ? AND posting = ?) AS held,
        (SELECT count(*) FROM noah_hand_applications a WHERE a.venue = ? AND a.posting = ? AND a.owner_id <> ? AND ${COUNTED}) AS owners,
        (SELECT count(*) FROM noah_hand_applications a WHERE a.owner_id = ? AND a.venue = ? AND a.taken_at > ? AND ${COUNTED}) AS taken,
        (SELECT min(taken_at) FROM noah_hand_applications WHERE owner_id = ? AND venue = ?) AS first_at`)
      .bind(ownerId, key.venue, key.posting, key.venue, key.posting, ownerId, ownerId, key.venue, now - NOAH_EARN_CAPS.applications.windowMs, ownerId, key.venue).first<Row>();
    return {
      held: Number(row?.held ?? 0) > 0, owners: Number(row?.owners ?? 0), venueTaken: Number(row?.taken ?? 0),
      venueFirstAt: row?.first_at === null || row?.first_at === undefined ? null : Number(row.first_at),
    };
  } catch (error) { if (applicationsMissing(error)) return null; throw error; }
}

/**
 * 手の記録に claimed を足す文へ付ける条件（where・args）と、同じまとまりで続けて流す文（after）。
 * 条件: その本人がその鍵をまだ持っていない・その募集の鍵を持つ人が上限より少ない・その売り場の直前の 24 時間の数が上限より少ない
 * （上限は、その売り場で最初に鍵を取ってから 7 日の間は 1、その後は 10。どれも候補）。人数と 24 時間の数は、送らずに閉じた物を除く。
 * after は、手の記録の行が今入った時だけ、鍵を足す。主キーに当たった時は誤りにして、まとまり全部を戻す（鍵の無い claimed を残さない）。
 */
export function applicationClaim(db: D1Database, input: { ownerId: string; callId: string; key: ApplicationKey; now: number }) {
  const { ownerId, callId, key, now } = input;
  const c = NOAH_EARN_CAPS.applications;
  const where = ` AND NOT EXISTS (SELECT 1 FROM noah_hand_applications a WHERE a.owner_id = ? AND a.venue = ? AND a.posting = ?)
          AND (SELECT count(*) FROM noah_hand_applications a WHERE a.venue = ? AND a.posting = ? AND ${COUNTED}) < ?
          AND (SELECT count(*) FROM noah_hand_applications a WHERE a.owner_id = ? AND a.venue = ? AND a.taken_at > ? AND ${COUNTED})
            < CASE WHEN (SELECT min(a.taken_at) FROM noah_hand_applications a WHERE a.owner_id = ? AND a.venue = ?) <= ? THEN ? ELSE ? END`;
  const args: unknown[] = [
    ownerId, key.venue, key.posting,
    key.venue, key.posting, NOAH_EARN_CAPS.ownersPerPosting,
    ownerId, key.venue, now - c.windowMs,
    ownerId, key.venue, now - c.rampDays * 86_400_000, c.perWindow, c.rampPerWindow,
  ];
  const after = db.prepare(`INSERT INTO noah_hand_applications (owner_id, venue, posting, call_id, taken_at)
      SELECT owner_id, ?, ?, id, ? FROM noah_hand_calls WHERE id = ? AND state = 'claimed'`).bind(key.venue, key.posting, now, callId);
  return { where, args, after };
}
