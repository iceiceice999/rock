import { env } from 'cloudflare:workers';
/**
 * 無料の画面を昭和にする切り替え（NOAH_ERA_SPLIT）。値が on の時だけ開く。既定は閉じていて、全員 2027（今の画面）。
 * 開くのは本人。読めない時（作る時に環境変数が無い等）は、閉じた物として扱う。
 */
export function noahEraSplitOpen(): boolean {
  try { return (env as unknown as Record<string, string | undefined>).NOAH_ERA_SPLIT === 'on'; } catch { return false; }
}
