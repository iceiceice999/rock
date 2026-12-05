'use client';

import Link from 'next/link';
import { useNoahLocale } from '@/components/noah-locale';
import styles from './terms.module.css';
import { ComputeSharingTermsDocument } from './compute-sharing/terms-document';

const revision = '2026-12-05';

export function TermsIndexPage() {
  const { t } = useNoahLocale();
  return <main className={styles.page}>
    <Link className={styles.back} href="/noah">{t('Noahへ戻る')}</Link>
    <header className={styles.hero}>
      <h1>{t('Noahの規約')}</h1>
    </header>
    <section aria-labelledby="noah-terms-list">
      <h2 id="noah-terms-list">{t('規約の一覧')}</h2>
      <ul className={styles.list}>
        <li><Link href="/noah/terms/compute-sharing">
          <strong>{t('計算共有の規約')}</strong>
          <small>{t('版 {version}', { version: revision })}</small>
        </Link></li>
      </ul>
    </section>
  </main>;
}

export function ComputeSharingTermsPage() {
  const { t } = useNoahLocale();
  return <main className={styles.page}>
    <Link className={styles.back} href="/noah/terms">{t('規約の一覧へ戻る')}</Link>
    <article className={styles.document}>
      <ComputeSharingTermsDocument />
    </article>
  </main>;
}
