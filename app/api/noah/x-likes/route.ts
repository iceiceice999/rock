import { env } from 'cloudflare:workers';
import { database, requestUser } from '@/lib/fund-store';
import { body, json } from '@/lib/operations-api';
import { XAccountError } from '@/lib/sky-x-account';
import { xLikesService } from '@/lib/noah-x-likes-service';

function message(code: string) {
  return ({
    'setup-required': 'Xのいいね連携はまだ準備中です。',
    'consent-required': 'Xのいいねを読む追加許可を確認してください。',
    'reconnect-required': 'Xへの接続が切れています。先にXをつなぎ直してください。',
    'provider-budget-required': 'X側の利用枠を確認してください。',
    'invalid-response': 'Xからの応答を確認できませんでした。',
  } as Record<string, string>)[code] ?? 'Xのいいね連携を確認できません。';
}

async function handle(request: Request, method: 'GET' | 'POST' | 'DELETE') {
  try {
    const owner = await requestUser(request);
    const origin = new URL(request.url).origin;
    if (method !== 'GET' && request.headers.get('origin') !== origin)
      return json({ error: 'このNoahから操作してください。' }, 403);
    const service = xLikesService(
      database(),
      owner,
      env as unknown as Record<string, unknown>,
      origin,
    );
    if (method === 'GET')
      return json({ ...(await service.status()), jobs: await service.jobs() });
    if (method === 'DELETE') return json(await service.stop());
    const value = await body(request);
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      Object.keys(value).some((key) => !['action', 'consent'].includes(key))
    )
      return json({ error: '操作を確認してください。' }, 400);
    const input = value as Record<string, unknown>;
    if (input.action !== 'begin')
      return json({ error: '操作を確認してください。' }, 400);
    return json(await service.begin(input.consent), 202);
  } catch (error) {
    if (error instanceof XAccountError)
      return json({ error: message(error.code), code: error.code, retryAt: error.retryAt }, error.status);
    if (error instanceof Error && error.message === 'UNAUTHORIZED')
      return json({ error: 'Noahにサインインしてください。' }, 401);
    return json({ error: 'Xのいいね連携を確認できません。' }, 503);
  }
}

export const GET = (request: Request) => handle(request, 'GET');
export const POST = (request: Request) => handle(request, 'POST');
export const DELETE = (request: Request) => handle(request, 'DELETE');

