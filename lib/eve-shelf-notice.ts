/**
 * モデルの棚の設定が開いている事を、Eve の設計の画面へ知らせる形（R-eve-model-shelf-04）。
 *
 * 実行のモデルは、作る時にクラウドの側が棚から選ぶ（lib/eve-shelf-select.ts）。設計の画面は、その結果をまだ知らない。
 * だから「決めた順で 20B」と言い切らずに、「作る時に決まります」と出す。計算だけ。環境変数は、渡された物を読む。
 */
import { parseEveShelfFlags } from './eve-shelf-flags.ts';
import { parseEveShelfSelect } from './eve-shelf-select.ts';

/** sponsor は、掲載枠の提供元を優先する事があるか（EVE_SHELF_SPONSOR）。 */
export type EveShelfNotice = { sponsor: boolean };
/** 棚から選ぶ設定（EVE_SHELF_SELECT）が開いている時だけ返す。閉じている時は null。 */
export function eveShelfNotice(env: Record<string, string | undefined>): EveShelfNotice | null {
  return parseEveShelfSelect(env).select ? { sponsor: parseEveShelfFlags(env).sponsor } : null;
}
/** 届いた値を読む。形が違う時は undefined（閉じている物として扱う）。掲載枠の印は、分からない時は「優先する事がある」と知らせる側に倒す。 */
export function readEveShelfNotice(value: unknown): EveShelfNotice | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? { sponsor: (value as { sponsor?: unknown }).sponsor !== false } : undefined;
}
/** 実行のモデルが、作る時に決まる時の文。{model} は、今の標準のモデルの名前。 */
export const EVE_SHELF_PENDING_TEXT = '作る時に決まります。今の標準: {model}';
/** 掲載枠の提供元を優先し得る事の、1 行の知らせ。 */
export const EVE_SHELF_SPONSOR_TEXT = '作る時は、例題に通ったモデルの中で、掲載枠の提供元を優先する事があります。優先した時は、作ったAgentの画面で知らせます。';
