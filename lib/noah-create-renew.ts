/**
 * 「仕事を作る」: 収入が切れたら、また作る（R-noah-job-create-06、W-noah-job-create-7）。芯は lib/noah-create.ts。
 *
 * 切れたかを判定し、理由を前の物に 1 つ残し、次の物を「計画の前」で始める。計画を立てるのは、今ある芯の advance。
 * ここは通信しない。着金・アカウントの様子・契約の様子を読む口と保存先は、外から渡す。
 *
 * - 止まった SNS・売り場は、2 度と選ばない。別の種類が無ければ、次を始めずに、理由だけを残す（仮の決め）。
 * - 鍵は（本人・前の物の番号）。同時に何回呼んでも、次の物は 1 つ。本人が止めた物からは始めない。
 * - アカウントを作る口は、ここにも無い。「取る」（仕事を取ってくる側）の保存と口は、読みも止めもしない。
 */
import { NOAH_ACCOUNTS, noahBlueprints } from './noah-business.ts';
import { noahCreateIncome, type NoahCreateReceipt } from './noah-create-income.ts';
import type { NoahCreateKind, NoahCreateRun } from './noah-create.ts';
import { NOAH_CREATE_MARKS, type NoahCreateMarks } from './noah-create-kinds.ts';

const DAY = 24 * 3_600_000;
/** 始めの、数えない日数（候補）。 */
export const NOAH_CREATE_GRACE_MS = 30 * DAY;
/** 照合済みの着金が 0 のまま、これだけ続いたら切れたと見る（候補）。 */
export const NOAH_CREATE_NO_INCOME_MS = 30 * DAY;

/** 切れた理由。前の物の stop_reason に残す。 */
export type NoahCreateEndReason = 'income-none' | 'account-stopped' | 'contract-ended';
export const NOAH_CREATE_END_REASONS: readonly NoahCreateEndReason[] = ['income-none', 'account-stopped', 'contract-ended'];

/** paidAt は、着金した時刻。分からない時は null。 */
export type NoahCreateDatedReceipt = NoahCreateReceipt & { paidAt: number | null };
/** 確かめた様子。null は「分からない」。 */
export type NoahCreateSignals = {
  /** SNS・売り場の側で、アカウントが止められた。連携の期限切れ・つなぎ直し待ちは、これに入れない。 */
  accountStopped: boolean | null;
  /** この仕事（runId）の紹介の契約が終わった。前の仕事の契約は入れない。 */
  contractEnded: boolean | null;
  receipts: readonly NoahCreateDatedReceipt[] | null;
};

/** 切れた理由。切れていなければ null、決めるのに要る物が読めない時は unknown（終わらせない）。 */
export function noahCreateEnded(run: Pick<NoahCreateRun, 'state' | 'plan' | 'createdAt'>, signals: NoahCreateSignals, now: number): NoahCreateEndReason | 'unknown' | null {
  // 止まったか分からないまま次を選ぶと、同じ SNS に作り直すかもしれない。ほかの理由より先に確かめる。
  if (signals.accountStopped === null) return 'unknown';
  if (signals.accountStopped) return 'account-stopped';
  if (signals.contractEnded) return 'contract-ended';
  // 仮の決め: まだ計画が無い物と、本人のつなぎ直しを待っている物は、着金 0 では終わらせない。
  if (run.state !== 'active' || !run.plan) return null;
  const counted = run.createdAt + NOAH_CREATE_GRACE_MS;
  if (now - counted < NOAH_CREATE_NO_INCOME_MS) return null;
  if (!signals.receipts) return 'unknown';
  // 照合済みの物だけ。時刻の分からない着金が有る間は、「0 が続いた」と言い切らない。
  const paid = signals.receipts.filter((receipt) => noahCreateIncome([receipt]).count > 0);
  if (paid.some(({ paidAt }) => paidAt === null || !Number.isFinite(paidAt))) return 'unknown';
  const last = paid.reduce((latest, { paidAt }) => Math.max(latest, paidAt!), counted);
  return now - last >= NOAH_CREATE_NO_INCOME_MS ? 'income-none' : null;
}

const PLACES = new Set(NOAH_ACCOUNTS.filter(({ kind }) => kind === 'channel' || kind === 'marketplace').map(({ id }) => id));
/** 設計図が使う SNS と売り場。一覧に無い設計図は null。 */
function placesOf(blueprints: ReadonlyMap<string, readonly string[]>, blueprintId: string): string[] | null {
  return blueprints.get(blueprintId)?.filter((account) => PLACES.has(account)) ?? null;
}

/**
 * アカウントを止められた SNS・売り場を使う設計図か。stopped は、その人が止められた設計図の全部。
 * どこで止められたか・この設計図がどこを使うかが分からない時は、使うと見る（始めない側）。
 */
export function noahCreatePlaceStopped(blueprintId: string, stopped: readonly string[]): boolean {
  if (!stopped.length) return false;
  const blueprints = new Map(noahBlueprints().map(({ id, accounts }) => [id, accounts] as const));
  const places = placesOf(blueprints, blueprintId);
  return !places || stopped.some((id) => {
    const closed = placesOf(blueprints, id);
    return !closed?.length || closed.some((place) => places.includes(place));
  });
}

/**
 * 次に作る設計図。「作る」の印が付き、部品が有る物から選ぶ。無ければ null。
 * stopped は、アカウントを止められた設計図の全部（今回の物も、前の物も）。同じ SNS・売り場を使う物を外す。
 * 並びは、終わった物の次の印から順に。ほかに無い時だけ、同じ設計図でもう一度（今あるアカウントのまま）。
 */
export function noahCreateNextBlueprint(input: { ended: string; stopped: readonly string[]; hasKind: (blueprintId: string) => boolean; marks?: NoahCreateMarks }): string | null {
  const known = new Set(noahBlueprints().map(({ id }) => id));
  const marked = Object.keys(input.marks ?? NOAH_CREATE_MARKS), at = marked.indexOf(input.ended);
  const order = [...marked.slice(at + 1), ...marked.slice(0, at + 1)];
  return order.find((id) => input.hasKind(id) && known.has(id) && !noahCreatePlaceStopped(id, input.stopped)) ?? null;
}

export type NoahCreateRenewRun = NoahCreateRun & { prevRunId: string | null };
/** 保存先。D1 は lib/noah-create-store.ts の createNoahCreateRenewStore。 */
export type NoahCreateRenewStore = {
  run(runId: string): Promise<NoahCreateRenewRun | null>;
  /** （本人・前の物の番号）で引く、次の物。 */
  nextOf(ownerId: string, prevRunId: string): Promise<NoahCreateRenewRun | null>;
  /** その人が、アカウントを止められて終わった物の設計図。 */
  stoppedBlueprints(ownerId: string): Promise<string[]>;
  /**
   * 1 回で全部が決まる: 前の物を理由つきで終わらせ、残りの予約を止め、next が有れば始める。
   * 前の物がもう止まっていたら（本人が止めた時も）、理由を書き換えない。
   * next は、前の物がこの理由で終わっていて、次の物がまだ無く、その人のほかの物が動いていない時だけ始まる。
   */
  endAndStart(input: { ownerId: string; runId: string; reason: NoahCreateEndReason; at: number; next: NoahCreateRenewRun | null }): Promise<void>;
};

export type NoahCreateRenewDeps = {
  /** parseNoahCreateFlag の結果。閉じている時は、読みも書きもしない。 */
  open: boolean;
  store: NoahCreateRenewStore;
  kindFor(blueprintId: string): Pick<NoahCreateKind, 'replies'> | null;
  /** 投げた時は、何も変えずに unknown を返す。 */
  signals(input: { ownerId: string; runId: string; blueprintId: string }): Promise<NoahCreateSignals>;
  marks?: NoahCreateMarks;
  now?: () => number;
  uuid?: () => string;
};
export type NoahCreateRenewal =
  /** closed: 切り替えが閉じている・その人の物でない。owner-stopped: 本人が止めた。live: まだ切れていない。unknown: 確かめられない。 */
  | { ended: false; why: 'closed' | 'owner-stopped' | 'live' | 'unknown' }
  /** nextRunId が null なら、次は始めていない（別の種類が無い・ほかの物がもう動いている）。repliesStopped が false なら、もう一度呼ぶ。 */
  | { ended: true; reason: NoahCreateEndReason; nextRunId: string | null; repliesStopped: boolean };

const isEndReason = (reason: NoahCreateRenewRun['stopReason']): reason is NoahCreateEndReason => (NOAH_CREATE_END_REASONS as readonly unknown[]).includes(reason);

export function createNoahCreateRenewal(deps: NoahCreateRenewDeps) {
  const { store } = deps, now = deps.now ?? Date.now, uuid = deps.uuid ?? (() => crypto.randomUUID());

  /** 保存された形から返事を作る。終わった物の返事のルールも止める（何度呼んでも同じ）。 */
  async function outcome(run: NoahCreateRenewRun): Promise<NoahCreateRenewal> {
    if (run.state !== 'stopped') return { ended: false, why: 'live' };
    if (!isEndReason(run.stopReason)) return { ended: false, why: 'owner-stopped' };
    let repliesStopped = true;
    try { await deps.kindFor(run.blueprintId)?.replies?.stop({ ownerId: run.ownerId, runId: run.id }); } catch { repliesStopped = false; }
    return { ended: true, reason: run.stopReason, nextRunId: (await store.nextOf(run.ownerId, run.id))?.id ?? null, repliesStopped };
  }

  /** 1 つの物を確かめ、切れていたら終わらせて次を始める。何度呼んでも、同時に呼んでも、次は 1 つ。 */
  async function renew(ownerId: string, runId: string): Promise<NoahCreateRenewal> {
    if (!deps.open) return { ended: false, why: 'closed' };
    const run = await store.run(runId);
    if (!run || run.ownerId !== ownerId) return { ended: false, why: 'closed' };
    // 一度終わった物からは、後で次を始め直さない。始めるのは、本人のボタン。
    if (run.state === 'stopped') return await outcome(run);
    let signals: NoahCreateSignals;
    try { signals = await deps.signals({ ownerId, runId, blueprintId: run.blueprintId }); } catch { return { ended: false, why: 'unknown' }; }
    const at = now(), reason = noahCreateEnded(run, signals, at);
    if (reason === null) return { ended: false, why: 'live' };
    if (reason === 'unknown') return { ended: false, why: 'unknown' };
    const stopped = [...await store.stoppedBlueprints(ownerId), ...(reason === 'account-stopped' ? [run.blueprintId] : [])];
    const blueprintId = noahCreateNextBlueprint({ ended: run.blueprintId, stopped, hasKind: (id) => deps.kindFor(id) !== null, marks: deps.marks });
    const next: NoahCreateRenewRun | null = blueprintId === null ? null : {
      id: uuid(), ownerId, blueprintId, prevRunId: runId, state: 'active', stage: 'planning', cycle: 0, plan: null, planBase: 0, plannedAt: 0, nextIndex: 0,
      metrics: [], readAt: null, leaseUntil: 0, nextAdvanceAt: 0, failures: 0, emptyPlans: 0, stoppedAt: null, stopReason: null, linkLost: null, noticePending: false, createdAt: at, revision: 1,
    };
    await store.endAndStart({ ownerId, runId, reason, at, next });
    // 先に本人が止めた・ほかの場所が先に始めた時も有るので、書いた後の形を読んで返す。
    return await outcome((await store.run(runId))!);
  }
  return { renew };
}

/** 試験用の保存（手元の記憶の中だけ）。runs は、呼ぶ側と同じ物を見る。予約は持たない。 */
export function noahCreateRenewMemoryStore(runs: Map<string, NoahCreateRenewRun>): NoahCreateRenewStore {
  const all = () => [...runs.values()];
  const nextOf = (ownerId: string, prevRunId: string) => all().find((run) => run.ownerId === ownerId && run.prevRunId === prevRunId) ?? null;
  return {
    async run(runId) { return structuredClone(runs.get(runId) ?? null); },
    async nextOf(ownerId, prevRunId) { return structuredClone(nextOf(ownerId, prevRunId)); },
    async stoppedBlueprints(ownerId) { return [...new Set(all().filter((run) => run.ownerId === ownerId && run.stopReason === 'account-stopped').map((run) => run.blueprintId))]; },
    async endAndStart({ ownerId, runId, reason, at, next }) {
      const run = runs.get(runId);
      if (!run || run.ownerId !== ownerId) return;
      if (run.state !== 'stopped') runs.set(runId, { ...run, state: 'stopped', stage: 'stopped', leaseUntil: 0, noticePending: false, stoppedAt: at, stopReason: reason, revision: run.revision + 1 });
      if (!next || runs.get(runId)!.stopReason !== reason || nextOf(ownerId, runId) || all().some((item) => item.ownerId === ownerId && item.state !== 'stopped')) return;
      runs.set(next.id, structuredClone(next));
    },
  };
}
