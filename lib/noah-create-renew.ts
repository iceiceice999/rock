/**
 * 「仕事を作る」: 収入が切れたら、また作る（R-noah-job-create-06、W-noah-job-create-7）。芯は lib/noah-create.ts。
 *
 * 切れたかを判定し、理由を前の物に 1 つ残し、次の物を「計画の前」で始める。計画を立てるのは、今ある芯の advance。
 * ここは通信しない。着金・アカウントの様子・契約の様子を読む口と保存先は、外から渡す。
 *
 * - 止まった SNS・売り場は、2 度と選ばない。別の種類が無ければ、次を始めずに、理由だけを残す（仮の決め）。
 * - 紹介の契約が終わった設計図も選ばない。新しい申込には、本人の同意が 1 回要る（R-noah-job-create-07）。始め直すのは、本人のボタン。
 * - 公式の決まりで禁じられた種類と、本人の 4 つがそろっていない種類は、始めない。どちらかを読む口が無い・読めない時も、始めない（仮の決め）。
 * - 鍵は（本人・前の物の番号）。同時に何回呼んでも、次の物は 1 つ。本人が止めた物からは始めない。
 * - アカウントを作る口は、ここにも無い。「取る」（仕事を取ってくる側）の保存と口は、読みも止めもしない。
 */
import { NOAH_ACCOUNTS, noahBlueprints } from './noah-business.ts';
import { noahCreateReconcile, type NoahCreateReceipt, type NoahCreateReward } from './noah-create-income.ts';
import type { NoahCreateKind, NoahCreateMissing, NoahCreateOfficialTopic, NoahCreateOfficialVerdict, NoahCreateRun } from './noah-create.ts';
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
  /** 紹介の報酬の会社の記録。芯の rewards と同じ物。 */
  rewards: readonly NoahCreateReward[] | null;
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
  // 数えるのは、報酬の記録と合った着金だけ（芯の収入と同じ照合）。
  const found = noahCreateReconcile({ rewards: signals.rewards, receipts: signals.receipts, postIds: [] });
  if (!found) return 'unknown';
  const dated = ({ paidAt }: NoahCreateDatedReceipt) => paidAt !== null && Number.isFinite(paidAt);
  // 時刻の分からない着金が有る間は、「0 が続いた」と言い切らない。
  if (!found.receipts.every(dated)) return 'unknown';
  const last = found.receipts.reduce((latest, { paidAt }) => Math.max(latest, paidAt!), counted);
  if (now - last < NOAH_CREATE_NO_INCOME_MS) return null;
  // 仮の決め: 記録と合わない着金（額・記録・番号のどれでも）がその期間に有る間は、収入ありとも、切れたとも言わない。
  const unmatched = new Set(found.unmatched.map(({ id }) => id));
  const unsure = signals.receipts!.some((receipt) => unmatched.has(receipt.id) && (!dated(receipt) || now - receipt.paidAt! < NOAH_CREATE_NO_INCOME_MS));
  return unsure ? 'unknown' : 'income-none';
}

/**
 * 公式の決まりで、この種類をまるごと始められないか（自動の投稿・アカウントの数・アカウントを作る事のどれかが never）。
 * owner（読めていない）は、始めてよい。ここにも芯にも、アカウントを作る口・増やす口は無い。
 */
export function noahCreateOfficialNever(official: (topic: NoahCreateOfficialTopic) => NoahCreateOfficialVerdict): boolean {
  return (['auto-post', 'account-count', 'account-create'] as const).some((topic) => official(topic) === 'never');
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
 * contractEnded は、紹介の契約が終わった設計図の全部。同じ契約はもう無いので外す。
 * 並びは、終わった物の次の印から順に。ほかに無い時だけ、同じ設計図でもう一度（今あるアカウントのまま）。
 */
export function noahCreateNextBlueprint(input: { ended: string; stopped: readonly string[]; contractEnded?: readonly string[]; hasKind: (blueprintId: string) => boolean; marks?: NoahCreateMarks }): string | null {
  const known = new Set(noahBlueprints().map(({ id }) => id));
  const marked = Object.keys(input.marks ?? NOAH_CREATE_MARKS), at = marked.indexOf(input.ended);
  const order = [...marked.slice(at + 1), ...marked.slice(0, at + 1)];
  return order.find((id) => input.hasKind(id) && known.has(id) && !input.contractEnded?.includes(id) && !noahCreatePlaceStopped(id, input.stopped)) ?? null;
}

export type NoahCreateRenewRun = NoahCreateRun & { prevRunId: string | null };
/** 保存先。D1 は lib/noah-create-store.ts の createNoahCreateRenewStore。 */
export type NoahCreateRenewStore = {
  run(runId: string): Promise<NoahCreateRenewRun | null>;
  /** （本人・前の物の番号）で引く、次の物。 */
  nextOf(ownerId: string, prevRunId: string): Promise<NoahCreateRenewRun | null>;
  /** その人が、アカウントを止められて終わった物の設計図。 */
  stoppedBlueprints(ownerId: string): Promise<string[]>;
  /** その人が、紹介の契約が終わって終わった物の設計図。 */
  contractEndedBlueprints(ownerId: string): Promise<string[]>;
  /**
   * 1 回で全部が決まる: 前の物を理由つきで終わらせ、残りの予約を止め、next が有れば始める。
   * 前の物がもう止まっていたら（本人が止めた時も）、理由を書き換えない。
   * next は、この呼び出しが前の物を終わらせていて（理由と時刻 at が同じ）、次の物がまだ無く、その人のほかの物が動いていない時だけ始まる。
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
  /** 公式の決まり。芯の official と同じ答えを、設計図ごとに返す。無い間・読めない時は、次を始めない（仮の決め）。 */
  official?(blueprintId: string, topic: NoahCreateOfficialTopic): NoahCreateOfficialVerdict;
  /** 始めるのに足りない物。芯の engine.missing をつなぐ。空と分かった時だけ始める。無い間・読めない時は、次を始めない（仮の決め）。 */
  missing?(input: { ownerId: string; blueprintId: string }): Promise<readonly NoahCreateMissing[] | null>;
  marks?: NoahCreateMarks;
  now?: () => number;
  uuid?: () => string;
};
export type NoahCreateRenewal =
  /** closed: 切り替えが閉じている・その人の物でない。owner-stopped: 本人が止めた。live: まだ切れていない。unknown: 確かめられない。 */
  | { ended: false; why: 'closed' | 'owner-stopped' | 'live' | 'unknown' }
  /** nextRunId が null なら、次は始めていない（始められる種類が無い・本人の 4 つがそろっていない・ほかの物がもう動いている）。repliesStopped が false なら、もう一度呼ぶ。 */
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

  /** 始めてよいと分かった時だけ true。読む口が無い・投げた・知らない答えの時は false。 */
  async function ready(ownerId: string, blueprintId: string): Promise<boolean> {
    if (!deps.official || !deps.missing) return false;
    try {
      const read = (topic: NoahCreateOfficialTopic) => { const verdict = deps.official!(blueprintId, topic); return verdict === 'auto' || verdict === 'owner' ? verdict : 'never'; };
      return !noahCreateOfficialNever(read) && (await deps.missing({ ownerId, blueprintId }))?.length === 0;
    } catch { return false; }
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
    const contractEnded = [...await store.contractEndedBlueprints(ownerId), ...(reason === 'contract-ended' ? [run.blueprintId] : [])];
    // 前から順に見て、始められる最初の 1 つ。
    const tried = new Set<string>();
    const pick = () => noahCreateNextBlueprint({ ended: run.blueprintId, stopped, contractEnded, hasKind: (id) => !tried.has(id) && deps.kindFor(id) !== null, marks: deps.marks });
    let blueprintId = pick();
    while (blueprintId !== null && !await ready(ownerId, blueprintId)) { tried.add(blueprintId); blueprintId = pick(); }
    const next: NoahCreateRenewRun | null = blueprintId === null ? null : {
      id: uuid(), ownerId, blueprintId, prevRunId: runId, state: 'active', stage: 'planning', cycle: 0, plan: null, planBase: 0, plannedAt: 0, nextIndex: 0,
      metrics: [], readAt: null, leaseUntil: 0, nextAdvanceAt: 0, failures: 0, emptyPlans: 0, stoppedAt: null, stopReason: null, linkLost: null, noticePending: false, repliesReady: false, createdAt: at, revision: 1,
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
  const endedBy = (ownerId: string, reason: NoahCreateEndReason) => [...new Set(all().filter((run) => run.ownerId === ownerId && run.stopReason === reason).map((run) => run.blueprintId))];
  return {
    async run(runId) { return structuredClone(runs.get(runId) ?? null); },
    async nextOf(ownerId, prevRunId) { return structuredClone(nextOf(ownerId, prevRunId)); },
    async stoppedBlueprints(ownerId) { return endedBy(ownerId, 'account-stopped'); },
    async contractEndedBlueprints(ownerId) { return endedBy(ownerId, 'contract-ended'); },
    async endAndStart({ ownerId, runId, reason, at, next }) {
      const run = runs.get(runId);
      if (!run || run.ownerId !== ownerId) return;
      if (run.state !== 'stopped') runs.set(runId, { ...run, state: 'stopped', stage: 'stopped', leaseUntil: 0, noticePending: false, stoppedAt: at, stopReason: reason, revision: run.revision + 1 });
      const ended = runs.get(runId)!;
      if (!next || ended.stopReason !== reason || ended.stoppedAt !== at || nextOf(ownerId, runId) || all().some((item) => item.ownerId === ownerId && item.state !== 'stopped')) return;
      runs.set(next.id, structuredClone(next));
    },
  };
}
