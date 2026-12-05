import { NoahAgentError } from './noah-agent-upload.ts';
import { profileBody } from './noah-profile-api.ts';
import type { NoahProfile } from './noah-profile-contract.ts';
import type { createNoahProfileSharing } from './noah-profile-sharing.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';

type Dependencies = {
  authenticate: (request: Request) => Promise<string>;
  sharing: ReturnType<typeof createNoahProfileSharing>;
  loadProfile: (owner: string) => Promise<NoahProfile>;
};

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: {
  'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
} });

export function createNoahProfileSharingApi(deps: Dependencies) {
  return async (request: Request) => {
    try {
      const owner = await deps.authenticate(request);
      const ownerScope = await ownerScopeFor(owner);
      if (request.method === 'GET') return json({ ...await deps.sharing.status(owner), ownerScope });
      if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
      if (request.headers.get('origin') !== new URL(request.url).origin || request.headers.get('sec-fetch-site') === 'cross-site')
        return json({ error: 'Noahの画面から操作してください。' }, 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope)
        return json({ error: 'アカウントが変わりました。読み直してください。' }, 409);
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return json({ error: '入力形式を確認してください。' }, 415);
      const body = JSON.parse(new TextDecoder().decode(await profileBody(request, 512))) as Record<string, unknown> | null;
      if (!body || !Number.isSafeInteger(body.revision) || (body.action !== 'publish' && body.action !== 'unpublish') ||
          Object.keys(body).some(key => !['action', 'revision', 'profileRevision'].includes(key)))
        return json({ error: '共有設定を確認してください。' }, 400);
      if (body.action === 'unpublish') return json({ ...await deps.sharing.update(owner, Number(body.revision), null), ownerScope });
      const profile = await deps.loadProfile(owner);
      if (body.profileRevision !== profile.revision) return json({ error: 'プロフィールが変わりました。読み直してください。' }, 409);
      const card = { displayName: profile.fields.displayName?.trim() ?? '', avatar: profile.avatar };
      return json({ ...await deps.sharing.update(owner, Number(body.revision), card), ownerScope });
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: '公開リンクの管理にはサインインが必要です。' }, 401);
      if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
      return json({ error: 'プロフィールを共有できません。時間をおいてお試しください。' }, 503);
    }
  };
}
