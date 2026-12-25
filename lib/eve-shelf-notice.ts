/**
 * モデルの棚の設定が開いている事を、Eve の設計の画面へ知らせる形（R-eve-model-shelf-04）。
 *
 * 実行のモデルは、作る時にクラウドの側が棚から選ぶ（lib/eve-shelf-select.ts）。設計の画面は、その結果をまだ知らない。
 * だから「決めた順で 20B」と言い切らずに、「作る時に決まります」と出す。計算だけ。環境変数は、渡された物を読む。
 * 掲載枠の提供元を先にする事があるという文は、設計の画面には出さない（本人の決定、2026-12-11。docs/noah/model-shelf-design-20261211.md の 8c）。
 * 本当に先にした時は、作った Agent の画面に、理由の行と札で出る（lib/eve-shelf-select.ts）。
 */
import type { EveShelfNotice } from './eve-shelf-select.ts';
export { eveShelfNotice, type EveShelfNotice } from './eve-shelf-select.ts';

/** 届いた値を読む。形が違う時は undefined（閉じている物として扱う）。掲載枠の印は、分からない時は true（画面の文には、今は使わない）。 */
export function readEveShelfNotice(value: unknown): EveShelfNotice | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? { sponsor: (value as { sponsor?: unknown }).sponsor !== false } : undefined;
}
/** 実行のモデルが、作る時に決まる時の文。{model} は、今の標準のモデルの名前。 */
export const EVE_SHELF_PENDING_TEXT = '作る時に決まります。今の標準: {model}';
