import { NoahAgentError } from './noah-agent-upload.ts';

/**
 * 会社が受け取った、計算資源の支援枠の残りと期限（R-company-credits-01、W-company-credits-4）。
 * 値は、運営が各社の請求の画面で見た数を、サーバーの設定 NOAH_COMPANY_CREDITS（JSON の配列）に書く。
 * 設定が空の間は、何も出さない。ここから外の会社へは、つながない。
 */
const companies = { cloudflare: 'Cloudflare', aws: 'AWS', azure: 'Azure' } as const;
type Company = keyof typeof companies;

/** 候補の数字。残りがこの割合を切ったら知らせる。 */
export const COMPANY_CREDITS_LOW_RATIO = 0.2;
/** 候補の数字。期限のこの日数前から知らせる。 */
export const COMPANY_CREDITS_EXPIRY_DAYS = 14;

export type NoahCompanyCredit = {
  company: Company; name: string; grantedUsd: number; usedUsd: number; remainingUsd: number;
  /** 使える最後の日（UTC の暦日） */
  expiresOn: string; daysLeft: number;
  /** 上の数を、請求の画面で確かめた日 */
  checkedOn: string;
  /** 枠が切れた時に、有料へ替わらず止まる事を確かめたか。確かめていない時は null */
  stopsAtEnd: boolean | null;
  low: boolean; expiry: 'ok' | 'soon' | 'expired';
};

const day = 86_400_000;
const invalid = () => new NoahAgentError('支援枠の設定を確認してください。', 503);

function dateOf(value: unknown): number {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) throw invalid();
  const at = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(at) || new Date(at).toISOString().slice(0, 10) !== value) throw invalid();
  return at;
}
function usd(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e9) throw invalid();
  return Math.round(value * 100) / 100;
}

/** 設定が空なら null。形の違う設定は、分かる所だけ出さずに、誤りとして知らせる。 */
export function noahCompanyCredits(configured: unknown, now = Date.now()): NoahCompanyCredit[] | null {
  if (configured === undefined || configured === null) return null;
  if (typeof configured !== 'string') throw invalid();
  if (!configured.trim()) return null;
  let rows: unknown;
  try { rows = JSON.parse(configured); } catch { throw invalid(); }
  if (!Array.isArray(rows)) throw invalid();
  const today = Math.floor(now / day) * day, seen = new Set<string>();
  return rows.map((row: Record<string, unknown> | null) => {
    if (!row || typeof row !== 'object' || typeof row.company !== 'string' || !Object.hasOwn(companies, row.company) || seen.has(row.company)) throw invalid();
    seen.add(row.company);
    const company = row.company as Company, grantedUsd = usd(row.grantedUsd), usedUsd = usd(row.usedUsd);
    const daysLeft = Math.round((dateOf(row.expiresOn) - today) / day);
    // 日本の日付は UTC より先に変わるので、1 日先までは今日として受ける。
    if (grantedUsd === 0 || dateOf(row.checkedOn) > today + day) throw invalid();
    if (row.stopsAtEnd !== undefined && row.stopsAtEnd !== null && typeof row.stopsAtEnd !== 'boolean') throw invalid();
    const remainingUsd = Math.max(0, Math.round((grantedUsd - usedUsd) * 100) / 100);
    return {
      company, name: companies[company], grantedUsd, usedUsd, remainingUsd,
      expiresOn: row.expiresOn as string, daysLeft, checkedOn: row.checkedOn as string,
      stopsAtEnd: (row.stopsAtEnd as boolean | null | undefined) ?? null,
      // セントの整数で比べる（小数の誤差で、ちょうどの割合の時に知らせが出ないようにする）。
      low: Math.round(remainingUsd * 100) < Math.round(grantedUsd * 100 * COMPANY_CREDITS_LOW_RATIO),
      expiry: daysLeft < 0 ? 'expired' : daysLeft <= COMPANY_CREDITS_EXPIRY_DAYS ? 'soon' : 'ok',
    };
  });
}
