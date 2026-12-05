import { env } from 'cloudflare:workers';
import { requestUser } from '@/lib/fund-store';
import { noahCloudRuntime } from '@/lib/noah-cloud-api';
import { noahCloudDigest } from '@/lib/noah-cloud-contract';
import { boundedNoahBody } from '@/lib/noah-bounded-body';
import { isTigerClaim, TIGER_DEVICE } from '@/lib/noah-tiger-reward';

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' };

async function reward(request: Request) {
  const url = new URL(request.url);
  const claim = request.method === 'POST';
  if (claim && request.headers.get('origin') !== url.origin) {
    return Response.json({ error: 'origin' }, { status: 403, headers });
  }
  try {
    const owner = await noahCloudDigest(await requestUser(request, { allowDeviceSession: false, allowEsimCloudIdentity: false }));
    const { NOAH_CLOUD_MODE, NOAH_CLOUD_URL, NOAH_CLOUD_KEY } = env as unknown as Record<string, string | undefined>;
    if (NOAH_CLOUD_MODE !== 'free' || !/^https:\/\/noah-free-cloud-agents\.[a-z0-9-]+\.workers\.dev$/u.test(NOAH_CLOUD_URL ?? '')) {
      return Response.json({ error: 'rewards_unavailable' }, { status: 503, headers });
    }
    let input: Record<string, unknown>;
    if (claim) {
      const play: unknown = await boundedNoahBody(request, 8192).then(bytes =>
        JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))).catch(() => null);
      if (!isTigerClaim(play)) return Response.json({ error: 'invalid_game' }, { status: 400, headers });
      input = { action: 'tiger-claim', claim: play };
    } else {
      const device = url.searchParams.get('device') ?? '';
      if (!TIGER_DEVICE.test(device)) return Response.json({ error: 'invalid_device' }, { status: 400, headers });
      input = { action: 'tiger-ticket', device };
    }
    const result = await noahCloudRuntime({ url: NOAH_CLOUD_URL, key: NOAH_CLOUD_KEY })({ ...input, owner });
    if (!claim && !result.ok) {
      await result.body?.cancel();
      return new Response(null, { status: 204, headers });
    }
    return new Response(result.body, { status: result.status, headers: { ...headers, 'Content-Type': 'application/json' } });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === 'UNAUTHORIZED';
    if (!claim && unauthorized) return new Response(null, { status: 204, headers });
    return Response.json({ error: unauthorized ? 'signin' : 'rewards_unavailable' }, { status: unauthorized ? 401 : 503, headers });
  }
}

export const GET = reward;
export const POST = reward;
