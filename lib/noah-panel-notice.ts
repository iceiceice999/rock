/**
 * ホームの知らせ（成果のタイムライン）に、終わりの 1 枚を付けるかの設定（R-eve-work-panels-08）。
 * この端末のブラウザの中だけに置き、サーバーへ送らない。仕事の事も、見た事も書かない。既定は付ける。
 * 画面外通知（lib/noah-push.ts）は中身の無い合図なので、この設定に関係なく、絵も場面も付かない。
 */
export const NOAH_PANEL_NOTICE_KEY = 'noah-panel-notice';
const listeners = new Set<() => void>();
let memory = true;
let onlyMemory = false;

export function noahPanelNoticeOn(): boolean {
  if (onlyMemory) return memory;
  try {
    const value = window.localStorage.getItem(NOAH_PANEL_NOTICE_KEY);
    if (value !== null) return value !== 'off';
  } catch { /* 保存を読めない時は、この画面を開いている間の値を使う。 */ }
  return memory;
}

export function noahPanelNoticeSubscribe(listener: () => void): () => void {
  listeners.add(listener);
  const read = (event: StorageEvent) => { if (!event.key || event.key === NOAH_PANEL_NOTICE_KEY) listener(); };
  window.addEventListener('storage', read);
  return () => { listeners.delete(listener); window.removeEventListener('storage', read); };
}

export function setNoahPanelNotice(on: boolean): void {
  memory = on;
  // 書けなかった時は、残っている古い値ではなく、本人が今選んだ方を使う（この画面を開いている間だけ）。
  try { window.localStorage.setItem(NOAH_PANEL_NOTICE_KEY, on ? 'on' : 'off'); onlyMemory = false; } catch { onlyMemory = true; }
  listeners.forEach((listener) => listener());
}
