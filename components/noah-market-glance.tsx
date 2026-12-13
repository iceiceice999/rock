'use client';
/**
 * 「相場とニュース」（作業票 297。設計: docs/noah/memo-20261214-design.md の 3.4）。片手間に 5 分で見る物。閉じた <details> 1 つ。
 * 本人（2026-12-14 の音声メモ）:「チャートぐらいの、ニュースぐらいの感覚。…片手間5分ぐらいで見れる感じ」。
 * - 閉じている時: 見出し・小さい線（120×40）・見込みの %。
 * - 開いた時: チャート（高さ 160 px まで）・ニュース 3 行まで・「市場のページを開く」（?view=market）。買う・売るのボタンは置かない。
 * - データは今ある入口 GET /api/noah/point-market?agentRef=… を、画面に入った時に 1 回だけ読む。市場もニュースも無い時は、何も描かない。
 * - ニュースは今ある記録だけ（市場のアクティビティ・いちばん新しいコメント・家系図の版）。材料の無い行は作らない。
 */
import { useEffect, useState } from 'react';
import { useNoahLocale } from './noah-locale';
import NoahMarketChart from './noah-market-chart';
import { MARKET_LINE_COLORS, type MarketView } from '@/lib/noah-market-view';
import { noahGlanceNews, noahGlanceOutlook, noahGlanceShown, noahSparkPath } from '@/lib/noah-detail-top';
import styles from './noah-market-glance.module.css';

const SPARK_W = 120, SPARK_H = 40, GLANCE_CHART_H = 140;

export default function NoahMarketGlance({ agentRef, comment, version, now: fixedNow }: {
  agentRef: string;
  /** いちばん新しいコメント（口コミの入口が返した物）。無い時は null。 */
  comment?: { content: string; createdAt: number } | null;
  /** 家系図の今の版（版の流れがある組み合わせだけ）。 */
  version?: number | null;
  now?: number;
}) {
  const { t, locale } = useNoahLocale();
  const endpoint = `/api/noah/point-market?agentRef=${encodeURIComponent(agentRef)}`;
  const [view, setView] = useState<MarketView | null>(null);
  const [now] = useState(() => fixedNow ?? Date.now());
  useEffect(() => {
    let alive = true;
    void fetch(endpoint, { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) return null;
      const body = await response.json() as MarketView;
      return body && Array.isArray(body.markets) ? body : null;
    }).then((body) => { if (alive) setView(body ?? { ownerScope: null, canTrade: false, availableMilli: null, markets: [] }); })
      .catch(() => { if (alive) setView({ ownerScope: null, canTrade: false, availableMilli: null, markets: [] }); });
    return () => { alive = false; };
  }, [endpoint]);

  const markets = view?.markets ?? [];
  const outlook = noahGlanceOutlook(markets, now);
  const news = noahGlanceNews({ activity: outlook?.market.activity, comment, version });
  // 読み終わるまでは、何も描かない（市場が無い Agent で、枠が出てから消えるのを避ける）。
  if (!view || !noahGlanceShown({ markets, news })) return null;
  const history = outlook ? (outlook.market.history?.length ? outlook.market.history : [{ t: outlook.market.opensAt ?? now, p: 0.5 }, { t: now, p: outlook.percent / 100 }]) : [];
  const time = new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Tokyo', month: 'short', day: 'numeric' });
  const start = history[0]?.t ?? now, end = Math.max(start + 3_600_000, history[history.length - 1]?.t ?? now);

  return <details className={styles.glance} data-noah-market-glance>
    <summary className={styles.summary}>
      <span className={styles.title}>{t('相場とニュース')}</span>
      {outlook && <svg className={styles.spark} width={SPARK_W} height={SPARK_H} viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path d={noahSparkPath(history, SPARK_W, SPARK_H)} stroke={MARKET_LINE_COLORS[1]} />
      </svg>}
      {outlook && <span className={styles.outlook}>{outlook.current ? t('今月の見込み {percent}%', { percent: outlook.percent }) : t('{month} の見込み {percent}%', { month: outlook.month, percent: outlook.percent })}</span>}
      <span className={styles.chevron} aria-hidden="true">▾</span>
    </summary>
    <div className={styles.body}>
      {outlook && <div className={styles.chart}>
        <NoahMarketChart series={[{ id: outlook.month, name: outlook.month, color: MARKET_LINE_COLORS[1], points: history }]} start={start} end={end} height={GLANCE_CHART_H} />
      </div>}
      {news.length > 0 && <ul className={styles.news} aria-label={t('ニュース')}>
        {news.map((line, index) => <li key={`${line.kind}:${index}`}>
          {line.at !== null && <time dateTime={new Date(line.at).toISOString()}>{time.format(line.at)}</time>}
          <span>{line.kind === 'trade' ? `${line.buy ? t('買い') : t('売り')} · ${line.side === 'yes' ? t('はい') : t('いいえ')} · ${t('{count} 口', { count: line.units })}`
            : line.kind === 'comment' ? t('コメント「{text}」', { text: line.text })
            : t('版 {version} に更新されました', { version: line.version })}</span>
        </li>)}
      </ul>}
      <a className={styles.open} href={`/noah/ready/agent?${new URLSearchParams({ id: agentRef, view: 'market' })}`}>{t('市場のページを開く')}</a>
    </div>
  </details>;
}
