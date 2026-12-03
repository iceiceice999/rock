import { env } from 'cloudflare:workers';
import { NOAH_TOOL_API_HEADERS, noahToolVerifyLicense, type NoahToolSalesEnv } from '@/lib/noah-tool-license';

/** 道具から届いた鍵を確かめる。受け取るのは { product, key } だけ。本文は 1 KiB まで。 */
export async function POST(request: Request) {
  let input: { product?: unknown; key?: unknown } = {};
  try {
    const raw = await request.text();
    if (raw.length > 1024) return Response.json({ valid: false, reason: 'format' }, { status: 413, headers: NOAH_TOOL_API_HEADERS });
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) input = parsed as typeof input;
  } catch {
    return Response.json({ valid: false, reason: 'format' }, { status: 400, headers: NOAH_TOOL_API_HEADERS });
  }
  const reply = await noahToolVerifyLicense({ product: input.product, key: input.key, env: env as unknown as NoahToolSalesEnv });
  return Response.json(reply.body, { status: reply.status, headers: NOAH_TOOL_API_HEADERS });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: NOAH_TOOL_API_HEADERS });
}
