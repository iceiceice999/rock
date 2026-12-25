/**
 * 合う物が無い負を頼んだ後に、本人の画面へ出す文と形（W-eve-need-resolution-1・2・9）。
 * 画面（components/noah-need-panel.tsx）とサーバーの両方が読む。通信も保存も時計も持たない。
 */

/** 頼んだ直後の 1 文。作る処理が閉じている間は、作ると言わない（R-eve-need-resolution-02）。 */
export function eveNeedSentText(mode: 'building' | 'manual'): string {
  return mode === 'building'
    ? 'Eveに頼みました。試運転まで作り、使い始める前に確認してもらいます。'
    : '頼みを受け付けました。まだ自動では作れません。今すぐ作る時は、Eve の画面で続けられます。';
}
