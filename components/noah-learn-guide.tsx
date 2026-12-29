'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import NoahHelp from '@/app/noah/learn/help';
import PrincetonGuide from '@/app/princeton/guide';
import { ComputeSharingTermsDocument } from '@/app/noah/terms/compute-sharing/terms-document';
import { useNoahLocale } from './noah-locale';
import NoahStoreGuide from './noah-store-guide';
import styles from './noah-storefront.module.css';

/** Open just the requested material below the guide rail. The rest of Learn stays mounted. */
export default function NoahLearnGuide({ guide }: { guide: string }) {
  const { t } = useNoahLocale();
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    // Shared help links can bring their own fragment. Wait for the lazy content before scrolling.
    const root = panel.current;
    if (!root) return;
    const id = window.location.hash.slice(1);
    const anchor = id ? document.getElementById(id) : null;
    const target = anchor && root.contains(anchor) && !anchor.hidden ? anchor : root;
    target.scrollIntoView?.({ block: 'start' });
    if (target !== root) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }, [guide]);

  const content = guide === 'help' ? <NoahHelp />
    : guide === 'princeton' ? <PrincetonGuide />
    : guide === 'compute-sharing' ? <ComputeSharingTermsDocument />
    : guide === 'claude-mcp' || guide === 'agent-gif' ? <NoahStoreGuide id={guide} embedded />
    : null;
  if (!content) return null;
  return <section ref={panel} className={styles.guidePanel} tabIndex={-1} aria-label={t('Noahガイド')} data-learn-guide={guide}>
    <div className={styles.guideBar}>
      <span>{t('学ぶ')}</span>
      <Link href="/noah/learn" scroll={false}><X size={18} aria-hidden="true"/>{t('閉じる')}</Link>
    </div>
    {content}
  </section>;
}
