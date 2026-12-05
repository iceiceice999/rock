import { env } from 'cloudflare:workers';
import { NOAH_TOOL_API_HEADERS, noahToolClaimLicense, type NoahToolSalesEnv } from '@/lib/noah-tool-license';

/** 支払いが済んだ画面から、鍵を受け取る。?session_id= は、Stripe が支払った本人に渡す ID。 */
export async function GET(request: Request) {
  const reply = await noahToolClaimLicense({ sessionId: new URL(request.url).searchParams.get('session_id'), env: env as unknown as NoahToolSalesEnv });
  return Response.json(reply.body, { status: reply.status, headers: NOAH_TOOL_API_HEADERS });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: NOAH_TOOL_API_HEADERS });
}
