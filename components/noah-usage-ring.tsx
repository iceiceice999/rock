'use client';

import type { NoahAllowance } from '@/lib/noah-allowance';
import { noahManagementHref } from '@/lib/noah-management-routes';
import { noahAllowanceLeft, noahAllowanceTone } from './noah-allowance-view';
import styles from './noah-service-shell.module.css';

/** 円を押した時の行き先: 利用状況・クラウドの管理画面の「残りの枠」（2026-12-04 本人指示「押したら管理画面に行く」）。 */
export const NOAH_USAGE_HREF = `${noahManagementHref('cloud', 'usage')}#noah-allowances`;

/**
 * 残りを示す円（12 時の位置から時計回りに、残っている分だけ線を引く）。右上の小さい円と、利用状況の画面の大きい円で同じ物を使う。
 * figure を付けると、円の中に残り（割合・個数）を書く。
 */
export function NoahAllowanceDial({ allowance, figure, className, showDot = true }: { allowance: NoahAllowance; figure?: string; className?: string; showDot?: boolean }) {
  const left = noahAllowanceLeft(allowance);
  return <svg className={[styles.usageDial, className].filter(Boolean).join(' ')} viewBox="0 0 36 36" data-tone={noahAllowanceTone(allowance)} aria-hidden="true">
    <circle className={styles.usageDialTrack} cx="18" cy="18" r="15" />
    {left > 0 && <circle className={styles.usageDialFill} cx="18" cy="18" r="15" pathLength="100" strokeDasharray={`${left * 100} 100`} transform="rotate(-90 18 18)" />}
    {figure === undefined
      ? showDot && <circle className={styles.usageDialDot} cx="18" cy="18" r="3.5" />
      : <text className={styles.usageDialFigure} x="18" y="18" textAnchor="middle" dominantBaseline="central">{figure}</text>}
  </svg>;
}
