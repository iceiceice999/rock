'use client';
import { noahManagementHref } from '@/lib/noah-management-routes';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useNoahLocale } from './noah-locale';
import NoahSchedules from './noah-schedules';
import NoahScamGuard from './noah-scam-guard';
import { NoahPortDayNews } from './noah-port-day-line';
import NoahStandingInbox from './noah-standing-inbox';
import NoahBunshinInbox from './noah-bunshin-inbox';
import NoahWorkList from './noah-work-list';
import NoahWorldImpact from './noah-world-impact';
import NoahWorkspaceInbox from './noah-workspace-inbox';
import styles from './noah-unified.module.css';
export default function NoahWorkPage({
  results = false,
  embedded = false,
  management = false,
  legacyResults,
  portDayNews = false,
}: {
  results?: boolean;
  embedded?: boolean;
  management?: boolean;
  legacyResults?: ReactNode;
  /** 寄港日の 1 行を置くか。サーバー側で、アキラ決済が開いていて、サインインしている時だけ真（lib/noah-port-day-server.ts）。 */
  portDayNews?: boolean;
}) {
  const { t } = useNoahLocale();
  const cloudActivity = embedded && management && !results;
  const Container = embedded ? 'section' : 'main';
  return (
    <Container
      className={styles.page}
      id={cloudActivity ? 'active-work' : undefined}
      aria-label={embedded && !cloudActivity ? t(results ? '成果' : '実行中') : undefined}
      aria-labelledby={cloudActivity ? 'active-work-title' : undefined}
    >
      {!embedded && (
        <header className={styles.heading}>
          <h1>{t(results ? '成果' : '実行中')}</h1>
        </header>
      )}
      {cloudActivity && (
        <header className={styles.heading}>
          <h2 id="active-work-title">{t('実行中のAgent')}</h2>
        </header>
      )}
      {!results && !management && <NoahWorldImpact />}
      {!results && <NoahScamGuard inbox />}
      {!results && <>{portDayNews && <NoahPortDayNews />}<NoahWorkspaceInbox management={management} /><NoahSchedules /><NoahStandingInbox /><NoahBunshinInbox /></>}
      <NoahWorkList
        ownerScope={null}
        refresh={0}
        only={results ? 'succeeded' : undefined}
        management={management}
        showEmpty
      />
      {results && (
        <details className={styles.meta}>
          <summary>{t('以前に保存した成果')}</summary>
          {legacyResults ?? (
            <Link href={management ? noahManagementHref('cloud', 'saved', { tab: 'results' }) : '/noah/saved?tab=results'}>
              {t('保存した成果を開く')}
            </Link>
          )}
        </details>
      )}
    </Container>
  );
}
