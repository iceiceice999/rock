'use client';
/**
 * 試算の評価額と、月ごとの記録（作業票 274 の 1.3）。設定 worthPublic が真の時だけ、詳細の画面が呼ぶ。
 * 数は、必ず下・中・上の 3 つを一緒に出す。記録が 3 か月より短い時は、数を出さない。利回り・元を取る月数は、出さない。
 */
import { useEffect, useState } from 'react';
import type { NoahPublicWorth } from '@/lib/noah-title-income';
import { useNoahLocale } from './noah-locale';
import styles from './noah-public-worth.module.css';

type Answer = { worth: NoahPublicWorth; trial: boolean };
export default function NoahPublicWorthBox({ agentRef }: { agentRef: string }) {
  const { t, locale } = useNoahLocale();
  const [answer, setAnswer] = useState<Answer | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/noah/akira?worth=${encodeURIComponent(agentRef)}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => { if (response.ok) { const body = await response.json() as Answer; if (!controller.signal.aborted) setAnswer(body); } })
      // 読めない時は、何も出さない（古い数や推定の数を出さない）。
      .catch(() => {});
    return () => controller.abort();
  }, [agentRef]);
  if (!answer) return null;
  const { worth, trial } = answer;
  const yen = (value: number) => `${value < 0 ? '−' : ''}¥${Math.abs(value).toLocaleString(locale)}`;
  const top = Math.max(1, ...worth.record.map((row) => Math.abs(row.netYen)));
  return <section className={styles.worth} aria-labelledby="noah-agent-worth" data-noah-market-section="worth">
    <h2 id="noah-agent-worth">{t('試算の評価額')}</h2>
    {trial && <p className={styles.trial}>{t('試しの決済の数です。本物のお金の記録ではありません。')}</p>}
    {worth.state === 'ok' ? <dl className={styles.range}>
      {([['低い時', worth.lowYen], ['中くらい', worth.midYen], ['高い時', worth.highYen]] as const).map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{yen(value ?? 0)}</dd></div>)}
    </dl> : <p>{worth.state === 'short' ? t('記録が足りないので、まだ出せません。') : t('入金が費用を上回っていないので、評価額は出しません。')}</p>}
    <ul className={styles.why}>
      <li>{t('{months} か月の記録から計算します（{need} か月から出します）。', { months: worth.months, need: 3 })}</li>
      {worth.months > 0 && <li>{worth.topBuyerPercent === null ? t('買った人の偏りは、分かりません。') : t('一番多く買った人の割合は {percent}% です。', { percent: worth.topBuyerPercent })}</li>}
      {worth.tenureMonths > 0 && <li>{t('今の月の半分以上の入金が、{months} か月続いています。', { months: worth.tenureMonths })}</li>}
    </ul>
    <p className={styles.note}>{t('目安です。実際の値段は、売る人と買う人が決めます。')}</p>
    {worth.record.length > 0 && <details>
      <summary>{t('月ごとの記録')}</summary>
      <ul className={styles.record}>
        {worth.record.map((row) => <li key={row.month}>
          <span>{row.month}</span>
          <i aria-hidden="true"><b data-minus={row.netYen < 0 || undefined} style={{ inlineSize: `${Math.round((Math.abs(row.netYen) / top) * 100)}%` }} /></i>
          <strong>{yen(row.netYen)}</strong>
        </li>)}
      </ul>
      <p className={styles.note}>{t('Noah の中の入金から、返金と手入れの費用を引いた額です。関係者の入金は数えていません。')}</p>
    </details>}
  </section>;
}
