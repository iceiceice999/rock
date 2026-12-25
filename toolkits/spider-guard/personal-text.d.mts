export const PERSONAL_TEXT_INSPECTION_VERSION: 'spider-personal-text/1';
/** 1 回に検査する文の長さの上限（候補）。文字の形をそろえた後の長さにも当てる。 */
export const PERSONAL_TEXT_LIMIT: number;
export const PERSONAL_TEXT_MARKS: Readonly<{ name: string; contact: string; address: string; secret: string }>;
/**
 * 0 件は「この検査の式では 0 件」の意味。手がかり（敬称・見出し・助詞・メールなど）の無い氏名などは残る（限界の一覧は personal-text.mjs の頭）。
 * complete は、消した後の文での検知が 0 件の時だけ真。findings は、消した後の文に残った検知の件数。
 * 検知が残った時は complete=false で、text には残りのある文が入る（学習には使わない）。途中で止まった時は complete=false・findings=0・text=null。
 */
export function inspectPersonalText(value: unknown): { complete: boolean; findings: number; text: string | null };
