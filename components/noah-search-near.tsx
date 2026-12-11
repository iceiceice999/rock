'use client';

import Link from 'next/link';
import { useNoahLocale } from './noah-locale';
import { noahSearchEveHref, noahSearchPainHref, noahSearchHandOver } from './noah-search-empty';
import { NOAH_WISH_EVE_KEY } from '@/lib/noah-wish-store';
import styles from './noah-search-empty.module.css';

/** A compact explanation shown above a partial/near search result. */
export default function NoahSearchNear({ query }: { query: string }) {
  const { t, locale } = useNoahLocale();
  const words = query.trim();
  if (!words) return null;
  return <div className={styles.empty} data-noah-search-near="">
    <p className={styles.title}>{t('「{query}」にぴったりの Agent は、まだありません。近い物を出しています。', { query: words })}</p>
    <div className={styles.actions}>
      <Link className={styles.recovery} href={noahSearchPainHref}>{t('困りごとから選ぶ')}</Link>
      <Link className={styles.recovery} href={noahSearchEveHref(locale)}
        onClick={() => noahSearchHandOver(NOAH_WISH_EVE_KEY, t('「{query}」に合う Agent を作りたいです。', { query: words }))}>
        {t('Eve に作ってもらう')}
      </Link>
    </div>
  </div>;
}
