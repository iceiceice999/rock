'use client';
import Link from 'next/link';
import { useNoahLocale } from './noah-locale';
import styles from './noah-service-shell.module.css';

/** 昭和の時だけ、殻の一番上に出す 1 行（作業票 280 の 2.3）。2027 の時は呼ばない（HTML に 1 字も足さない）。 */
export default function NoahEraBanner() {
  const { t } = useNoahLocale();
  return <p className={styles.eraBanner} data-noah-era-banner>
    <span>NOAH BASIC  640K</span>
    <span>{t('eSIM を入れると 2027 年の画面になります')}</span>
    <Link href="/noah/esim">［{t('くわしく')}］</Link>
  </p>;
}
