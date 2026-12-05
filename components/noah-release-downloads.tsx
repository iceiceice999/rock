'use client';

import { useEffect, useId, useState } from 'react';
import type { ReleaseDownloadDay } from '@/lib/noah-public-activity';
import styles from './noah-public-activity.module.css';

const periods = [7, 30] as const;
const number = new Intl.NumberFormat('ja-JP');
const shortDate = (isoDate: string) => isoDate.slice(5).replace('-', '/');

export default function NoahReleaseDownloads({ packageKey, digest }: { packageKey: string; digest: string }) {
  const heading = useId();
  const [period, setPeriod] = useState<7 | 30>(7);
  const [state, setState] = useState<{ digest: string; days?: ReleaseDownloadDay[] }>();
  const current = state?.digest === digest ? state : undefined;

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ manifest: digest });
    void fetch(`/api/noah/releases/${encodeURIComponent(packageKey)}/downloads?${query}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('downloads-unavailable');
        const { days }: { days: ReleaseDownloadDay[] } = await response.json();
        if (!controller.signal.aborted) setState({ digest, days });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ digest });
      });
    return () => controller.abort();
  }, [packageKey, digest]);

  const days = current?.days?.slice(-period) ?? [];
  const measured = days.some(day => day.count !== null);
  const total = days.reduce((sum, day) => sum + (day.count ?? 0), 0);
  const maximum = Math.max(1, ...days.map(day => day.count ?? 0));

  return <section className={styles.downloads} aria-labelledby={heading}>
    <header className={styles.chartHeader}>
      <h2 id={heading}>ダウンロード推移</h2>
      <fieldset className={styles.periods} aria-label="集計期間">
        {periods.map(value => <button key={value} type="button" aria-pressed={period === value}
          onClick={() => setPeriod(value)}>{value}日</button>)}
      </fieldset>
    </header>
    <div aria-live="polite">
      {!current ? <p className={styles.muted}>ダウンロード数を読み込み中…</p>
        : !current.days ? <p className={styles.muted} role="alert">ダウンロード数を読み込めませんでした。</p>
        : !measured ? <p className={styles.muted}>この期間の計測データはまだありません。</p>
        : <>
          <p className={styles.chartTotal}><strong>{number.format(total)}</strong> 件</p>
          <div className={styles.plot} aria-hidden="true">
            {days.map(({ date, count }) => <div className={styles.column} key={date}
              title={`${shortDate(date)}　${count === null ? '計測前' : `${number.format(count)}件`}`}>
              {count !== null && <span style={{ height: count ? `${count / maximum * 100}%` : '1px' }} />}
            </div>)}
          </div>
          <div className={styles.axis} aria-hidden="true">
            <span>{shortDate(days[0].date)}</span><span>{shortDate(days[days.length - 1].date)}</span>
          </div>
          <details className={styles.daily}>
            <summary>日別の件数</summary>
            <dl>{days.map(({ date, count }) => <div key={date}>
              <dt><time dateTime={date}>{shortDate(date)}</time></dt>
              <dd>{count === null ? '計測前' : `${number.format(count)}件`}</dd>
            </div>)}</dl>
          </details>
        </>}
    </div>
    <p className={styles.muted}>Noahからこの版を配信した回数 · 日本時間</p>
  </section>;
}
