'use client';
/**
 * 予測市場の「はい」の確率のチャート（task 276。設計: docs/noah/spec-276-detail-as-prediction-market.md の 2.4）。
 * SVG を自分で描く（新しいライブラリを入れない）。線は単調な 3 次の曲線。カーソルと指の位置で、縦の線と値の札を出し、カーソルより右の線を薄くする。
 */
import { useEffect, useId, useRef, useState, type PointerEvent } from 'react';
import { useNoahLocale } from './noah-locale';
import { marketAxisTicks, marketLinePath, marketPercent, marketProbabilityAt, marketTimeTicks } from '@/lib/noah-market-view';
import type { PointMarketPoint } from '@/lib/noah-point-market';
import styles from './noah-market-detail.module.css';

export type NoahMarketSeries = { id: string; name: string; color: string; points: PointMarketPoint[] };
const CHART_HEIGHT = 240, TOP = 8, BOTTOM = 24, AXIS = 40;

/** height: 絵の高さ（px）。市場のページは 240。詳細の「相場とニュース」は 160 まで（作業票 297）。 */
export default function NoahMarketChart({ series, start, end, height: HEIGHT = CHART_HEIGHT }: { series: NoahMarketSeries[]; start: number; end: number; height?: number }) {
  const { t, locale } = useNoahLocale();
  const clip = useId().replace(/[^a-zA-Z0-9_-]/gu, '');
  const box = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(852);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => { if (entry && entry.contentRect.width > 0) setWidth(Math.round(entry.contentRect.width)); });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const plot = Math.max(80, width - AXIS), span = Math.max(1, end - start);
  const max = Math.max(0, ...series.flatMap((line) => line.points.map((point) => point.p)));
  const ticks = marketAxisTicks(max), top = ticks[ticks.length - 1] || 1;
  const x = (time: number) => ((Math.min(end, Math.max(start, time)) - start) / span) * plot;
  const y = (p: number) => TOP + (1 - Math.min(p, top) / top) * (HEIGHT - TOP - BOTTOM);
  const day = new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Tokyo', month: 'short', day: 'numeric' });
  const moment = new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Tokyo', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const hoverTime = hover === null ? null : start + (hover / plot) * span;
  const current = series[0];
  const label = current ? t('「はい」の確率 {percent}%（{name}）', { percent: marketPercent(current.points[current.points.length - 1]?.p ?? 0.5), name: current.name }) : t('まだ市場がありません');

  function move(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    setHover(Math.min(plot, Math.max(0, event.clientX - rect.left)));
  }

  // 絵の意味（今の確率）は figure の名前で読む。縦の線と値の札は、カーソルと指の位置で出す見た目の助け。
  const sized = HEIGHT !== CHART_HEIGHT ? { height: HEIGHT } : undefined;
  return <figure className={styles.chart} ref={box} aria-label={label} style={sized}>
    <svg width={width} height={HEIGHT} style={sized} aria-hidden="true" focusable="false" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
      <defs><clipPath id={`${clip}-seen`}><rect x={0} y={0} width={hover ?? plot + 8} height={HEIGHT} /></clipPath></defs>
      {ticks.map((tick) => <g key={tick}>
        <line className={styles.grid} x1={0} x2={plot} y1={y(tick)} y2={y(tick)} />
        <text className={styles.axis} x={plot + 8} y={y(tick) + 4}>{`${Math.round(tick * 100)}%`}</text>
      </g>)}
      {marketTimeTicks(start, end).map((time) => <text key={time} className={styles.axis} x={x(time)} y={HEIGHT - 4} textAnchor="middle">{day.format(time)}</text>)}
      {series.map((line) => {
        const points = line.points.map((point) => ({ x: x(point.t), y: y(point.p) }));
        const path = marketLinePath(points), last = points[points.length - 1];
        return <g key={line.id}>
          {hover !== null && <path className={`${styles.line} ${styles.lineFaded}`} d={path} stroke={line.color} />}
          <path className={styles.line} d={path} stroke={line.color} clipPath={`url(#${clip}-seen)`} />
          {last && <>
            <circle className={styles.pulse} cx={last.x} cy={last.y} r={4} fill={line.color} />
            <circle cx={last.x} cy={last.y} r={4} fill={line.color} />
          </>}
        </g>;
      })}
      {hover !== null && <line className={styles.cursor} x1={hover} x2={hover} y1={TOP} y2={HEIGHT - BOTTOM} />}
    </svg>
    {hoverTime !== null && hover !== null && <div className={styles.tooltip} style={{ left: hover }} data-flip={hover > plot * 0.66 || undefined} aria-hidden="true">
      <span className={styles.tooltipTime}>{moment.format(hoverTime)}</span>
      {series.map((line) => <span key={line.id} className={styles.badge}><i style={{ background: line.color }} />{line.name} {marketPercent(marketProbabilityAt(line.points, hoverTime))}%</span>)}
    </div>}
    <figcaption className={styles.source}>{t('出典：Noah')}</figcaption>
  </figure>;
}
