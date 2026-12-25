'use client';

import Link from 'next/link';
import { useNoahLocale } from './noah-locale';
import { NoahSearchMakeOffer, noahSearchPainHref } from './noah-search-empty';
import styles from './noah-search-empty.module.css';

/** A compact explanation shown above a partial/near search result. */
export default function NoahSearchNear({ query, ownerScope }: { query: string; ownerScope?: string | null }) {
  const { t } = useNoahLocale();
  const words = query.trim();
  if (!words) return null;
  return <div className={styles.empty} data-noah-search-near="">
    <p className={styles.title}>{t('「{query}」にぴったりの Agent は、まだありません。近い物を出しています。', { query: words })}</p>
    <NoahSearchMakeOffer words={words} compact ownerScope={ownerScope} />
    <div className={styles.actions}>
      <Link className={styles.recovery} href={noahSearchPainHref}>{t('困りごとから選ぶ')}</Link>
    </div>
  </div>;
}
