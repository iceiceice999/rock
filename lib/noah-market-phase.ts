/**
 * 売り買いの段階（作業票 297。設計: docs/noah/memo-20261214-design.md の 4.1）。通信しない。
 * 本人（2026-12-14 の音声メモ）:「まだ今の状態で絶対やったら草コインぐらいのレベルになるよ。もっといいエージェントできてから。第2フェーズだね」。
 * 切り替え NOAH_MARKET_PHASE が '2' の時だけ第 2 段階。ほかの値と未設定は第 1 段階（既定で閉じる。開けるのは本人）。
 * 第 1 段階: チャートと見込みは見せる。買う操作は無い（入口は 409 market-phase）。持っている口を「手放す」操作は残す（誰も閉じ込めない）。
 * 名義の箱・Cabin の箱・予測リーグ・予測の賞の行は、詳細に描かない。応援（NoahSupportLine）は売り買いではないので、今のまま。
 */
export type NoahMarketPhase = 1 | 2;

/** 切り替えの値を段階にする。'2' の時だけ 2。 */
export function noahMarketPhase(value: unknown): NoahMarketPhase {
  return typeof value === 'string' && value.trim() === '2' ? 2 : 1;
}

/** 注文（口数。正は買う、負は手放す）が、その段階で通るか。第 1 段階は、手放す注文だけ。 */
export function noahMarketOrderAllowed(phase: NoahMarketPhase, quantity: number): boolean {
  return phase === 2 || quantity < 0;
}

/** 入口が第 1 段階の買う注文に返す符号（409）。 */
export const NOAH_MARKET_PHASE_ERROR = 'market-phase';
