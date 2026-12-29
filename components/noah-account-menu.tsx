'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronRight, CircleHelp, Database, Inbox, Languages, MessageSquareReply, RadioTower } from 'lucide-react';
import {
  NOAH_PROFILE_APPEARANCE_CHANGED,
  noahCompanionImage,
  type NoahHeaderProfile,
} from '@/lib/noah-profile-contract';
import { NoahLanguageSelect, useNoahLocale } from './noah-locale';
import { NOAH_ALLOWANCE_TEXT, noahAllowanceLeft, noahAllowancePercent, noahAllowanceSummary, noahPrimaryAllowance } from './noah-allowance-view';
import { useNoahSurface } from './noah-surface-context';
import { NoahAllowanceDial, NOAH_USAGE_HREF } from './noah-usage-ring';
import { useNoahBrowserReady } from './noah-browser-ready';
import styles from './noah-service-shell.module.css';

const noahIcon = '/brand/noah-icon-v2.png';
const NEURON_DOT_COUNT = 33;

export function NoahAccountMenu({ eveChat, profileHref, pathname, profileCurrent, usageCurrent, children }: {
  eveChat?: boolean;
  profileHref: string;
  pathname: string;
  profileCurrent?: boolean;
  usageCurrent?: boolean;
  children: ReactNode;
}) {
  const { t, locale } = useNoahLocale();
  const menuId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const button = trigger.current;
    const menu = panel.current;
    if (!eveChat || !button || !menu || !menu.showPopover) return;

    const desktop = window.matchMedia('(min-width: 768px) and (any-hover: hover)');
    let timer: number | undefined;
    const cancelClose = () => window.clearTimeout(timer);
    const enter = (event: PointerEvent) => {
      cancelClose();
      if (event.pointerType === 'mouse' && desktop.matches && !menu.matches(':popover-open')) {
        menu.showPopover();
      }
    };
    const leave = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || !desktop.matches) return;
      cancelClose();
      // Allow diagonal travel across the small gap between the mark and the panel.
      timer = window.setTimeout(() => {
        if (!button.matches(':hover') && !menu.matches(':hover')) menu.hidePopover();
      }, 90);
    };
    const reset = () => { cancelClose(); menu.hidePopover(); };
    button.addEventListener('pointerenter', enter);
    menu.addEventListener('pointerenter', cancelClose);
    button.addEventListener('pointerleave', leave);
    menu.addEventListener('pointerleave', leave);
    desktop.addEventListener('change', reset);
    return () => {
      cancelClose();
      button.removeEventListener('pointerenter', enter);
      menu.removeEventListener('pointerenter', cancelClose);
      button.removeEventListener('pointerleave', leave);
      menu.removeEventListener('pointerleave', leave);
      desktop.removeEventListener('change', reset);
    };
  }, [eveChat]);

  const [profile, setProfile] = useState<NoahHeaderProfile | null>(null);
  // 顔と名前（本人の物）は、保存先ができてから読む（docs/noah/spec-251-first-result.md の 2.3）。
  const browserReady = useNoahBrowserReady();
  const state = useNoahSurface()?.allowances;
  const primary = state?.status === 'ready' ? noahPrimaryAllowance(state.allowances) : null;
  const dailyAllowance = state?.status === 'ready'
    ? state.allowances.find(allowance => allowance.kind === 'cloud-day') ?? null
    : null;
  const dailyLeft = dailyAllowance ? noahAllowanceLeft(dailyAllowance) : null;
  const dailyRemaining = dailyAllowance ? Math.max(0, (dailyAllowance.limit ?? 0) - dailyAllowance.used) : null;
  const dailyPercent = dailyLeft === null ? null : noahAllowancePercent(dailyLeft, locale);
  const number = new Intl.NumberFormat(locale);
  const dailyBalance = dailyAllowance
    ? t('{remaining} / {limit} ニューロン', {
      remaining: number.format(dailyRemaining ?? 0),
      limit: number.format(dailyAllowance.limit ?? 0),
    })
    : t('残高は未取得');
  const dailyPercentLabel = dailyPercent ? t('残り {value}', { value: dailyPercent }) : null;
  const dailyDotCount = dailyLeft === null ? 0 : dailyRemaining === 0 ? 0 : Math.max(1, Math.round(dailyLeft * NEURON_DOT_COUNT));
  const neuronDotsLabel = dailyAllowance && dailyPercentLabel
    ? `${dailyBalance} · ${dailyPercentLabel}`
    : t('ニューロン残高の内訳は未取得です');

  useEffect(() => {
    if (!browserReady) return;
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
  }, [pathname, browserReady]);

  const companion = noahCompanionImage(profile?.characterId);
  const image = profile?.avatar ?? companion ?? noahIcon;
  const isCompanion = !profile?.avatar && !!companion;
  const profileName = profile?.displayName?.trim() || (profile?.characterId ? t('相棒') : null);
  const when = state?.status === 'ready' ? { now: state.checkedAt } : undefined;
  const summary = primary && when ? noahAllowanceSummary(primary, t, locale, when) : null;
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
    <button ref={trigger} type="button" className={styles.accountTrigger} popoverTarget={menuId} data-eve-menu={eveChat || undefined}
      aria-label={t('メニュー')} title={eveChat ? undefined : summary ?? t('アカウントメニュー')}>
      {primary && <NoahAllowanceDial allowance={primary} showDot={false} />}
      <AccountPhoto src={image} companion={isCompanion} />
      {eveChat && <svg className={styles.eveK} viewBox="0 0 26 26" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M6 3v20M20 3 6 16m5-4.6L20 23" />
      </svg>}
    </button>
    <div ref={panel} id={menuId} popover="auto" className={styles.gridMenuPanel}
      aria-label={t('アカウントメニュー')}>
      <Link href={profileHref} prefetch={false} className={styles.accountIdentity} aria-current={profileCurrent ? 'page' : undefined}>
        <AccountPhoto src={image} companion={isCompanion} />
        <span>
          {profileName && <strong dir="auto">{profileName}</strong>}
          <span>{t('プロフィール')}</span>
        </span>
        <ChevronRight size={17} aria-hidden="true" />
      </Link>
      <section className={styles.creditsCard} aria-labelledby={`${menuId}-neuron-title`}>
        <div className={styles.creditsHeading}>
          <div className={styles.creditsHeadingLeft}>
            {/* 大きく出すのは「今日の無料クラウド」と「残り N%」。元の数は下に小さく（spec-250 の 4.2）。呼び名は利用状況の画面（noah-allowance-view.ts の cloud-day の title）と同じ。 */}
            <strong id={`${menuId}-neuron-title`}>{t(NOAH_ALLOWANCE_TEXT['cloud-day'].title)}</strong>
            <details className={styles.creditsDisclosure}>
              <summary aria-label={t('ニューロンの丸の色について')}>
                <CircleHelp size={17} aria-hidden="true" />
                <span className={styles.creditsVisuallyHidden}>{t('丸の色について')}</span>
              </summary>
              <div className={styles.creditsDisclosureBody}>
                <p>{t('丸の色の意味は次の通りです。')}</p>
                <ul className={styles.creditsLegend}>
                  <li><span className={`${styles.creditsLegendChip} ${styles.creditsLegendExpiring}`} aria-hidden="true" />{t('期限付きニューロン = オレンジ')}</li>
                </ul>
                <p>{dailyAllowance
                  ? t('確認できた今日のクラウド枠だけを期限付きニューロンとして表示しています。')
                  : t('残高データはまだ取得できないため、現在は中立色の丸を表示しています。')}</p>
              </div>
            </details>
          </div>
          <Link href={NOAH_USAGE_HREF} prefetch={false} className={styles.creditsBalanceLink} aria-current={usageCurrent ? 'page' : undefined}>
            <span className={styles.creditsBalance}>
              {dailyPercentLabel ? <><strong>{dailyPercentLabel}</strong><small>{dailyBalance}</small></> : <strong>{dailyBalance}</strong>}
            </span>
          </Link>
        </div>
        <ul className={styles.creditsDots} aria-label={neuronDotsLabel}>
          {Array.from({ length: NEURON_DOT_COUNT }, (_, index) => <li key={index} className={styles.creditsDot} data-neuron-dot data-state={index < dailyDotCount ? 'expiring' : 'neutral'} aria-hidden="true" />)}
        </ul>
        <Link href="/noah/esim" prefetch={false} className={styles.creditsAction} data-action="esim">
          <RadioTower size={19} aria-hidden="true" />
          <span className={styles.creditsActionCopy}>
            {/* 月の枠を配る仕組みは、まだ無い。押しても増えないので「準備中」と書く（W-noah-neuron-3）。 */}
            <strong>{t('eSIM で月の枠が付きます')}</strong>
            <small>{t('（準備中）')}</small>
          </span>
          <span className={styles.creditsActionCta}>{t('eSIMへ')}</span>
        </Link>
        <Link href="/noah/shared-compute#pool-title" prefetch={false} className={styles.creditsAction} data-action="compute">
          <Database size={19} aria-hidden="true" />
          <span className={styles.creditsActionCopy}>
            <strong>{t('計算資源共有')}</strong>
            <small>{t('実績と計算枠を確認')}</small>
          </span>
          <span className={styles.creditsActionCta}>{t('実績を見る')}</span>
        </Link>
      </section>
      <nav aria-label={t('メインメニュー')}>{children}</nav>
      {/* Noah の機能の入口（SNS の自動の返事。task 231）。メインメニューの並びとは分ける。 */}
      <div>
        <Link href="/noah/sns" prefetch={false} aria-current={pathname.startsWith('/noah/sns') ? 'page' : undefined}><MessageSquareReply size={19} aria-hidden="true" />{t('SNS の自動の返事')}</Link>
        <Link href="/noah/inbox" prefetch={false} aria-current={pathname.startsWith('/noah/inbox') ? 'page' : undefined}><Inbox size={19} aria-hidden="true" />{t('受け取り箱')}</Link>
      </div>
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
