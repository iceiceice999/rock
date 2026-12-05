import { noahIdentityFill } from '@/lib/noah-identity-fill-server';

// Apple・Google の画面からの戻り（form_post）。GET で来た時も、失敗として登録の画面へ戻す。
export async function POST(request: Request, context: { params: Promise<{ provider: string }> }) {
  return noahIdentityFill().callback(request, (await context.params).provider);
}
export const GET = POST;
