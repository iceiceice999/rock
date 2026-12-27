/**
 * 「この Agent を作る」を 1 回押すと、作り終わるまで進む流れの設定（W-eve-search-to-build-1・4）。環境変数を読むのは、この file だけ。
 * - EVE_MAKE_ONE_TAP: 'true' の時だけ開く。既定は閉じる（今までどおり、相談の下書きで止まる）。開けるのは本人（AGENTS.md §6）。
 * - NOAH_IN_PLACE_EXTENSION_ID: 言葉を受け取ってよい、ただ 1 つの Chrome 拡張の番号（a〜p の 32 文字）。無い時は、拡張に聞かない。
 * - EVE_MAKE_READY: 'true' の時だけ、確かめた型の一覧を読んで「すぐ使える」「つなげば使える」を出す（W-eve-search-to-build-3）。
 *   EVE_MAKE_ONE_TAP も開いている時だけ効く。既定は閉じる。型が 20（候補）そろい、Jev に通ってから、本人が開ける（R-eve-search-to-build-09）。
 */
import { readNoahSetting } from './noah-setting-scope';
import { env } from 'cloudflare:workers';
import { noahInPlaceExtensionId } from './noah-in-place-make';

export function eveOneTapConfig(): { open: boolean; extensionId: string | null; ready: boolean } {
  try {
    const config = env as unknown as Record<string, string | undefined>;
    const open = config.EVE_MAKE_ONE_TAP === 'true';
    return { open, extensionId: open ? noahInPlaceExtensionId(config.NOAH_IN_PLACE_EXTENSION_ID) : null, ready: open && config.EVE_MAKE_READY === 'true' };
  } catch { return { open: false, extensionId: null, ready: false }; }
}

/**
 * 人ごとに読む形（入口と画面の殻で使う）。EVE_MAKE_ONE_TAP が `operator`・`owner-v1:…` の時は、その人だけに開く（lib/noah-setting-scope.ts）。
 * 閉じている時と、全員に開いている時（'true'）は、本人を読まない。読む要求は、限っている時だけ作る。
 */
export async function eveOneTapConfigFor(request: () => Request | Promise<Request>): Promise<ReturnType<typeof eveOneTapConfig>> {
  const all = eveOneTapConfig();
  if (all.open) return all;
  try {
    const config = env as unknown as Record<string, string | undefined>;
    if (!readNoahSetting(config.EVE_MAKE_ONE_TAP)) return all;
    const { noahSettingOpenFor } = await import('./noah-setting-server');
    if (!await noahSettingOpenFor(await request(), config.EVE_MAKE_ONE_TAP)) return all;
    return { open: true, extensionId: noahInPlaceExtensionId(config.NOAH_IN_PLACE_EXTENSION_ID), ready: config.EVE_MAKE_READY === 'true' };
  } catch { return all; }
}

/** 順番待ちから用意した型も、本人が選んで試せる。 */
export const eveNeedTypeTrialOpen = () => (env as unknown as { EVE_NEED_BUILDER?: string }).EVE_NEED_BUILDER === 'true';
