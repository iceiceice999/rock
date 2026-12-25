/**
 * 「手放す物を見分ける」の詳細を Noah に出すか。既定は閉じている。開けるのは本人（W-noah-letting-go、開け方）。
 * 開ける前に、本人の Mac で受入（作業票 370）を通す。
 *
 * @param {Record<string, unknown>} env  Worker の設定（cloudflare:workers の env）
 */
export function lettingGoOpen(env) {
  return env?.NOAH_LETTING_GO_ENABLED === '1';
}
