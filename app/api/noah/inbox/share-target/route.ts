// Service Worker がまだ有効でない初回共有のフォールバック。本文は保存しない。
export const dynamic = 'force-dynamic';
export function POST(request: Request) {
  return new Response(null, { status: 303, headers: { Location: `${new URL(request.url).origin}/noah/inbox?shared=retry`, 'Cache-Control': 'no-store' } });
}
