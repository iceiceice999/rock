/**
 * 「仕事を作る」の芯（R-noah-job-create-01・02・05・07・08、W-noah-job-create-2・5）。設計: docs/services/noah-create-influencer.md。
 *
 * 型は 1 つ: 計画 → 作る → 検査 → 出す → 数字を読む → 着金を照らす → 直す。種類ごとに違う所は、部品（NoahCreateKind）で差し替える。
 * ここは、通信もモデルの呼び出しもしない。外の口（計画・中身・出す・読む・知らせる・着金）と保存先は、全部、外から渡す。
 *
 * だれがやるか:
 * - 登録エージェント: アカウントと報酬の会社の登録の、入力まで。
 * - 本人: 本人確認・ログイン・公式の連携の許可・紹介の申込の同意（それぞれ 1 回）。この芯に、アカウントを作る口・申込を送る口は無い。
 *   4 つのうち、そろっていない物が有る時は始めない。
 * - Eve: 計画（kind.plan）と、数字を見た後の直し（kind.revise）。
 * - Agent: 中身を作る・検査・予約・公式の口で出す・返事（lib/noah-create-reply.ts）・数字を読む。
 * - お金: 本人の口に入る。ここは、照合済みの着金を数えるだけ（lib/noah-create-income.ts）。見込みの額は、どこにも持たない。
 *
 * 自動で動いてよいかは、4 つを全部通った時だけ: 公式の決まり（deps.official で、その工程と AI の表示の両方が auto）・検査・任せ方（deps.trust が trust か tell）・門（deps.authorize）。
 * tell（待たずに進めて知らせる）の時は、出した・送った後に、本人へ 1 回知らせる（deps.told）。知らせる口が無い間は、tell では出さない・送らない（仮の決め）。
 * 検査に落ちた物は、1 回だけ作り直す。それでも落ちたら出さず、理由を 1 行残して次へ進む（本人を待たせない）。
 *
 * 同じ投稿を 2 回出さないための決まり:
 * - 投稿ごとの番号（postId）は、計画の何番目かで決まる。作り直しても同じ番号になる。
 * - 出す前に、保存先で「出しているところ」の印を取る（claimPost）。取れるのは 1 つの場所だけ。
 * - 出せたか分からない時（途中で切れた・返事が無い）は、出し直さない。相手の側に有るかを確かめ（kind.find）、
 *   「無い」と分かった時だけ予約へ戻す。確かめられない時は、本人に見せる。
 */
import { noahCreateIncome, noahCreateReconcile, type NoahCreateReceipt, type NoahCreateReconciled, type NoahCreateReward } from './noah-create-income.ts';
import { noahCreateOfficialNever, noahCreatePlaceStopped, type NoahCreateEndReason } from './noah-create-renew.ts';
import { createNoahCreateReplies, noahCreateMayAct, type NoahCreateRespond, type NoahCreateReplyStore } from './noah-create-reply.ts';
import { checkNoahCreateDraft, NOAH_CREATE_DAILY_POST_LIMIT, type NoahCreateCheckContext, type NoahCreateCheckResult, type NoahCreateDraft } from './noah-create-check.ts';

export { noahCreateIncome, type NoahCreateReceipt } from './noah-create-income.ts';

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
/** 1 件も出なかった計画を、続けて何回まですぐ直すか（候補）。超えたら、NOAH_CREATE_REVISE_MS の間をあけて直す（費用を増やさない。本人は待たせない）。 */
export const NOAH_CREATE_EMPTY_PLANS = 3;
/** 出たかどうか分からないまま、本人に見せる物の理由。出たかもしれないので、1 日の数に入れる。 */
export const NOAH_CREATE_UNKNOWN = 'result-unknown';
/** 計画の作業を、1 つの場所だけがする印の長さ（候補）。 */
const LEASE_MS = 10 * MINUTE;
/** 止める時に、読み直して止める回数の上限（候補）。 */
const STOP_TURNS = 3;
const TICK_POSTS = 50, TICK_WORKERS = 10, TICK_RUNS = 20;

/** NOAH_CREATE が `on` の時だけ開く。既定は閉じている。 */
export function parseNoahCreateFlag(env: Record<string, string | undefined>): boolean {
  return env.NOAH_CREATE === 'on';
}

/** 本人が 1 回ずつする事のうち、連携の許可のほかの 3 つ。済んだ物だけ true。その設計図に要らない物も true。 */
export type NoahCreateOwnerSteps = { identity: boolean; login: boolean; affiliateConsent: boolean };
export type NoahCreateMissing = 'instagram-link' | `registration:${string}`;
/**
 * 始めるのに足りない物だけを返す。そろっていれば空。
 * 本人の 4 つ（本人確認・ログイン・公式の連携の許可・紹介の申込の同意）は、別々に持つ。true と分かった物だけを、済んだと見る。
 * registrationMissing は、登録エージェントが入力するのに足りない項目。
 */
export function noahCreateMissing(input: { instagramLinked: boolean; ownerSteps: NoahCreateOwnerSteps; registrationMissing: readonly string[] }): readonly NoahCreateMissing[] {
  const { identity, login, affiliateConsent } = input.ownerSteps;
  return [...new Set<NoahCreateMissing>([
    ...(identity === true ? [] : ['registration:identity' as const]),
    ...(login === true ? [] : ['registration:login' as const]),
    ...(input.instagramLinked ? [] : ['instagram-link' as const]),
    ...(affiliateConsent === true ? [] : ['registration:affiliate-consent' as const]),
    ...input.registrationMissing.map((item) => `registration:${item}` as const),
  ])];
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
  /** paused は、連携が切れて止まっている。stopped は、本人が止めたか、収入が切れて終わった（戻らない）。 */
  state: 'active' | 'paused' | 'stopped';
  stage: NoahCreateStage;
  cycle: number; plan: NoahCreatePlan | null; planBase: number; plannedAt: number; nextIndex: number;
  metrics: readonly NoahCreateMetric[]; readAt: number | null;
  leaseUntil: number; nextAdvanceAt: number; failures: number;
  /** 続けて、1 件も出なかった計画の数。 */
  emptyPlans: number;
  /** 止まった時刻と理由（paused と stopped）。動いている間は null。 */
  stoppedAt: number | null; stopReason: 'owner' | 'instagram-link' | NoahCreateEndReason | null;
  /** 相手の側で許可が切れていた連携の印。同じ印のままの連携では、続けない・始め直さない。 */
  linkLost: string | null;
  /** 本人への知らせが、まだ届いていない。 */
  noticePending: boolean;
  /** この仕事の返事の用意（kind.replies.prepare）が済んだ。 */
  repliesReady: boolean;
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
  /** avoid は、1 回目の物が検査に落ちた理由（作り直しの時だけ）。 */
  make(input: { ownerId: string; blueprintId: string; postId: string; plan: NoahCreatePlan; item: NoahCreatePlanItem; avoid: readonly string[] }): Promise<NoahCreateMade>;
  /** 5 つの検査のほかに、この種類だけで止める物。止める理由を返す。 */
  guard?(draft: NoahCreateMade): readonly string[];
  /**
   * 自分で時間を切り、NOAH_CREATE_STALE_MS より短い時間で必ず返す。
   * 何回かに分けて送る時は、最後に出す直前に stillAllowed を確かめ、false なら出さずに retry を返す。
   */
  publish(input: { ownerId: string; draft: NoahCreateMade; stillAllowed: () => Promise<boolean> }): Promise<NoahCreatePublishResult>;
  /** 出たかを相手の側で確かめる。「無い」と言い切れない時は unknown。口が無ければ、分からない物は本人に見せる。 */
  find?(input: { ownerId: string; draft: NoahCreateMade; since: number }): Promise<NoahCreateFindResult>;
  read(input: { ownerId: string; posts: readonly { postId: string; externalId: string }[] }): Promise<readonly NoahCreateMetric[]>;
  /** paid は、照合済みの着金（読めない時は null）。次の仕事を選ぶ側も、同じ物（engine.income）を読む。 */
  revise(input: { ownerId: string; blueprintId: string; plan: NoahCreatePlan; metrics: readonly NoahCreateMetric[]; paid: NoahCreateReconciled | null }): Promise<NoahCreatePlan>;
  /** コメントと DM への返事を作る・送る。無い種類は、返事をしない。 */
  respond?: NoahCreateRespond;
  /** 返事のために、コメントの知らせを受け取る用意をする・止める。何度呼んでも同じ結果になる物を渡す。 */
  replies?: { prepare(input: { ownerId: string; runId: string; plan: NoahCreatePlan }): Promise<void>; stop(input: { ownerId: string; runId: string }): Promise<void> };
};

/**
 * 保存先。どの関数も、1 回で全部が決まる（途中の形を、ほかの場所に見せない）。
 * D1 で作る時は、条件つきの UPDATE と、(owner, postId) の一意の索引で、同じ決まりを守る。
 */
export type NoahCreateStore = {
  /** 止まっていない物は、設計図が違っても 1 人 1 つだけ（候補）。もう有れば false。 */
  createRun(run: NoahCreateRun): Promise<boolean>;
  run(runId: string): Promise<NoahCreateRun | null>;
  /** その人・その設計図の、一番新しい物（止めた物も含む）。 */
  latestRun(ownerId: string, blueprintId: string): Promise<NoahCreateRun | null>;
  /** その人の、止まっていない物（全部の設計図から）。 */
  liveRun(ownerId: string): Promise<NoahCreateRun | null>;
  /** その人が、アカウントを止められて終わった物の設計図（全部の設計図から）。 */
  stoppedBlueprints(ownerId: string): Promise<string[]>;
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
/** 公式の決まり（SNS の会社の頁）で、その工程を自動で動かしてよいか。auto: よい。owner: 読めていない。never: 禁じている。 */
export type NoahCreateOfficialTopic = 'auto-post' | 'auto-reply' | 'ai-label' | 'account-count' | 'account-create';
export type NoahCreateOfficialVerdict = 'auto' | 'owner' | 'never';
/** 任せ方の答え。lib/noah-trust.ts の NoahTrustDecision と同じ 4 つ。 */
export type NoahCreateTrustLevel = 'deny' | 'ask' | 'tell' | 'trust';
/** 確かめる操作。publish と reply は外へ出す。plan・make・revise は費用が出る事がある。 */
export type NoahCreateAct = { action: 'plan' | 'make' | 'publish' | 'revise' | 'reply'; ownerId: string; runId: string; blueprintId: string; postId: string | null; draft: NoahCreateMade | null;
  /** reply の時だけ。text が null なら、文を作る前（費用）。文が有れば、送る直前。 */
  replyId?: string; text?: string | null;
};
export type NoahCreateDecision = { ok: true } | { ok: false; reason: string };
export type NoahCreateDeps = {
  /** parseNoahCreateFlag の結果。閉じている時は、始めない・作らない・出さない。止める事だけはできる。 */
  open: boolean;
  store: NoahCreateStore;
  /** 設計図の id から、「作る」の部品を引く。印の無い設計図は null（lib/noah-create-kinds.ts）。 */
  kindFor(blueprintId: string): NoahCreateKind | null;
  registrationMissing(ownerId: string): Promise<readonly string[]>;
  /** 本人の、連携の許可のほかの 3 つ。 */
  ownerSteps(input: { ownerId: string; blueprintId: string }): Promise<NoahCreateOwnerSteps>;
  /**
   * auto-post（予約して出す）と auto-reply（返事を送る）は、それぞれ ai-label と両方が auto の時だけ動かす。
   * auto-post・account-count・account-create のどれかが never の間は、始めない。
   */
  official(topic: NoahCreateOfficialTopic): NoahCreateOfficialVerdict;
  /**
   * 本人の任せ方を読む（lib/noah-trust.ts の種類。publish: 人に見える所へ出す、send: 応募・返信・納品を送る）。
   * trust（任せる）と tell（知らせる）の時だけ動く。ref は、投稿かコメントの番号。段を読むだけにし、出していないのに「知らせる」の行を作らない。
   */
  trust(input: { ownerId: string; runId: string; category: 'publish' | 'send'; ref: string }): Promise<NoahCreateTrustLevel>;
  /**
   * tell の時、出した・送ったと分かった後に 1 回だけ呼ぶ。投げても、もう一度は呼ばない（出した物は変わらない）。渡す側が、残して届ける。
   * 無い間は、tell では出さない・送らない（仮の決め）。
   */
  told?: (input: { ownerId: string; runId: string; category: 'publish' | 'send'; ref: string }) => Promise<void>;
  notify(notice: NoahCreateNotice): Promise<void>;
  /** Broker と Wallet の門。操作の直前に、毎回通す。断られた時も、確かめられない時（投げた時）も、その操作はしない。 */
  authorize(act: NoahCreateAct): Promise<NoahCreateDecision>;
  /** この仕事の、本人の口座の着金と、紹介の報酬の会社の記録。読むだけ。どちらかの口が無い時・読めない時は、収入は「まだ分からない」。 */
  receipts?(input: { ownerId: string; runId: string }): Promise<readonly NoahCreateReceipt[] | null>;
  rewards?(input: { ownerId: string; runId: string }): Promise<readonly NoahCreateReward[] | null>;
  /** 返事の印の保存先。無い間は、返事をしない（2 回返さないと言えないため）。 */
  replyStore?: NoahCreateReplyStore;
  check?: (draft: NoahCreateDraft, context: NoahCreateCheckContext) => NoahCreateCheckResult;
  dailyPostLimit?: number;
  dailyReplyLimit?: number;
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

const REASONS: Readonly<Record<string, string>> = {
  'ai-label': 'AI の表示が無い', 'ad-label': '広告の表示が合わない', likeness: '実在の人か、ほかの人の作品に似ている', 'rate-limit': '1 日の上限を超える',
  'personal-info': '個人の情報がある', abuse: '人を悪く言う言葉がある', promise: 'お金や体の約束の言葉がある', late: '予定の時刻を過ぎた', stopped: '止まっていた',
  'not-ready': '用意ができなかった', 'gate-unknown': '許可を確かめられない', 'trust-unknown': '任せ方を確かめられない',
  'trust:tell': '出した事を知らせる用意がまだ無い', retry: 'SNS の口が止まっている', auth: 'SNS の連携が切れている',
};
const REASON_KINDS: readonly (readonly [string, string])[] = [
  ['official:never', 'SNS の公式の決まりで、自動ではできない'], ['official:', 'SNS の公式の決まりを、まだ確かめられていない'],
  ['trust:', '任せ方が、待たずに進める段になっていない'], ['denied:', '許可か予算の範囲を超える'], ['rejected:', 'SNS に断られた'],
];
/** 出たかもしれない物には、「出していない」と言わない。 */
const UNKNOWN_LINE = '出たかどうかを確かめられていません。確かめられるまで、出し直しません。';
/** 画面に出す、出さなかった理由の 1 行。理由が無ければ null。知らない理由は、中身を見せずに短く言う。 */
export function noahCreateReasonLine(reasons: readonly string[]): string | null {
  if (reasons.includes(NOAH_CREATE_UNKNOWN)) return UNKNOWN_LINE;
  const lines = reasons.map((reason) => (Object.hasOwn(REASONS, reason) ? REASONS[reason] : REASON_KINDS.find(([start]) => reason.startsWith(start))?.[1] ?? '検査を通らなかった'));
  return lines.length ? `${[...new Set(lines)].join('・')}ので、出していません。` : null;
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
  /** account-stopped: 同じ SNS・売り場のアカウントを止められている（R-noah-job-create-06）。 */
  /** official-never: 公式の決まりで、この種類は始められない。別の種類へ入れ替える。 */
  | { ok: false; reason: 'closed' | 'not-marked' | 'account-stopped' | 'official-never' }
  /** 別の設計図の物が、もう有る（連携を待って止まっている物も含む）。1 人 1 つ。blueprintId は、今有る物の設計図。 */
  | { ok: false; reason: 'already-running'; blueprintId: string }
  | { ok: false; reason: 'missing'; missing: ReturnType<typeof noahCreateMissing> };
/** late は、出た物のうち予定から 5 分より遅れた数。maxDelayMs は一番大きい遅れ。more は、まだ残りがある。 */
export type NoahCreateTick = { published: number; late: number; maxDelayMs: number; retried: number; skipped: number; needsOwner: number; unknown: number; paused: number; more: boolean };

class Denied extends Error {}

export function createNoahCreateEngine(deps: NoahCreateDeps) {
  const { store } = deps;
  const now = deps.now ?? Date.now, uuid = deps.uuid ?? (() => crypto.randomUUID());
  const check = deps.check ?? checkNoahCreateDraft, dailyPostLimit = deps.dailyPostLimit ?? NOAH_CREATE_DAILY_POST_LIMIT;
  /** 確かめられない時は、読めていない（owner）と同じに扱う。 */
  const official = (topic: NoahCreateOfficialTopic): NoahCreateOfficialVerdict => {
    try { const verdict = deps.official(topic); return verdict === 'auto' || verdict === 'never' ? verdict : 'owner'; } catch { return 'owner'; }
  };
  /** 自動で出す・返してよいか。AI の表示の決まりも auto の時だけ。 */
  const automatic = (topic: 'auto-post' | 'auto-reply'): NoahCreateOfficialVerdict => {
    const verdicts = [official(topic), official('ai-label')];
    return verdicts.includes('never') ? 'never' : verdicts.every((verdict) => verdict === 'auto') ? 'auto' : 'owner';
  };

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

  /** 始めるのに足りない物。始める時と、「また作る」（lib/noah-create-renew.ts の missing）の両方が使う。印の無い設計図は null。 */
  async function missing({ ownerId, blueprintId }: { ownerId: string; blueprintId: string }): Promise<readonly NoahCreateMissing[] | null> {
    const kind = deps.kindFor(blueprintId);
    if (!kind) return null;
    const [link, mark, registrationMissing, ownerSteps, before] = await Promise.all([kind.link(ownerId), kind.linkMark?.(ownerId) ?? null, deps.registrationMissing(ownerId), deps.ownerSteps({ ownerId, blueprintId }), store.latestRun(ownerId, blueprintId)]);
    // 手元の記録では有効でも、相手に断られた連携のままなら、つなぎ直すまで始めない。
    const refused = before !== null && before.linkLost !== null && before.linkLost === mark;
    return noahCreateMissing({ instagramLinked: link === 'linked' && !refused, ownerSteps, registrationMissing });
  }

  /** ボタンを押した時。足りない物が有れば、それだけを返す。2 回押しても 1 つ。連携が戻った後に押すと、続きから動く。 */
  async function start(ownerId: string, blueprintId: string): Promise<NoahCreateStart> {
    if (!deps.open) return { ok: false, reason: 'closed' };
    if (!deps.kindFor(blueprintId)) return { ok: false, reason: 'not-marked' };
    const [stopped, before] = await Promise.all([store.stoppedBlueprints(ownerId), store.liveRun(ownerId)]);
    if (before && before.blueprintId !== blueprintId) return { ok: false, reason: 'already-running', blueprintId: before.blueprintId };
    // 連携を求める前に返す。もう動いている物は、そのまま返す。
    if (before?.state !== 'active') {
      // 止められたアカウントの代わりを、同じ SNS に作らない。
      if (noahCreatePlaceStopped(blueprintId, stopped)) return { ok: false, reason: 'account-stopped' };
      if (noahCreateOfficialNever(official)) return { ok: false, reason: 'official-never' };
    }
    const lacking = await missing({ ownerId, blueprintId });
    if (!lacking) return { ok: false, reason: 'not-marked' };
    if (lacking.length) return { ok: false, reason: 'missing', missing: lacking };
    for (let turn = 0; turn < 5; turn += 1) {
      const [live, latest] = await Promise.all([store.liveRun(ownerId), store.latestRun(ownerId, blueprintId)]);
      if (live && live.blueprintId !== blueprintId) return { ok: false, reason: 'already-running', blueprintId: live.blueprintId };
      if (live?.state === 'active') return { ok: true, run: live, created: false };
      if (live) {
        const resumed = await store.saveRun({ ...live, state: 'active', stage: live.plan ? 'scheduled' : 'planning', nextAdvanceAt: 0, failures: 0, noticePending: false, stoppedAt: null, stopReason: null, linkLost: null });
        if (resumed) return { ok: true, run: resumed, created: false };
        continue;
      }
      // 上で読んだ後に、止められて終わったかもしれない。
      if (latest?.stopReason === 'account-stopped') return { ok: false, reason: 'account-stopped' };
      const run: NoahCreateRun = {
        id: uuid(), ownerId, blueprintId, state: 'active', stage: 'planning', cycle: 0, plan: null, planBase: 0, plannedAt: 0, nextIndex: 0,
        metrics: [], readAt: null, leaseUntil: 0, nextAdvanceAt: 0, failures: 0, emptyPlans: 0, stoppedAt: null, stopReason: null, linkLost: null, noticePending: false, repliesReady: false, createdAt: now(), revision: 1,
      };
      if (await store.createRun(run)) return { ok: true, run, created: true };
    }
    throw new Error('noah_create_start_conflict');
  }

  /**
   * 本人が「止める」を押した時。予約の全部が止まる。切り替えが閉じていても止められる。
   * 読んだ後に「また作る」が次の物を始めた時も止まるよう、その人の止まっていない物が無くなるまで、読み直して止める（1 人 1 つなので、設計図は問わない）。
   * stopped は、止めた物が有り、止まっていない物が残っていない時だけ true。
   */
  async function stop(ownerId: string, blueprintId: string): Promise<{ stopped: boolean; repliesStopped: boolean }> {
    // もう止まっている物も入れる（前に止められなかった返事のルールを、もう一度止めるため）。
    const latest = await store.latestRun(ownerId, blueprintId), runs = new Map<string, NoahCreateRun>(latest ? [[latest.id, latest]] : []);
    let live = await store.liveRun(ownerId), stopped = false;
    for (let turn = 0; live && turn < STOP_TURNS; turn += 1) {
      runs.set(live.id, live);
      if (await store.stopRun(ownerId, live.id, now())) stopped = true;
      live = await store.liveRun(ownerId);
    }
    let repliesStopped = runs.size > 0;
    // 返事を止められなくても、予約はもう止まっている。呼ぶ側は false を見て、もう一度呼ぶ。
    for (const run of runs.values()) try { await deps.kindFor(run.blueprintId)?.replies?.stop({ ownerId, runId: run.id }); } catch { repliesStopped = false; }
    return { stopped: stopped && !live, repliesStopped };
  }

  /** 門を通す。断られたら Denied、確かめられない時はその誤りを投げる。 */
  async function cleared(run: NoahCreateRun, action: 'plan' | 'make' | 'revise', postId: string | null = null) {
    const decision = await deps.authorize({ action, ownerId: run.ownerId, runId: run.id, blueprintId: run.blueprintId, postId, draft: null });
    if (decision?.ok !== true) throw new Denied();
  }
  /** 任せ方の段。読めない時は null（動かさず、間をあける）。 */
  async function trustOf(category: 'publish' | 'send', input: { ownerId: string; runId: string; ref: string }): Promise<NoahCreateTrustLevel | null> {
    try { return await deps.trust({ ...input, category }) ?? null; } catch { return null; }
  }
  /** 出した・送った事を知らせる。知らせに失敗しても、出した物の記録は変えない。 */
  async function told(input: { ownerId: string; runId: string; category: 'publish' | 'send'; ref: string }) {
    try { await deps.told?.(input); } catch { /* 渡す側が残して届ける */ }
  }
  /** この仕事の、照合済みの着金。読めない時は null。 */
  async function reconciled(run: NoahCreateRun, posts: readonly NoahCreatePost[]): Promise<NoahCreateReconciled | null> {
    if (!deps.receipts || !deps.rewards) return null;
    const input = { ownerId: run.ownerId, runId: run.id };
    try {
      const [receipts, rewards] = await Promise.all([deps.receipts(input), deps.rewards(input)]);
      return noahCreateReconcile({ receipts, rewards, postIds: posts.filter((post) => post.state === 'published').map((post) => post.postId) });
    } catch { return null; }
  }
  /** 次の仕事を選ぶ側へ渡す、照合済みの着金。画面の収入も、計画の直しも、ここと同じ物を読む。 */
  async function income(ownerId: string, blueprintId: string): Promise<NoahCreateReconciled | null> {
    const run = await store.latestRun(ownerId, blueprintId);
    return run ? await reconciled(run, await store.posts(run.id)) : null;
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
        // 自動で返してよい時だけ、返事の用意をする。
        const replying = automatic('auto-reply') === 'auto';
        let kept = false;
        try {
          if (replying) await kind.replies?.prepare({ ownerId: run.ownerId, runId: run.id, plan });
          kept = await save({ ...done, repliesReady: replying, plan, cycle: 1, nextIndex: 0, planBase: noahCreateDayStart(now()), plannedAt: now(), stage: 'making' });
        } finally { if (!kept) await undoReplies(kind, run); }
        return kept ? 'planned' : 'closed';
      }

      const plan = run.plan;
      // 計画の後で返事が auto になった時の用意。失敗しても投稿は止めず、次に進む時にもう一度用意する。
      if (kind.replies && !run.repliesReady && automatic('auto-reply') === 'auto') {
        let kept = false;
        try {
          await kind.replies.prepare({ ownerId: run.ownerId, runId: run.id, plan });
          kept = await save({ repliesReady: true });
        } catch { /* 次に進む時に */ } finally { if (!kept) await undoReplies(kind, run); }
      }
      const timeOf = (item: NoahCreatePlanItem) => run.planBase + item.day * DAY + item.minute * MINUTE;
      // 公式の決まりが auto でない間は、予約する物を作らない（費用も出さない）。auto になれば、続きから動く。
      const posting = automatic('auto-post') === 'auto';
      let index = run.nextIndex, handled = 0;
      while (posting && index < plan.items.length && handled < NOAH_CREATE_MAKE_BATCH && timeOf(plan.items[index]) <= now() + NOAH_CREATE_HORIZON_MS) {
        if (!handled && !await save({ stage: 'making' })) return 'closed';
        if (!await makeOne(kind, run, index, timeOf(plan.items[index]), async () => { await save({ stage: 'checking' }); })) return 'closed';
        index += 1; handled += 1;
        if (!await save({ nextIndex: index, stage: 'making' })) return 'closed';
      }
      if (handled) return await save(done) ? 'made' : 'closed';

      const every = await store.posts(run.id), posts = every.filter((post) => post.cycle === run.cycle);
      const out = posts.filter((post) => post.state === 'published' && post.externalId);
      const waiting = posts.some((post) => post.state === 'scheduled' || post.state === 'publishing');
      const old = now() - run.plannedAt >= NOAH_CREATE_REVISE_MS;
      const usedUp = index >= plan.items.length && !waiting && out.every((post) => post.publishedAt! + DAY <= now());
      if (posting && (out.length ? usedUp || old : usedUp && (old || run.emptyPlans < NOAH_CREATE_EMPTY_PLANS))) {
        if (!await save({ stage: 'reading' })) return 'closed';
        // 直した後に出た、1 つ前の計画の残りも読む。
        const recent = every.filter((post) => post.cycle >= run.cycle - 1 && post.state === 'published' && post.externalId);
        const metrics = !recent.length ? [] : await kind.read({ ownerId: run.ownerId, posts: recent.map((post) => ({ postId: post.postId, externalId: post.externalId! })) });
        if (!await save({ stage: 'revising', metrics, readAt: now() })) return 'closed';
        await cleared(run, 'revise');
        const next = noahCreatePlan(await kind.revise({ ownerId: run.ownerId, blueprintId: run.blueprintId, plan, metrics, paid: await reconciled(run, every) }), dailyPostLimit);
        // もう予約した分はそのまま出す。新しい計画は、その次の日から始める（同じ日に重ねない）。
        const planBase = noahCreateDayStart(Math.max(now(), ...posts.filter((post) => post.state === 'scheduled').map((post) => post.publishAt)));
        return await save({ ...done, plan: next, cycle: run.cycle + 1, nextIndex: 0, planBase, plannedAt: now(), emptyPlans: out.length ? 0 : run.emptyPlans + 1, stage: 'making' }) ? 'revised' : 'closed';
      }
      await save({ ...done, stage: !posting ? 'needs-owner' : index >= plan.items.length && !waiting && !out.length ? 'revising' : 'scheduled', nextAdvanceAt: now() + HOUR });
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
    const day = noahCreateDayStart(publishAt);
    const attempt = async (avoid: readonly string[]) => {
      await cleared(run, 'make', postId);
      // 番号は、作る側に決めさせない。
      const draft: NoahCreateMade = { ...await kind.make({ ownerId: run.ownerId, blueprintId: run.blueprintId, postId, plan, item, avoid }), postId };
      await checking();
      return { draft, reasons: problems(kind, run.blueprintId, draft, await store.countPlanned(run.ownerId, day, day + DAY, postId)) };
    };
    let made = await attempt([]);
    // 1 回だけ作り直す。回数だけが理由の時は、作り直しても変わらないので作らない（仮の決め）。
    // 作り直せなかった時は、もう一度は試さず、1 回目の理由を残して次へ進む。
    if (made.reasons.some((reason) => reason !== 'rate-limit')) try { made = await attempt(made.reasons); } catch { /* 1 回目の理由のまま */ }
    return await store.addPost({ ...base, draft: made.draft, state: made.reasons.length ? 'skipped' : 'scheduled', reasons: made.reasons }) !== 'closed';
  }
  function problems(kind: NoahCreateKind, blueprintId: string, draft: NoahCreateMade, postedToday: number): string[] {
    const checked = check(draft, { postedToday, dailyPostLimit });
    // 紹介の仕事の投稿は、どの種類の部品が作っても、広告として出す（R-noah-job-create-07）。
    const unlabeled = blueprintId.startsWith('affiliate:') && draft.sponsored !== true;
    return [...new Set([...(checked.ok ? [] : checked.failed), ...(unlabeled ? ['ad-label'] : []), ...(kind.guard?.(draft) ?? [])])];
  }

  /** 途中で切れた物・返事が無かった物。出し直す前に、相手の側に有るかを確かめる。 */
  async function resolve(post: NoahCreatePost, tick: NoahCreateTick) {
    const run = await store.run(post.runId), kind = run ? deps.kindFor(run.blueprintId) : null;
    const settle = (patch: Parameters<NoahCreateStore['settlePost']>[0]['patch']) => store.settlePost({ ownerId: post.ownerId, postId: post.postId, claimId: post.claimId!, patch });
    let result: NoahCreateFindResult = { found: 'unknown' };
    if (kind?.find && post.draft) try { result = await kind.find({ ownerId: post.ownerId, draft: post.draft, since: post.claimedAt! }); } catch { /* 分からないまま */ }
    if (result.found === true) {
      // 出た時刻は分からないので、遅れの数には入れない。
      if (await settle({ state: 'published', externalId: result.externalId, publishedAt: post.claimedAt })) {
        tick.published += 1;
        // 出した時の段は残っていない。今の段が trust と分かる時のほかは、知らせる。
        const input = { ownerId: post.ownerId, runId: post.runId, ref: post.postId };
        if (await trustOf('publish', input) !== 'trust') await told({ ...input, category: 'publish' });
      }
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
    const verdict = automatic('auto-post');
    if (verdict !== 'auto') {
      if (await store.skipPost(ownerId, postId, `official:${verdict}`)) tick.skipped += 1;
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
    // 作った時に通っていても、出す直前にもう一度確かめる。ここで落ちた物は、その回を出さずに次へ進む。
    const reasons = problems(kind, run.blueprintId, live.draft, claimed.postedToday);
    if (reasons.length) { if (await settle({ state: 'skipped', reasons })) tick.skipped += 1; return; }
    let decision: NoahCreateDecision | null = null;
    const level = await trustOf('publish', { ownerId, runId: run.id, ref: postId });
    if (level !== null && !noahCreateMayAct(level, deps.told)) { if (await settle({ state: 'needs-owner', reasons: [`trust:${level}`] })) tick.needsOwner += 1; return; }
    if (level) try { decision = await deps.authorize({ action: 'publish', ownerId, runId: run.id, blueprintId: run.blueprintId, postId, draft: live.draft }); } catch { /* 確かめられない時は出さず、間をあける */ }
    if (!decision) { if (await settle({ state: 'scheduled', nextAttemptAt: now() + backoff(live.attempts) })) tick.retried += 1; return; }
    if (decision.ok !== true) { if (await settle({ state: 'needs-owner', reasons: [`denied:${decision.reason}`.slice(0, 80)] })) tick.needsOwner += 1; return; }
    // 印を取った後に、本人が止めたかもしれない。出す直前に読み直す（止まっていれば、settlePost が stopped にする）。
    const stillAllowed = async () => automatic('auto-post') === 'auto' && await isActive(run.id);
    if (!await stillAllowed().catch(() => false)) { await settle({ state: 'scheduled', nextAttemptAt: now() + backoff(live.attempts) }); return; }
    let result: NoahCreatePublishResult;
    try { result = await kind.publish({ ownerId, draft: live.draft, stillAllowed }); } catch { result = { ok: false, kind: 'unknown', code: 'threw' }; }
    if (result.ok) {
      const publishedAt = now(), delay = Math.max(0, publishedAt - live.publishAt);
      const settled = await settle({ state: 'published', externalId: result.externalId, publishedAt });
      tick.published += 1;
      tick.maxDelayMs = Math.max(tick.maxDelayMs, delay);
      if (delay > NOAH_CREATE_ON_TIME_MS) tick.late += 1;
      // 自分で書けなかった時は、出たかを確かめた側（resolve）が知らせる。
      if (settled && level === 'tell') await told({ ownerId, runId: run.id, category: 'publish', ref: postId });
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
    const paid = run ? await reconciled(run, posts) : null;
    const held = (topic: 'auto-post' | 'auto-reply') => { const verdict = automatic(topic); return verdict === 'auto' ? [] : [{ topic, verdict, line: noahCreateReasonLine([`official:${verdict}`])! }]; };
    return {
      runId: run?.id ?? null,
      /** 止まった理由（収入が切れた・アカウントが止まった・契約が終わった、など）。画面が 1 行で出す。 */
      stopReason: run?.stopReason ?? null,
      stage: noahCreateStage(run, posts, now()),
      waitingFor: run?.state === 'paused' ? 'instagram-link' as const : null,
      posts: posts.sort((a, b) => a.publishAt - b.publishAt).map(({ postId, state, publishAt, publishedAt, externalId, reasons, draft }) => ({ postId, state, publishAt, publishedAt, externalId, reasons, reasonLine: state === 'published' ? null : noahCreateReasonLine(reasons), caption: draft?.caption ?? '' })),
      replies: run && deps.replyStore ? (await deps.replyStore.rows(run.id, 50)).map(({ replyId, state, claimedAt, reasons }) => ({ replyId, state, at: claimedAt, reasonLine: noahCreateReasonLine(reasons) })) : [],
      /** 公式の決まりで、自動では動かしていない工程と、その理由。 */
      held: [...held('auto-post'), ...held('auto-reply')],
      metrics: run?.metrics ?? [],
      income: noahCreateIncome(paid?.receipts ?? null),
    };
  }

  const reply = createNoahCreateReplies({
    deps, official: () => automatic('auto-reply'), trust: (input) => trustOf('send', input), told: (input) => told({ ...input, category: 'send' }), pause,
    dailyReplyLimit: deps.dailyReplyLimit ?? NOAH_CREATE_DAILY_REPLY_LIMIT, retryMs: MINUTE, dayStart: noahCreateDayStart, now, uuid,
  });
  return { start, missing, stop, advance, advanceDue, publishDue, reply, view, income };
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
      if (runs.has(run.id) || [...runs.values()].some((item) => item.ownerId === run.ownerId && item.state !== 'stopped')) return false;
      runs.set(run.id, copy(run));
      return true;
    },
    async run(runId) { return copy(runs.get(runId) ?? null); },
    async latestRun(ownerId, blueprintId) {
      return copy([...runs.values()].filter((run) => run.ownerId === ownerId && run.blueprintId === blueprintId).at(-1) ?? null);
    },
    async liveRun(ownerId) { return copy([...runs.values()].find((run) => run.ownerId === ownerId && run.state !== 'stopped') ?? null); },
    async stoppedBlueprints(ownerId) { return [...new Set([...runs.values()].filter((run) => run.ownerId === ownerId && run.stopReason === 'account-stopped').map((run) => run.blueprintId))]; },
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
