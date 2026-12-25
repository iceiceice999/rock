import { NoahAgentError } from './noah-agent-upload.ts';
import { profileBody } from './noah-profile-api.ts';
import type { NoahProfile } from './noah-profile-contract.ts';
import type { createNoahProfileSharing } from './noah-profile-sharing.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';
import { NOAH_LINK_PAGE_DEFAULTS, NOAH_LINK_PINNED_LIMIT, noahLinkPageSettings, parseNoahLinkHandle } from './noah-link-page.ts';
import type { NoahLinkStats } from './noah-link-page-view.ts';
import type { NoahLinkAgents } from './noah-link-agents.ts';

type Dependencies = {
  authenticate: (request: Request) => Promise<string>;
  sharing: ReturnType<typeof createNoahProfileSharing>;
  loadProfile: (owner: string) => Promise<NoahProfile>;
  /** 名前の空きの確かめの回数（1 人 1 分に 30 回まで）。数えられた時は true。無い時は数えない。 */
  allowHandleCheck?: (owner: string) => Promise<boolean>;
  /** 掲載中の Agent を packageKey で引く（他の人の Agent をページに足す時）。掲載が止まった物・Agent でない物は null。 */
  findPublishedAgent?: (packageKey: string) => Promise<{ packageKey: string; name: string } | null>;
  /** リンクのページの数（今日・7 日・30 日）。表がまだ無い時は null（画面は「準備中」と出す）。 */
  readStats?: (owner: string, handle: string | undefined) => Promise<NoahLinkStats | null>;
  /** 編集に出す Agent（自分の掲載中の物と、ページに Agent が 0 の時の候補）。pinned は、足した Agent の packageKey。 */
  readAgents?: (owner: string, pinned: readonly string[]) => Promise<NoahLinkAgents>;
  /** 初めて名前を決めて、ページができた後に呼ぶ。失敗しても、名前の保存は成功のまま。 */
  pageMade?: (owner: string) => Promise<void>;
};

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: {
  'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
} });

const ACTION_KEYS: Record<string, readonly string[]> = {
  publish: ['action', 'revision', 'profileRevision'],
  unpublish: ['action', 'revision', 'profileRevision'],
  handle: ['action', 'revision', 'handle'],
  page: ['action', 'revision', 'page'],
  pin: ['action', 'revision', 'packageKey', 'included'],
};

export function createNoahProfileSharingApi(deps: Dependencies) {
  async function pinnedAgents(keys: readonly string[]) {
    if (!deps.findPublishedAgent || !keys.length) return [];
    return Promise.all(keys.map(async packageKey => {
      const agent = await deps.findPublishedAgent!(packageKey).catch(() => null);
      return agent ? { packageKey, name: agent.name, available: true } : { packageKey, name: '', available: false };
    }));
  }

  /** 返す状態に、足した Agent の名前と、今も掲載中かを付ける（どの保存の後でも、画面の一覧が消えないように）。 */
  async function withPinned<T extends { page?: { pinned: string[] } }>(status: T) {
    return status.page?.pinned.length ? { ...status, pinnedAgents: await pinnedAgents(status.page.pinned) } : status;
  }

  return async (request: Request) => {
    try {
      const owner = await deps.authenticate(request);
      const ownerScope = await ownerScopeFor(owner);
      if (request.method === 'GET') {
        const query = new URL(request.url).searchParams;
        if (query.has('handle')) {
          // 名前を総当たりで調べられないよう、1 人 1 分に 30 回まで。
          if (deps.allowHandleCheck && !await deps.allowHandleCheck(owner)) return json({ error: '確かめる回数が多すぎます。少し待ってください。' }, 429);
          const handle = parseNoahLinkHandle(query.get('handle'));
          if (typeof handle !== 'string') return json({ available: false, reason: handle.error, ownerScope });
          const taken = await deps.sharing.handleTaken(owner, handle);
          return json({ handle, available: !taken, ...(taken ? { reason: taken } : {}), ownerScope });
        }
        const status = await deps.sharing.status(owner);
        if (query.get('stats') === '1') return json({ stats: deps.readStats ? await deps.readStats(owner, status.handle) : null, ownerScope });
        if (query.get('agents') === '1') return json({ agents: deps.readAgents ? await deps.readAgents(owner, status.page?.pinned ?? []) : null, ownerScope });
        return json({ ...await withPinned(status), ownerScope });
      }
      if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
      if (request.headers.get('origin') !== new URL(request.url).origin || request.headers.get('sec-fetch-site') === 'cross-site')
        return json({ error: 'Noahの画面から操作してください。' }, 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope)
        return json({ error: 'アカウントが変わりました。読み直してください。' }, 409);
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return json({ error: '入力形式を確認してください。' }, 415);
      const body = JSON.parse(new TextDecoder().decode(await profileBody(request, 4096))) as Record<string, unknown> | null;
      const allowed = body && typeof body.action === 'string' && Object.hasOwn(ACTION_KEYS, body.action) ? ACTION_KEYS[body.action] : null;
      if (!body || !allowed || !Number.isSafeInteger(body.revision) || Object.keys(body).some(key => !allowed.includes(key)))
        return json({ error: '共有設定を確認してください。' }, 400);
      const revision = Number(body.revision);
      if (body.action === 'unpublish') return json({ ...await withPinned(await deps.sharing.update(owner, revision, null)), ownerScope });
      if (body.action === 'handle') {
        if (typeof body.handle !== 'string') return json({ error: '共有設定を確認してください。' }, 400);
        const first = Boolean(deps.pageMade) && !(await deps.sharing.status(owner)).handle;
        const claimed = await deps.sharing.claimHandle(owner, revision, body.handle);
        if (first) await deps.pageMade?.(owner).catch(() => undefined);
        return json({ ...await withPinned(claimed), ownerScope });
      }
      if (body.action === 'page') {
        // 画面が直すのは、ひとこと・順番・検索に出すか。足した Agent は「pin」で変える（ここでは今の物を残す）。
        const edit = body.page;
        if (!edit || typeof edit !== 'object' || Array.isArray(edit) || Object.keys(edit).some(key => !['bio', 'order', 'indexable'].includes(key)))
          return json({ error: 'ページの設定を確認してください。' }, 400);
        const current = (await deps.sharing.status(owner)).page ?? NOAH_LINK_PAGE_DEFAULTS;
        const page = noahLinkPageSettings({ ...current, ...edit });
        if (!page) return json({ error: 'ページの設定を確認してください。' }, 400);
        return json({ ...await withPinned(await deps.sharing.updatePage(owner, revision, page)), ownerScope });
      }
      if (body.action === 'pin') {
        const { packageKey, included } = body;
        if (typeof packageKey !== 'string' || !packageKey || packageKey.length > 256 || typeof included !== 'boolean')
          return json({ error: '共有設定を確認してください。' }, 400);
        const status = await deps.sharing.status(owner);
        if (!status.href && !status.handle) return json({ error: '先にプロフィールを共有してください。' }, 409);
        const current = status.page ?? NOAH_LINK_PAGE_DEFAULTS;
        let pinned = current.pinned.filter(key => key !== packageKey);
        if (included) {
          if (!deps.findPublishedAgent || !await deps.findPublishedAgent(packageKey)) return json({ error: '掲載中のAgentだけを載せられます。' }, 409);
          if (pinned.length >= NOAH_LINK_PINNED_LIMIT) return json({ error: '載せられるAgentは12個までです。' }, 409);
          pinned = [...pinned, packageKey];
        }
        return json({ ...await withPinned(await deps.sharing.updatePage(owner, revision, { ...current, pinned })), ownerScope });
      }
      const profile = await deps.loadProfile(owner);
      if (body.profileRevision !== profile.revision) return json({ error: 'プロフィールが変わりました。読み直してください。' }, 409);
      const card = { displayName: profile.fields.displayName?.trim() ?? '', avatar: profile.avatar };
      return json({ ...await withPinned(await deps.sharing.update(owner, revision, card)), ownerScope });
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: '公開リンクの管理にはサインインが必要です。' }, 401);
      if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
      return json({ error: 'プロフィールを共有できません。時間をおいてお試しください。' }, 503);
    }
  };
}
