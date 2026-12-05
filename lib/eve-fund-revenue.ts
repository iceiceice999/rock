/**
 * Agent ごとの実収益（Eve のファンドの元の数）。指示書 4.11（見込み・予測・評価）と 4.13（計算量あたりの稼ぎ）が同じ物を使う。
 *
 * 数える記録は、仕事（Work）に付いた、提供元の署名つきの証憑だけ（受け口は lib/noah-work-revenue-api.ts）。
 *   段は 3 つ: approved＝成果の承認（まだお金ではない）、paid＝口座への入金、cost＝その仕事の最終の費用。
 *   1 件の仕事の金額の決まりは noahWorkRevenueReceipt（lib/noah-work-revenue-receipt.ts）の 1 か所だけを使う。
 * 期間の数え方は、本人の月の実績（lib/noah-rewards-observed.ts）と同じ:
 *   入金と最終の費用がそろい、作者の分が決まった時に、その時までの差を、その期間に数える。
 *   そろっていない仕事は「照合待ち」にして、0 円にしない。
 * 数えない物: 本人の申告だけの売上、送り先の証明や形の検査に通らない仕事（reconciled=false）、Agent の印が無い入金。
 * お金は動かさない。owner と workId は計算の中だけで使い、返す値には入れない。
 */
import { noahWorkRevenueReceipt } from './noah-work-revenue-receipt.ts';
import {
  isNoahRevenueOperation,
  noahRevenueReadContext,
  storedRevenueDispatch,
  type NoahRevenueConfig,
  type NoahRevenueOperation,
} from './noah-revenue-operation.ts';
import { teikibinMonthOf } from './noah-teikibin.ts';
import type { WorkJob } from './workflow.ts';

const SOURCES = { approved: 'asp-approval', paid: 'bank-deposit', cost: 'final-work-cost' } as const;
const HASH = /^[a-f0-9]{64}$/;
const PROJECT = /^project-[a-f0-9]{64}$/;
const TEMPLATES = ['noah-revenue-operation', 'noah-agent-remote'];
const DAY_MS = 86_400_000;

/** work_jobs の 1 行（user_id と payload）。 */
export type EveRevenueWorkRow = { owner: string; job: WorkJob };

/** 収益の証憑を読める仕事 1 件。owner・workId は計算の中だけで使う。 */
export type EveRevenueWork = {
  workId: string;
  owner: string;
  /** Agent の ID（Eve の組み合わせの ID。Noah の仕事の一覧の agentId と同じ）と版。 */
  agentId: string;
  version: number;
  /** 仕事を受け付けた時刻（読めなければ NaN）。 */
  createdAt: number;
  /** 提供元の署名・送り先の証明・証憑の形がそろっている。false の仕事は数えない（照合待ちとして残る）。 */
  reconciled: boolean;
  /** 作者との関係を、この仕事の持ち主で解いた物。 */
  operation: NoahRevenueOperation;
  /** 提供元の接続（project-<64 桁>）。接続の状態を見せるためだけに使い、金額には使わない。 */
  projectId: string | null;
};

/** ある時刻より前の証憑で確定した、1 件の仕事の合計。 */
export type EveRevenuePosition = { paidYen: number; costYen: number; authorShareYen: number; netYen: number };

/** ある期間に、1 件の仕事が足した分。pending は照合待ち（0 円ではない）。none はこの期間に足した物が無い。 */
export type EveRevenueDelta =
  | ({ state: 'counted' } & EveRevenuePosition)
  | { state: 'pending' }
  | { state: 'none' };

/** Agent（ID と版）ごとの、ある期間の実収益。 */
export type EveAgentRevenue = {
  agentId: string;
  version: number;
  /** この期間に金額を数えた仕事の数。 */
  countedWorks: number;
  /** 照合待ちの仕事の数（入金・最終の費用・作者の分のどれかがまだ。下の 2 つを含む）。 */
  pendingWorks: number;
  /** 照合待ちのうち、この期間に入金か費用の証憑が届いている仕事の数（お金が途中にある）。 */
  inFlightWorks: number;
  /** 照合待ちのうち、送り先の証明や形の検査に通らない仕事の数。 */
  unverifiedWorks: number;
  /** 金額を数えた仕事の持ち主の数。 */
  owners: number;
  paidYen: number;
  costYen: number;
  authorShareYen: number;
  /** 入金 − 最終の費用 − 作者の分。 */
  netYen: number;
};

/** 人月（1 人の持ち主 × 日本時間の 1 か月 × 1 つの Agent の版）。docs/noah/spec-110-shelf.md の「平均収益の計算」の単位。 */
export type EvePersonMonth = {
  agentId: string;
  version: number;
  /** 日本時間の月（YYYY-MM）。 */
  month: string;
  /** この呼び出しの中だけの番号（人数を数えるため）。持ち主の ID ではない。 */
  person: number;
  /** confirmed: この月の仕事が全部そろった。pending: そろっていない仕事がある（0 円にしない）。 */
  state: 'confirmed' | 'pending';
  /** confirmed の時だけ数。 */
  netYen: number | null;
  paidYen: number | null;
  costYen: number | null;
  authorShareYen: number | null;
};

const safe = (value: number) => {
  if (!Number.isSafeInteger(value)) throw new RangeError('eve_fund_amount_out_of_range');
  return value;
};

/** 日本時間の月の始まりと終わり（終わりは次の月の始まり）。 */
export function eveJstMonthRange(month: string): { start: number; end: number } {
  const [year, number] = month.split('-').map(Number);
  return { start: Date.UTC(year, number - 1, 1, -9), end: Date.UTC(year, number, 1, -9) };
}

/** 次の日本時間の 0 時。 */
export function eveNextJstMidnight(at: number): number {
  return Math.floor((at + 9 * 3_600_000) / DAY_MS) * DAY_MS + DAY_MS - 9 * 3_600_000;
}

export const EVE_DAY_MS = DAY_MS;

function receiptsOf(operation: NoahRevenueOperation) {
  return Array.isArray(operation.receipts) ? operation.receipts : [];
}

/**
 * 1 行を、数える形にする。収益の記録（noah-work-revenue/1）が無い仕事は null。
 * 数えてよいか（reconciled）の決まりは、本人の月の実績と同じ:
 *   提供元（issuer）がある・収益の仕事か、提供元へ送った証明（dispatch）が残っている・証憑の形がそろっている。
 */
export function eveRevenueWork({ owner, job }: EveRevenueWorkRow, config?: NoahRevenueConfig): EveRevenueWork | null {
  const raw = job?.noahRevenue;
  if (!raw || raw.schema !== 'noah-work-revenue/1' || !TEMPLATES.includes(job.templateId)) return null;
  if (typeof raw.combinationId !== 'string' || !raw.combinationId || !Number.isSafeInteger(raw.version)) return null;
  const operation = noahRevenueReadContext(job, owner, config)?.operation ?? raw;
  const receipts = operation.receipts;
  const reconciled = !!operation.issuer
    && (isNoahRevenueOperation(job) || !!storedRevenueDispatch(job))
    && Array.isArray(receipts)
    && receipts.every((r) => r && Object.hasOwn(SOURCES, r.stage) && r.source === SOURCES[r.stage]
      && HASH.test(r.reference) && HASH.test(r.evidenceSha256) && Number.isSafeInteger(r.observedAt) && r.observedAt > 0);
  const familyKey = operation.target?.familyKey;
  return {
    workId: job.id,
    owner,
    agentId: raw.combinationId,
    version: raw.version,
    createdAt: Date.parse(job.createdAt),
    reconciled,
    operation,
    projectId: typeof familyKey === 'string' && PROJECT.test(familyKey) ? familyKey : null,
  };
}

/** 行の並びを、数える形の並びにする（収益の記録が無い行は外す）。 */
export function eveRevenueWorks(rows: readonly EveRevenueWorkRow[], config?: NoahRevenueConfig): EveRevenueWork[] {
  return rows.flatMap((row) => {
    const work = eveRevenueWork(row, config);
    return work ? [work] : [];
  });
}

/**
 * cutoff より前に届いた証憑で、確定した合計。入金・最終の費用・作者の分がそろっていなければ null。
 * 金額の決まりは noahWorkRevenueReceipt だけ（同じ証憑は 1 回、最終の費用は 1 件、食い違いは数えない）。
 */
export function eveRevenuePosition(work: EveRevenueWork, cutoff: number): EveRevenuePosition | null {
  if (!work.reconciled) return null;
  const receipts = receiptsOf(work.operation).filter((r) => r.observedAt < cutoff);
  const r = noahWorkRevenueReceipt({ ...work.operation, receipts }, work.owner);
  if (r.paidYen === null || r.costYen === null || !['confirmed', 'not-applicable'].includes(r.authorShareStatus)) return null;
  const authorShareYen = r.authorShareYen ?? 0;
  return { paidYen: r.paidYen, costYen: r.costYen, authorShareYen, netYen: safe(r.paidYen - r.costYen - authorShareYen) };
}

/** この期間に、仕事を受け付けたか、証憑が届いたか（本人の月の実績が読む行と同じ条件）。 */
export function eveRevenueActive(work: EveRevenueWork, from: number, to: number): boolean {
  if (work.createdAt >= from && work.createdAt < to) return true;
  return receiptsOf(work.operation).some((r) => typeof r?.observedAt === 'number' && r.observedAt >= from && r.observedAt < to);
}

/**
 * 期間 [from, to) に、この仕事が足した分（本人の月の実績と同じ数え方）。
 * - 数えてよくない仕事、to の時点でそろっていない仕事は pending（照合待ち。0 円にしない）。
 * - from の前に確定していて、期間の中に入金・費用の証憑が無ければ none。
 * - それ以外は、to の時点の合計 − from の時点の合計。
 */
export function eveRevenueBetween(work: EveRevenueWork, from: number, to: number): EveRevenueDelta {
  if (!work.reconciled) return { state: 'pending' };
  const after = eveRevenuePosition(work, to);
  if (!after) return { state: 'pending' };
  const before = eveRevenuePosition(work, from);
  if (before && !receiptsOf(work.operation).some((r) => r.stage !== 'approved' && r.observedAt >= from && r.observedAt < to)) {
    return { state: 'none' };
  }
  return {
    state: 'counted',
    paidYen: safe(after.paidYen - (before?.paidYen ?? 0)),
    costYen: safe(after.costYen - (before?.costYen ?? 0)),
    authorShareYen: safe(after.authorShareYen - (before?.authorShareYen ?? 0)),
    netYen: safe(after.netYen - (before?.netYen ?? 0)),
  };
}

const agentKey = (work: Pick<EveRevenueWork, 'agentId' | 'version'>) => JSON.stringify([work.agentId, work.version]);

function emptyRevenue(agentId: string, version: number): EveAgentRevenue {
  return { agentId, version, countedWorks: 0, pendingWorks: 0, inFlightWorks: 0, unverifiedWorks: 0, owners: 0, paidYen: 0, costYen: 0, authorShareYen: 0, netYen: 0 };
}

/**
 * Agent（ID と版）ごとの、期間 [from, to) の実収益。期間の中で受け付けたか証憑が届いた仕事だけを読む。
 * 全期間なら { from: 0, to: 今 + 1 }。並びは Agent の ID、版の順。
 * 4.13（計算量あたりの稼ぎ）は、同じ期間の利用量をこの値で割る（docs/services/eve-noah-agent-fund.md の 2026-12-04 の節）。
 */
export function eveAgentRevenue(works: readonly EveRevenueWork[], window: { from: number; to: number }): EveAgentRevenue[] {
  const totals = new Map<string, EveAgentRevenue & { people: Set<string> }>();
  for (const work of works) {
    if (!eveRevenueActive(work, window.from, window.to)) continue;
    const key = agentKey(work);
    const total = totals.get(key) ?? { ...emptyRevenue(work.agentId, work.version), people: new Set<string>() };
    totals.set(key, total);
    const delta = eveRevenueBetween(work, window.from, window.to);
    if (delta.state === 'none') continue;
    if (delta.state === 'pending') {
      total.pendingWorks += 1;
      if (!work.reconciled) total.unverifiedWorks += 1;
      else if (receiptsOf(work.operation).some((r) => r.stage !== 'approved' && r.observedAt >= window.from && r.observedAt < window.to)) total.inFlightWorks += 1;
      continue;
    }
    total.countedWorks += 1;
    total.people.add(work.owner);
    total.paidYen = safe(total.paidYen + delta.paidYen);
    total.costYen = safe(total.costYen + delta.costYen);
    total.authorShareYen = safe(total.authorShareYen + delta.authorShareYen);
    total.netYen = safe(total.netYen + delta.netYen);
  }
  return [...totals.values()]
    .map(({ people, ...total }) => ({ ...total, owners: people.size }))
    .sort((a, b) => a.agentId.localeCompare(b.agentId) || a.version - b.version);
}

/** この仕事が、受け付けか証憑で関わった日本時間の月。 */
function activeMonths(work: EveRevenueWork): Set<string> {
  const months = new Set<string>();
  if (Number.isFinite(work.createdAt)) months.add(teikibinMonthOf(work.createdAt));
  for (const r of receiptsOf(work.operation)) if (Number.isSafeInteger(r?.observedAt) && r.observedAt > 0) months.add(teikibinMonthOf(r.observedAt));
  return months;
}

/**
 * Agent（ID と版）ごとの人月。終わりが until 以前の月（締まった月）だけ。
 * 1 人の 1 か月の中に照合待ちの仕事が 1 件でもあれば、その人月は pending（spec-110: 未確定は 0 円にせず別に数える）。
 * 並びは Agent、月、人の順。
 */
export function evePersonMonths(works: readonly EveRevenueWork[], { until }: { until: number }): EvePersonMonth[] {
  const groups = new Map<string, { agentId: string; version: number; month: string; owner: string; works: EveRevenueWork[] }>();
  for (const work of works) {
    for (const month of activeMonths(work)) {
      if (eveJstMonthRange(month).end > until) continue;
      const key = JSON.stringify([work.agentId, work.version, month, work.owner]);
      const group = groups.get(key) ?? { agentId: work.agentId, version: work.version, month, owner: work.owner, works: [] };
      group.works.push(work);
      groups.set(key, group);
    }
  }
  const people = new Map<string, number>();
  const result: (EvePersonMonth & { owner: string })[] = [];
  for (const group of groups.values()) {
    const { start, end } = eveJstMonthRange(group.month);
    let pending = false, counted = false, paid = 0, cost = 0, author = 0, net = 0;
    for (const work of group.works) {
      const delta = eveRevenueBetween(work, start, end);
      if (delta.state === 'pending') pending = true;
      else if (delta.state === 'counted') {
        counted = true;
        paid = safe(paid + delta.paidYen);
        cost = safe(cost + delta.costYen);
        author = safe(author + delta.authorShareYen);
        net = safe(net + delta.netYen);
      }
    }
    if (!pending && !counted) continue;
    if (!people.has(group.owner)) people.set(group.owner, people.size);
    result.push({
      agentId: group.agentId, version: group.version, month: group.month, owner: group.owner, person: people.get(group.owner)!,
      state: pending ? 'pending' : 'confirmed',
      netYen: pending ? null : net, paidYen: pending ? null : paid, costYen: pending ? null : cost, authorShareYen: pending ? null : author,
    });
  }
  return result
    .sort((a, b) => a.agentId.localeCompare(b.agentId) || a.version - b.version || a.month.localeCompare(b.month) || a.person - b.person)
    .map(({ owner: _owner, ...month }) => month);
}
