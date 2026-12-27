import { env } from 'cloudflare:workers';
import { noahSettingOpenFor, noahSettingOpenForOwner, noahSettingOpenForSome } from './noah-setting-server';
import { requestUser } from './fund-store';
import { NoahAgentError } from './noah-agent-upload';
import { boundedNoahBody } from './noah-bounded-body';
import { noahRewardLensStore } from './noah-reward-lens-store';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent';

const config = () => env as unknown as { NOAH_REWARD_LENS?: string; DB?: D1Database };
/** だれかに開いているか。人ごとの確かめは、入口と順番の読み取りがする。 */
export const noahRewardLensOpen = () => noahSettingOpenForSome(config().NOAH_REWARD_LENS) && !!config().DB;
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization' } });

export async function noahRewardOrder(owner: string, db: D1Database) {
  if (!noahRewardLensOpen() || !await noahSettingOpenForOwner(owner, config().NOAH_REWARD_LENS)) return null;
  const view = await noahRewardLensStore(db).view(owner);
  return { setId: view.selected.id, ids: view.ranked.slice(0, 20).map(item => item.id) };
}

export async function noahRewardLensRequest(request: Request) {
  const { DB } = config();
  if (!DB || !await noahSettingOpenFor(request, config().NOAH_REWARD_LENS)) return request.method === 'GET' ? json({ open: false }) : json({ error: 'not_found' }, 404);
  try {
    const owner = await requestUser(request);
    const ownerScope = await ownerScopeFor(owner);
    const store = noahRewardLensStore(DB);
    if (request.method === 'POST') {
      if (request.headers.get('origin') !== new URL(request.url).origin || request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: '同じNoahから操作してください。' }, 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) return json({ error: 'アカウントが変わりました。' }, 409);
      if (!/^application\/json(?:;|$)/iu.test(request.headers.get('content-type') ?? '')) return json({ error: 'JSONで操作してください。' }, 415);
      const body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, 4096)));
      if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: '操作を確認してください。' }, 400);
      if (!(await store.change(owner, body))) return json({ error: '組の内容、版、保存数を確認してください。' }, 409);
    }
    const view = await store.view(owner);
    return json({ ...view, open: true, ownerScope, ranked: view.ranked.slice(0, 10) });
  } catch (error) {
    const status = error instanceof NoahAgentError ? error.status : error instanceof SyntaxError || error instanceof TypeError ? 400 : error instanceof Error && error.message === 'UNAUTHORIZED' ? 401 : 503;
    return json({ error: '見方の組を読み込めませんでした。' }, status);
  }
}
