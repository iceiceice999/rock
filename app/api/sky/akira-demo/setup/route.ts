import { env } from 'cloudflare:workers';
import { akiraDemoSecret, seedAkiraDemo } from '@/lib/sky-akira-demo';
import { database } from '@/lib/fund-store';

export async function POST(request: Request) {
  const secret = akiraDemoSecret(env as unknown as Record<string, unknown>);
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return new Response(null, { status: 404 });
  const packageKey = await seedAkiraDemo(database());
  return Response.json({ packageKey }, { headers: { 'Cache-Control': 'no-store' } });
}
