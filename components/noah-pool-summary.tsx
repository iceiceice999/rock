'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useNoahLocale } from './noah-locale';
import styles from './noah-management.module.css';

export type NoahPoolSummary = {
  open: true;
  balance: number;
  expiringThisMonth: number;
  earnedThisMonth: number;
  earnedLastMonth: number;
  passedThisMonth: number | null;
  devices: { registered: number; active: number };
};

type PoolState = 'loading' | 'hidden' | 'error' | NoahPoolSummary;

const integer = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

export function readNoahPoolSummary(value: unknown): NoahPoolSummary | 'hidden' | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const devices = body.devices && typeof body.devices === 'object' && !Array.isArray(body.devices)
    ? body.devices as Record<string, unknown>
    : null;
  if (body.open === false) return 'hidden';
  if (
    body.open !== true ||
    !integer(body.balance) ||
    !integer(body.expiringThisMonth) ||
    !integer(body.earnedThisMonth) ||
    !integer(body.earnedLastMonth) ||
    (body.passedThisMonth !== null && !integer(body.passedThisMonth)) ||
    !devices ||
    !integer(devices.registered) ||
    !integer(devices.active) ||
    (devices.active as number) > (devices.registered as number) ||
    (body.expiringThisMonth as number) > (body.balance as number)
  ) return null;
  return {
    open: true,
    balance: body.balance as number,
    expiringThisMonth: body.expiringThisMonth as number,
    earnedThisMonth: body.earnedThisMonth as number,
    earnedLastMonth: body.earnedLastMonth as number,
    passedThisMonth: body.passedThisMonth as number | null,
    devices: {
      registered: devices.registered as number,
      active: devices.active as number,
    },
  };
}

function metric(label: string, value: string, note?: string) {
  return <li key={label}>
    <h3>{label}</h3>
    <p className={styles.allowanceStatus}>{value}</p>
    {note && <p className={styles.allowanceMeta}>{note}</p>}
  </li>;
}

export default function NoahPoolSummary() {
  const { t, locale } = useNoahLocale();
  const [state, setState] = useState<PoolState>('loading');

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/noah/shared-compute/pool?view=summary', {
      cache: 'no-store',
      signal: controller.signal,
    }).then(async response => {
      if (response.status === 401) {
        if (!controller.signal.aborted) setState('hidden');
        return;
      }
      if (!response.ok) throw new Error('pool-summary');
      const parsed = readNoahPoolSummary(await response.json());
      if (parsed === 'hidden') {
        if (!controller.signal.aborted) setState('hidden');
        return;
      }
      if (!parsed) throw new Error('pool-summary');
      if (!controller.signal.aborted) setState(parsed);
    }).catch(() => {
      if (!controller.signal.aborted) setState('error');
    });
    return () => controller.abort();
  }, []);

  if (state === 'loading' || state === 'hidden') return null;
  const heading = <header className={styles.allowancesHead}>
    <h2 id="noah-pool-title">{t('みんなの計算')}</h2>
  </header>;
  if (state === 'error') {
    return <section id="noah-pool" className={styles.allowances} aria-labelledby="noah-pool-title">
      {heading}
      <p role="alert" className={styles.allowancesMessage}>{t('いまは読み込めません。')}</p>
    </section>;
  }

  const formatted = new Intl.NumberFormat(locale);
  const link = <div className={styles.allowanceFoot}>
    <Link href="/noah/shared-compute" prefetch={false}>
      {t('参加する・端末を見る')}<ChevronRight size={16} aria-hidden="true" />
    </Link>
  </div>;
  const empty = state.devices.registered === 0;
  return <section id="noah-pool" className={styles.allowances} aria-labelledby="noah-pool-title">
    {heading}
    {empty
      ? <p className={styles.allowancesMessage}>{t('使っていない時間の計算を貸すと、合格した分だけ計算枠がたまります。')}</p>
      : <ul className={styles.allowanceList}>
        {metric(t('残りの計算枠'), formatted.format(state.balance), state.expiringThisMonth > 0
          ? t('今月で期限が切れる計算枠: {count}', { count: formatted.format(state.expiringThisMonth) })
          : undefined)}
        {metric(t('今月ためた計算枠'), formatted.format(state.earnedThisMonth))}
        {metric(t('今月合格したロット'), state.passedThisMonth === null ? t('確認できません') : formatted.format(state.passedThisMonth))}
        {metric(t('先月ためた計算枠'), formatted.format(state.earnedLastMonth))}
        {metric(t('参加している端末'), formatted.format(state.devices.active), t('登録済み: {count}台', { count: formatted.format(state.devices.registered) }))}
      </ul>}
    {link}
  </section>;
}
