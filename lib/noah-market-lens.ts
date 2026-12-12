export type IncomeMonth = { month: string; amount: number };

export const marketLensMetrics = [
  { key: 'income', label: '月平均の確定入金', explanation: '直近3か月の平均', unit: '円' },
  { key: 'growth', label: '確定入金の伸び', explanation: '直近3か月と、その前の3か月を比較', unit: '%' },
  { key: 'positive', label: '入金がプラスの月数', explanation: '直近6か月のうち確定入金がプラスだった月', unit: 'か月' },
  { key: 'drop', label: '最大の入金減少率', explanation: '直近6か月で前月がプラスだった月のうち、最も大きい前月比の減少', unit: '%' },
] as const;

type Metric = typeof marketLensMetrics[number]['key'];
export type LensRule = { target: number; direction: 'min' | 'max'; weight: 0 | 1 | 2 };
export type LensRules = Record<Metric, LensRule>;
export const marketLensPresets = [
  { key: 'income', label: '収益重視', rules: {
    income: { target: 100000, direction: 'min', weight: 2 }, growth: { target: 0, direction: 'min', weight: 0 },
    positive: { target: 4, direction: 'min', weight: 1 }, drop: { target: 30, direction: 'max', weight: 0 },
  } },
  { key: 'growth', label: '成長重視', rules: {
    income: { target: 100000, direction: 'min', weight: 0 }, growth: { target: 20, direction: 'min', weight: 2 },
    positive: { target: 4, direction: 'min', weight: 1 }, drop: { target: 30, direction: 'max', weight: 0 },
  } },
  { key: 'stability', label: '安定重視', rules: {
    income: { target: 100000, direction: 'min', weight: 0 }, growth: { target: 0, direction: 'min', weight: 0 },
    positive: { target: 6, direction: 'min', weight: 2 }, drop: { target: 20, direction: 'max', weight: 2 },
  } },
  { key: 'downside', label: '下振れの見方', rules: {
    income: { target: 100000, direction: 'min', weight: 0 }, growth: { target: -15, direction: 'max', weight: 2 },
    positive: { target: 4, direction: 'min', weight: 0 }, drop: { target: 30, direction: 'min', weight: 2 },
  } },
] as const satisfies readonly { key: string; label: string; rules: LensRules }[];

export function readMarketLensRules(raw: string | null): LensRules | null {
  if (!raw) return null;
  try {
    const rules = JSON.parse(raw) as LensRules;
    return marketLensMetrics.every(({ key }) => {
      const rule = rules?.[key];
      return rule && Number.isSafeInteger(rule.target) && Math.abs(rule.target) <= 1_000_000_000
        && ['min', 'max'].includes(rule.direction) && [0, 1, 2].includes(rule.weight);
    }) ? rules : null;
  } catch {
    return null;
  }
}

export function evaluateMarketLens(months: readonly IncomeMonth[], lastClosedMonth: string | undefined, rules: LensRules) {
  const ordinal = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5));
  const newest = lastClosedMonth ? ordinal(lastClosedMonth) : NaN;
  const amounts = new Map(months.map(({ month, amount }) => [ordinal(month), amount]));
  const lastSix = Array.from({ length: 6 }, (_, index) => amounts.get(newest - 5 + index));
  const recent = lastSix.slice(3);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const complete = (values: (number | undefined)[]): values is number[] => values.every((value) => typeof value === 'number' && Number.isFinite(value));
  const income = complete(recent) ? sum(recent) / 3 : null;
  const earlier = lastSix.slice(0, 3);
  const previousTotal = complete(earlier) ? sum(earlier) : null;
  const drops = complete(lastSix) ? lastSix.slice(1).flatMap((amount, i) => lastSix[i] > 0 ? [Math.max(0, 100 * (1 - amount / lastSix[i]))] : []) : [];
  const values = {
    income,
    growth: income !== null && previousTotal !== null && previousTotal > 0 ? (income * 3 / previousTotal - 1) * 100 : null,
    positive: complete(lastSix) ? lastSix.filter((amount) => amount > 0).length : null,
    drop: drops.length ? Math.max(...drops) : null,
  };
  const rows = marketLensMetrics.map((metric) => {
    const value = values[metric.key];
    const rule = rules[metric.key];
    const rounded = value === null ? null : Math.round(value * (metric.unit === '%' ? 10 : 1)) / (metric.unit === '%' ? 10 : 1);
    const met = rounded === null ? null : (rule.direction === 'min' ? rounded >= rule.target : rounded <= rule.target);
    return { ...metric, rule, value: rounded, met };
  });
  const total = rows.reduce((count, row) => count + row.rule.weight, 0);
  const known = rows.reduce((count, row) => count + (row.met === null ? 0 : row.rule.weight), 0);
  const met = rows.reduce((count, row) => count + (row.met ? row.rule.weight : 0), 0);
  return { rows, total, known, met };
}
