/**
 * Eve の工程 1 件の値段の、影の計算の記録（task 247。設計: docs/noah/model-shelf-design-20261211.md の 1.8 の 1）。
 *
 * - 請求は 1 円も変えない。今ある仕事の記録（work_jobs の JSON）も変えない。別の表 eve_step_shadow に、実行 1 件につき 1 行を足すだけ。
 * - 行に本文（依頼・成果）と人の ID は入れない。
 * - 設定 EVE_STEP_PRICE_SHADOW が閉の時は、eveStepShadowRecorder が undefined を返し、表を読みも書きもしない。
 * - 表が無い D1（移行 0073 を当てる前）では「準備中」として、何も読まず・書かず、仕事を止めない（lib/eve-fund-store.ts と同じ扱い）。
 * - 影の記録の失敗で、仕事を失敗させない。失敗は握りつぶさず、警告（warn）に残す。
 * - 工程の名前は、Eve が自分の Agent の設計に書いた workload だけを使う。書いていない実行は no-step（推し量らない）。
 * - 検収に通ったか（accepted）と工程は、仕事の記録の欄 eveLearning を読むだけ（下の eveStepShadowMarks）。ここでは書かない・判定しない。
 *   欄の正本は、自社の LLM とデータの作業（W-eve-own-llm-data-1、R-eve-own-llm-data-01）。欄が無い・形が違う仕事は NULL のまま。
 * - 検収の結果が、影の行より後に仕事へ書かれた時は、口をもう一度呼べば、NULL の行に 1 回だけ結果を足す（結果が入った行は書き換えない）。
 *   NULL の記録が 1 件でもある間は no-acceptance で値段を出さない（勝手に「通った」と数えない。AGENTS.md §7）。
 */
import { NOAH_CLOUD_NEURONS, NOAH_CLOUD_YEN_PER_USD, NOAH_PERSONAL_TEXT_PURPOSE, noahCloudUsageOf, type NoahCloudUsage } from './noah-cloud-contract.ts';
import { eveChatWorkloads } from './eve-chat.ts';
import {
  EVE_STEP_PRICE_MAX_ROWS,
  EVE_STEP_PRICE_RULES,
  stepBaseline,
  stepBucket,
  stepShadowQuote,
  type StepBucket,
  type StepShadowReason,
} from './eve-step-price.ts';
import { personalAgents } from './noah-personal-agents.ts';
import type { WorkJob } from './workflow.ts';

type Db = Pick<D1Database, 'prepare'>;

/**
 * 影の計算の上乗せの率（設計書 1.2 の m）。設計書は「今の値をそのまま使う」。
 * 今の Noah のクラウドの請求は上乗せが無い（NoahRemoteExecution.chargeMinor は 0 で固定）ので 0。
 * 上乗せを決めたら、ここ 1 か所を変える（変えるのは本人。AGENTS.md §3）。
 */
export const EVE_STEP_SHADOW_MARKUP_BPS = 0;
const DAY_MS = 86_400_000;
const STATES = ['returned', 'failed', 'cancelled', 'unknown'] as const;
type RunState = typeof STATES[number];

export type EveStepShadowRow = {
  work_id: string;
  step_ref: string | null;
  bucket: StepBucket | null;
  run_state: RunState;
  model_ref: string | null;
  owner_kind: 'own' | 'provider' | 'user';
  input_tokens: number | null;
  output_tokens: number | null;
  neurons: number | null;
  cost_milli_yen: number | null;
  charged_milli_yen: number;
  markup_bps: number;
  baseline_milli_yen: number | null;
  step_price_milli_yen: number | null;
  reason: StepShadowReason | null;
  accepted: 0 | 1 | null;
  created_at: number;
};

/** 基準の実費を出すための、1 試行 1 行。accepted は Jev の結果の写し（無ければ null）。 */
export type EveStepShadowSample = { modelRef: string; costMilliYen: number; accepted: boolean | null };

/** 実行の設計から分かる事。stepRef は工程の名前、modelNamedByUser は利用者がモデルを名前で指定したか。 */
export type EveStepShadowContext = { stepRef: string | null; modelNamedByUser: boolean };

/**
 * 1 件の実費（milliYen）。無料のクラウドが数えた neuron を、有料プランの値段（noahCloudListYen と同じ単価と為替）で数え、切り上げる。
 * 表示と影の計算だけに使い、決済には使わない（lib/noah-cloud-contract.ts の決まりのまま）。
 */
export function eveCloudCostMilliYen(usage: NoahCloudUsage): number {
  const microUsdPerThousand = Math.round(NOAH_CLOUD_NEURONS.usdPerThousand * 1_000_000);
  // neurons ÷ 1000 × (µUSD ÷ 1e6) × 円/USD × 1000（milliYen）= neurons × µUSD × 円/USD ÷ 1e6
  return Math.ceil((usage.neurons * microUsdPerThousand * NOAH_CLOUD_YEN_PER_USD) / 1_000_000);
}

/** 工程の名前。Eve が書いた workload（extract・classify・synthesize・plan・reformat）がある時だけ。本文から推し量らない。 */
export function eveStepRef(plan: unknown): string | null {
  const workload = plan && typeof plan === 'object' && !Array.isArray(plan) ? (plan as { workload?: unknown }).workload : undefined;
  return eveChatWorkloads.find((value) => value === workload) ?? null;
}

/**
 * 仕事の記録の欄 eveLearning（W-eve-own-llm-data-1 が書く）から、頼んだ時の工程と、Jev の検収の結果を読む。
 * 合否（acceptedByJev の元の jev.accepted）は、評価の版（jev.evaluationVersion）と一緒にある時だけ使う。どちらかが無い・形が違う時は null（未検収）。
 */
export function eveStepShadowMarks(work: unknown): { stepRef: string | null; accepted: boolean | null } {
  const object = (value: unknown) => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {});
  const marks = object(object(work).eveLearning), jev = object(marks.jev);
  const judged = typeof jev.accepted === 'boolean' && typeof jev.evaluationVersion === 'string' && jev.evaluationVersion.trim().length > 0;
  return { stepRef: eveStepRef({ workload: marks.stepRef }), accepted: judged ? jev.accepted as boolean : null };
}

/** 日本時間の前の月（'YYYY-MM'）。 */
export function eveStepPreviousMonth(now: number): string {
  const jst = new Date(now + 9 * 3_600_000);
  const year = jst.getUTCFullYear(), month = jst.getUTCMonth(); // 0 始まり。前の月は month - 1
  const previous = month === 0 ? { y: year - 1, m: 12 } : { y: year, m: month };
  return `${previous.y}-${String(previous.m).padStart(2, '0')}`;
}

type Finished = { workId: string; state: RunState; usage: NoahCloudUsage | null; modelRef: string | null; chargedMilliYen: number; /** Jev の検収の結果。未検収は null（省いた時も同じ）。 */ accepted?: boolean | null };

/** 終わったクラウドの実行だけを取り出す。クラウドでない・まだ終わっていない物は null。 */
export function eveStepShadowRun(work: WorkJob): Finished | null {
  const remote = work.noahRemote, cloud = remote?.cloud;
  if (!remote || !cloud || !STATES.includes(remote.state as RunState)) return null;
  const model = typeof cloud.runtimeModel === 'string' && cloud.runtimeModel.length >= 1 && cloud.runtimeModel.length <= 200 ? cloud.runtimeModel : null;
  // chargeMinor は円の最小単位（1 円）。今は 0 で固定。
  return { workId: work.id, state: remote.state as RunState, usage: noahCloudUsageOf(cloud.usage), modelRef: model, chargedMilliYen: remote.chargeMinor * 1000, accepted: eveStepShadowMarks(work).accepted };
}

/** 基準のモデルの試行を読む必要があるか。要る時は、読む工程と段を返す。 */
export function eveStepShadowNeeds(run: Finished, context: EveStepShadowContext): { stepRef: string; bucket: StepBucket } | null {
  if (context.modelNamedByUser || context.stepRef === null || run.usage === null) return null;
  const bucket = stepBucket(run.usage.inputTokens);
  return bucket === null ? null : { stepRef: context.stepRef, bucket };
}

/**
 * 影の計算の 1 行を作る（通信も保存もしない）。
 * samples は eveStepShadowNeeds が要ると言った時だけ渡す（同じ工程・同じ段・他社のモデルの、直近 windowDays 日の試行）。
 * 理由の順: model-named-by-user → no-step → no-usage → too-large → no-acceptance → too-few-samples。
 * 基準は、モデルごとに stepBaseline を出し、一番安い物（設計書 0.2 の「基準のモデル」）。
 */
export function eveStepShadowRow(input: {
  run: Finished;
  context: EveStepShadowContext;
  samples?: EveStepShadowSample[];
  previousPriceMilliYen?: number | null;
  now: number;
}): EveStepShadowRow {
  const { run, context } = input;
  const usage = run.usage;
  const bucket = usage ? stepBucket(usage.inputTokens) : null;
  const row: EveStepShadowRow = {
    work_id: run.workId,
    step_ref: context.stepRef,
    bucket,
    run_state: run.state,
    model_ref: run.modelRef,
    // 今のクラウドのモデルは、どれも他社の物（Workers AI の gpt-oss）。自社の専門家は、まだ棚に無い。
    owner_kind: 'provider',
    input_tokens: usage?.inputTokens ?? null,
    output_tokens: usage?.outputTokens ?? null,
    neurons: usage?.neurons ?? null,
    cost_milli_yen: usage ? eveCloudCostMilliYen(usage) : null,
    charged_milli_yen: run.chargedMilliYen,
    markup_bps: EVE_STEP_SHADOW_MARKUP_BPS,
    baseline_milli_yen: null,
    step_price_milli_yen: null,
    reason: null,
    accepted: run.accepted == null ? null : run.accepted ? 1 : 0,
    created_at: input.now,
  };
  const fail = (reason: StepShadowReason): EveStepShadowRow => ({ ...row, reason });
  if (context.modelNamedByUser) return fail('model-named-by-user');
  if (context.stepRef === null) return fail('no-step');
  if (!usage) return fail('no-usage');
  if (bucket === null) return fail('too-large');
  const samples = input.samples ?? [];
  if (samples.some((sample) => sample.accepted === null)) return fail('no-acceptance');
  const byModel = new Map<string, { costMilliYen: number; accepted: boolean }[]>();
  for (const sample of samples) {
    const list = byModel.get(sample.modelRef) ?? [];
    list.push({ costMilliYen: sample.costMilliYen, accepted: sample.accepted === true });
    byModel.set(sample.modelRef, list);
  }
  let chosen: { baseline: number; rows: { costMilliYen: number; accepted: boolean }[] } | null = null;
  for (const [, rows] of [...byModel.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const baseline = stepBaseline(rows);
    if (baseline && (!chosen || baseline.baselineMilliYen < chosen.baseline)) chosen = { baseline: baseline.baselineMilliYen, rows };
  }
  if (!chosen) return fail('too-few-samples');
  const quote = stepShadowQuote({
    chargedMilliYen: run.chargedMilliYen,
    inputTokens: usage.inputTokens,
    modelNamedByUser: false,
    samples: chosen.rows,
    markupBps: EVE_STEP_SHADOW_MARKUP_BPS,
    previousPriceMilliYen: input.previousPriceMilliYen ?? null,
  });
  if (quote.stepPrice === null) return fail(quote.reason ?? 'too-few-samples');
  // この仕事に検収の結果が無い間は、ほかの試行がそろっていても値段を出さない（W-eve-model-shelf-1）。
  if (row.accepted === null) return fail('no-acceptance');
  return { ...row, baseline_milli_yen: chosen.baseline, step_price_milli_yen: quote.stepPrice };
}

const missingTable = (error: unknown) => error instanceof Error && /no such table/i.test(error.message);
const uniqueFailure = (error: unknown) => error instanceof Error && /UNIQUE constraint failed/i.test(error.message);

/** この仕事の影の行。無い（none）・検収の結果がまだ無い（unchecked）・結果まで入っている（done）。 */
async function shadowSaved(db: Db, workId: string): Promise<'none' | 'unchecked' | 'done' | 'missing'> {
  try {
    const row = await db.prepare('SELECT accepted FROM eve_step_shadow WHERE work_id=?').bind(workId).first<{ accepted: number | null }>();
    return row === null ? 'none' : row.accepted === null ? 'unchecked' : 'done';
  } catch (error) {
    if (missingTable(error)) return 'missing';
    throw error;
  }
}

/** 影の計算の表を読む・書く（D1）。表が無ければ 'missing'（準備中）。 */
export function createEveStepShadowStore(db: Db) {
  return {
    /** 同じ工程・同じ段・他社のモデルの、since 以後の試行（except の仕事を除く）。上限を超えたら投げる（一部だけで基準を出さない）。 */
    async samples(stepRef: string, bucket: StepBucket, since: number, except = ''): Promise<EveStepShadowSample[] | 'missing'> {
      try {
        const rows = (await db.prepare(`SELECT model_ref AS modelRef, cost_milli_yen AS costMilliYen, accepted FROM eve_step_shadow
            WHERE step_ref=? AND bucket=? AND owner_kind='provider' AND created_at>=? AND work_id<>? AND model_ref IS NOT NULL AND cost_milli_yen IS NOT NULL
            ORDER BY created_at, work_id LIMIT ?`).bind(stepRef, bucket, since, except, EVE_STEP_PRICE_MAX_ROWS + 1)
          .all<{ modelRef: string; costMilliYen: number; accepted: number | null }>()).results;
        if (rows.length > EVE_STEP_PRICE_MAX_ROWS) throw new Error(`影の計算の試行が ${EVE_STEP_PRICE_MAX_ROWS} 件を超えました。`);
        return rows.map((row) => ({ modelRef: row.modelRef, costMilliYen: row.costMilliYen, accepted: row.accepted === null ? null : row.accepted === 1 }));
      } catch (error) {
        if (missingTable(error)) return 'missing';
        throw error;
      }
    },
    /** 前の月に決めた値段（無ければ null）。 */
    async previousPrice(stepRef: string, bucket: StepBucket, month: string): Promise<number | null | 'missing'> {
      try {
        const row = await db.prepare('SELECT price_milli_yen AS price FROM eve_step_prices WHERE step_ref=? AND bucket=? AND month=?')
          .bind(stepRef, bucket, month).first<{ price: number }>();
        return row ? row.price : null;
      } catch (error) {
        if (missingTable(error)) return 'missing';
        throw error;
      }
    },
    /** 1 行を足す。同じ仕事の行が既にあれば 'duplicate'（書き換えない）。 */
    async insert(row: EveStepShadowRow): Promise<'saved' | 'duplicate' | 'missing'> {
      try {
        const result = await db.prepare(`INSERT INTO eve_step_shadow(work_id,step_ref,bucket,run_state,model_ref,owner_kind,input_tokens,output_tokens,neurons,
            cost_milli_yen,charged_milli_yen,markup_bps,baseline_milli_yen,step_price_milli_yen,reason,accepted,created_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(work_id) DO NOTHING`)
          .bind(row.work_id, row.step_ref, row.bucket, row.run_state, row.model_ref, row.owner_kind, row.input_tokens, row.output_tokens, row.neurons,
            row.cost_milli_yen, row.charged_milli_yen, row.markup_bps, row.baseline_milli_yen, row.step_price_milli_yen, row.reason, row.accepted, row.created_at)
          .run();
        return result.meta.changes === 1 ? 'saved' : 'duplicate';
      } catch (error) {
        if (missingTable(error)) return 'missing';
        if (uniqueFailure(error)) return 'duplicate';
        throw error;
      }
    },
    /** 検収の結果がまだ無い行に、結果と値段（か、出せない理由）を 1 回だけ足す。結果が入った行は書き換えない。 */
    async settle(row: EveStepShadowRow): Promise<boolean> {
      if (row.accepted === null) return false;
      const result = await db.prepare('UPDATE eve_step_shadow SET accepted=?,step_ref=?,baseline_milli_yen=?,step_price_milli_yen=?,reason=? WHERE work_id=? AND accepted IS NULL')
        .bind(row.accepted, row.step_ref, row.baseline_milli_yen, row.step_price_milli_yen, row.reason, row.work_id).run();
      return result.meta.changes === 1;
    },
    /** 審査者の口の元。工程・段・理由ごとの件数と合計。表が無ければ 'missing'。 */
    async totals(since: number): Promise<EveStepShadowTotalRow[] | 'missing'> {
      try {
        return (await db.prepare(`SELECT step_ref AS stepRef, bucket, reason, COUNT(*) AS runs,
            SUM(charged_milli_yen) AS charged, SUM(step_price_milli_yen) AS stepPrice, SUM(cost_milli_yen) AS cost
            FROM eve_step_shadow WHERE created_at>=? GROUP BY step_ref, bucket, reason ORDER BY step_ref, bucket, reason LIMIT 1000`)
          .bind(since).all<EveStepShadowTotalRow>()).results;
      } catch (error) {
        if (missingTable(error)) return 'missing';
        throw error;
      }
    },
    /**
     * 30 日の後に見る数字の元（W-eve-model-shelf-3）。値段の幅は値段を出せた実行だけ、実費は検収の結果（合格・不合格）がある実行だけを、モデルごとに数える。
     * firstAt は、いちばん古い影の記録の時刻（まだ無ければ null）。
     */
    async report(since: number): Promise<{ firstAt: number | null; prices: EveStepShadowPriceRow[]; costs: EveStepShadowCostRow[] } | 'missing'> {
      try {
        const first = await db.prepare('SELECT MIN(created_at) AS firstAt FROM eve_step_shadow').first<{ firstAt: number | null }>();
        const prices = (await db.prepare(`SELECT step_ref AS stepRef, bucket, COUNT(*) AS runs, MIN(step_price_milli_yen) AS low, MAX(step_price_milli_yen) AS high
            FROM eve_step_shadow WHERE created_at>=? AND step_price_milli_yen IS NOT NULL AND step_ref IS NOT NULL AND bucket IS NOT NULL
            GROUP BY step_ref, bucket ORDER BY step_ref, bucket LIMIT 1000`).bind(since).all<EveStepShadowPriceRow>()).results;
        const costs = (await db.prepare(`SELECT step_ref AS stepRef, bucket, owner_kind AS ownerKind, model_ref AS modelRef, COUNT(*) AS attempts, SUM(accepted) AS accepted, SUM(cost_milli_yen) AS cost
            FROM eve_step_shadow WHERE created_at>=? AND accepted IS NOT NULL AND cost_milli_yen IS NOT NULL AND step_ref IS NOT NULL AND bucket IS NOT NULL AND model_ref IS NOT NULL AND owner_kind IN ('own','provider')
            GROUP BY step_ref, bucket, owner_kind, model_ref ORDER BY step_ref, bucket, owner_kind, model_ref LIMIT 1000`).bind(since).all<EveStepShadowCostRow>()).results;
        return { firstAt: first?.firstAt ?? null, prices, costs };
      } catch (error) {
        if (missingTable(error)) return 'missing';
        throw error;
      }
    },
  };
}
export type EveStepShadowPriceRow = { stepRef: string; bucket: string; runs: number; low: number; high: number };
export type EveStepShadowCostRow = { stepRef: string; bucket: string; ownerKind: 'own' | 'provider'; modelRef: string; attempts: number; accepted: number; cost: number };
export type EveStepShadowStore = ReturnType<typeof createEveStepShadowStore>;
export type EveStepShadowTotalRow = { stepRef: string | null; bucket: string | null; reason: string | null; runs: number; charged: number; stepPrice: number | null; cost: number | null };

/**
 * 実行の設計から、工程の名前と「モデルを名前で指定したか」を読む。
 * 自分の Agent（personal-text）だけが Eve の設計（workload）を持つ。保存した設計に model がある時は、利用者が指定した物として扱う。
 * それ以外の実行（公開の Agent・Eve の相談など）は、工程の名前が無い（no-step）。
 */
export async function eveStepShadowContext(db: Db, owner: string, work: WorkJob): Promise<EveStepShadowContext> {
  const cloud = work.noahRemote?.cloud;
  if (!cloud || cloud.runtimePurpose !== NOAH_PERSONAL_TEXT_PURPOSE || typeof cloud.personalAgentId !== 'string') return { stepRef: null, modelNamedByUser: false };
  const record = await personalAgents(db).get(owner, cloud.personalAgentId);
  const plan = record?.noahAutomation.value;
  // 工程は、仕事の記録に頼んだ時の写しがあればそれを使う（頼んだ後に設計が変わっても食い違わない）。写しが無い仕事だけ、今の設計を読む。
  return { stepRef: eveStepShadowMarks(work).stepRef ?? eveStepRef(plan), modelNamedByUser: !!plan && typeof (plan as { model?: unknown }).model === 'string' };
}

export type EveStepShadowHook = (owner: string, work: WorkJob) => Promise<void>;

/**
 * クラウドの 1 件の実行が終わった後に呼ぶ口を作る。open が false なら undefined（呼ぶ側は何もしない。表を読みも書きもしない）。
 * 口は投げない。失敗は warn に 1 行（本文は入れない）を残し、仕事はそのまま進む。
 */
export function eveStepShadowRecorder(deps: {
  open: boolean;
  db: Db;
  now: () => number;
  store?: EveStepShadowStore;
  context?: (owner: string, work: WorkJob) => Promise<EveStepShadowContext>;
  warn?: (message: string) => void;
}): EveStepShadowHook | undefined {
  if (!deps.open) return undefined;
  const store = deps.store ?? createEveStepShadowStore(deps.db);
  const context = deps.context ?? ((owner: string, work: WorkJob) => eveStepShadowContext(deps.db, owner, work));
  // 影の記録の失敗は、運用のログに残す（握りつぶさない）。
  const warn = deps.warn ?? ((message: string) => console.warn(message));
  return async (owner, work) => {
    try {
      const run = eveStepShadowRun(work);
      if (!run) return;
      // 同じ結果が 2 回届いた時は、試行を読み直さずに終わる。表が無い時（準備中）も、何も書かない。
      const saved = await shadowSaved(deps.db, run.workId);
      if (saved === 'missing' || saved === 'done' || (saved === 'unchecked' && run.accepted == null)) return;
      const now = deps.now();
      const facts = await context(owner, work);
      const needs = eveStepShadowNeeds(run, facts);
      let samples: EveStepShadowSample[] | undefined, previousPriceMilliYen: number | null = null;
      if (needs) {
        const read = await store.samples(needs.stepRef, needs.bucket, now - EVE_STEP_PRICE_RULES.windowDays * DAY_MS, run.workId);
        if (read === 'missing') return; // 準備中: 何も書かない。
        samples = read;
        const previous = await store.previousPrice(needs.stepRef, needs.bucket, eveStepPreviousMonth(now));
        if (previous === 'missing') return;
        previousPriceMilliYen = previous;
      }
      const row = eveStepShadowRow({ run, context: facts, samples, previousPriceMilliYen, now });
      if (saved === 'unchecked') await store.settle(row);
      else await store.insert(row);
    } catch (error) {
      warn(JSON.stringify({ event: 'eve_step_shadow_failure', workId: work.id, detail: error instanceof Error ? error.message.slice(0, 200) : 'unknown' }));
    }
  };
}
