import { env, waitUntil } from 'cloudflare:workers';
import { database } from '@/lib/fund-store';
import { xCrcResponse, verifyXWebhookSignature } from '@/lib/noah-x-likes';
import { xLikesService } from '@/lib/noah-x-likes-service';

const json = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });

function secret() {
  const config = env as unknown as Record<string, unknown>;
  return typeof config.NOAH_X_LIKES_CLIENT_SECRET === 'string'
    ? config.NOAH_X_LIKES_CLIENT_SECRET
    : typeof config.SKY_X_OAUTH_CLIENT_SECRET === 'string'
      ? config.SKY_X_OAUTH_CLIENT_SECRET
      : '';
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const tokens = url.searchParams.getAll('crc_token');
  const nonce = url.searchParams.getAll('nonce');
  if (tokens.length !== 1 || nonce.length !== 1 || !/^[A-Za-z0-9_-]{48}$/u.test(tokens[0]) || !/^[A-Za-z0-9_-]{1,200}$/u.test(nonce[0]))
    return json({ error: 'invalid-crc' }, 400);
  try {
    return json({ response_token: await xCrcResponse(secret(), tokens[0]) });
  } catch {
    return json({ error: 'crc-unavailable' }, 503);
  }
}

export async function POST(request: Request) {
  const raw = new Uint8Array(await request.arrayBuffer());
  if (!(await verifyXWebhookSignature(secret(), raw, request.headers.get('x-twitter-webhooks-signature-oauth2'))))
    return json({ error: 'invalid-signature' }, 401);
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return json({ error: 'invalid-json' }, 400);
  }
  const db = database();
  const owners = await db.prepare("SELECT owner_id FROM noah_x_like_subscriptions WHERE status='active'").all<{ owner_id: string }>();
  const work = owners.results.map(async ({ owner_id }) => {
    const service = xLikesService(db, owner_id, env as unknown as Record<string, unknown>, new URL(request.url).origin);
    return service.recordWebhook(value);
  });
  const results = await Promise.all(work);
  // The insert is durable before the acknowledgement. Reading/routing is kept
  // off the ten-second webhook path and remains disabled until explicitly enabled.
  waitUntil(Promise.all(owners.results.map(({ owner_id }) => xLikesService(db, owner_id, env as unknown as Record<string, unknown>, new URL(request.url).origin).tick())).catch(() => undefined));
  return json({ accepted: results.some((result) => result.accepted) });
}

