// /api/noah/profile/seal（作業票 292）。封をした書類を受けて置くだけ。読み戻す道は作らない。
// 返すのは、種類・国・期限・入れた日・渡した記録（項目の名前だけ）。番号・包んだ鍵は返さない。
import { NoahAgentError } from './noah-agent-upload.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';
import { profileBody } from './noah-profile-api.ts';
import { NOAH_PROFILE_SIGNED_IN_ONLY } from './noah-profile-contract.ts';
import { NOAH_SEAL_CONSENT_TEXT, NOAH_SEAL_CONSENT_VERSION, latestSealKey, sealFromBase64, type NoahSealPublicKey } from './noah-identity-seal.ts';
import type { NoahIdentitySealStore } from './noah-identity-seal-store.ts';

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });
/** 1 回に送れる大きさ。預かるのは文字だけなので、画像が入る大きさは受けない。 */
const MAX_BODY = 8192;
/** ブラウザだけの本人（Cookie の保存先）は、本人確認の書類を置けない（NOAH_PROFILE_SIGNED_IN_GROUPS の「本人確認」と同じ）。 */
const browserOnly = (user: string) => user.startsWith('noah-browser:');

export function createNoahIdentitySealApi(deps: { store: NoahIdentitySealStore; keys: NoahSealPublicKey[]; enabled: boolean; authenticate: (request: Request) => Promise<string>;
  /** 任せ方の「身分証」の段（R-noah-registration-agent-07）。任せ方が閉じている時・読めない時は「たずねる」。 */
  stage?: (owner: string) => Promise<string> }) {
  /** 設定が on・公開鍵が 1 つ以上・置き場所がある時だけ開く。 */
  const open = deps.enabled && deps.store.available && deps.keys.length > 0;
  async function state(user: string) {
    const key = latestSealKey(deps.keys)!;
    return {
      available: true, ownerScope: await ownerScopeFor(user), keys: [{ kid: key.kid, jwk: key.jwk }],
      consentVersion: NOAH_SEAL_CONSENT_VERSION, consentText: NOAH_SEAL_CONSENT_TEXT,
      seals: await deps.store.list(user), handovers: await deps.store.handovers.recent(user, 20),
      stage: await deps.stage?.(user).catch(() => 'ask') ?? 'ask',
      // 先に出しておいた、まだ使っていない許可（登録先と期限だけ。署名は返さない）。
      permits: await deps.store.permits.list(user),
    };
  }
  return async (request: Request): Promise<Response> => {
    try {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: '対応しない操作です。' }, 405);
      if (!open) return request.method === 'GET' ? json({ available: false }) : json({ error: '本人確認の書類の箱は準備中です。' }, 404);
      let user: string;
      try { user = await deps.authenticate(request); } catch { return json({ error: 'サインインしてください。' }, 401); }
      if (request.method === 'GET') return json(browserOnly(user) ? { available: false } : await state(user));
      if (request.headers.get('origin') !== new URL(request.url).origin) return json({ error: 'Noahの画面から操作してください。' }, 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== await ownerScopeFor(user)) return json({ error: 'アカウントが変わりました。画面を開き直してください。' }, 409);
      if (browserOnly(user)) return json({ error: NOAH_PROFILE_SIGNED_IN_ONLY }, 403);
      if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return json({ error: '入力の形式を確認してください。' }, 415);
      const body = await profileBody(request, MAX_BODY);
      const input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)) as Record<string, unknown> | null;
      if (!input || typeof input !== 'object' || Array.isArray(input)) return json({ error: '操作を確認してください。' }, 400);
      const shape: Record<string, string[]> = { begin: ['envelope', 'consentVersion'], part: ['sealId', 'name', 'data'], commit: ['sealId'], delete: ['sealId'], permit: ['sealId', 'destination', 'revision', 'permit'] };
      const keys = shape[String(input.action)];
      if (!keys || Object.keys(input).length !== keys.length + 1 || !keys.every(key => Object.hasOwn(input, key))) return json({ error: '操作を確認してください。' }, 400);
      if (input.action === 'begin') await deps.store.begin(user, input.envelope, input.consentVersion);
      if (input.action === 'part') {
        if (typeof input.data !== 'string') return json({ error: '部品を確認してください。' }, 400);
        let bytes: Uint8Array;
        try { bytes = sealFromBase64(input.data); } catch { return json({ error: '部品を確認してください。' }, 400); }
        await deps.store.part(user, input.sealId, input.name, bytes);
        return json({ ok: true });
      }
      if (input.action === 'commit') await deps.store.commit(user, input.sealId);
      if (input.action === 'delete') await deps.store.remove(user, input.sealId);
      if (input.action === 'permit') await deps.store.permit(user, { sealId: input.sealId, destination: input.destination, revision: input.revision, permit: input.permit });
      return json(await state(user));
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError || error instanceof TypeError) return json({ error: '入力を確認してください。' }, 400);
      return json({ error: '箱に接続できません。もう一度お試しください。' }, 503);
    }
  };
}
