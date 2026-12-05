import { env } from 'cloudflare:workers';
import { NOAH_TOOL_API_HEADERS, noahToolPublicConfig, type NoahToolSalesEnv } from '@/lib/noah-tool-license';

/** 小さな道具の売る設定（値段の表示・買う行き先・販売者）。設定がそろうまでは { selling: false }。 */
export function GET(request: Request) {
  return Response.json(noahToolPublicConfig(env as unknown as NoahToolSalesEnv, new URL(request.url).origin), { headers: NOAH_TOOL_API_HEADERS });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: NOAH_TOOL_API_HEADERS });
}
