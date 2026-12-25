/**
 * 「仕事を作る」の芯（R-noah-job-create-01・02、W-noah-job-create-2・5）。設計: docs/services/noah-create-influencer.md。
 *
 * 型は 1 つ: 計画 → 作る → 検査 → 出す → 数字を読む → 直す。種類ごとに違う所は、部品（NoahCreateKind）で差し替える。
 * ここは、通信もモデルの呼び出しもしない。外の口（計画・中身・出す・読む・知らせる・着金）と保存先は、全部、外から渡す。
 *
 * だれがやるか:
 * - 本人: アカウントを作る・本人確認・連携の許可（1 回）。この芯に、アカウントを作る口は無い。連携が無い時は始めない。
 * - Eve: 計画（kind.plan）と、数字を見た後の直し（kind.revise）。
 * - Agent: 中身を作る・検査・予約・公式の口で出す・数字を読む。
 * - お金: 本人の口に入る。ここは、照合済みの着金を数えるだけ。見込みの額は、どこにも持たない。
 *
 * 同じ投稿を 2 回出さないための決まり:
 * - 投稿ごとの番号（postId）は、計画の何番目かで決まる。作り直しても同じ番号になる。
 * - 出す前に、保存先で「出しているところ」の印を取る（claimPost）。取れるのは 1 つの場所だけ。
 * - 出せたか分からない時（途中で切れた・返事が無い）は、出し直さない。相手の側に有るかを確かめ（kind.find）、
 *   「無い」と分かった時だけ予約へ戻す。確かめられない時は、本人に見せる。
 */
import { checkNoahCreateDraft, NOAH_CREATE_DAILY_POST_LIMIT, type NoahCreateCheckContext, type NoahCreateCheckResult, type NoahCreateDraft } from './noah-create-check.ts';

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR, JST = 9 * HOUR;

// 下の数字は、全部「候補」。SNS の会社の決まりの値は未確認。変えるのは本人。
/** 1 人あたり、1 日に送る返事の数の上限（候補。SNS の拡張のルールの既定と同じ数）。 */
export const NOAH_CREATE_DAILY_REPLY_LIMIT = 50;
/** 予定の時刻から、この時間の内に出す（設計書の合格の条件）。 */
export const NOAH_CREATE_ON_TIME_MS = 5 * MINUTE;
/** 予定の時刻をこの時間過ぎたら、その回は出さない。 */
export const NOAH_CREATE_LATE_MS = HOUR;
/** 出す口・作る口が止まった時の間。1・2・4…分と延ばし、ここで止める（候補）。 */
export const NOAH_CREATE_BACKOFF_MAX_MS = 30 * MINUTE;
/** 出しているところの印のまま、これだけたったら、途中で切れたと見る（候補）。出す口は、これより短い時間で必ず返す。 */
export const NOAH_CREATE_STALE_MS = 10 * MINUTE;
/** 計画の日数の上限（7 章「最初の 30 日」）。 */
export const NOAH_CREATE_PLAN_DAYS = 30;
/** 何日先の分まで先に作るか（候補）。短くして、直した計画がすぐ効くようにする。 */
export const NOAH_CREATE_HORIZON_MS = 3 * DAY;
/** 1 回に作る投稿の数（候補）。 */
export const NOAH_CREATE_MAKE_BATCH = 3;
/** 数字を読んで計画を直す間（候補）。 */
export const NOAH_CREATE_REVISE_MS = 7 * DAY;
/** 1 件も出なかった計画を、続けて何回まで直すか（候補）。超えたら、本人に見せて待つ。 */
export const NOAH_CREATE_EMPTY_PLANS = 3;
/** 出たかどうか分からないまま、本人に見せる物の理由。出たかもしれないので、1 日の数に入れる。 */
export const NOAH_CREATE_UNKNOWN = 'result-unknown';
/** 計画の作業を、1 つの場所だけがする印の長さ（候補）。 */
const LEASE_MS = 10 * MINUTE;
const TICK_POSTS = 50, TICK_WORKERS = 10, TICK_RUNS = 20;

/** NOAH_CREATE が `on` の時だけ開く。既定は閉じている。 */
export function parseNoahCreateFlag(env: Record<string, string | undefined>): boolean {
  return env.NOAH_CREATE === 'on';
}

/** 始めるのに足りない物だけを返す。そろっていれば空。 */
export function noahCreateMissing(input: { instagramLinked: boolean; registrationMissing: readonly string[] }): readonly ('instagram-link' | `registration:${string}`)[] {
  return [
    ...(input.instagramLinked ? [] : ['instagram-link' as const]),
    ...[...new Set(input.registrationMissing)].map((item) => `registration:${item}` as const),
  ];
}

/** 押した直後に出す「今、何をしているか」の 1 行のための、今の工程。 */
export type NoahCreateStage = 'waiting-owner' | 'planning' | 'making' | 'checking' | 'scheduled' | 'publishing' | 'reading' | 'revising' | 'stopped' | 'needs-owner';

// ---------------------------------------------------------------------------
// 形
// ---------------------------------------------------------------------------

/** 計画の 1 件。day は 1 から（1 = 計画を立てた次の日）。minute は、その日の日本時間 0 時からの分。 */
export type NoahCreatePlanItem = { day: number; minute: number; brief: string; sponsored: boolean };
/** profile は、種類ごとの設定（インフルエンサーなら、人物の設定・見た目・話し方）。 */
export type NoahCreatePlan = { profile: Readonly<Record<string, string>>; items: readonly NoahCreatePlanItem[] };
/** 作った中身。assets は、出す素材の場所（media と同じ順・同じ数）。 */
export type NoahCreateMade = NoahCreateDraft & { assets: readonly string[] };

export type NoahCreatePostState = 'scheduled' | 'publishing' | 'published' | 'skipped' | 'stopped' | 'needs-owner';
export type NoahCreatePost = {
  ownerId: string; runId: string; postId: string; cycle: number;
  /** 作る前に時刻を過ぎた回は null。 */
  draft: NoahCreateMade | null;
  state: NoahCreatePostState;
  publishAt: number;
  /** やり直す時刻。これより前は出さない。 */
  nextAttemptAt: number;
  attempts: number;
  claimId: string | null; claimedAt: number | null;
  externalId: string | null; publishedAt: number | null;
  /** 出さなかった・本人に見せる理由。 */
  reasons: readonly string[];
};
export type NoahCreateRun = {
  id: string; ownerId: string; blueprintId: string;
  /** paused は、連携が切れて止まっている。stopped は、本人が止めた（戻らない）。 */
  state: 'active' | 'paused' | 'stopped';
  stage: NoahCreateStage;
  cycle: number; plan: NoahCreatePlan | null; planBase: number; plannedAt: number; nextIndex: number;
  metrics: readonly NoahCreateMetric[]; readAt: number | null;
  leaseUntil: number; nextAdvanceAt: number; failures: number;
  /** 続けて、1 件も出なかった計画の数。 */
  emptyPlans: number;
  /** 止まった時刻と理由（paused と stopped）。動いている間は null。 */
  stoppedAt: number | null; stopReason: 'owner' | 'instagram-link' | null;
  /** 相手の側で許可が切れていた連携の印。同じ印のままの連携では、続けない・始め直さない。 */
  linkLost: string | null;
  /** 本人への知らせが、まだ届いていない。 */
  noticePending: boolean;
  createdAt: number; revision: number;
};
/** 読めなかった数は null（0 にしない）。 */
export type NoahCreateMetric = { postId: string; views: number | null; followers: number | null };

export type NoahCreatePublishResult =
  | { ok: true; externalId: string }
  /**
   * retry: 出ていないと分かっていて、後でやり直せる。auth: 許可が切れた（出ていない）。rejected: 断られた（出ていない）。
   * unknown: 出たかどうか分からない（返事が無い・途中で切れた）。迷ったら unknown を返す。
   */
  | { ok: false; kind: 'retry' | 'auth' | 'rejected' | 'unknown'; code: string };
export type NoahCreateFindResult = { found: true; externalId: string } | { found: false } | { found: 'unknown' };
export type NoahCreateLink = 'linked' | 'missing' | 'expired';
type Live = NoahCreatePost & { draft: NoahCreateMade };

/** 種類ごとの部品。2 種類目は、これを 1 つ作り、設計図に印を付けるだけで足せる。 */
export type NoahCreateKind = {
  id: string;
  link(ownerId: string): Promise<NoahCreateLink>;
  /**
   * 今の連携の印。つなぎ直すと変わる物を返す（鍵そのものは返さない）。
   * 相手の側で許可が外された事は、手元の記録（link）からは分からない。この印が変わるまで、同じ鍵で送り直さない。
   */
  linkMark?(ownerId: string): Promise<string | null>;
  plan(input: { ownerId: string; blueprintId: string }): Promise<NoahCreatePlan>;
  make(input: { ownerId: string; blueprintId: string; postId: string; plan: NoahCreatePlan; item: NoahCreatePlanItem }): Promise<NoahCreateMade>;
  /** 4 つの検査のほかに、この種類だけで止める物。止める理由を返す。 */
  guard?(draft: NoahCreateMade): readonly string[];
  /**
   * 自分で時間を切り、NOAH_CREATE_STALE_MS より短い時間で必ず返す。
   * 何回かに分けて送る時は、最後に出す直前に stillAllowed を確かめ、false なら出さずに retry を返す。
   */
  publish(input: { ownerId: string; draft: NoahCreateMade; stillAllowed: () => Promise<boolean> }): Promise<NoahCreatePublishResult>;
  /** 出たかを相手の側で確かめる。「無い」と言い切れない時は unknown。口が無ければ、分からない物は本人に見せる。 */
  find?(input: { ownerId: string; draft: NoahCreateMade; since: number }): Promise<NoahCreateFindResult>;
  read(input: { ownerId: string; posts: readonly { postId: string; externalId: string }[] }): Promise<readonly NoahCreateMetric[]>;
  revise(input: { ownerId: string; blueprintId: string; plan: NoahCreatePlan; metrics: readonly NoahCreateMetric[] }): Promise<NoahCreatePlan>;
  /** 返事のルールを用意する・止める。何度呼んでも同じ結果になる物を渡す。 */
  replies?: { prepare(input: { ownerId: string; runId: string; plan: NoahCreatePlan }): Promise<void>; stop(input: { ownerId: string; runId: string }): Promise<void> };
};

/**
 * 保存先。どの関数も、1 回で全部が決まる（途中の形を、ほかの場所に見せない）。
 * D1 で作る時は、条件つきの UPDATE と、(owner, postId) の一意の索引で、同じ決まりを守る。
 */
export type NoahCreateStore = {
  /** 1 人・1 つの設計図に、止まっていない物は 1 つだけ。もう有れば false。 */
  createRun(run: NoahCreateRun): Promise<boolean>;
  run(runId: string): Promise<NoahCreateRun | null>;
  /** その人・その設計図の、一番新しい物（止めた物も含む）。 */
  latestRun(ownerId: string, blueprintId: string): Promise<NoahCreateRun | null>;
  /** revision が同じ時だけ保存し、1 つ進める。 */
  saveRun(run: NoahCreateRun): Promise<NoahCreateRun | null>;
  /** run を止め、予約の全部を止める。revision に関係なく、必ず勝つ。 */
  stopRun(ownerId: string, runId: string, at: number): Promise<boolean>;
  runsToAdvance(now: number, limit: number): Promise<NoahCreateRun[]>;
  runsToNotify(limit: number): Promise<NoahCreateRun[]>;
  /** revision が同じ時だけ。知らせている間に、もう一度止まった時の知らせを消さない。 */
  noticeDone(runId: string, revision: number): Promise<void>;
  /** run が active の時だけ足す。同じ番号がもう有れば exists。 */
  addPost(post: NoahCreatePost): Promise<'added' | 'exists' | 'closed'>;
  posts(runId: string): Promise<NoahCreatePost[]>;
  /** その人の、予定の時刻が [from, to) の、予約・出しているところ・出した物・出たか分からない物の数（run をまたぐ。postId は除く）。 */
  countPlanned(ownerId: string, from: number, to: number, exceptPostId: string): Promise<number>;
  /** active の run の、時刻が来た予約。早い順。 */
  duePosts(now: number, limit: number): Promise<NoahCreatePost[]>;
  /** before より前から、出しているところのままの物（run の状態は問わない）。 */
  stalePosts(before: number, limit: number): Promise<NoahCreatePost[]>;
  /**
   * 予約 → 出しているところ。run が active で、まだ予約の時だけ。取れるのは 1 つの場所だけ。
   * postedToday は、dayStart から後に印が付いた、自分より先の物（出しているところ・出した物・出たか分からない物）の数。
   */
  claimPost(input: { ownerId: string; postId: string; claimId: string; now: number; dayStart: number }): Promise<{ post: NoahCreatePost; postedToday: number } | null>;
  /** 自分の印の時だけ書く。run が止まっていて、予約へ戻す時は、stopped にする。 */
  settlePost(input: { ownerId: string; postId: string; claimId: string; patch: Partial<Pick<NoahCreatePost, 'state' | 'nextAttemptAt' | 'externalId' | 'publishedAt' | 'reasons'>> }): Promise<boolean>;
  /** 予約 → 出さない。まだ予約の時だけ。 */
  skipPost(ownerId: string, postId: string, reason: string): Promise<boolean>;
};

export type NoahCreateNotice = { key: string; ownerId: string; runId: string; reason: 'instagram-link' };
/** 確かめる操作。publish は外へ出す。plan・make・revise は費用が出る事がある。 */
export type NoahCreateAct = { action: 'plan' | 'make' | 'publish' | 'revise'; ownerId: string; runId: string; blueprintId: string; postId: string | null; draft: NoahCreateMade | null };
export type NoahCreateDecision = { ok: true } | { ok: false; reason: string };
export type NoahCreateDeps = {
  /** parseNoahCreateFlag の結果。閉じている時は、始めない・作らない・出さない。止める事だけはできる。 */
  open: boolean;
  store: NoahCreateStore;
  /** 設計図の id から、「作る」の部品を引く。印の無い設計図は null（lib/noah-create-kinds.ts）。 */
  kindFor(blueprintId: string): NoahCreateKind | null;
  registrationMissing(ownerId: string): Promise<readonly string[]>;
  notify(notice: NoahCreateNotice): Promise<void>;
  /** Broker と Wallet の門。操作の直前に、毎回通す。断られた時も、確かめられない時（投げた時）も、その操作はしない。 */
  authorize(act: NoahCreateAct): Promise<NoahCreateDecision>;
  /** この仕事の、照合の記録。読む口が無い時・読めない時は null。 */
  receipts?(input: { ownerId: string; runId: string }): Promise<readonly NoahCreateReceipt[] | null>;
  check?: (draft: NoahCreateDraft, context: NoahCreateCheckContext) => NoahCreateCheckResult;
  dailyPostLimit?: number;
  now?: () => number;
  uuid?: () => string;
};

// ---------------------------------------------------------------------------
// 決まり（保存も通信もしない）
// ---------------------------------------------------------------------------

/** その時刻を含む、日本の 1 日の始まり。 */
export const noahCreateDayStart = (ms: number) => Math.floor((ms + JST) / DAY) * DAY - JST;
const backoff = (attempts: number) => Math.min(MINUTE * 2 ** Math.min(Math.max(attempts, 1) - 1, 10), NOAH_CREATE_BACKOFF_MAX_MS);

/** 計画の形を確かめ、時刻の順に並べる。Eve（モデル）の出力は信じない。合わなければ投げる。 */
export function noahCreatePlan(value: unknown, dailyPostLimit = NOAH_CREATE_DAILY_POST_LIMIT): NoahCreatePlan {
  const bad = (): never => { throw new Error('noah_create_plan_invalid'); };
  const plan = value as NoahCreatePlan | null;
  if (!plan || typeof plan !== 'object' || !plan.profile || typeof plan.profile !== 'object' || !Array.isArray(plan.items)) return bad();
  if (Object.values(plan.profile).some((text) => typeof text !== 'string' || text.length > 2000)) bad();
  if (!plan.items.length || plan.items.length > NOAH_CREATE_PLAN_DAYS * dailyPostLimit) bad();
  const perDay = new Map<number, number>();
  const items = plan.items.map((item: NoahCreatePlanItem | null) => {
    if (!item || !Number.isInteger(item.day) || item.day < 1 || item.day > NOAH_CREATE_PLAN_DAYS) return bad();
    if (!Number.isInteger(item.minute) || item.minute < 0 || item.minute >= 24 * 60) return bad();
    if (typeof item.brief !== 'string' || !item.brief.trim() || item.brief.length > 1000 || typeof item.sponsored !== 'boolean') return bad();
    perDay.set(item.day, (perDay.get(item.day) ?? 0) + 1);
    return { day: item.day, minute: item.minute, brief: item.brief, sponsored: item.sponsored };
  });
  if ([...perDay.values()].some((n) => n > dailyPostLimit)) bad();
  return { profile: { ...plan.profile }, items: items.sort((a, b) => a.day - b.day || a.minute - b.minute) };
}

/** 照合の記録。kind と、確かめた人の決まりは、最初の入金の証拠（lib/noah-first-earning.ts の NoahEarningEvidence）と同じ。 */
export type NoahCreateReceipt = { id: string; kind: 'order' | 'payout' | 'bank'; amountYen: number | null; verifiedBy: string | null; voided: boolean };
/** 照合済みの着金だけを数える。読めない時は known: false で、額は 0（まだ分からない）。見込みは数えない。 */
export function noahCreateIncome(receipts: readonly NoahCreateReceipt[] | null): { known: boolean; yen: number; count: number } {
  if (!receipts) return { known: false, yen: 0, count: 0 };
  const paid = new Map<string, number>();
  for (const item of receipts) {
    if (item.kind === 'order' || item.voided || !item.verifiedBy || !Number.isSafeInteger(item.amountYen) || item.amountYen! < 1) continue;
    paid.set(item.id, item.amountYen!);
  }
  return { known: true, yen: [...paid.values()].reduce((sum, yen) => sum + yen, 0), count: paid.size };
}

/** 画面に出す、今の工程。 */
export function noahCreateStage(run: NoahCreateRun | null, posts: readonly NoahCreatePost[], now: number): NoahCreateStage {
  if (!run) return 'waiting-owner';
  if (run.state === 'stopped') return 'stopped';
  if (run.state === 'paused') return 'needs-owner';
  if (posts.some((post) => post.state === 'publishing')) return 'publishing';
  if (run.leaseUntil > now || !run.plan) return run.stage;
  if (posts.some((post) => post.state === 'scheduled')) return 'scheduled';
  if (posts.some((post) => post.cycle === run.cycle && post.state === 'needs-owner')) return 'needs-owner';
  return run.stage;
}

// ---------------------------------------------------------------------------
// 動き
// ---------------------------------------------------------------------------

export type NoahCreateStart =
  | { ok: true; run: NoahCreateRun; created: boolean }
  | { ok: false; reason: 'closed' | 'not-marked' }
  | { ok: false; reason: 'missing'; missing: ReturnType<typeof noahCreateMissing> };
/** late は、出た物のうち予定から 5 分より遅れた数。maxDelayMs は一番大きい遅れ。more は、まだ残りがある。 */
export type NoahCreateTick = { published: number; late: number; maxDelayMs: number; retried: number; skipped: number; needsOwner: number; unknown: number; paused: number; more: boolean };

class Denied extends Error {}

export function createNoahCreateEngine(deps: NoahCreateDeps) {
  const { store } = deps;
  const now = deps.now ?? Date.now, uuid = deps.uuid ?? (() => crypto.randomUUID());
  const check = deps.check ?? checkNoahCreateDraft, dailyPostLimit = deps.dailyPostLimit ?? NOAH_CREATE_DAILY_POST_LIMIT;

  async function sendNotice(run: NoahCreateRun) {
    try {
      await deps.notify({ key: `${run.id}:${run.revision}`, ownerId: run.ownerId, runId: run.id, reason: 'instagram-link' });
      await store.noticeDone(run.id, run.revision);
    } catch { /* noticePending のまま残り、次の tick で送り直す。 */ }
  }
  /** 連携が切れた。止めて、本人に知らせる。ほかの場所が先に止めていたら何もしない。 */
  async function pause(runId: string, linkLost: string | null = null): Promise<boolean> {
    for (let turn = 0; turn < 5; turn += 1) {
      const run = await store.run(runId);
      if (!run || run.state !== 'active') return false;
      const saved = await store.saveRun({ ...run, state: 'paused', stage: 'needs-owner', leaseUntil: 0, noticePending: true, stoppedAt: now(), stopReason: 'instagram-link', linkLost });
      if (saved) { await sendNotice(saved); return true; }
    }
    return false;
  }

  /** ボタンを押した時。足りない物が有れば、それだけを返す。2 回押しても 1 つ。連携が戻った後に押すと、続きから動く。 */
  async function start(ownerId: string, blueprintId: string): Promise<NoahCreateStart> {
    if (!deps.open) return { ok: false, reason: 'closed' };
    const kind = deps.kindFor(blueprintId);
    if (!kind) return { ok: false, reason: 'not-marked' };
    const [link, mark, registrationMissing, before] = await Promise.all([kind.link(ownerId), kind.linkMark?.(ownerId) ?? null, deps.registrationMissing(ownerId), store.latestRun(ownerId, blueprintId)]);
    // 手元の記録では有効でも、相手に断られた連携のままなら、つなぎ直すまで始めない。
    const refused = before !== null && before.linkLost !== null && before.linkLost === mark;
    const missing = noahCreateMissing({ instagramLinked: link === 'linked' && !refused, registrationMissing });
    if (missing.length) return { ok: false, reason: 'missing', missing };
    for (let turn = 0; turn < 5; turn += 1) {
      const latest = await store.latestRun(ownerId, blueprintId);
      if (latest?.state === 'active') return { ok: true, run: latest, created: false };
      if (latest?.state === 'paused') {
        const resumed = await store.saveRun({ ...latest, state: 'active', stage: latest.plan ? 'scheduled' : 'planning', nextAdvanceAt: 0, failures: 0, noticePending: false, stoppedAt: null, stopReason: null, linkLost: null });
        if (resumed) return { ok: true, run: resumed, created: false };
        continue;
      }
      const run: NoahCreateRun = {
        id: uuid(), ownerId, blueprintId, state: 'active', stage: 'planning', cycle: 0, plan: null, planBase: 0, plannedAt: 0, nextIndex: 0,
        metrics: [], readAt: null, leaseUntil: 0, nextAdvanceAt: 0, failures: 0, emptyPlans: 0, stoppedAt: null, stopReason: null, linkLost: null, noticePending: false, createdAt: now(), revision: 1,
      };
      if (await store.createRun(run)) return { ok: true, run, created: true };
    }
    throw new Error('noah_create_start_conflict');
  }

  /** 本人が「止める」を押した時。予約の全部が止まる。切り替えが閉じていても止められる。 */
  async function stop(ownerId: string, blueprintId: string): Promise<{ stopped: boolean; repliesStopped: boolean }> {
    const run = await store.latestRun(ownerId, blueprintId);
    if (!run) return { stopped: false, repliesStopped: false };
    const stopped = await store.stopRun(ownerId, run.id, now());
    const replies = deps.kindFor(blueprintId)?.replies;
    let repliesStopped = true;
    // 返事を止められなくても、予約はもう止まっている。呼ぶ側は false を見て、もう一度呼ぶ。
    if (replies) try { await replies.stop({ ownerId, runId: run.id }); } catch { repliesStopped = false; }
    return { stopped, repliesStopped };
  }

  /** 門を通す。断られたら Denied、確かめられない時はその誤りを投げる。 */
  async function cleared(run: NoahCreateRun, action: 'plan' | 'make' | 'revise', postId: string | null = null) {
    const decision = await deps.authorize({ action, ownerId: run.ownerId, runId: run.id, blueprintId: run.blueprintId, postId, draft: null });
    if (decision?.ok !== true) throw new Denied();
  }
  const isActive = async (runId: string) => (await store.run(runId))?.state === 'active';
  /** 返事のルールを用意している間に本人が止めていたら、できたルールも止める。 */
  async function undoReplies(kind: NoahCreateKind, run: NoahCreateRun) {
    if (!kind.replies || (await store.run(run.id))?.state !== 'stopped') return;
    for (let turn = 0; turn < 3; turn += 1) try { return await kind.replies.stop({ ownerId: run.ownerId, runId: run.id }); } catch { /* もう一度 */ }
  }

  /**
   * 1 つの run を 1 歩進める（計画・作る・数字を読んで直す のどれか 1 つ）。何度呼んでもよい。
   * 途中で切れても、印の時間が過ぎれば、次の呼び出しが同じ所から続ける。
   */
  async function advance(runId: string): Promise<'planned' | 'made' | 'revised' | 'idle' | 'busy' | 'paused' | 'failed' | 'closed'> {
    if (!deps.open) return 'closed';
    const at = now(), found = await store.run(runId);
    if (!found || found.state !== 'active') return 'closed';
    if (found.leaseUntil > at || found.nextAdvanceAt > at) return 'busy';
    const kind = deps.kindFor(found.blueprintId);
    if (!kind) { await store.saveRun({ ...found, nextAdvanceAt: at + HOUR }); return 'closed'; }
    const leased = await store.saveRun({ ...found, leaseUntil: at + LEASE_MS });
    if (!leased) return 'busy';
    let run: NoahCreateRun = leased;
    /** 途中で本人が止めた・連携が切れた時は、ここで保存できずに終わる。 */
    const save = async (patch: Partial<NoahCreateRun>) => {
      const saved = await store.saveRun({ ...run, ...patch });
      if (saved) run = saved;
      return saved !== null;
    };
    const done = { leaseUntil: 0, failures: 0, nextAdvanceAt: 0, stage: 'scheduled' as const };
    try {
      if (await kind.link(run.ownerId) !== 'linked') { await pause(run.id); return 'paused'; }

      if (!run.plan) {
        if (!await save({ stage: 'planning' })) return 'closed';
        await cleared(run, 'plan');
        const plan = noahCreatePlan(await kind.plan({ ownerId: run.ownerId, blueprintId: run.blueprintId }), dailyPostLimit);
        // 計画を作っている間に止まっていたら、返事のルールは作らない。
        if (!await save({ stage: 'planning' })) return 'closed';
        let kept = false;
        try {
          await kind.replies?.prepare({ ownerId: run.ownerId, runId: run.id, plan });
          kept = await save({ ...done, plan, cycle: 1, nextIndex: 0, planBase: noahCreateDayStart(now()), plannedAt: now(), stage: 'making' });
        } finally { if (!kept) await undoReplies(kind, run); }
        return kept ? 'planned' : 'closed';
      }

      const plan = run.plan;
      const timeOf = (item: NoahCreatePlanItem) => run.planBase + item.day * DAY + item.minute * MINUTE;
      let index = run.nextIndex, handled = 0;
      while (index < plan.items.length && handled < NOAH_CREATE_MAKE_BATCH && timeOf(plan.items[index]) <= now() + NOAH_CREATE_HORIZON_MS) {
        if (!handled && !await save({ stage: 'making' })) return 'closed';
        if (!await makeOne(kind, run, index, timeOf(plan.items[index]), async () => { await save({ stage: 'checking' }); })) return 'closed';
        index += 1; handled += 1;
        if (!await save({ nextIndex: index, stage: 'making' })) return 'closed';
      }
      if (handled) return await save(done) ? 'made' : 'closed';

      const every = await store.posts(run.id), posts = every.filter((post) => post.cycle === run.cycle);
      const out = posts.filter((post) => post.state === 'published' && post.externalId);
      const waiting = posts.some((post) => post.state === 'scheduled' || post.state === 'publishing');
      const usedUp = index >= plan.items.length && !waiting && out.every((post) => post.publishedAt! + DAY <= now());
      if (out.length ? usedUp || now() - run.plannedAt >= NOAH_CREATE_REVISE_MS : usedUp && run.emptyPlans < NOAH_CREATE_EMPTY_PLANS) {
        if (!await save({ stage: 'reading' })) return 'closed';
        // 直した後に出た、1 つ前の計画の残りも読む。
        const recent = every.filter((post) => post.cycle >= run.cycle - 1 && post.state === 'published' && post.externalId);
        const metrics = !recent.length ? [] : await kind.read({ ownerId: run.ownerId, posts: recent.map((post) => ({ postId: post.postId, externalId: post.externalId! })) });
        if (!await save({ stage: 'revising', metrics, readAt: now() })) return 'closed';
        await cleared(run, 'revise');
        const next = noahCreatePlan(await kind.revise({ ownerId: run.ownerId, blueprintId: run.blueprintId, plan, metrics }), dailyPostLimit);
        // もう予約した分はそのまま出す。新しい計画は、その次の日から始める（同じ日に重ねない）。
        const planBase = noahCreateDayStart(Math.max(now(), ...posts.filter((post) => post.state === 'scheduled').map((post) => post.publishAt)));
        return await save({ ...done, plan: next, cycle: run.cycle + 1, nextIndex: 0, planBase, plannedAt: now(), emptyPlans: out.length ? 0 : run.emptyPlans + 1, stage: 'making' }) ? 'revised' : 'closed';
      }
      await save({ ...done, stage: index >= plan.items.length && !waiting && !out.length ? 'needs-owner' : 'scheduled', nextAdvanceAt: now() + HOUR });
      return 'idle';
    } catch (error) {
      const failures = run.failures + 1, denied = error instanceof Denied;
      await save({ leaseUntil: 0, failures, nextAdvanceAt: now() + (denied ? HOUR : backoff(failures)), ...(denied ? { stage: 'needs-owner' as const } : {}) });
      return 'failed';
    }
  }

  /** 1 件を作って、検査し、予約する。もう有る番号は作らない。run が止まっていたら false。 */
  async function makeOne(kind: NoahCreateKind, run: NoahCreateRun, index: number, publishAt: number, checking: () => Promise<void>): Promise<boolean> {
    const plan = run.plan!, item = plan.items[index], postId = `${run.id}:${run.cycle}:${index}`;
    if ((await store.posts(run.id)).some((post) => post.postId === postId)) return true;
    const base: NoahCreatePost = {
      ownerId: run.ownerId, runId: run.id, postId, cycle: run.cycle, draft: null, state: 'skipped', publishAt, nextAttemptAt: publishAt, attempts: 0,
      claimId: null, claimedAt: null, externalId: null, publishedAt: null, reasons: ['late'],
    };
    if (now() > publishAt + NOAH_CREATE_LATE_MS) return await store.addPost(base) !== 'closed';
    await cleared(run, 'make', postId);
    // 番号は、作る側に決めさせない。
    const draft: NoahCreateMade = { ...await kind.make({ ownerId: run.ownerId, blueprintId: run.blueprintId, postId, plan, item }), postId };
    await checking();
    const day = noahCreateDayStart(publishAt);
    const reasons = problems(kind, draft, await store.countPlanned(run.ownerId, day, day + DAY, postId));
    return await store.addPost({ ...base, draft, state: reasons.length ? 'needs-owner' : 'scheduled', reasons }) !== 'closed';
  }
  function problems(kind: NoahCreateKind, draft: NoahCreateMade, postedToday: number): string[] {
    const checked = check(draft, { postedToday, dailyPostLimit });
    return [...(checked.ok ? [] : checked.failed), ...(kind.guard?.(draft) ?? [])];
  }

  /** 途中で切れた物・返事が無かった物。出し直す前に、相手の側に有るかを確かめる。 */
  async function resolve(post: NoahCreatePost, tick: NoahCreateTick) {
    const run = await store.run(post.runId), kind = run ? deps.kindFor(run.blueprintId) : null;
    const settle = (patch: Parameters<NoahCreateStore['settlePost']>[0]['patch']) => store.settlePost({ ownerId: post.ownerId, postId: post.postId, claimId: post.claimId!, patch });
    let result: NoahCreateFindResult = { found: 'unknown' };
    if (kind?.find && post.draft) try { result = await kind.find({ ownerId: post.ownerId, draft: post.draft, since: post.claimedAt! }); } catch { /* 分からないまま */ }
    if (result.found === true) {
      // 出た時刻は分からないので、遅れの数には入れない。
      if (await settle({ state: 'published', externalId: result.externalId, publishedAt: post.claimedAt })) tick.published += 1;
    } else if (result.found === false) {
      if (await settle({ state: 'scheduled', nextAttemptAt: now() })) tick.retried += 1;
    } else if (!kind?.find || now() > post.publishAt + NOAH_CREATE_LATE_MS) {
      if (await settle({ state: 'needs-owner', reasons: [NOAH_CREATE_UNKNOWN] })) tick.needsOwner += 1;
    } else tick.unknown += 1;
  }

  async function publishOne(post: NoahCreatePost, tick: NoahCreateTick) {
    const { ownerId, postId } = post;
    if (now() > post.publishAt + NOAH_CREATE_LATE_MS || !post.draft) {
      if (await store.skipPost(ownerId, postId, 'late')) tick.skipped += 1;
      return;
    }
    const claimId = uuid(), at = now();
    const claimed = await store.claimPost({ ownerId, postId, claimId, now: at, dayStart: noahCreateDayStart(at) });
    if (!claimed) return;
    const settle = (patch: Parameters<NoahCreateStore['settlePost']>[0]['patch']) => store.settlePost({ ownerId, postId, claimId, patch });
    const live = claimed.post as Live;
    // 印を取ってから連携を確かめる。確かめる口が止まっている間も、必ず間をあけるので、ほかの人の投稿の場所をふさがない。
    const run = await store.run(live.runId), kind = run ? deps.kindFor(run.blueprintId) : null;
    let link: NoahCreateLink | null = null, mark: string | null = null;
    try { if (kind) { mark = await kind.linkMark?.(ownerId) ?? null; link = await kind.link(ownerId); } } catch { link = null; /* 下で間をあける */ }
    if (!run || !kind || !link) {
      if (await settle({ state: 'scheduled', nextAttemptAt: now() + backoff(live.attempts) })) tick.retried += 1;
      return;
    }
    if (link !== 'linked') {
      // 先に仕事を止める。予約へ戻すのが先だと、ほかの場所がもう一度送ろうとする。
      if (await pause(run.id)) tick.paused += 1;
      await settle({ state: 'scheduled', nextAttemptAt: now() });
      return;
    }
    // 作った時に通っていても、出す直前にもう一度確かめる。
    const reasons = problems(kind, live.draft, claimed.postedToday);
    if (reasons.length) { if (await settle({ state: 'needs-owner', reasons })) tick.needsOwner += 1; return; }
    let decision: NoahCreateDecision | null = null;
    try { decision = await deps.authorize({ action: 'publish', ownerId, runId: run.id, blueprintId: run.blueprintId, postId, draft: live.draft }); } catch { /* 確かめられない時は出さず、間をあける */ }
    if (!decision) { if (await settle({ state: 'scheduled', nextAttemptAt: now() + backoff(live.attempts) })) tick.retried += 1; return; }
    if (decision.ok !== true) { if (await settle({ state: 'needs-owner', reasons: [`denied:${decision.reason}`.slice(0, 80)] })) tick.needsOwner += 1; return; }
    // 印を取った後に、本人が止めたかもしれない。出す直前に読み直す（止まっていれば、settlePost が stopped にする）。
    const stillAllowed = () => isActive(run.id);
    if (!await stillAllowed().catch(() => false)) { await settle({ state: 'scheduled', nextAttemptAt: now() + backoff(live.attempts) }); return; }
    let result: NoahCreatePublishResult;
    try { result = await kind.publish({ ownerId, draft: live.draft, stillAllowed }); } catch { result = { ok: false, kind: 'unknown', code: 'threw' }; }
    if (result.ok) {
      const publishedAt = now(), delay = Math.max(0, publishedAt - live.publishAt);
      await settle({ state: 'published', externalId: result.externalId, publishedAt });
      tick.published += 1;
      tick.maxDelayMs = Math.max(tick.maxDelayMs, delay);
      if (delay > NOAH_CREATE_ON_TIME_MS) tick.late += 1;
    } else if (result.kind === 'retry') {
      if (await settle({ state: 'scheduled', nextAttemptAt: now() + backoff(live.attempts) })) tick.retried += 1;
    } else if (result.kind === 'auth') {
      if (await pause(run.id, mark)) tick.paused += 1;
      await settle({ state: 'scheduled', nextAttemptAt: now() });
    } else if (result.kind === 'rejected') {
      if (await settle({ state: 'needs-owner', reasons: [`rejected:${result.code}`.slice(0, 80)] })) tick.needsOwner += 1;
    } else tick.unknown += 1; // 印のまま残す。NOAH_CREATE_STALE_MS の後に、出たかを確かめる。
  }

  async function each<T>(items: readonly T[], work: (item: T) => Promise<unknown>) {
    const queue = [...items];
    await Promise.all(Array.from({ length: Math.min(TICK_WORKERS, queue.length) }, async () => {
      // 1 人の失敗で、ほかの人の投稿を止めない。
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) try { await work(item); } catch { /* 次の tick で取り直す。 */ }
    }));
  }

  /** 時刻が来た物を出す。5 分より細かく呼ぶ。同時に 2 つの場所から呼んでもよい。more が true の時は、続けて呼ぶ。 */
  async function publishDue(): Promise<NoahCreateTick> {
    const tick: NoahCreateTick = { published: 0, late: 0, maxDelayMs: 0, retried: 0, skipped: 0, needsOwner: 0, unknown: 0, paused: 0, more: false };
    if (!deps.open) return tick;
    // 出す物を先に。切れた物の確かめで、時刻どおりの物を遅らせない。
    const due = await store.duePosts(now(), TICK_POSTS);
    await each(due, (post) => publishOne(post, tick));
    await each(await store.stalePosts(now() - NOAH_CREATE_STALE_MS, TICK_POSTS), (post) => resolve(post, tick));
    tick.more = due.length === TICK_POSTS;
    return tick;
  }

  /** 計画・作る・直すを進め、届いていない知らせを送り直す。publishDue とは別に呼ぶ（作るのが遅くても、出す方を待たせない）。more が true の時は、続けて呼ぶ。 */
  async function advanceDue(): Promise<{ advanced: number; more: boolean }> {
    if (!deps.open) return { advanced: 0, more: false };
    await each(await store.runsToNotify(TICK_RUNS), sendNotice);
    const runs = await store.runsToAdvance(now(), TICK_RUNS);
    let moved = false;
    await each(runs, async (run) => { if (['planned', 'made', 'revised'].includes(await advance(run.id))) moved = true; });
    return { advanced: runs.length, more: moved || runs.length === TICK_RUNS };
  }

  /** 本人の画面のための、今の様子。 */
  async function view(ownerId: string, blueprintId: string) {
    const run = await store.latestRun(ownerId, blueprintId);
    const posts = run ? await store.posts(run.id) : [];
    let receipts: readonly NoahCreateReceipt[] | null = null;
    if (run && deps.receipts) try { receipts = await deps.receipts({ ownerId, runId: run.id }); } catch { receipts = null; }
    return {
      runId: run?.id ?? null,
      stage: noahCreateStage(run, posts, now()),
      waitingFor: run?.state === 'paused' ? 'instagram-link' as const : null,
      posts: posts.sort((a, b) => a.publishAt - b.publishAt).map(({ postId, state, publishAt, publishedAt, externalId, reasons, draft }) => ({ postId, state, publishAt, publishedAt, externalId, reasons, caption: draft?.caption ?? '' })),
      metrics: run?.metrics ?? [],
      income: noahCreateIncome(receipts),
    };
  }

  return { start, stop, advance, advanceDue, publishDue, view };
}
export type NoahCreateEngine = ReturnType<typeof createNoahCreateEngine>;

// ---------------------------------------------------------------------------
// 試験用の保存（手元の記憶の中だけ。止まると消えるので、本番では使わない）
// ---------------------------------------------------------------------------

export function noahCreateMemoryStore(): NoahCreateStore {
  const runs = new Map<string, NoahCreateRun>(), posts = new Map<string, NoahCreatePost>();
  const key = (ownerId: string, postId: string) => JSON.stringify([ownerId, postId]);
  const copy = <T>(value: T): T => structuredClone(value);
  const active = (post: NoahCreatePost) => runs.get(post.runId)?.state === 'active';
  const all = () => [...posts.values()];
  const mayBeOut = (post: NoahCreatePost) => post.state === 'publishing' || post.state === 'published' || (post.state === 'needs-owner' && post.reasons.includes(NOAH_CREATE_UNKNOWN));
  return {
    async createRun(run) {
      if (runs.has(run.id) || [...runs.values()].some((item) => item.ownerId === run.ownerId && item.blueprintId === run.blueprintId && item.state !== 'stopped')) return false;
      runs.set(run.id, copy(run));
      return true;
    },
    async run(runId) { return copy(runs.get(runId) ?? null); },
    async latestRun(ownerId, blueprintId) {
      return copy([...runs.values()].filter((run) => run.ownerId === ownerId && run.blueprintId === blueprintId).at(-1) ?? null);
    },
    async saveRun(run) {
      const current = runs.get(run.id);
      if (!current || current.revision !== run.revision || current.state === 'stopped') return null;
      const next = { ...copy(run), revision: run.revision + 1 };
      runs.set(run.id, next);
      return copy(next);
    },
    async stopRun(ownerId, runId, at) {
      const run = runs.get(runId);
      if (!run || run.ownerId !== ownerId || run.state === 'stopped') return false;
      runs.set(runId, { ...run, state: 'stopped', stage: 'stopped', leaseUntil: 0, noticePending: false, stoppedAt: at, stopReason: 'owner', revision: run.revision + 1 });
      for (const [id, post] of posts) if (post.runId === runId && post.state === 'scheduled') posts.set(id, { ...post, state: 'stopped' });
      return true;
    },
    async runsToAdvance(now, limit) {
      return copy([...runs.values()].filter((run) => run.state === 'active' && run.leaseUntil <= now && run.nextAdvanceAt <= now).sort((a, b) => a.nextAdvanceAt - b.nextAdvanceAt).slice(0, limit));
    },
    async runsToNotify(limit) { return copy([...runs.values()].filter((run) => run.noticePending).slice(0, limit)); },
    async noticeDone(runId, revision) { const run = runs.get(runId); if (run?.revision === revision) runs.set(runId, { ...run, noticePending: false }); },
    async addPost(post) {
      if (runs.get(post.runId)?.state !== 'active') return 'closed';
      if (posts.has(key(post.ownerId, post.postId))) return 'exists';
      posts.set(key(post.ownerId, post.postId), copy(post));
      return 'added';
    },
    async posts(runId) { return copy(all().filter((post) => post.runId === runId)); },
    async countPlanned(ownerId, from, to, exceptPostId) {
      return all().filter((post) => post.ownerId === ownerId && post.postId !== exceptPostId && post.publishAt >= from && post.publishAt < to && (post.state === 'scheduled' || mayBeOut(post))).length;
    },
    async duePosts(now, limit) {
      return copy(all().filter((post) => post.state === 'scheduled' && post.publishAt <= now && post.nextAttemptAt <= now && active(post)).sort((a, b) => a.publishAt - b.publishAt).slice(0, limit));
    },
    async stalePosts(before, limit) {
      return copy(all().filter((post) => post.state === 'publishing' && post.claimedAt! <= before).slice(0, limit));
    },
    async claimPost({ ownerId, postId, claimId, now, dayStart }) {
      const post = posts.get(key(ownerId, postId));
      if (!post || post.state !== 'scheduled' || post.nextAttemptAt > now || !active(post)) return null;
      const postedToday = all().filter((item) => item.ownerId === ownerId && mayBeOut(item) && item.claimedAt! >= dayStart).length;
      const next: NoahCreatePost = { ...post, state: 'publishing', claimId, claimedAt: now, attempts: post.attempts + 1 };
      posts.set(key(ownerId, postId), next);
      return { post: copy(next), postedToday };
    },
    async settlePost({ ownerId, postId, claimId, patch }) {
      const post = posts.get(key(ownerId, postId));
      if (!post || post.state !== 'publishing' || post.claimId !== claimId) return false;
      const stopped = patch.state === 'scheduled' && runs.get(post.runId)?.state === 'stopped';
      posts.set(key(ownerId, postId), { ...post, ...copy(patch), ...(stopped ? { state: 'stopped' as const } : {}) });
      return true;
    },
    async skipPost(ownerId, postId, reason) {
      const post = posts.get(key(ownerId, postId));
      if (!post || post.state !== 'scheduled') return false;
      posts.set(key(ownerId, postId), { ...post, state: 'skipped', reasons: [reason] });
      return true;
    },
  };
}
