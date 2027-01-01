import { env } from 'cloudflare:workers';
import { authorizeRemoteAiRequest, RemoteAiGuardError } from '@/lib/remote-ai-guard';
import { database } from '@/lib/fund-store';
import { ownerScopeFor } from '@/lib/owner-intent';
import { remoteAiPricingGateAccepted } from '@/lib/remote-ai-pricing-gate';
import {
  createEveLiveOnlineAnswer,
  eveLiveOnlineAvailability,
  EVE_LIVE_ONLINE_MAX_SDP_BYTES,
  parseEveLiveOnlineRequest,
  type EveLiveOnlineRuntime,
} from '@/lib/eve-live-online';

const headers = { 'Cache-Control': 'no-store' };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
type Runtime = EveLiveOnlineRuntime & { EVE_LIVE_ONLINE_ENABLED?: string };

async function owner(request: Request, route: string) {
  return authorizeRemoteAiRequest(request, route, database());
}

function availability(runtime: Runtime) {
  return eveLiveOnlineAvailability({
    pricingGateAccepted: remoteAiPricingGateAccepted(),
    operationAllowed: runtime.EVE_LIVE_ONLINE_ENABLED === 'true',
    runtime,
  });
}

async function boundedBody(request: Request, maxBytes: number): Promise<string | null> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

export async function GET(request: Request) {
  try {
    const user = await owner(request, 'eve-live-session-status');
    return json({ ...availability(env as unknown as Runtime), ownerScope: await ownerScopeFor(user) });
  } catch (error) {
    if (error instanceof RemoteAiGuardError)
      return json({ error: 'サインインして音声の利用状況を確認してください。' }, error.status);
    return json({ error: 'オンライン音声の利用状況を確認できませんでした。' }, 503);
  }
}

export async function POST(request: Request) {
  let user: string;
  try { user = await owner(request, 'eve-live-session'); }
  catch (error) {
    if (error instanceof RemoteAiGuardError)
      return json({ error: 'サインインしてから音声を開始してください。' }, error.status);
    return json({ error: 'オンライン音声を開始できません。' }, 503);
  }

  const currentScope = await ownerScopeFor(user);
  if (request.headers.get('X-Rock-Owner-Scope') !== currentScope)
    return json({ error: 'アカウントが変わりました。音声の利用状況を読み直してください。' }, 409);

  const length = Number(request.headers.get('content-length') ?? 0);
  if (Number.isFinite(length) && length > EVE_LIVE_ONLINE_MAX_SDP_BYTES + 1_024)
    return json({ error: 'WebRTCの接続情報が長すぎます。' }, 413);
  let body: unknown;
  try {
    const raw = await boundedBody(request, EVE_LIVE_ONLINE_MAX_SDP_BYTES + 1_024);
    if (raw === null) return json({ error: 'WebRTCの接続情報が長すぎるか読み取れません。' }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'WebRTCの接続情報を確認してください。' }, 400);
  }
  const input = parseEveLiveOnlineRequest(body);
  if (!input) return json({ error: '同意とWebRTCの接続情報を確認してください。' }, 400);

  const runtime = env as unknown as Runtime;
  const gate = availability(runtime);
  if (!gate.available)
    return json({ error: '料金・利用上限・運用許可を確認できるまでオンライン音声は使えません。', code: gate.reason }, 503);

  const answer = await createEveLiveOnlineAnswer(input.sdp, runtime.OPENAI_API_KEY ?? '');
  if (!answer) return json({ error: 'GPT-Liveの接続を開始できませんでした。設定と利用状況を確認してください。' }, 502);
  return json(answer, 201);
}
