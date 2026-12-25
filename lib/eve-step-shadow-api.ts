/**
 * 影の計算の、審査者だけが読める口（task 247）。GET /api/noah/step-shadow?days=30。画面は無い。
 * 工程・入力の段ごとに「今の請求の合計」と「工程 1 件の値段だった時の合計」を並べて返す。
 * 値段を出せた実行だけで 2 つの合計を並べ、出せなかった実行は理由ごとの件数で返す（出せなかった分を 0 円として足さない）。
 * report は、影の計算 30 日の後に見る数字（工程ごとの値段の幅と、自社の専門家の 0.7 倍が妥当かの数字）。days に関わらず、いつも直近 30 日で数える。
 * 審査者でない人・サインインしていない人には、口があることも見せない（404。lib/eve-fund-api.ts と同じ）。
 * 表が無い D1（移行 0073 の前）では state: 'preparing' を返す。書く操作は無い。
 */
import { createEveStepShadowStore, type EveStepShadowCostRow, type EveStepShadowPriceRow, type EveStepShadowTotalRow } from './eve-step-shadow.ts';
import { EVE_STEP_PRICE_RULES } from './eve-step-price.ts';

type Db = Pick<D1Database, 'prepare'>;
export type EveStepShadowApiDependencies = {
  db: Db;
  now: () => number;
  authenticate: (request: Request) => Promise<string>;
  reviewers: string[];
};

export const EVE_STEP_SHADOW_DAYS = { default: 30, max: 90 } as const;
const DAY_MS = 86_400_000;
const NOT_FOUND = '見つかりません。';

export type EveStepShadowStepView = {
  stepRef: string;
  bucket: string | null;
  runs: number;
  /** 今の請求の合計（全部の実行）。 */
  chargedMilliYen: number;
  /** 値段を出せた実行の数と、その実行だけの 2 つの合計。 */
  priced: { runs: number; chargedMilliYen: number; stepPriceMilliYen: number };
  /** 値段を出せなかった理由ごとの件数。 */
  unpriced: Record<string, number>;
};
export type EveStepShadowView =
  | { schema: 'eve-step-shadow-summary/1'; state: 'preparing'; since: number; until: number }
  | {
    schema: 'eve-step-shadow-summary/1'; state: 'ready'; since: number; until: number; runs: number;
    steps: EveStepShadowStepView[];
    /** 工程の名前が無い実行（no-step）。工程ごとの表には入れない。 */
    noStep: { runs: number; chargedMilliYen: number };
  };

/** 表の集計の行を、工程・段ごとの形にまとめる（通信も保存もしない）。 */
export function eveStepShadowSummary(rows: EveStepShadowTotalRow[], since: number, until: number): EveStepShadowView {
  const steps = new Map<string, EveStepShadowStepView>();
  const noStep = { runs: 0, chargedMilliYen: 0 };
  let runs = 0;
  for (const row of rows) {
    const count = Number(row.runs), charged = Number(row.charged ?? 0);
    runs += count;
    if (row.stepRef === null) {
      noStep.runs += count;
      noStep.chargedMilliYen += charged;
      continue;
    }
    const key = `${row.stepRef}\u0000${row.bucket ?? ''}`;
    const view = steps.get(key) ?? { stepRef: row.stepRef, bucket: row.bucket, runs: 0, chargedMilliYen: 0, priced: { runs: 0, chargedMilliYen: 0, stepPriceMilliYen: 0 }, unpriced: {} };
    view.runs += count;
    view.chargedMilliYen += charged;
    if (row.reason === null) {
      view.priced.runs += count;
      view.priced.chargedMilliYen += charged;
      view.priced.stepPriceMilliYen += Number(row.stepPrice ?? 0);
    } else {
      view.unpriced[row.reason] = (view.unpriced[row.reason] ?? 0) + count;
    }
    steps.set(key, view);
  }
  const ordered = [...steps.values()].sort((a, b) => (a.stepRef < b.stepRef ? -1 : a.stepRef > b.stepRef ? 1 : (a.bucket ?? '') < (b.bucket ?? '') ? -1 : (a.bucket ?? '') > (b.bucket ?? '') ? 1 : 0));
  return { schema: 'eve-step-shadow-summary/1', state: 'ready', since, until, runs, steps: ordered, noStep };
}

export type EveStepShadowReport = {
  /** 数えた期間（日）。 */
  windowDays: number;
  /** 最初の影の記録の時刻。まだ 1 件も無ければ null。 */
  firstAt: number | null;
  /** 最初の記録から 30 日たったか。false の間の数字は途中の物。 */
  complete: boolean;
  /** 自社の専門家の値段の率（今の候補）。 */
  ownPriceBps: number;
  steps: {
    stepRef: string; bucket: string;
    /** 工程 1 件の値段の幅。値段を出せた実行が無ければ null。 */
    price: { runs: number; lowMilliYen: number; highMilliYen: number } | null;
    /** 検収に通った 1 件あたりの実費。値段の計算と同じく、一番安いモデル。合格が 20 件に足りるモデルが無ければ、合格が一番多いモデルを、実費 null で出す。 */
    provider: EveStepShadowUnit | null; own: EveStepShadowUnit | null;
    /** 自社の実費 ÷ 他社の実費（bps）。両方の実費が出る時だけ。ownPriceBps 以下なら、0.7 倍の値段でも実費を下回らない（上乗せ 0 の時。他社のモデルでの回し直しの費用は入っていない）。 */
    ownCostBps: number | null;
  }[];
};
export type EveStepShadowUnit = { modelRef: string; attempts: number; accepted: number; unitCostMilliYen: number | null };

/** 基準に使うモデルの選び方: 実費が出る物の中で一番安い物。どれも出ない時は、合格が多い物。 */
const better = (a: EveStepShadowUnit, b: EveStepShadowUnit) => a.unitCostMilliYen === null || b.unitCostMilliYen === null
  ? a.unitCostMilliYen !== null || (b.unitCostMilliYen === null && a.accepted > b.accepted)
  : a.unitCostMilliYen < b.unitCostMilliYen;

/** 影の計算 30 日の後に見る表（通信も保存もしない）。足りない所は null のまま出し、推し量らない。 */
export function eveStepShadowReport(rows: { firstAt: number | null; prices: EveStepShadowPriceRow[]; costs: EveStepShadowCostRow[] }, now: number): EveStepShadowReport {
  const steps = new Map<string, EveStepShadowReport['steps'][number]>();
  const at = (stepRef: string, bucket: string) => {
    const key = `${stepRef}\u0000${bucket}`;
    const step = steps.get(key) ?? { stepRef, bucket, price: null, provider: null, own: null, ownCostBps: null };
    steps.set(key, step);
    return step;
  };
  for (const row of rows.prices) at(row.stepRef, row.bucket).price = { runs: row.runs, lowMilliYen: row.low, highMilliYen: row.high };
  for (const row of rows.costs) {
    const step = at(row.stepRef, row.bucket), kept = step[row.ownerKind];
    const unit: EveStepShadowUnit = {
      modelRef: row.modelRef, attempts: row.attempts, accepted: row.accepted,
      unitCostMilliYen: row.accepted >= EVE_STEP_PRICE_RULES.minAccepted ? Math.ceil(row.cost / row.accepted) : null,
    };
    if (!kept || better(unit, kept)) step[row.ownerKind] = unit;
  }
  for (const step of steps.values()) {
    const own = step.own?.unitCostMilliYen ?? null, provider = step.provider?.unitCostMilliYen ?? null;
    if (own !== null && provider !== null && provider > 0) step.ownCostBps = Math.ceil((own * 10000) / provider);
  }
  return {
    windowDays: EVE_STEP_PRICE_RULES.windowDays,
    firstAt: rows.firstAt,
    complete: rows.firstAt !== null && now - rows.firstAt >= EVE_STEP_PRICE_RULES.windowDays * DAY_MS,
    ownPriceBps: EVE_STEP_PRICE_RULES.ownDiscountBps,
    steps: [...steps.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, step]) => step),
  };
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' } });

export function createEveStepShadowApi(deps: EveStepShadowApiDependencies) {
  const store = createEveStepShadowStore(deps.db);
  return async (request: Request) => {
    try {
      if (request.method !== 'GET') return json({ error: '対応しない操作です。' }, 405);
      let owner: string | null = null;
      try {
        owner = await deps.authenticate(request);
      } catch (error) {
        if (!(error instanceof Error && error.message === 'UNAUTHORIZED')) throw error;
      }
      if (!owner || !deps.reviewers.includes(owner)) return json({ error: NOT_FOUND }, 404);
      const raw = new URL(request.url).searchParams.get('days');
      const days = raw === null ? EVE_STEP_SHADOW_DAYS.default : /^\d{1,3}$/.test(raw) ? Number(raw) : NaN;
      if (!Number.isSafeInteger(days) || days < 1 || days > EVE_STEP_SHADOW_DAYS.max) return json({ error: `days は 1〜${EVE_STEP_SHADOW_DAYS.max} の整数にしてください。` }, 400);
      const until = deps.now(), since = until - days * DAY_MS;
      const [rows, report] = await Promise.all([store.totals(since), store.report(until - EVE_STEP_PRICE_RULES.windowDays * DAY_MS)]);
      if (rows === 'missing' || report === 'missing') return json({ schema: 'eve-step-shadow-summary/1', state: 'preparing', since, until } satisfies EveStepShadowView);
      return json({ ...eveStepShadowSummary(rows, since, until), report: eveStepShadowReport(report, until) } satisfies EveStepShadowView & { report: EveStepShadowReport });
    } catch {
      return json({ error: '影の計算を読めませんでした。' }, 503);
    }
  };
}
