// Replay an externally supplied response without exposing the samples to
// the learner. Interpolation assumes identical cells and no history effects.
export function validateTable(table) {
  const grid = table?.drive;
  const valid = (a, limit) => Array.isArray(a) && a.length === grid.length &&
    a.every(x => Number.isFinite(x) && Math.abs(x) <= limit);
  if (!Array.isArray(grid) || grid.length < 3 || grid.length > 128 || !valid(grid, 1) ||
      grid[0] !== -1 || grid.at(-1) !== 1 || grid.some((x, i) => i > 0 && grid[i-1] >= x)) {
    throw new Error('drive は −1 から 1 までの昇順の 3〜128 点を指定してください。');
  }
  for (const width of [1, 4, 16]) {
    if (!valid(table[width]?.initial, 100) || !valid(table[width]?.after32, 100)) {
      throw new Error('幅 ' + width + ' の initial と after32 は drive と同じ点数の数値にしてください。');
    }
  }
}

export function interpolate(table, x, width) {
  const i = table.drive.findIndex((v, k) => k > 0 && v >= x);
  const f = (x - table.drive[i - 1]) / (table.drive[i] - table.drive[i - 1]);
  const at = a => a[i - 1] + f * (a[i] - a[i - 1]);
  const state = at(table[width].initial);
  return { state, drift: (at(table[width].after32) - state) / 32 };
}
