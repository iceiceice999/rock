/**
 * 拡張から Nöah の頁へ文を渡す（task 260。決まりの正本は docs/noah/spec-260-deep-bridge.md の 7 章）。
 * 裏側（右クリック「Nöah で奥を見る」）と、ポップアップ（「奥を見る」「これ不便」）の両方が使う。
 *
 * - 文は URL に載せない。開く URL は https://avoado.si/noah/pain#deep と /noah/pain だけ（入力文を付けない）。
 * - 文を置くのは、ブラウザを閉じると消える一時の置き場（chrome.storage.session の noah-handoff-v1）だけ。
 *   長く残る置き場（chrome.storage.local）には置かない。頁に入った橋（deep-bridge.js）が裏側に聞き、裏側が 1 回だけ読んで消す。
 * - 文を記録（console）に出さない。
 */
import { NOAH_HANDOFF_KEY, type NoahHandoffKind, noahHandoffPack, noahHandoffPath } from '../../../lib/noah-handoff.ts';
import { NOAH_PUBLIC_ORIGIN } from '../../../lib/noah-public-origin.ts';
import { chrome } from './chrome.ts';

/** 文を一時の置き場に置き、行き先の頁を新しいタブで開く。文が空・置けない・開けない時は false（置いた物は消す）。 */
export async function openNoahHandoff(kind: NoahHandoffKind, text: unknown): Promise<boolean> {
  const packed = noahHandoffPack(kind, text, Date.now());
  if (!packed) return false;
  try {
    await chrome.storage.session.set({ [NOAH_HANDOFF_KEY]: JSON.stringify(packed) });
    await chrome.tabs.create({ url: `${NOAH_PUBLIC_ORIGIN}${noahHandoffPath(kind)}`, active: true });
    return true;
  } catch {
    await chrome.storage.session.remove(NOAH_HANDOFF_KEY).catch(() => undefined);
    return false;
  }
}
