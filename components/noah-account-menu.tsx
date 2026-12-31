'use client';

import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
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
import type { NoahNeuronView } from '@/lib/noah-neuron';

const noahIcon = '/brand/noah-icon-v2.png';
const NEURON_DOT_COUNT = 33;
/** 今ある月の上限の画面（lib/noah-neuron-meter.ts の NOAH_NEURON_CAP_HREF と同じ。tests/noah-neuron-ui.test.mjs が確かめる）。 */
const NEURON_CAP_HREF = '/noah/manage/cloud?view=money';

export function NoahAccountMenu({ profileHref, pathname, profileCurrent, usageCurrent, parentPopover, children }: {
  profileHref: string;
  pathname: string;
  profileCurrent?: boolean;
  usageCurrent?: boolean;
  parentPopover?: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const { t, locale } = useNoahLocale();
  const embedded = !!parentPopover;
  const menuId = useId();
  const panel = useRef<HTMLDivElement>(null);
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
  // ニューロンの有料の仕組み（作業票 283）。設定 NOAH_NEURON_PAID が開いている時だけ、API が neurons を付ける。無い時は今の形のまま。
  const neurons = state?.status === 'ready' ? state.neurons ?? null : null;
  const paidDots = neurons ? noahNeuronDots(neurons, dailyDotCount) : null;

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
    // Eve では横ナビ全体が同じポップオーバー。リンクを選んだら、どちらの欄からでも閉じる。
    const menu = parentPopover ? parentPopover.current : panel.current;
    if (!menu) return;
    const closeOnLink = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a[href]')) menu.hidePopover();
    };
    menu.addEventListener('click', closeOnLink);
    return () => menu.removeEventListener('click', closeOnLink);
  }, [parentPopover]);

  return <>
    {!embedded && <button type="button" className={styles.accountTrigger} popoverTarget={menuId}
      aria-label={t('メニュー')} title={summary ?? t('アカウントメニュー')}>
      {primary && <NoahAllowanceDial allowance={primary} showDot={false} />}
      <AccountPhoto src={image} companion={isCompanion} />
    </button>}
    <div ref={panel} id={menuId} popover={embedded ? undefined : 'auto'} className={styles.gridMenuPanel}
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
            <strong id={`${menuId}-neuron-title`}>{neurons ? t('ニューロン') : t(NOAH_ALLOWANCE_TEXT['cloud-day'].title)}</strong>
            <details className={styles.creditsDisclosure}>
              <summary aria-label={t('ニューロンの丸の色について')}>
                <CircleHelp size={17} aria-hidden="true" />
                <span className={styles.creditsVisuallyHidden}>{t('丸の色について')}</span>
              </summary>
              <div className={styles.creditsDisclosureBody}>
                <p>{t('丸の色の意味は次の通りです。')}</p>
                <ul className={styles.creditsLegend}>
                  {neurons && <li><span className={`${styles.creditsLegendChip} ${styles.creditsLegendPermanent}`} aria-hidden="true" />{t('今月の分 = 緑')}</li>}
                  <li><span className={`${styles.creditsLegendChip} ${styles.creditsLegendExpiring}`} aria-hidden="true" />{neurons ? t('期限つきの分 = オレンジ') : t('期限付きニューロン = オレンジ')}</li>
                </ul>
                {neurons ? <p>{neurons.plan === 'esim'
                  ? t('eSIMの月額に、毎月 {included} ニューロンが含まれます。超えた分は、月の上限の中で後払いになります。', { included: number.format(neurons.month?.included ?? 0) })
                  : t('今日の無料の分を使い切った後は、たまっている分から使います。')}</p> : <p>{dailyAllowance
                  ? t('確認できた今日のクラウド枠だけを期限付きニューロンとして表示しています。')
                  : t('残高データはまだ取得できないため、現在は中立色の丸を表示しています。')}</p>}
              </div>
            </details>
          </div>
          <Link href={NOAH_USAGE_HREF} prefetch={false} className={styles.creditsBalanceLink} aria-current={usageCurrent ? 'page' : undefined}>
            <span className={styles.creditsBalance}>
              {dailyPercentLabel ? <><strong>{dailyPercentLabel}</strong><small>{dailyBalance}</small></> : <strong>{dailyBalance}</strong>}
            </span>
          </Link>
        </div>
        <ul className={styles.creditsDots} aria-label={neurons ? t('ニューロンの残りの内訳') : neuronDotsLabel}>
          {Array.from({ length: NEURON_DOT_COUNT }, (_, index) => <li key={index} className={styles.creditsDot} data-neuron-dot data-state={paidDots ? paidDots[index] : index < dailyDotCount ? 'expiring' : 'neutral'} aria-hidden="true" />)}
        </ul>
        {neurons && <NoahNeuronFacts neurons={neurons} dailyBalance={dailyAllowance ? dailyBalance : null} />}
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
      <nav aria-label={t(embedded ? 'アカウントメニュー' : 'メインメニュー')}>{children}</nav>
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

/** 丸の色: 今月の分（緑）→ たまっている分（オレンジ）→ 空き。無料の人は、今日の無料の分（オレンジ）の後に、たまっている分。 */
function noahNeuronDots(neurons: NoahNeuronView, dailyDots: number): ('month' | 'expiring' | 'neutral')[] {
  const scale = neurons.month?.included || 0;
  const share = (n: number) => (n <= 0 ? 0 : Math.max(1, Math.round(n / (scale || n) * NEURON_DOT_COUNT)));
  const month = neurons.month ? Math.min(NEURON_DOT_COUNT, share(neurons.month.left)) : 0;
  const first = neurons.month ? month : dailyDots;
  const stored = Math.min(NEURON_DOT_COUNT - first, scale ? share(neurons.stored.total) : neurons.stored.total > 0 ? 1 : 0);
  return Array.from({ length: NEURON_DOT_COUNT }, (_, index) => (index < first ? (neurons.month ? 'month' : 'expiring') : index < first + stored ? 'expiring' : 'neutral'));
}

/** ニューロンのカードの 3 つの数（作業票 283 の 2.5）。eSIM の人: 今月の分・たまっている分・今月の後払い。無料の人: 今日の無料の分・たまっている分。 */
function NoahNeuronFacts({ neurons, dailyBalance }: { neurons: NoahNeuronView; dailyBalance: string | null }) {
  const { t, locale } = useNoahLocale();
  const number = new Intl.NumberFormat(locale);
  const date = new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', timeZone: 'Asia/Tokyo' });
  const stored = neurons.stored.earliestExpiresAt === null
    ? number.format(neurons.stored.total)
    : t('{total}（一番早い期限: {date}）', { total: number.format(neurons.stored.total), date: date.format(neurons.stored.earliestExpiresAt) });
  return <dl className={styles.creditsFacts}>
    {neurons.month
      ? <div><dt>{t('今月の分')}</dt><dd>{`${number.format(neurons.month.left)} / ${number.format(neurons.month.included)}`}</dd></div>
      : <div><dt>{t('今日の無料の分')}</dt><dd>{dailyBalance ?? t('残高は未取得')}</dd></div>}
    <div><dt>{t('たまっている分')}</dt><dd>{stored}</dd></div>
    {neurons.postpay && <div>
      <dt>{t('今月の後払い')}</dt>
      <dd>{neurons.postpay.capMinor > 0
        ? t('{used} 円 / 上限 {cap} 円', { used: number.format(neurons.postpay.usedMinor), cap: number.format(neurons.postpay.capMinor) })
        : <Link href={NEURON_CAP_HREF} prefetch={false} className={styles.creditsFactsLink}>{t('続けるには、月の上限を決めてください')}</Link>}</dd>
    </div>}
  </dl>;
}

function AccountPhoto({ src, companion }: { src: string; companion: boolean }) {
  // oxlint-disable-next-line next/no-img-element -- The owner photo is a bounded JPEG data URL.
  return <img className={styles.accountPhoto} src={src} data-companion={companion || undefined} width={26} height={26} alt="" />;
}
