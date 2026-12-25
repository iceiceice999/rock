/**
 * 「仕事を作る」の口（W-noah-job-create-4、R-noah-job-create-03）。ホームのボタンが使う。芯は lib/noah-create.ts。
 *
 * GET  /api/noah/create   今の様子（切り替えが閉じている時は { open: false } だけ。本人も保存先も読まない）
 * POST /api/noah/create   { action: 'start' }。足りない物が有れば、それだけを missing で返す。2 回押しても仕事は 1 つ
 *                         { action: 'stop' }。予約の全部を止める。切り替えが閉じていても、本人は止められる
 *
 * 本人の確かめ・origin・OWNER_SCOPE_HEADER・JSON だけ・本文の上限は、lib/noah-first-earning-api.ts と同じ型。
 */
import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import type { EveEarnRun } from './eve-earn-api.ts';
import type { NoahCreateEngine, NoahCreatePost, NoahCreateRun, NoahCreateStage, NoahCreateTrustLevel } from './noah-create.ts';
import { NOAH_CREATE_IG_PUBLISH_SCOPE } from './noah-create-instagram.ts';
import { NOAH_CREATE_END_REASONS, type NoahCreateEndReason } from './noah-create-renew.ts';
import type { NoahSnsAccount } from './noah-sns-core.ts';
import { noahTrustClosedDecision, noahTrustDecide, type NoahTrustCategory, type NoahTrustLevel } from './noah-trust.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';

/**
 * インスタの連携が足りない時の、次にする事。connect: つなぐ。reconnect: つなぎ直す。resume: 本人が止めた送信を戻す。
 * preparing: 本人にできる事は無い（Noah の側に、投稿を出す連携がまだ無い）。
 */
export type NoahCreateInstagramNeed = 'connect' | 'reconnect' | 'resume' | 'preparing';
/** 本人確認・ログイン・紹介の申込の同意は、別々に聞く。other は、登録エージェントのほかの項目（いくつ有っても 1 つ）。 */
export type NoahCreateRegistrationItem = 'identity' | 'login' | 'affiliate-consent' | 'other';
export type NoahCreateMissingView = { kind: 'instagram'; need: NoahCreateInstagramNeed }
  /** preparing: 済んだかを確かめる口が、まだ Noah の側に無い。本人にできる事は無い。 */
  | { kind: 'registration'; item: NoahCreateRegistrationItem; preparing?: true };
/**
 * 投稿を出さなかった理由の種類。画面は、種類から文を引く。芯の理由の文字（断った側の言葉が入る事がある）は、そのまま渡さない。
 * official: 公式の決まりを確かめられていない。trust-tell: 知らせる口が無い。other: 画面が知らない理由。
 */
export type NoahCreateReasonKind = 'ai-label' | 'ad-label' | 'likeness' | 'rate-limit' | 'personal-info' | 'abuse' | 'promise' | 'late' | 'result-unknown'
  | 'official-never' | 'official' | 'trust-tell' | 'trust' | 'denied' | 'rejected' | 'other';
export type NoahCreateView = {
  /** 閉じている時に止めた後の返事だけ false。 */
  open: boolean; ownerScope: string | null;
  /** 仕事がまだ無い時は null。 */
  stage: NoahCreateStage | null;
  waitingFor: 'instagram-link' | null;
  /** 計画を作る口がまだ無いので、計画の前で待っている。 */
  preparing: boolean;
  missing: readonly NoahCreateMissingView[];
  /** 仕事が有り、公式の決まりの門で、自動の投稿が止まっている時だけ。owner: 本人がする工程。never: 禁じられている。 */
  held?: 'owner' | 'never';
  /** 動いている仕事で、出さなかった投稿のうち、予定の時刻が一番新しい物の理由。無ければ付かない。 */
  reason?: NoahCreateReasonKind;
  /** 収入が切れて、仕事が終わった理由。本人が止めた時は付かない。 */
  ended?: NoahCreateEndReason;
  /** 予約は止めたが、返事のルールをまだ止められていない。もう一度 stop を呼ぶ。 */
  repliesRunning?: true;
};

const EXACT: readonly NoahCreateReasonKind[] = ['ai-label', 'ad-label', 'likeness', 'rate-limit', 'personal-info', 'abuse', 'promise', 'late', 'result-unknown'];
const STARTS: readonly (readonly [string, NoahCreateReasonKind])[] = [
  ['official:never', 'official-never'], ['official:', 'official'], ['trust:tell', 'trust-tell'], ['trust:', 'trust'], ['denied:', 'denied'], ['rejected:', 'rejected'],
];
/** 出さなかった投稿のうち、予定の時刻が一番新しい物の、最初の理由の種類。1 件に理由がいくつ有っても、画面は 1 行。 */
export function noahCreateLatestReason(posts: readonly Pick<NoahCreatePost, 'state' | 'publishAt' | 'reasons'>[]): NoahCreateReasonKind | undefined {
  const held = posts.filter((post) => (post.state === 'skipped' || post.state === 'needs-owner') && post.reasons.length > 0);
  if (!held.length) return undefined;
  const [reason] = held.reduce((latest, post) => (post.publishAt >= latest.publishAt ? post : latest)).reasons;
  return EXACT.find((kind) => kind === reason) ?? STARTS.find(([start]) => reason.startsWith(start))?.[1] ?? 'other';
}

/** つないだアカウントの様子から、次にする事を決める。canPublish は、Noah の連携が「投稿を出す許可」を求められるか。 */
export function noahCreateInstagramNeed(input: { canPublish: boolean; now: number; accounts: readonly Pick<NoahSnsAccount, 'provider' | 'status' | 'sending' | 'scopes' | 'tokenExpiresAt'>[] }): NoahCreateInstagramNeed {
  if (!input.canPublish) return 'preparing';
  const accounts = input.accounts.filter((account) => account.provider === 'instagram' && account.status !== 'revoked');
  if (!accounts.length) return 'connect';
  const good = accounts.filter((account) => account.status === 'active' && account.scopes.includes(NOAH_CREATE_IG_PUBLISH_SCOPE) && (account.tokenExpiresAt === null || account.tokenExpiresAt > input.now));
  return good.length && good.every((account) => account.sending !== 'on') ? 'resume' : 'reconnect';
}

/** 任せ方の段を読むだけ（NoahTrustService.request は呼ばない。出していないのに、知らせの行ができるため）。読めない時は ask。 */
export async function noahCreateTrust(category: Extract<NoahTrustCategory, 'publish' | 'send'>, input: { open: boolean; level(): Promise<NoahTrustLevel | null> }): Promise<NoahCreateTrustLevel> {
  if (!input.open) return noahTrustClosedDecision(category).decision;
  try { return noahTrustDecide({ category, level: await input.level() }); } catch { return 'ask'; }
}

/**
 * 「作る」の仕事を、「稼ぎたい」の運転の記録の形で見せる（1 人の運転は 1 つ。W-noah-job-create-4）。
 * updatedAt は、計画か数字を読む工程が本当に進んだ時刻。一度も進んでいなければ 0（受け取る画面は、古い記録と見て「動いている」と言わない）。
 */
export function noahCreateEarnRun(run: Pick<NoahCreateRun, 'state' | 'plannedAt' | 'readAt'> | null): EveEarnRun | null {
  return run && { state: run.state === 'active' ? 'running' : 'stopped', updatedAt: Math.max(run.plannedAt, run.readAt ?? 0) };
}

const respond = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});
const PREPARING = '「仕事を作る」は準備中です。';
const ACCOUNT_STOPPED = 'この SNS のアカウントが止められているので、ここでは始められません';
/** 芯が、ここの知らない理由で断った時。準備中とも、待てば始まるとも言わない。 */
const CANNOT_START = '今は始められません';

export type NoahCreateApiDeps = {
  /** parseNoahCreateFlag の結果。 */
  open: boolean;
  authenticate(request: Request): Promise<string>;
  /** 本人が分かった後にだけ呼ぶ。切り替えが閉じている時は、止める時だけ。 */
  engine(): Pick<NoahCreateEngine, 'start' | 'stop' | 'view'>;
  /** 指定が無い時の設計図。 */
  blueprintId: string;
  /** 計画を作る口が有るか。 */
  canPlan: boolean;
  instagramNeed(ownerId: string): Promise<NoahCreateInstagramNeed>;
  /** 済んだかを確かめる口が、まだ無い項目。 */
  registrationPreparing?: readonly NoahCreateRegistrationItem[];
};

export function createNoahCreateApi(deps: NoahCreateApiDeps) {
  /** 名前の無いブラウザの席では始めない（SNS のアカウントをつなげないため）。 */
  async function signedIn(request: Request): Promise<string | null> {
    try {
      const owner = await deps.authenticate(request);
      return owner && !owner.startsWith('noah-browser:') ? owner : null;
    } catch (error) { if (error instanceof Error && error.message === 'UNAUTHORIZED') return null; throw error; }
  }
  async function viewOf(owner: string, ownerScope: string, blueprintId: string, missing: readonly NoahCreateMissingView[] = []): Promise<NoahCreateView> {
    const view = await deps.engine().view(owner, blueprintId);
    const ended = NOAH_CREATE_END_REASONS.find((reason) => reason === view.stopReason);
    const reason = view.runId && view.stage !== 'stopped' ? noahCreateLatestReason(view.posts) : undefined;
    const held = view.runId && view.stage !== 'stopped' ? view.held.find((item) => item.topic === 'auto-post')?.verdict : undefined;
    return {
      open: deps.open, ownerScope, stage: view.runId ? view.stage : null, waitingFor: view.waitingFor,
      preparing: view.runId !== null && view.stage === 'planning' && !deps.canPlan, missing,
      ...(held === 'owner' || held === 'never' ? { held } : {}), ...(reason ? { reason } : {}), ...(ended ? { ended } : {}),
    };
  }
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'GET' && request.method !== 'POST') return respond({ error: '対応しない操作です。' }, 405);
    if (!deps.open && request.method === 'GET') return respond({ open: false });
    try {
      const url = new URL(request.url);
      if (request.method === 'POST' && (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site')) return respond({ error: 'Noahの画面から操作してください。' }, 403);
      if (request.method === 'GET') {
        const owner = await signedIn(request);
        if (!owner) return respond({ open: true, ownerScope: null, stage: null, waitingFor: null, preparing: false, missing: [] } satisfies NoahCreateView);
        return respond(await viewOf(owner, await ownerScopeFor(owner), deps.blueprintId));
      }
      if (!request.headers.get('content-type')?.startsWith('application/json')) return respond({ error: '入力形式を確認してください。' }, 415);
      const input: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, 1024)));
      if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some((key) => key !== 'action' && key !== 'blueprintId')) throw new NoahAgentError('入力形式を確認してください。');
      const { action, blueprintId = deps.blueprintId } = input as { action?: unknown; blueprintId?: unknown };
      if ((action !== 'start' && action !== 'stop') || typeof blueprintId !== 'string') throw new NoahAgentError('操作を確認してください。');
      if (!deps.open && action !== 'stop') return respond({ error: PREPARING }, 404);
      const owner = await signedIn(request);
      if (!owner) return respond({ error: 'サインインしてください。' }, 401);
      const ownerScope = await ownerScopeFor(owner);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) return respond({ error: 'アカウントが変わりました。画面を読み直してください。' }, 409);
      if (action === 'stop') {
        const engine = deps.engine();
        // 予約は 1 回目で止まる。返事を止められなかった時だけ、もう 1 回呼ぶ。
        const { repliesStopped } = await engine.stop(owner, blueprintId);
        const done = repliesStopped || (await engine.stop(owner, blueprintId)).repliesStopped;
        const view = await viewOf(owner, ownerScope, blueprintId);
        return respond(!done && view.stage !== null ? { ...view, repliesRunning: true } satisfies NoahCreateView : view);
      }
      const started = await deps.engine().start(owner, blueprintId);
      if (started.ok) return respond(await viewOf(owner, ownerScope, blueprintId));
      if (started.reason === 'account-stopped') return respond({ error: ACCOUNT_STOPPED, reason: 'account-stopped' }, 409);
      if (started.reason === 'closed' || started.reason === 'not-marked') return respond({ error: PREPARING }, 404);
      if (started.reason !== 'missing') return respond({ error: CANNOT_START, reason: 'unavailable' }, 409);
      const missing: NoahCreateMissingView[] = [];
      for (const code of started.missing) {
        if (code === 'instagram-link') { missing.push({ kind: 'instagram', need: await deps.instagramNeed(owner) }); continue; }
        const name = code.slice('registration:'.length), item = name === 'identity' || name === 'login' || name === 'affiliate-consent' ? name : 'other';
        if (missing.some((seen) => seen.kind === 'registration' && seen.item === item)) continue;
        missing.push({ kind: 'registration', item, ...(deps.registrationPreparing?.includes(item) ? { preparing: true as const } : {}) });
      }
      return respond(await viewOf(owner, ownerScope, blueprintId, missing));
    } catch (error) {
      if (error instanceof NoahAgentError) return respond({ error: error.message }, error.status);
      if (error instanceof SyntaxError || error instanceof TypeError) return respond({ error: '入力形式を確認してください。' }, 400);
      return respond({ error: '今は確かめられません。少し待ってから、もう一度お試しください。' }, 503);
    }
  };
}
