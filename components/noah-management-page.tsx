'use client';
/* oxlint-disable next/no-html-link-for-pages -- Leaving Agent engineering must trigger its unsaved-changes prompt. */
import { useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { BarChart3 } from 'lucide-react';
import { noahManagementGroups, noahProfileCloudItems, type NoahManagementGroup, type NoahManagementView, type NoahProfileCloudView } from './noah-management-groups';
import { noahManagementHref, noahOwnerManagementItems } from '@/lib/noah-management-routes';
import { useNoahLocale } from './noah-locale';
import { NoahRevenuePackMenuItem } from './noah-revenue-pack';
import styles from './noah-management.module.css';

// Keep the active link in the tab strip without moving an anchored content panel.
function revealTab(link: HTMLAnchorElement | null) {
  const strip = link?.parentElement;
  if (!link || !strip || strip.scrollWidth <= strip.clientWidth) return;
  const tab = link.getBoundingClientRect();
  const nav = strip.getBoundingClientRect();
  if (tab.left < nav.left) strip.scrollBy(tab.left - nav.left, 0);
  else if (tab.right > nav.right) strip.scrollBy(tab.right - nav.right, 0);
}

export default function NoahManagementPage({ groupId, view, showOwnerNav = false, children }: {
  groupId: NoahManagementGroup['id'];
  view: NoahManagementView;
  showOwnerNav?: boolean;
  children: ReactNode;
}) {
  const { t } = useNoahLocale();
  const group = noahManagementGroups.find(candidate => candidate.id === groupId)!;
  const { Icon, label, items } = group;
  const title = t(label);
  useEffect(() => {
    const previousTitle = document.title;
    const localizedTitle = `${title} — Noah`;
    document.title = localizedTitle;
    return () => {
      if (document.title === localizedTitle) document.title = previousTitle;
    };
  }, [title]);
  return <section className={styles.page} aria-labelledby="noah-management-title">
    <header className={styles.heading}>
      <Icon size={26} aria-hidden="true" />
      <h1 id="noah-management-title">{title}</h1>
    </header>
    <ManagementTabs groupId={groupId} view={view} items={items} label={t('管理項目')} />
    {showOwnerNav && <ManagementTabs groupId={groupId} view={view} items={noahOwnerManagementItems}
      label={t('Agent管理')} owner />}
    <div className={styles.panel} data-management-view={view}>{children}</div>
  </section>;
}

function ManagementTabs({ groupId, view, items, label, owner = false, profile = false }: {
  groupId: NoahManagementGroup['id'];
  view: NoahManagementView;
  items: readonly (readonly [NoahManagementView, string])[];
  label: string;
  owner?: boolean;
  profile?: boolean;
}) {
  const { t } = useNoahLocale();
  const editingAgent = view === 'publish';
  return <nav className={styles.tabs} data-agent-tabs={owner || undefined} aria-label={label}>
    {items.map(([key, title]) => {
      const href = profile ? noahManagementHref('cloud', 'profile', { cloud: key }) + '#profile-cloud' : noahManagementHref(groupId, key);
      const current = view === key ? 'page' : undefined;
      const ref = current && owner ? revealTab : undefined;
      return editingAgent
        ? <a key={key} href={href} ref={ref} aria-current={current}>{t(title)}</a>
        : <Link key={key} href={href} ref={ref} aria-current={current} scroll={false} prefetch={false}>{t(title)}</Link>;
    })}
    {owner && <NoahRevenuePackMenuItem href={noahManagementHref('cloud', 'revenue')}
      current={view === 'revenue'} editingAgent={editingAgent} activeRef={view === 'revenue' ? revealTab : undefined} />}
  </nav>;
}

export function NoahProfileCloud({ view, children }: { view: NoahProfileCloudView; children: ReactNode }) {
  const { t } = useNoahLocale();
  const label = t('利用状況・クラウド');
  return <section className={styles.profileCloud} id="profile-cloud" aria-labelledby="profile-cloud-title">
    <header className={styles.heading}>
      <BarChart3 size={22} aria-hidden="true" />
      <h2 id="profile-cloud-title">{label}</h2>
    </header>
    <ManagementTabs groupId="cloud" view={view} items={noahProfileCloudItems} label={label} profile />
    <div className={styles.panel} data-management-view={view}>{children}</div>
  </section>;
}

export function NoahProfileOwnerNavigation() {
  const { t } = useNoahLocale();
  return <ManagementTabs groupId="cloud" view="profile" items={noahOwnerManagementItems} label={t('Agent管理')} owner />;
}

export function NoahManagementSignIn({ href }: { href: string }) {
  const { t } = useNoahLocale();
  return <section className={styles.status}>
    <h2>{t('サインインして続ける')}</h2>
    <Link href={href}>{t('サインイン')}</Link>
  </section>;
}
