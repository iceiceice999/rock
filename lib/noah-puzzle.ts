/**
 * 毎日のパズル（作業票 281。設計: docs/noah/pass-cabin-ark-20261213.md の 9.3）。純関数だけ。
 * 1 体の絵を 9 枚に分ける。1 日（UTC）に 1 回、無料で 1 枚引く。9 枚そろうと、その 1 体を持てる。
 * 期間の 15 日目からは、持っていないピースだけが出る（毎日引く人は 22 日目までに必ずそろう）。
 * お金や券でピースを早く集める道は、作らない（9.4）。乱数 rand は、入口で 1 回作った 0 以上 1 未満の数。
 */
export const NOAH_PUZZLE_PIECES = 9;
export const NOAH_PUZZLE_FULL = (1 << NOAH_PUZZLE_PIECES) - 1; // 511
/** この日から、持っていないピースだけが出る。 */
export const NOAH_PUZZLE_ONLY_MISSING_FROM_DAY = 15;
/** かぶり 1 回の、ニューロン。トラのゲームのコイン 1 枚分。 */
export const NOAH_PUZZLE_DUPLICATE_COINS = 1;

export type NoahPuzzleDrawResult = { piece: number; duplicate: boolean; pieces: number; completed: boolean };

export function noahPuzzleDraw(input: { pieces: number; dayIndex: number; rand: number }): NoahPuzzleDrawResult {
  const { pieces, dayIndex, rand } = input;
  if (!Number.isSafeInteger(pieces) || pieces < 0 || pieces > NOAH_PUZZLE_FULL) throw new RangeError('pieces must be 0..511');
  if (!Number.isSafeInteger(dayIndex) || dayIndex < 1) throw new RangeError('dayIndex must be 1 or more');
  if (!Number.isFinite(rand) || rand < 0 || rand >= 1) throw new RangeError('rand must be in [0, 1)');
  const all = Array.from({ length: NOAH_PUZZLE_PIECES }, (_, index) => index);
  const missing = all.filter((index) => !(pieces & (1 << index)));
  const candidates = dayIndex >= NOAH_PUZZLE_ONLY_MISSING_FROM_DAY && missing.length ? missing : all;
  const piece = candidates[Math.min(candidates.length - 1, Math.floor(rand * candidates.length))];
  const next = pieces | (1 << piece);
  return { piece, duplicate: (pieces & (1 << piece)) !== 0, pieces: next, completed: next === NOAH_PUZZLE_FULL };
}

/** その期間のキャラクター。順に回り、最後まで行ったら最初に戻る。 */
export function noahPuzzleFor(periodIndex: number, order: readonly string[]) {
  if (!Number.isSafeInteger(periodIndex) || periodIndex < 0 || !order.length) throw new RangeError('invalid period');
  return order[periodIndex % order.length];
}

const DAY_MS = 86_400_000;

/**
 * パズルの期間（1 つの口）。寄港日の関数（lib/noah-port-day.ts。作業票 278）がまだ無いので、今は UTC の月を 1 つの期間にする。
 * 278 が main に入った後で、ここだけを、寄港日から次の寄港日までに替える。
 */
export function noahPuzzlePeriod(now: number) {
  const date = new Date(now);
  const year = date.getUTCFullYear(), month = date.getUTCMonth();
  const startsAt = Date.UTC(year, month, 1), endsAt = Date.UTC(year, month + 1, 1);
  return { index: (year - 1970) * 12 + month, startsAt, endsAt, dayIndex: Math.floor((now - startsAt) / DAY_MS) + 1 };
}

/** 1 日（UTC）の印。引いた日の記録に使う。 */
export const noahPuzzleDay = (now: number) => new Date(now).toISOString().slice(0, 10);
