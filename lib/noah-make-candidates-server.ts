/**
 * 確かめた型の一覧の口の、サーバーの側のつなぎ（W-eve-search-to-build-3）。環境変数と棚を読むのは、この file だけ。
 */
import { env } from 'cloudflare:workers';
import { requestUser } from './fund-store';
import { eveOneTapConfig } from './eve-one-tap-server';
import { createNoahMakeCandidatesApi } from './noah-make-candidates-api';
import type { NoahMakeTypeRow } from './noah-make-candidates';

/**
 * 確かめた型の棚を読む所。**つなぐのは、ここの 1 か所だけ。**
 * 棚（「人の負から Agent を割り出す」の W-3。lib/eve-need-types.ts の createEveNeedShelf）は、もうある。でも、まだつないでいない。だから今は、空の並びを返す
 * （画面は、今の「待つ」を出す）。棚には、鍵で 1 つ引く口だけがあり、並べて読む口が無い。型にも、名前・開く道筋・つなぐ物が無いため。
 * つなぐ時は、この関数の中で棚を読み、NoahMakeTypeRow の形（番号・名前・合わせる語・開く道筋・
 * つなぐ物・Jev の例題に通ったか・部品が今も使えるか）にして返す。本人の言葉・名前・個人の中身は、返さない。
 */
export async function noahMakeTypeShelf(): Promise<readonly NoahMakeTypeRow[]> {
  return [];
}

export function noahMakeCandidatesApi() {
  const config = env as unknown as Record<string, string | undefined>;
  return createNoahMakeCandidatesApi({
    open: eveOneTapConfig().ready,
    authenticate: requestUser,
    shelf: noahMakeTypeShelf,
    // 今すぐ動かせる無料のクラウドがある時だけ、「すぐ使える」の候補にする（app/api/noah/eve-chat/route.ts の available と同じ見方）。
    cloud: config.NOAH_CLOUD_MODE === 'free' && /^https:\/\/noah-free-cloud-agents\.[a-z0-9-]+\.workers\.dev$/.test(config.NOAH_CLOUD_URL ?? '') && (config.NOAH_CLOUD_KEY?.length ?? 0) >= 32,
  });
}
