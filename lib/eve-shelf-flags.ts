/**
 * Eve のモデルの棚と、工程 1 件の値段の設定（環境変数）を読む（task 245。設計: docs/noah/model-shelf-design-20261211.md の 8.1）。
 *
 * 全部が既定で閉。値の形が違う時は、閉じた側に倒し、warnings に書く。
 * 環境変数そのものを読むのは lib/*-server.ts だけ。ここは、渡された値を解釈する純関数（lib/noah-flags.ts と同じ形）。
 * 開けるのは本人（AGENTS.md §6）。
 * 棚の柵（品質の幅と実費の上限）を切る設定は作らない（設計書 2.4）。
 */

export type EveShelfFlags = {
  /** EVE_STEP_PRICE: 工程 1 件の値段にする工程の名前。既定は空（どの工程も今のまま）。 */
  stepPriceSteps: string[];
  /** EVE_STEP_PRICE_SHADOW: 請求は変えず、裏で工程 1 件の値段を計算して残す。 */
  stepPriceShadow: boolean;
  /** EVE_SHELF_SPONSOR: 掲載の段を、選ぶ順の 4 段目に入れる。 */
  sponsor: boolean;
  /** 読めなかった値の説明。運営の画面に出す。 */
  warnings: string[];
};

const STEP_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function parseEveShelfFlags(env: Record<string, string | undefined>): EveShelfFlags {
  const warnings: string[] = [];
  for (const name of ['EVE_STEP_PRICE_SHADOW', 'EVE_SHELF_SPONSOR']) {
    const value = env[name];
    if (value !== undefined && value !== '' && value !== 'true' && value !== 'false') warnings.push(`${name} は true か false です。閉じた物として扱います。`);
  }
  const steps: string[] = [];
  for (const part of (env.EVE_STEP_PRICE ?? '').split(',')) {
    const name = part.trim();
    if (name === '') continue;
    if (!STEP_NAME.test(name)) {
      warnings.push(`EVE_STEP_PRICE の「${name.slice(0, 64)}」は、工程の名前の形（小文字の英数字とハイフン、64 文字まで）ではありません。外しました。`);
      continue;
    }
    if (!steps.includes(name)) steps.push(name);
  }
  return {
    stepPriceSteps: steps,
    stepPriceShadow: env.EVE_STEP_PRICE_SHADOW === 'true',
    sponsor: env.EVE_SHELF_SPONSOR === 'true',
    warnings,
  };
}
