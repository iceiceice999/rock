'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronRight, Languages } from 'lucide-react';
import {
  NOAH_PROFILE_APPEARANCE_CHANGED,
  noahCompanionImage,
  type NoahHeaderProfile,
} from '@/lib/noah-profile-contract';
import { NoahLanguageSelect, useNoahLocale } from './noah-locale';
import { noahAllowanceReset, noahAllowanceSummary, noahPrimaryAllowance } from './noah-allowance-view';
import { useNoahSurface } from './noah-surface-context';
import { NoahAllowanceDial, NOAH_USAGE_HREF } from './noah-usage-ring';
import styles from './noah-service-shell.module.css';

const noahIcon = '/brand/noah-icon-v2.png';

export function NoahAccountMenu({ profileHref, pathname, profileCurrent, usageCurrent, children }: {
  profileHref: string;
  pathname: string;
  profileCurrent?: boolean;
  usageCurrent?: boolean;
  children: ReactNode;
}) {
  const { t, locale } = useNoahLocale();
  const menuId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [profile, setProfile] = useState<NoahHeaderProfile | null>(null);
  const state = useNoahSurface()?.allowances;
  const primary = state?.status === 'ready' ? noahPrimaryAllowance(state.allowances) : null;

  useEffect(() => {
    let request: AbortController | undefined;
    function refresh() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      void fetch('/api/noah/profile?view=appearance', { cache: 'no-store', signal: controller.signal })
        .then(async response => response.ok ? await response.json() as NoahHeaderProfile : null)
        .then(data => { if (!controller.signal.aborted) setProfile(data); })
        .catch(() => { if (!controller.signal.aborted) setProfile(null); });
    }
    function visibility() {
      if (document.hidden) { request?.abort(); setProfile(null); }
      else refresh();
    }
    refresh();
    window.addEventListener(NOAH_PROFILE_APPEARANCE_CHANGED, refresh);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      request?.abort();
      window.removeEventListener(NOAH_PROFILE_APPEARANCE_CHANGED, refresh);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [pathname]);

  const companion = noahCompanionImage(profile?.characterId);
  const image = profile?.avatar ?? companion ?? noahIcon;
  const isCompanion = !profile?.avatar && !!companion;
  const when = state?.status === 'ready' ? { now: state.checkedAt } : undefined;
  const summary = primary && when ? noahAllowanceSummary(primary, t, locale, when) : null;
  const reset = primary && when ? noahAllowanceReset(primary, t, locale, when) : null;
  useEffect(() => {
    const menu = panel.current;
    if (!menu) return;
    const closeOnLink = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a[href]')) menu.hidePopover();
    };
    menu.addEventListener('click', closeOnLink);
    return () => menu.removeEventListener('click', closeOnLink);
  }, []);

  return <>
    <button type="button" className={styles.accountTrigger} popoverTarget={menuId}
      aria-label={t('メニュー')} title={summary ?? t('アカウントメニュー')}>
      {primary && <NoahAllowanceDial allowance={primary} showDot={false} />}
      <AccountPhoto src={image} companion={isCompanion} />
    </button>
    <div ref={panel} id={menuId} popover="auto" className={styles.gridMenuPanel}
      aria-label={t('アカウントメニュー')}>
      <Link href={profileHref} prefetch={false} className={styles.accountIdentity} aria-current={profileCurrent ? 'page' : undefined}>
        <AccountPhoto src={image} companion={isCompanion} />
        <span>
          {profile?.displayName && <strong dir="auto">{profile.displayName}</strong>}
          <span>{t('プロフィール')}</span>
        </span>
        <ChevronRight size={17} aria-hidden="true" />
      </Link>
      <Link href={NOAH_USAGE_HREF} prefetch={false} className={styles.accountUsage} aria-current={usageCurrent ? 'page' : undefined}>
        <span>
          <strong>{summary ?? t('利用状況')}</strong>
          {reset && <small>{reset}</small>}
        </span>
        <ChevronRight size={17} aria-hidden="true" />
      </Link>
      <nav aria-label={t('メインメニュー')}>{children}</nav>
      <label className={styles.accountLanguage}>
        <Languages size={19} aria-hidden="true" />
        <span>{t('言語')}</span>
        <NoahLanguageSelect className={styles.accountLanguageSelect} />
      </label>
    </div>
  </>;
}

function AccountPhoto({ src, companion }: { src: string; companion: boolean }) {
  // oxlint-disable-next-line next/no-img-element -- The owner photo is a bounded JPEG data URL.
  return <img className={styles.accountPhoto} src={src} data-companion={companion || undefined} width={26} height={26} alt="" />;
}
