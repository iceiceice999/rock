/**
 * Noah の「残りの枠」（2026-12-04 本人指示）。右上の円と、利用状況の画面の上に出す数を、ここで組み立てる。
 *
 * 数は、実際に止める所が使う数と同じ物だけを使う。ここで新しい上限を作らない。
 * - 今日の無料クラウド: services/noah-cloud-agents/worker.mjs の NoahCloudBudget（本人の 1 日の neuron と、1 件の取り置き）。
 * - 今月の計算・今月の上限額: eSIM の専用クラウド（lib/sky-linux-service.ts の priceCpu・linuxMonthUsage・run の受付）。
 * - つなげる Agent: lib/noah-connect.ts の connect（料金ごとの数が開いていればカード、閉じていれば今の接続の数）。
 * 設計は docs/noah/usage-ring.md。
 */
import type { LinuxWorkspace } from './sky-linux-service.ts';
import type { NoahNeuronView } from './noah-neuron.ts';

export type NoahAllowanceKind = 'cloud-day' | 'compute-month' | 'spend-month' | 'agents';

export type NoahAllowance = {
  kind: NoahAllowanceKind;
  /** 使った量。単位は種類ごと（cloud-day: neuron、compute-month: CPU のミリ秒、spend-month: 米ドルのセント、agents: 個）。 */
  used: number;
  /** 上限（1 以上の整数）。単位は used と同じ。null は無限（agents だけ。eSIM の人は、つなげる数に上限が無い）。 */
  limit: number | null;
  /** 今、この枠で新しい仕事（依頼・接続）を始められるか。受付と同じ式で決める。 */
  canStart: boolean;
  /** 次に戻る時刻（UTC のミリ秒）。null は、時刻では戻らない枠（つなげる Agent は、切ると空く）。 */
  resetsAt: number | null;
  /** cloud-day だけ: 1 件を始める時に取り置く量（neuron）。使った量にこれを足して上限を超えると、新しい依頼は始まらない。 */
  reserve?: number;
  /** agents だけ: 料金ごとの数が開いている時の、本人の料金。 */
  plan?: 'free' | 'paid';
};

/** neurons は、設定 NOAH_NEURON_PAID が開いている時だけ付く（作業票 283）。閉じている時は、今の形のまま。 */
export type NoahAllowancesView = { allowances: NoahAllowance[]; checkedAt: number; partial: boolean; neurons?: NoahNeuronView };

export const NOAH_ALLOWANCE_KINDS: readonly NoahAllowanceKind[] = ['cloud-day', 'compute-month', 'spend-month', 'agents'];

const DAY_MS = 86_400_000;

/** 無料のクラウドの 1 日は UTC の日付で区切る（日本時間の朝 9 時）。 */
export const noahNextUtcDay = (now: number): number => (Math.floor(now / DAY_MS) + 1) * DAY_MS;

/** 専用クラウドの月は UTC の暦月（lib/sky-linux-service.ts の linuxPeriod）。 */
export function noahNextUtcMonth(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
}

const integer = (value: unknown, min = 0): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min ? value : null;

/**
 * 今日の無料クラウド。受付は「使った量 ＋ 1 件の取り置き ≤ 上限」の間だけ新しい依頼を通すので、canStart も同じ式にする。
 * 実行中の依頼の取り置きは、ここからは見えない（受付の時に、もう一度確かめられる）。
 */
export function noahCloudDayAllowance(input: { used: unknown; limit: unknown }, reserve: number, now: number): NoahAllowance | null {
  const used = integer(input.used), limit = integer(input.limit, 1), held = integer(reserve);
  if (used === null || limit === null || held === null) return null;
  return { kind: 'cloud-day', used, limit, canStart: used + held <= limit, resetsAt: noahNextUtcDay(now), reserve: held };
}

/** つなげる Agent。数え方と上限は、接続の受付（lib/noah-connect.ts）が渡す物をそのまま使う。limit が null なら、無限（いつも canStart）。 */
export function noahAgentSlotsAllowance(input: { live: unknown; limit: unknown; plan?: 'free' | 'paid' }): NoahAllowance | null {
  const used = integer(input.live), limit = input.limit === null ? null : integer(input.limit, 1);
  if (used === null || (input.limit !== null && limit === null)) return null;
  return {
    kind: 'agents', used, limit, canStart: limit === null || used < limit, resetsAt: null,
    ...(input.plan === 'free' || input.plan === 'paid' ? { plan: input.plan } : {}),
  };
}

/**
 * eSIM の専用クラウドの今月。
 * - 今月の計算: 受け取りの済んだ仕事の CPU 時間と、月額に含まれる分（includedCpuMs）。含まれる分を超えても、上限額までは従量で続く（canStart は true）。
 * - 今月の上限額: 基本料を除いた、確定した従量と予約中の額の合計と、承認した上限から基本料を引いた額。受付は「今月の合計 ＋ 新しい仕事の予約 ≤ 上限」なので、残りがある間だけ始められる。
 * 利用開始の前の契約は、まだ数えない（空の配列）。
 */
export function noahLinuxMonthAllowances(
  workspace: Pick<LinuxWorkspace, 'terms' | 'jobs' | 'serviceStartAt'>,
  now: number,
): NoahAllowance[] {
  if (workspace.serviceStartAt === null || !Array.isArray(workspace.jobs)) return [];
  const period = new Date(now).toISOString().slice(0, 7), resetsAt = noahNextUtcMonth(now);
  let cpuMs = 0, variableMinor = 0;
  for (const job of workspace.jobs) {
    if (job.period !== period) continue;
    if (job.receiptId) {
      cpuMs += job.cpuMs;
      variableMinor += job.computeMinor + job.authorMinor;
    } else if (job.state !== 'cancelled') {
      variableMinor += job.reservedMinor;
    }
  }
  const allowances: NoahAllowance[] = [];
  const included = integer(workspace.terms.includedCpuMs, 1), usedCpu = integer(cpuMs);
  if (included !== null && usedCpu !== null) allowances.push({ kind: 'compute-month', used: usedCpu, limit: included, canStart: true, resetsAt });
  const room = integer(workspace.terms.monthlyCapMinor - workspace.terms.baseMinor, 1), spent = integer(variableMinor);
  if (room !== null && spent !== null) allowances.push({ kind: 'spend-month', used: spent, limit: room, canStart: spent < room, resetsAt });
  return allowances;
}

export type NoahAllowanceDependencies = {
  authenticate: (request: Request) => Promise<string>;
  now: () => number;
  /** 無料のクラウドで 1 件を始める時に取り置く量（lib/noah-cloud-contract.ts の NOAH_FREE_CLOUD_LIMITS.jobNeurons）。 */
  cloudReserve: number;
  /** 本人の今日の無料クラウド。無料のクラウドを使っていない環境では渡さない。 */
  cloudDay?: (owner: string) => Promise<{ used: unknown; limit: unknown } | null>;
  /** 本人の eSIM の専用クラウド（読めない・無い時は null）。 */
  linuxWorkspace?: (owner: string) => Promise<Pick<LinuxWorkspace, 'terms' | 'jobs' | 'serviceStartAt'> | null>;
  /** 本人の接続の数と上限（新しい接続を受け付けていない時は null）。 */
  agentSlots?: (owner: string) => Promise<{ live: unknown; limit: unknown; plan?: 'free' | 'paid' } | null>;
  /** ニューロンのカードの数（作業票 283）。NOAH_NEURON_PAID が閉じている時は渡さない。 */
  neurons?: (owner: string) => Promise<NoahNeuronView | null>;
};

export const NOAH_ALLOWANCE_MESSAGES = {
  signin: 'サインインすると、残りの枠を確認できます。',
  unavailable: '残りの枠を確認できません。再試行してください。',
  method: 'この操作には対応していません。',
} as const;

/**
 * `GET /api/noah/usage/allowances`。1 つの読み元が失敗しても、ほかの枠は返す（partial: true）。
 * 本人の数だけを返す。他の人の数・全体の数は返さない。
 */
export function createNoahAllowancesApi(deps: NoahAllowanceDependencies) {
  const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' };
  return async function get(request: Request): Promise<Response> {
    if (request.method !== 'GET') return Response.json({ error: NOAH_ALLOWANCE_MESSAGES.method }, { status: 405, headers: { ...headers, Allow: 'GET' } });
    let owner: string;
    try {
      owner = await deps.authenticate(request);
    } catch (error) {
      const signin = error instanceof Error && error.message === 'UNAUTHORIZED';
      return Response.json({ error: signin ? NOAH_ALLOWANCE_MESSAGES.signin : NOAH_ALLOWANCE_MESSAGES.unavailable }, { status: signin ? 401 : 503, headers });
    }
    const now = deps.now();
    let partial = false;
    async function settle<T>(read: ((owner: string) => Promise<T | null>) | undefined): Promise<T | null> {
      if (!read) return null;
      try { return await read(owner); } catch { partial = true; return null; }
    }
    const [cloud, linux, slots, neurons] = await Promise.all([settle(deps.cloudDay), settle(deps.linuxWorkspace), settle(deps.agentSlots), settle(deps.neurons)]);
    const allowances: NoahAllowance[] = [];
    const day = cloud ? noahCloudDayAllowance(cloud, deps.cloudReserve, now) : null;
    if (cloud && !day) partial = true;
    if (day) allowances.push(day);
    if (linux) {
      try { allowances.push(...noahLinuxMonthAllowances(linux, now)); } catch { partial = true; }
    }
    const agents = slots ? noahAgentSlotsAllowance(slots) : null;
    if (slots && !agents) partial = true;
    if (agents) allowances.push(agents);
    const view: NoahAllowancesView = { allowances, checkedAt: now, partial, ...(neurons ? { neurons } : {}) };
    return Response.json(view, { headers });
  };
}
