'use client';

import { useEffect, useState } from 'react';
import NoahMarketLens from './noah-market-lens';
import styles from './noah-agent-market-chart.module.css';

type MarketChart = {
  months: { month: string; amount: number }[];
  estimate: { low: number; mid: number; high: number } | null;
  versionDates: number[];
  transferDates: number[];
  test: boolean;
  lastClosedMonth?: string;
};
const yen = new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY' });
const date = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'medium', timeZone: 'Asia/Tokyo' });
const yearMonth = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', timeZone: 'Asia/Tokyo' });

export default function NoahAgentMarketChart({ agentRef }: { agentRef?: string }) {
  const [state, setState] = useState<MarketChart | 'loading' | 'unavailable'>(agentRef ? 'loading' : 'unavailable');

  useEffect(() => {
    if (!agentRef) return;
    const controller = new AbortController();
    async function read(ref: string) {
      try {
        const result = await fetch(`/api/noah/akira?${new URLSearchParams({ marketChart: ref })}`, { cache: 'no-store', signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!result.ok) {
          setState('unavailable');
          return;
        }
        const chart = await result.json() as MarketChart;
        if (!controller.signal.aborted) {
          setState(Array.isArray(chart?.months) && Array.isArray(chart.versionDates) && Array.isArray(chart.transferDates) ? chart : 'unavailable');
        }
      } catch {
        if (!controller.signal.aborted) setState('unavailable');
      }
    }
    void read(agentRef);
    return () => controller.abort();
  }, [agentRef]);

  const chart = typeof state === 'object' ? state : null;
  const months = chart?.months ?? [];
  const maximum = Math.max(1, ...months.map((item) => Math.abs(item.amount)));
  const events = chart ? [
    ...chart.versionDates.map((at) => ({ at, event: '版の更新' })),
    ...chart.transferDates.map((at) => ({ at, event: '名義の移転' })),
  ].sort((a, b) => b.at - a.at) : [];
  const dailyEvents = [...new Map(events.map((item) => [`${item.event}:${date.format(item.at)}`, item])).values()];

  return <section className={styles.panel} aria-label="Agentの入金実績">
    <div className={styles.header}>
      <h2>入金実績</h2>
      {chart?.test && <span className={styles.note}>試験データ</span>}
      {chart?.estimate && <span className={styles.estimate}>試算評価額 <strong>{yen.format(chart.estimate.mid)}</strong></span>}
    </div>
    {chart?.estimate && <p className={styles.note}>
      下限 {yen.format(chart.estimate.low)} ／ 上限 {yen.format(chart.estimate.high)}。
      確定入金と記録の長さをもとに試算しています。実際の値段は、売る人と買う人が決めます。
    </p>}
    {months.length ? <>
      <ol className={styles.bars} aria-label="月別の確定入金額">
        {months.map(({ month, amount }) => {
          const markers = [...new Set(events.filter(({ at }) => yearMonth.format(at) === month).map(({ event }) => event))];
          return <li key={month} aria-label={[`${month} ${yen.format(amount)}`, ...markers].join('、')}>
            <div className={styles.track} aria-hidden="true">
              <span data-negative={amount < 0 || undefined} style={{ height: `${Math.abs(amount) / maximum * 50}%` }} />
              {markers.length > 0 && <i className={styles.mark} title={markers.join('・')} />}
            </div>
            <time dateTime={month} aria-hidden="true">{Number(month.slice(5))}月</time>
          </li>;
        })}
      </ol>
      <details className={styles.values}>
        <summary>月ごとの金額</summary>
        <dl>{months.map(({ month, amount }) => <div key={month}><dt>{month}</dt><dd>{yen.format(amount)}</dd></div>)}</dl>
      </details>
    </> : <p className={styles.note} aria-live="polite">
      {state === 'loading' ? '入金実績を読み込んでいます。' : '表示できる入金実績はまだありません。'}
    </p>}
    {dailyEvents.length > 0 && <ul className={styles.events} aria-label="版と名義の履歴">
      {dailyEvents.map(({ at, event }) => <li key={`${event}:${at}`}>{date.format(at)} <strong>{event}</strong></li>)}
    </ul>}
    <NoahMarketLens months={months} lastClosedMonth={chart?.lastClosedMonth ?? months.at(-1)?.month} />
  </section>;
}
