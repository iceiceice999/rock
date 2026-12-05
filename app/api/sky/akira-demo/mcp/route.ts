import { env } from 'cloudflare:workers';
import { akiraDemoMcp, akiraDemoSecret } from '@/lib/sky-akira-demo';

export async function POST(request: Request) {
  const secret = akiraDemoSecret(env as unknown as Record<string, unknown>);
  return secret ? akiraDemoMcp(request, secret) : new Response(null, { status: 404 });
}
