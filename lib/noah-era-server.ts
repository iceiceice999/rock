import { env } from 'cloudflare:workers';
import { headers } from 'next/headers';
import { requestUser } from './fund-store';
import { noahPlanSource } from './noah-plan-server';
/**
 * 無料の画面を昭和にする切り替え（NOAH_ERA_SPLIT）。値が on の時だけ開く。既定は閉じていて、全員 2027（今の画面）。
 * 開くのは本人。読めない時（作る時に環境変数が無い等）は、閉じた物として扱う。
 */
export function noahEraSplitOpen(): boolean {
  try { return (env as unknown as Record<string, string | undefined>).NOAH_ERA_SPLIT === 'on'; } catch { return false; }
}

/**
 * 今の人が有料（eSIM の人）か（作業票 280 の 2.1。読み方は作業票 279 の lib/noah-plan-server.ts の noahPlanSource）。
 * 切り替えが開いている時だけ、app/noah/layout.tsx が呼ぶ（閉じている間は、要求の見出しも台帳も読まない）。
 * サインインしていない・読めない・分からない（null）時は、無料として扱う（false）。
 */
export async function noahEraPaid(): Promise<boolean> {
  try {
    const config = env as unknown as Record<string, string | undefined>;
    const owner = await requestUser(new Request('https://avoado.si/noah', { headers: await headers() }));
    return (await noahPlanSource(config)(owner)) === true;
  } catch { return false; }
}
