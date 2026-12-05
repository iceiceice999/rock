'use client';

import Link from 'next/link';
import { UserRound } from 'lucide-react';
import { useNoahLocale } from './noah-locale';
import styles from './noah-service-shell.module.css';

/** 右上のプロフィールの入口。残りの枠の円は、隣の NoahUsageRing が持つ（2026-12-04 に、この丸から分けた）。 */
export function NoahProfileLink({ href }: { href: string }) {
  const { t } = useNoahLocale();
  return <Link href={href} className={styles.gridAccount} aria-label={t('プロフィール')} title={t('プロフィール')}>
    <UserRound size={22} aria-hidden="true"/>
  </Link>;
}
