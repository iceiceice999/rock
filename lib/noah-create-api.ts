/**
 * 「仕事を作る」の口（W-noah-job-create-4、R-noah-job-create-03）。ホームのボタンが使う。芯は lib/noah-create.ts。
 *
 * GET  /api/noah/create   今の様子（切り替えが閉じている時は { open: false } だけ。本人も保存先も読まない）
 * POST /api/noah/create   { action: 'start' }。足りない物が有れば、それだけを missing で返す。2 回押しても仕事は 1 つ
 *
 * 本人の確かめ・origin・OWNER_SCOPE_HEADER・JSON だけ・本文の上限は、lib/noah-first-earning-api.ts と同じ型。
 */
import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import type { NoahCreateEngine, NoahCreateStage } from './noah-create.ts';
import { NOAH_CREATE_IG_PUBLISH_SCOPE } from './noah-create-instagram.ts';
import type { NoahSnsAccount } from './noah-sns-core.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';

/**
 * インスタの連携が足りない時の、次にする事。connect: つなぐ。reconnect: つなぎ直す。resume: 本人が止めた送信を戻す。
 * preparing: 本人にできる事は無い（Noah の側に、投稿を出す連携がまだ無い）。
 */
export type NoahCreateInstagramNeed = 'connect' | 'reconnect' | 'resume' | 'preparing';
export type NoahCreateMissingView = { kind: 'instagram'; need: NoahCreateInstagramNeed } | { kind: 'registration' };
export type NoahCreateView = {
  open: true; ownerScope: string | null;
  /** 仕事がまだ無い時は null。 */
  stage: NoahCreateStage | null;
  waitingFor: 'instagram-link' | null;
  /** 計画を作る口がまだ無いので、計画の前で待っている。 */
  preparing: boolean;
  missing: readonly NoahCreateMissingView[];
};

/** つないだアカウントの様子から、次にする事を決める。canPublish は、Noah の連携が「投稿を出す許可」を求められるか。 */
export function noahCreateInstagramNeed(input: { canPublish: boolean; now: number; accounts: readonly Pick<NoahSnsAccount, 'provider' | 'status' | 'sending' | 'scopes' | 'tokenExpiresAt'>[] }): NoahCreateInstagramNeed {
  if (!input.canPublish) return 'preparing';
  const accounts = input.accounts.filter((account) => account.provider === 'instagram' && account.status !== 'revoked');
  if (!accounts.length) return 'connect';
  const good = accounts.filter((account) => account.status === 'active' && account.scopes.includes(NOAH_CREATE_IG_PUBLISH_SCOPE) && (account.tokenExpiresAt === null || account.tokenExpiresAt > input.now));
  return good.length && good.every((account) => account.sending !== 'on') ? 'resume' : 'reconnect';
}

const respond = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});
const PREPARING = '「仕事を作る」は準備中です。';

export type NoahCreateApiDeps = {
  /** parseNoahCreateFlag の結果。 */
  open: boolean;
  authenticate(request: Request): Promise<string>;
  /** 切り替えが開いていて、本人が分かった後にだけ呼ぶ。 */
  engine(): Pick<NoahCreateEngine, 'start' | 'view'>;
  /** 指定が無い時の設計図。 */
  blueprintId: string;
  /** 計画を作る口が有るか。 */
  canPlan: boolean;
  instagramNeed(ownerId: string): Promise<NoahCreateInstagramNeed>;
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
    return {
      open: true, ownerScope, stage: view.runId ? view.stage : null, waitingFor: view.waitingFor,
      preparing: view.runId !== null && view.stage === 'planning' && !deps.canPlan, missing,
    };
  }
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'GET' && request.method !== 'POST') return respond({ error: '対応しない操作です。' }, 405);
    if (!deps.open) return request.method === 'GET' ? respond({ open: false }) : respond({ error: PREPARING }, 404);
    try {
      const url = new URL(request.url);
      if (request.method === 'POST' && (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site')) return respond({ error: 'Noahの画面から操作してください。' }, 403);
      const owner = await signedIn(request);
      if (request.method === 'GET') {
        if (!owner) return respond({ open: true, ownerScope: null, stage: null, waitingFor: null, preparing: false, missing: [] } satisfies NoahCreateView);
        return respond(await viewOf(owner, await ownerScopeFor(owner), deps.blueprintId));
      }
      if (!owner) return respond({ error: 'サインインしてください。' }, 401);
      const ownerScope = await ownerScopeFor(owner);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) return respond({ error: 'アカウントが変わりました。画面を読み直してください。' }, 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return respond({ error: '入力形式を確認してください。' }, 415);
      const input: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, 1024)));
      if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some((key) => key !== 'action' && key !== 'blueprintId')) throw new NoahAgentError('入力形式を確認してください。');
      const { action, blueprintId = deps.blueprintId } = input as { action?: unknown; blueprintId?: unknown };
      if (action !== 'start' || typeof blueprintId !== 'string') throw new NoahAgentError('操作を確認してください。');
      const started = await deps.engine().start(owner, blueprintId);
      if (started.ok) return respond(await viewOf(owner, ownerScope, blueprintId));
      if (started.reason !== 'missing') return respond({ error: PREPARING }, 404);
      const missing: NoahCreateMissingView[] = [];
      if (started.missing.includes('instagram-link')) missing.push({ kind: 'instagram', need: await deps.instagramNeed(owner) });
      if (started.missing.some((item) => item.startsWith('registration:'))) missing.push({ kind: 'registration' });
      return respond(await viewOf(owner, ownerScope, blueprintId, missing));
    } catch (error) {
      if (error instanceof NoahAgentError) return respond({ error: error.message }, error.status);
      if (error instanceof SyntaxError || error instanceof TypeError) return respond({ error: '入力形式を確認してください。' }, 400);
      return respond({ error: '今は確かめられません。少し待ってから、もう一度お試しください。' }, 503);
    }
  };
}
