export const PERSONAL_TEXT_INSPECTION_VERSION: 'spider-personal-text/1';
export const PERSONAL_TEXT_LIMIT: number;
export const PERSONAL_TEXT_MARKS: Readonly<{ name: string; contact: string; address: string; secret: string }>;
/** complete は、消した後の文での検知が 0 件の時だけ真。途中で止まった時は complete=false・text=null。 */
export function inspectPersonalText(value: unknown): { complete: boolean; findings: number; text: string | null };
