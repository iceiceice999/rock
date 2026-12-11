'use client';

import Link from 'next/link';
import { ChevronRight, RefreshCw } from 'lucide-react';
import type { NoahAllowanceKind } from '@/lib/noah-allowance';
import { noahManagementHref } from '@/lib/noah-management-routes';
import { noahEsimAccessHref } from '@/lib/noah-navigation';
import { useNoahLocale } from './noah-locale';
import { useNoahSurface } from './noah-surface-context';
import { useNoahAllowances } from './use-noah-usage-meter';
import {
  NOAH_ALLOWANCE_TEXT, noahAllowanceAbout, noahAllowanceAmount, noahAllowanceFigure, noahAllowanceNote,
  noahAllowanceReset, noahAllowanceStatus, noahAllowanceTone, noahPrimaryAllowance,
} from './noah-allowance-view';
import { NOAH_USAGE_HREF, NoahAllowanceDial } from './noah-usage-ring';
import styles from './noah-management.module.css';

/** 枠ごとに、次にできる事の行き先（空きを作る・明細を見る）。 */
const NEXT: Partial<Record<NoahAllowanceKind, { href: string; label: string }>> = {
  'compute-month': { href: '/noah/linux#monthly-statement', label: '使用額・請求明細' },
  'spend-month': { href: '/noah/linux#monthly-statement', label: '使用額・請求明細' },
  agents: { href: noahManagementHref('connections', 'network'), label: '接続の管理' },
};

/**
 * 利用状況の管理画面の一番上の「残りの枠」（2026-12-04 本人指示。spec-129）。右上の円と同じ数を、枠ごとの大きい円で見せる。
 * 何がどれだけ残り、いつ戻り、無くなったら何ができるかを、記録の表（下の利用状況）より先に答える。
 */
export default function NoahAllowanceOverview() {
  const { t, locale } = useNoahLocale();
  const surface = useNoahSurface();
  const shared = surface?.allowances ?? null;
  // 殻が残りの枠を読んでいない画面では、この部品が自分で読む（殻が読んでいる時は、同じ数を使い、二重に読まない）。
  const own = useNoahAllowances(shared === null);
  const state = shared ?? own.state;
  const reload = shared && surface?.reloadAllowances ? surface.reloadAllowances : own.reload;
  const ready = state?.status === 'ready' ? state : null;
  const loading = !state || state.status === 'loading';
  const primary = ready ? noahPrimaryAllowance(ready.allowances) : null;
  const when = { now: ready?.checkedAt ?? 0 };
  return <section id="noah-allowances" className={styles.allowances} data-noah-allowances-loading={loading || undefined} aria-labelledby="noah-allowances-title">
    <header className={styles.allowancesHead}>
      <h2 id="noah-allowances-title">{t('残りの枠')}</h2>
      {ready && <time dateTime={new Date(ready.checkedAt).toISOString()}>
        {t('{time} 時点', { time: new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(ready.checkedAt) })}
      </time>}
      <button type="button" onClick={reload}><RefreshCw size={16} aria-hidden="true" />{t('残りを読み直す')}</button>
    </header>
    {loading && <>
      <output className={styles.allowancesMessage}>{t('残りの枠を読み込んでいます…')}</output>
      <ul className={`${styles.allowanceList} ${styles.allowanceSkeleton}`} aria-hidden="true">
        {[0, 1, 2, 3].map(index => <li key={index} />)}
      </ul>
    </>}
    {state?.status === 'signin' && <p className={styles.allowancesMessage}>
      {t('利用できるeSIMで接続すると、残りの枠を確認できます。')} <a href={noahEsimAccessHref(NOAH_USAGE_HREF)}>{t('eSIMの利用案内')}</a>
    </p>}
    {state?.status === 'error' && <div role="alert" className={styles.allowancesMessage}>
      {t('残りの枠を確認できません。再試行してください。')} <button type="button" onClick={reload}>{t('もう一度読み込む')}</button>
    </div>}
    {ready && ready.allowances.length === 0 && <p className={styles.allowancesMessage}>
      {t('まだ表示できる枠はありません。無料のクラウドやeSIMの専用クラウドを使い始めると、ここに残りが出ます。')}
    </p>}
    {ready && ready.allowances.length > 0 && <ul className={styles.allowanceList}>
      {ready.allowances.map(allowance => {
        const note = noahAllowanceNote(allowance, t), next = NEXT[allowance.kind], shown = allowance === primary;
        return <li key={allowance.kind} data-tone={noahAllowanceTone(allowance)} data-primary={shown || undefined}>
          <div className={styles.allowanceHead}>
            <NoahAllowanceDial allowance={allowance} figure={noahAllowanceFigure(allowance, locale)} className={styles.allowanceDial} />
            <div>
              <h3>{t(NOAH_ALLOWANCE_TEXT[allowance.kind].title)}</h3>
              <p className={styles.allowanceStatus}>{noahAllowanceStatus(allowance, t, locale, when)}</p>
            </div>
          </div>
          <p className={styles.allowanceMeta}>{noahAllowanceAmount(allowance, t, locale)}</p>
          <p className={styles.allowanceMeta}>{noahAllowanceReset(allowance, t, locale, when)}</p>
          {allowance.plan && <p className={styles.allowanceMeta}>{t(allowance.plan === 'paid' ? '料金: 有料' : '料金: 無料')}</p>}
          {note && <p className={styles.allowanceNote}>{note}</p>}
          <p className={styles.allowanceAbout}>{noahAllowanceAbout(allowance, t, locale)}</p>
          {(shown || next) && <div className={styles.allowanceFoot}>
            {shown && <span className={styles.allowanceBadge}>{t('上の円に表示中')}</span>}
            {next && <Link href={next.href} prefetch={false}>{t(next.label)}<ChevronRight size={16} aria-hidden="true" /></Link>}
          </div>}
        </li>;
      })}
    </ul>}
    {ready?.partial && <output className={styles.allowancesMessage}>
      {t('一部の枠を確かめられませんでした。しばらくしてから読み直してください。')}
    </output>}
  </section>;
}
