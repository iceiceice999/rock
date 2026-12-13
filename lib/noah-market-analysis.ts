export type Daily = { date: string; percent: number; units: number };
export type Row = { day: number; values: (number | null)[]; event: string };
export const DAY = 86400000;
export const iso = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);

export function readSeries(text: string, daily: Daily[] = []) {
  const rows = new Map<number, Row>();
  const lines = text.trim().split(/\r?\n/);
  if (text.length > 100000 || lines.length > 2001) throw Error('2,000日・10万文字までです。');
  const split = (s: string) => s.split(/[,\t]/).map(v => v.trim());
  const header = split(lines[0]);
  const notes = header.at(-1) === '出来事';
  const labels = header.slice(1, notes ? -1 : undefined);
  if (labels.length > 10 || labels.some(v => !v || v.length > 48)) throw Error('数値列は10列まで。列名は1〜48文字です。');
  if (text.trim() && !labels.length) throw Error('先頭行に「日付,列名」を入力してください。');
  for (const [i, line] of lines.entries()) {
    if (!i || !line.trim()) continue;
    const cells = split(line);
    const day = Date.parse(cells[0]) / DAY;
    if (!Number.isInteger(day) || iso(day) !== cells[0] || rows.has(day)) throw Error(i + 1 + '行目の日付が不正または重複しています。');
    if (cells.length !== header.length) throw Error(i + 1 + '行目の列数が合いません。');
    const values = cells.slice(1, labels.length + 1).map(v => {
      if (!v) return null;
      if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(v) || Math.abs(Number(v)) > 1e15) throw Error(i + 1 + '行目の数値を確認してください。');
      return Number(v);
    });
    rows.set(day, { day, values, event: notes ? cells[cells.length - 1].slice(0, 100) : '' });
  }
  if (daily.length) {
    for (const row of rows.values()) row.values.push(null, null);
    for (const { date, percent, units } of daily) {
      const day = Date.parse(date) / DAY;
      const row = rows.get(day) ?? { day, values: Array(labels.length).fill(null), event: '' };
      row.values[labels.length] = percent;
      row.values[labels.length + 1] = units;
      rows.set(day, row);
    }
    labels.push('Noah はい (%)', 'Noah 取引口数');
  }
  if (new Set(labels).size !== labels.length) throw Error('列名を別々にしてください。');
  return { labels, rows };
}

function scale(values: number[]) {
  const min = Math.min(...values), max = Math.max(...values);
  return values.map(v => max === min ? 50 : 100 * ((v - min) / (max - min)));
}

export function analyze(rows: Map<number, Row>, target: number, weights: number[], lag: number) {
  const factors = weights.flatMap((w, i) => i !== target && w ? [{ i, w }] : []);
  const total = factors.reduce((n, f) => n + Math.abs(f.w), 0);
  if (!total) throw Error('指標の重みを1つ以上設定してください。');
  const pairs = [...rows.values()].sort((a,b) => a.day - b.day).flatMap(row => {
    const value = rows.get(row.day + lag)?.values[target];
    return value == null || factors.some(f => row.values[f.i] == null) ? [] : [{ row, value }];
  });
  const y = scale(pairs.map(p => p.value));
  const x = pairs.map(() => 0);
  for (const { i, w } of factors) {
    scale(pairs.map(p => Number(p.row.values[i]))).forEach((v, j) => {
      x[j] += (w < 0 ? 100 - v : v) * Math.abs(w) / total;
    });
  }
  const centered = (a: number[]) => {
    const mean = a.reduce((s,v) => s + v, 0) / a.length;
    return a.map(v => v - mean);
  };
  const dot = (a: number[], b: number[]) => a.reduce((s,v,i) => s + v * b[i], 0);
  const dx = centered(x), dy = centered(y);
  const denom = Math.sqrt(dot(dx, dx) * dot(dy, dy));
  const r = pairs.length < 3 || denom < 1e-8 ? null : Math.max(-1, Math.min(1, dot(dx,dy) / denom));
  return { points: pairs.map((p,i) => ({ ...p, x: x[i], y: y[i] })), r };
}
