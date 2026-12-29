'use client';
/**
 * 掲載中の Agent の詳細を、予測市場の詳細の並びで出す（task 276。設計: docs/noah/spec-276-detail-as-prediction-market.md の 2 章・4 章・5.5・5.6）。
 * 左の列: 題名 → 月の札 → 凡例とチャート → 月の行 → ルール・市場コンテキスト → 口コミ・トップホルダー・ポジション・アクティビティ → Noah の今の節（children）→ 「つなげる」の帯。
 * 右の列（幅 1024 px 以上）: 売り買いのカード。狭い時は、行のボタンか帯の「取引」で、下から板が出る。
 * 入口（GET /api/noah/point-market）を 1 回読み、選んでいる月・向き・期間・開いている行・タブを持つ。注文の送り方は、前の部品（noah-point-market）と同じ。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Clock, Link as LinkIcon, ScrollText, ShieldCheck, Trophy, X } from 'lucide-react';
import { useNoahLocale } from './noah-locale';
import NoahAgentShare from './noah-agent-share';
import NoahMarketChart, { type NoahMarketSeries } from './noah-market-chart';
import NoahMarketTicket from './noah-market-ticket';
import NoahPublicWorthBox from './noah-public-worth';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { noahProjectHref } from '@/lib/noah-page-routes';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';
import { noahAgentShareUrl } from '@/lib/noah-agent-share';
import { POINT_MARKET_GRANT_MILLI, POINT_MARKET_MIN_PEOPLE } from '@/lib/noah-point-market';
import { MARKET_LINE_COLORS, MARKET_RANGES, marketChange24h, marketChips, marketDefaultMonth, marketOutcomeLabel, marketPercent, marketPointsNumber,
  marketPointsText, marketProbability, marketSliceHistory, marketTicketAmounts, marketTicketState, marketUnitPrice,
  type MarketAction, type MarketItem, type MarketPrizeTop, type MarketRange, type MarketSide, type MarketView } from '@/lib/noah-market-view';
import styles from './noah-market-detail.module.css';

type Order = { id: string; month: string; side: MarketSide; quantity: number; revision: number; costMilli: number };
type SocialTab = 'feedback' | 'holders' | 'positions' | 'activity';
const WIDE = '(min-width: 1024px)';
const NO_MARKET: MarketView = { ownerScope: null, canTrade: false, availableMilli: null, markets: [], related: [] };

/** 入口の返事を読む。掲載が外れた・まだ入口が無い時（404）は、市場が無い時と同じ形。形の違う返事は、読めなかった事にする。 */
async function readMarket(response: Response): Promise<MarketView> {
  if (response.status === 404) return NO_MARKET;
  if (!response.ok) throw new Error('market');
  const body = await response.json() as MarketView;
  if (!body || !Array.isArray(body.markets)) throw new Error('market');
  return body;
}

export default function NoahMarketDetail({ agentRef, shareProjectId, name, icon, topic, provider, meta, context, feedback, delivery, action: connectAction, actionNote, children, phase = 2 }: {
  shareProjectId?: string; agentRef: string; name: string; icon: ReactNode; topic: string; provider?: string; meta?: ReactNode;
  /**
   * 売り買いの段階（作業票 297。lib/noah-market-phase.ts）。1 の時は、チャートと見込みだけを見せ、買うボタン・売り買いのカード・予測の賞の行を描かない。
   * 受付中の市場に口を持つ人には「手放す」だけを出す（誰も閉じ込めない）。渡さない時は 2（作業票 276 の並びのまま）。
   */
  phase?: 1 | 2;
  /** 「市場コンテキスト」の本文（キャラクターの 1 行・分野の行・Agent の説明・原文）。 */
  context: ReactNode;
  delivery?: ReactNode;
  /** 「口コミ・評価」の中身（今ある口コミ・評価）。 */
  feedback: ReactNode;
  /** 「つなげる」の帯に置く、今の主な操作（接続・依頼する）。 */
  action: ReactNode; actionNote?: ReactNode; children?: ReactNode;
}) {
  const { t, locale } = useNoahLocale();
  const endpoint = `/api/noah/point-market?agentRef=${encodeURIComponent(agentRef)}`;
  const [view, setView] = useState<MarketView | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [month, setMonth] = useState<string | null>(null);
  const [side, setSide] = useState<MarketSide>('yes');
  const [action, setAction] = useState<MarketAction>('buy');
  const [units, setUnits] = useState(0);
  const [range, setRange] = useState<MarketRange>('all');
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [rowTab, setRowTab] = useState<'graph' | 'resolution'>('graph');
  const [pastOpen, setPastOpen] = useState(false);
  const [resolvedOpen, setResolvedOpen] = useState(false);
  const [rulesTab, setRulesTab] = useState<'rules' | 'context'>('rules');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [social, setSocial] = useState<SocialTab>('feedback');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState<Order | null>(null);
  const [wide, setWide] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [stuck, setStuck] = useState(false);
  const [copied, setCopied] = useState('');
  const [manualUrl, setManualUrl] = useState('');
  // 予測の賞（作業票 287）。押した時だけ、上位 10 人を読む。
  const [prizeOpen, setPrizeOpen] = useState(false);
  const [prizeTop, setPrizeTop] = useState<MarketPrizeTop[] | null>(null);
  const [prizeFailed, setPrizeFailed] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDialogElement>(null);
  const [now] = useState(() => Date.now());

  async function load() {
    const body = await readMarket(await fetch(endpoint, { cache: 'no-store' }));
    setView(body); setFailed(false);
  }
  async function refresh() {
    setLoading(true);
    try { await load(); } catch { setFailed(true); } finally { setLoading(false); }
  }
  useEffect(() => {
    let alive = true;
    void fetch(endpoint, { cache: 'no-store' }).then(readMarket)
      .then((body) => { if (alive) { setView(body); setFailed(false); } })
      .catch(() => { if (alive) setFailed(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [endpoint]);

  // 2 列にするか（幅 1024 px 以上）。最初の描画は狭い形（サーバーの HTML と同じ）にして、ブラウザで合わせる。
  useEffect(() => {
    const query = typeof window !== 'undefined' ? window.matchMedia?.(WIDE) : undefined;
    if (!query) return;
    const update = () => { setWide(query.matches); if (query.matches) setSheet(false); };
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  // 題名の所が上に貼り付いたか（貼り付くと、絵と題名が小さくなる）。
  useEffect(() => {
    const element = sentinel.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    // 貼り付く位置（殻の上の帯の高さ。CSS の --market-sticky-top）より上へ出たら、貼り付いた形にする。
    const top = Math.ceil(parseFloat(getComputedStyle(element).getPropertyValue('--market-sticky-top')) || 72);
    const observer = new IntersectionObserver(([entry]) => setStuck(!!entry && !entry.isIntersecting && entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0) + 200), { rootMargin: `-${top + 1}px 0px 0px 0px` });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // 下からの板: Esc で閉じる。開いている間は、後ろが動かない。
  useEffect(() => {
    if (!sheet || typeof document === 'undefined') return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setSheet(false); };
    document.addEventListener('keydown', close);
    const body = document.body, before = body?.style.overflow;
    if (body) body.style.overflow = 'hidden';
    sheetRef.current?.focus?.();
    return () => { document.removeEventListener('keydown', close); if (body) body.style.overflow = before ?? ''; };
  }, [sheet]);

  const markets = view?.markets ?? [];
  const chips = marketChips(markets);
  const selectedMonth = month && markets.some((item) => item.month === month) ? month : marketDefaultMonth(markets);
  const market = markets.find((item) => item.month === selectedMonth) ?? null;
  const rowName = (item: Pick<MarketItem, 'month' | 'threshold'>) => t('{month} に {threshold} 人以上', { month: item.month, threshold: item.threshold });
  // 第 1 段階: 受付中の市場に口を持つ人だけが、「手放す」を使える。
  const gated = phase === 1;
  const holding = (item: MarketItem) => item.open && (item.heldYes > 0 || item.heldNo > 0);
  const canRelease = gated && markets.some(holding);
  const state = marketTicketState({ loading, view: failed ? null : view, market, side, action: gated ? 'sell' : action, units, retry: !!retry });
  const dateTime = new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Tokyo', dateStyle: 'medium', timeStyle: 'short' });
  const date = new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Tokyo', dateStyle: 'medium' });

  // チャートの線: 選んでいる月を先に、ほかの受付中・答え合わせ待ちの月を 1 本ずつ。色は月の札の順。
  const lineMarkets = market ? [market, ...chips.current.filter((item) => item.month !== market.month)] : [];
  const colorOf = (item: MarketItem) => MARKET_LINE_COLORS[Math.max(0, chips.current.findIndex((other) => other.month === item.month)) % MARKET_LINE_COLORS.length];
  const seriesOf = (items: MarketItem[]): NoahMarketSeries[] => items.map((item) => ({ id: item.month, name: item.month, color: colorOf(item),
    points: marketSliceHistory(item.history?.length ? item.history : [{ t: item.opensAt ?? now, p: 0.5 }, { t: Math.min(now, item.closesAt), p: marketProbability(item) }], range, Math.min(now, item.closesAt)) }));
  const domain = (series: NoahMarketSeries[]) => {
    const times = series.flatMap((line) => line.points.map((point) => point.t));
    const start = times.length ? Math.min(...times) : now - 86_400_000, end = times.length ? Math.max(...times) : now;
    return { start, end: end > start ? end : start + 3_600_000 };
  };
  const series = seriesOf(lineMarkets);
  const span = domain(series);

  /** 第 1 段階の「手放す」。持っている向きを選び、売却の形でカードを出す。 */
  function release(item: MarketItem) {
    if (retry) return;
    setMonth(item.month); setSide(item.heldYes > 0 ? 'yes' : 'no'); setAction('sell'); setUnits(0);
    if (!wide) setSheet(true);
  }

  function choose(item: MarketItem, which: MarketSide) {
    if (retry) return;
    setMonth(item.month); setSide(which); setAction('buy');
    if (!wide) setSheet(true);
  }

  async function trade() {
    if (!view?.ownerScope || busy) return;
    const act: MarketAction = gated ? 'sell' : action;
    const amounts = market ? marketTicketAmounts(market, side, act, units) : null;
    const order = retry ?? (market && amounts && state.kind === 'ready'
      ? { id: crypto.randomUUID(), month: market.month, side, quantity: act === 'buy' ? units : -units, revision: market.revision, costMilli: amounts.costMilli } : null);
    if (!order) return;
    setRetry(order); setBusy(true); setNotice('');
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: view.ownerScope }, body: JSON.stringify(order) });
      if (response.status >= 500) throw new Error('market');
      setRetry(null);
      setNotice(response.ok ? t('注文を記録しました。') : t('注文は成立しませんでした。価格と残高を見直してください。'));
      if (response.ok) setUnits(0);
      await load();
    } catch { setNotice(t('接続を確認できませんでした。表示を更新するか、同じ注文の結果を確認してください。')); }
    finally { setBusy(false); }
  }

  async function togglePrizes() {
    const next = !prizeOpen;
    setPrizeOpen(next);
    if (!next || prizeTop || !view?.prizes) return;
    setPrizeFailed(false);
    try {
      const response = await fetch(`/api/noah/point-market?${new URLSearchParams({ prizes: view.prizes.month })}`, { credentials: 'same-origin', cache: 'no-store' });
      const body = response.ok ? await response.json() as { top?: MarketPrizeTop[] } : null;
      if (!body || !Array.isArray(body.top)) throw new Error('prizes');
      setPrizeTop(body.top);
    } catch { setPrizeFailed(true); }
  }

  async function copyLink() {
    const shareUrl = shareProjectId ? NOAH_PUBLIC_ORIGIN + noahProjectHref(shareProjectId) : noahAgentShareUrl(agentRef);
    setManualUrl('');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard');
      await navigator.clipboard.writeText(shareUrl);
      setCopied(t('このAgentのURLをコピーしました。'));
    } catch { setManualUrl(shareUrl); setCopied(''); }
  }

  const ticket = <NoahMarketTicket icon={icon} agentName={name} question={market ? rowName(market) : null} view={failed ? null : view} market={market} state={state}
    side={side} action={gated ? 'sell' : action} units={units} busy={busy} notice={notice} sellOnly={gated}
    onSide={setSide} onAction={(value) => { setAction(value); setUnits(0); }} onUnits={setUnits} onTrade={() => void trade()} />;
  // 第 1 段階で口を持たない人には、カードの代わりに 1 行だけ出す（設計書 4.1）。
  const phaseLine = <p className={styles.disclaimer} data-noah-market-phase="1">{t('売り買いは、次の段階で始まります。')}</p>;
  const disclaimer = <p className={styles.disclaimer}>{t('無料ポイントで参加できます。ポイントの購入・換金・譲渡はできません。')}</p>;
  const related = (view?.related ?? []).length > 0 && <section className={styles.related} aria-labelledby="noah-market-related">
    <h2 id="noah-market-related">{t('ほかの Agent の市場')}</h2>
    <span className={styles.relatedChip}>{t('すべて')}</span>
    {view!.related!.map((item) => <a key={item.agentRef} className={styles.relatedItem} href={`/noah/ready/agent?${new URLSearchParams({ id: item.agentRef })}`}>
      <span className={styles.relatedIcon} aria-hidden="true">{Array.from(item.name)[0] ?? '·'}</span>
      <span className={styles.relatedName}>{item.name}</span>
      <b>{marketPercent(marketProbability(item))}%</b>
    </a>)}
  </section>;

  const rules = [
    t('この市場は、{month} の 1 か月の間に、この Agent で仕事を完了した利用者が {threshold} 人以上になるかを当てます。', { month: market?.month ?? t('次の月'), threshold: market?.threshold ?? POINT_MARKET_MIN_PEOPLE }),
    t('数えるのは、Noah の中で、依頼が最後まで終わった利用者の人数です。同じ人は、何回頼んでも 1 人と数えます。'),
    t('売り買いは、無料のポイントで行います。最初に {grant} ポイントを受け取ります。ポイントの購入・換金・譲渡はできません。', { grant: marketPointsNumber(POINT_MARKET_GRANT_MILLI).toLocaleString(locale) }),
    t('受付は、その月が始まる時（日本時間の 1 日の 0 時）に締め切ります。答え合わせは、その月が終わった後に、Noah が自動で行います。当たった 1 口は 1 ポイントになります。数えられなかった時は無効になり、使ったポイントが戻ります。'),
    t('この Agent を作った人、名義を持つ人、名義を売り買いしている人は、参加できません。'),
  ];

  const resolution = (item: MarketItem) => <dl className={styles.resolution}>
    <div><dt>{t('締め切り')}</dt><dd>{dateTime.format(item.closesAt)}</dd></div>
    <div><dt>{t('答え合わせ')}</dt><dd>{dateTime.format(item.resolvesAt)}</dd></div>
    <div><dt>{t('結果')}</dt><dd>{item.outcome ? t(marketOutcomeLabel(item.outcome) ?? '') : item.open ? t('受付中') : t('答え合わせを待っています')}</dd></div>
    <div><dt>{t('数え方')}</dt><dd>{t('その月に、この Agent で依頼が最後まで終わった利用者の人数を数えます。')}</dd></div>
  </dl>;

  return <div className={styles.root} data-noah-market-layout id="noah-project-details" tabIndex={-1}>
    <div className={styles.layout}>
      <div className={styles.left}>
        <div ref={sentinel} className={styles.sentinel} aria-hidden="true" />
        <header className={styles.title} data-stuck={stuck || undefined} data-noah-market-section="title">
          <span className={styles.titleIcon}>{icon}</span>
          <div className={styles.titleText}>
            <p className={styles.category}><span>{t(topic)}</span>{provider && <><span className={styles.dot} aria-hidden="true">·</span><a className={styles.hit} href={`/noah?${new URLSearchParams({ q: provider })}#noah-collection`} title={t('{provider}のAgentを探す', { provider })}>{provider}</a></>}</p>
            <h1>{name}</h1>
          </div>
          <div className={styles.titleTools}>
            <NoahAgentShare id={shareProjectId ?? agentRef} name={name} summary={name} kind={shareProjectId ? "project" : "ready"} compact />
            <button type="button" className={`${styles.iconButton} ${styles.hit}`} aria-label={t('リンクを写す')} onClick={() => void copyLink()}><LinkIcon size={18} aria-hidden="true" /></button>
          </div>
        </header>
        {meta && <div className={styles.meta}>{meta}</div>}
        {delivery}
        {manualUrl ? <input aria-label={t('リンクを写す')} readOnly value={manualUrl} onFocus={event => event.currentTarget.select()} style={{ width: '100%', minHeight: 44, boxSizing: 'border-box' }} /> : copied && <output className={styles.status}>{copied}</output>}

        {chips.current.length + chips.past.length > 0 && <fieldset className={styles.chips} aria-label={t('月')} data-noah-market-section="months">
          {chips.past.length > 0 && <button type="button" className={`${styles.chip} ${styles.hit}`} aria-expanded={pastOpen} onClick={() => setPastOpen((open) => !open)}>{t('過去')} ▾</button>}
          {chips.current.map((item) => <button key={item.month} type="button" className={`${styles.chip} ${styles.hit}`} aria-pressed={item.month === selectedMonth}
            onClick={() => setMonth(item.month)}>{item.month}</button>)}
          {pastOpen && <div className={styles.pastList}>{chips.past.map((item) => <button key={item.month} type="button" className={`${styles.chip} ${styles.hit}`} aria-pressed={item.month === selectedMonth}
            onClick={() => setMonth(item.month)}><span className={styles.pastMark} data-outcome={item.outcome ?? undefined} aria-hidden="true" />{item.month} {t(marketOutcomeLabel(item.outcome) ?? '')}</button>)}</div>}
        </fieldset>}

        <section aria-label={t('「はい」の確率')} data-noah-market-section="chart">
          {series.length > 0 && <div className={styles.legend}>{series.map((line) => {
            const item = markets.find((other) => other.month === line.id)!;
            return <span key={line.id} className={styles.legendItem}><i className={styles.legendDot} style={{ background: line.color }} aria-hidden="true" />
              <span className={styles.legendName}>{rowName(item)}</span><span className={styles.legendValue} style={wide ? undefined : { background: line.color }}>{marketPercent(marketProbability(item))}%</span></span>;
          })}</div>}
          {series.length > 0 ? <NoahMarketChart series={series} start={span.start} end={span.end} />
            : <div className={styles.chartEmpty} role={failed ? 'alert' : undefined}>{loading ? t('読み込み中…') : failed ? <span>{t('市場を読み込めませんでした。')} <button type="button" className={styles.more} onClick={() => void refresh()}>{t('更新')}</button></span> : t('まだ市場がありません')}</div>}
          {market && <div className={styles.chartRow}>
            <div className={styles.chartFacts}>
              <span className={styles.volume}><Trophy size={16} aria-hidden="true" />{t('売り買い {points} pt', { points: marketPointsNumber(market.volumeMilli ?? 0).toLocaleString(locale) })}</span>
              <i className={styles.divider} aria-hidden="true" />
              <span className={styles.deadline}><Clock size={16} aria-hidden="true" />{t('締め切り {date}', { date: date.format(market.closesAt) })}</span>
            </div>
            <fieldset className={styles.ranges} aria-label={t('期間')}>
              {MARKET_RANGES.map((item) => <button key={item.id} type="button" className={`${styles.range} ${styles.hit}`} data-range={item.id} aria-pressed={range === item.id}
                onClick={() => setRange(item.id)}>{item.id === 'all' && !wide ? t('最大') : t(item.label)}</button>)}
            </fieldset>
          </div>}
        </section>

        {chips.current.length > 0 && <div className={styles.rows} data-noah-market-section="rows">
          {chips.current.map((item) => {
            const open = openRow === item.month, change = marketChange24h(item, now);
            // 行の全体が押せる（手本と同じ）。キーボードでは、名前のボタンで開く。ボタン・リンク・開いた中を押した時は、行を開け閉めしない。
            return <div key={item.month} className={styles.row} role="presentation" onClick={(event) => {
              if ((event.target as Element | null)?.closest?.('button, a, [data-row-inner]')) return;
              setOpenRow(open ? null : item.month); setRowTab('graph');
            }}>
              <div className={styles.rowMain}>
                <button type="button" className={styles.rowName} aria-expanded={open} onClick={() => { setOpenRow(open ? null : item.month); setRowTab('graph'); }}>
                  <strong>{rowName(item)}</strong>
                  <span>{t('売り買い {points} pt', { points: marketPointsNumber(item.volumeMilli ?? 0).toLocaleString(locale) })}</span>
                </button>
                <div className={styles.prob}>
                  <strong>{marketPercent(marketProbability(item))}%</strong>
                  {change && <span className={styles.change} data-direction={change.direction}>{change.direction === 'up' ? '▲' : '▼'} {change.points}%</span>}
                </div>
                {item.open && gated ? (holding(item) ? <div className={styles.rowButtons}>
                  <button type="button" className={styles.sideButton} data-side={item.heldYes > 0 ? 'yes' : 'no'} disabled={!!retry} onClick={() => release(item)}>{t('手放す')}</button>
                </div> : null) : item.open ? <div className={styles.rowButtons}>
                  {(['yes', 'no'] as const).map((which) => <button key={which} type="button" className={styles.sideButton} data-side={which}
                    aria-pressed={item.month === selectedMonth && side === which && action === 'buy'} disabled={!!retry} onClick={() => choose(item, which)}>
                    {which === 'yes' ? t('購入 はい') : t('購入 いいえ')} <b>{marketPointsText(marketUnitPrice(item, which))}</b></button>)}
                </div> : <span className={styles.rowState}>{t('答え合わせを待っています')}</span>}
              </div>
              <div className={styles.rowMore} data-open={open || undefined}><div>
                {open && <div className={styles.rowInner} data-row-inner>
                  <div className={styles.miniTabs} role="tablist" aria-label={rowName(item)}>
                    <button type="button" role="tab" className={`${styles.miniTab} ${styles.hit}`} aria-selected={rowTab === 'graph'} onClick={() => setRowTab('graph')}>{t('グラフ')}</button>
                    <button type="button" role="tab" className={`${styles.miniTab} ${styles.hit}`} aria-selected={rowTab === 'resolution'} onClick={() => setRowTab('resolution')}>{t('決まり方')}</button>
                  </div>
                  {rowTab === 'graph' ? (() => { const one = seriesOf([item]), d = domain(one); return <NoahMarketChart series={one} start={d.start} end={d.end} />; })() : resolution(item)}
                </div>}
              </div></div>
            </div>;
          })}
          {chips.past.length > 0 && <>
            <button type="button" className={`${styles.resolvedToggle} ${styles.hit}`} aria-expanded={resolvedOpen} onClick={() => setResolvedOpen((open) => !open)}>{t('結果の出た月を見る')} {resolvedOpen ? '▴' : '▾'}</button>
            {resolvedOpen && chips.past.map((item) => <div key={item.month} className={styles.resolvedRow}><span>{rowName(item)}</span><b>{t(marketOutcomeLabel(item.outcome) ?? '')}</b></div>)}
          </>}
        </div>}

        {view?.worth && <NoahPublicWorthBox key={agentRef} agentRef={agentRef} />}

        {gated && phaseLine}

        {!gated && view?.prizes && (() => {
          const line = view.prizes, prizeText = (prize: { neurons: number; eggTickets: number }) => prize.neurons > 0
            ? t('ニューロン {neurons}・たまご券 {tickets} 枚', { neurons: prize.neurons.toLocaleString(locale), tickets: prize.eggTickets })
            : t('たまご券 {tickets} 枚', { tickets: prize.eggTickets });
          return <section className={styles.prize} data-noah-market-section="prizes" aria-label={t('予測の賞')}>
            <button type="button" className={styles.prizeLine} aria-expanded={prizeOpen} aria-controls="noah-market-prizes" onClick={() => void togglePrizes()}>
              <Trophy size={16} aria-hidden="true" />
              <strong>{line.rank ? t('今月の順位 {rank} 位', { rank: line.rank }) : t('今月の順位 まだありません')}</strong>
              <span>{t('1 位の賞: {prize}', { prize: prizeText(line.first) })}</span>
              <span aria-hidden="true">{prizeOpen ? '▴' : '▾'}</span>
            </button>
            {prizeOpen && <div id="noah-market-prizes" className={styles.prizeMore}>
              {prizeFailed ? <p className={styles.quiet} role="alert">{t('順位を読み込めませんでした。')}</p>
                : !prizeTop ? <p className={styles.quiet}>{t('読み込み中…')}</p>
                : prizeTop.length ? <ol className={styles.list}>{prizeTop.map((row) => <li key={row.rank}>
                  <span>{t('{rank} 位', { rank: row.rank })} · {t('+{points} pt', { points: marketPointsNumber(row.gainMilli).toLocaleString(locale) })}</span>
                  <span>{prizeText(row)}</span>
                </li>)}</ol> : <p className={styles.quiet}>{t('まだ順位はありません。')}</p>}
              <p className={styles.quiet}>{t('その月に結果が出た市場で、ポイントが多く増えた順です。取引が 3 件より少ない人と、Agent の関係者は入りません。')}</p>
              {line.provisional && <p className={styles.quiet}>{t('今の順位です。賞を受け取る人は、月の締めの後に決まります。')}</p>}
              <p className={styles.quiet}>{t('賞は、ニューロンとたまご券です。現金は出ません。')} {t('ポイントは買えません。')}</p>
            </div>}
          </section>;
        })()}

        <section className={styles.section} data-noah-market-section="rules">
          <div className={styles.tabs} role="tablist" aria-label={t('ルール')}>
            <button type="button" role="tab" id="noah-market-tab-rules" aria-controls="noah-market-panel-rules" className={`${styles.tab} ${styles.hit}`} aria-selected={rulesTab === 'rules'} onClick={() => setRulesTab('rules')}>{t('ルール')}</button>
            <button type="button" role="tab" id="noah-market-tab-context" aria-controls="noah-market-panel-context" className={`${styles.tab} ${styles.hit}`} aria-selected={rulesTab === 'context'} onClick={() => setRulesTab('context')}>{t('市場コンテキスト')}</button>
          </div>
          <div role="tabpanel" id="noah-market-panel-rules" aria-labelledby="noah-market-tab-rules" hidden={rulesTab !== 'rules'}>
            <div className={styles.rules} data-clamped={!rulesOpen || undefined}>{rules.map((text) => <p key={text}>{text}</p>)}</div>
            <button type="button" className={`${styles.more} ${styles.hit}`} aria-expanded={rulesOpen} onClick={() => setRulesOpen((open) => !open)}>{rulesOpen ? t('表示を減らす') : t('さらに表示')}</button>
            {market?.opensAt !== undefined && <p className={styles.opened}><b>{t('マーケット開始日：')}</b> {dateTime.format(market.opensAt)}</p>}
            <div className={styles.sources}>
              <div className={styles.sourceBox}><ScrollText aria-hidden="true" /><p><span>{t('数える元')}</span><strong>{t('Noah の仕事の記録（完了した依頼）')}</strong></p></div>
              <div className={styles.sourceBox}><ShieldCheck aria-hidden="true" /><p><span>{t('答え合わせ')}</span><strong>{t('Noah が、翌月の初めに自動で行います')}</strong></p></div>
            </div>
          </div>
          <div role="tabpanel" id="noah-market-panel-context" aria-labelledby="noah-market-tab-context" className={styles.context} hidden={rulesTab !== 'context'}>{context}</div>
        </section>

        <section className={styles.section} data-noah-market-section="social">
          <div className={styles.tabs} role="tablist" aria-label={t('口コミ・評価')}>
            {([['feedback', '口コミ・評価'], ['holders', 'トップホルダー'], ['positions', 'ポジション'], ['activity', 'アクティビティ']] as const).map(([id, label]) =>
              <button key={id} type="button" role="tab" id={`noah-market-tab-${id}`} aria-controls={`noah-market-panel-${id}`} className={`${styles.tab} ${styles.hit}`} aria-selected={social === id} onClick={() => setSocial(id)}>{t(label)}</button>)}
          </div>
          <div role="tabpanel" id="noah-market-panel-feedback" aria-labelledby="noah-market-tab-feedback" hidden={social !== 'feedback'}>{feedback}</div>
          <div role="tabpanel" id="noah-market-panel-holders" aria-labelledby="noah-market-tab-holders" hidden={social !== 'holders'}>
            {market && ((market.holders?.yes.length ?? 0) + (market.holders?.no.length ?? 0)) > 0 ? <div className={styles.holders}>
              {(['yes', 'no'] as const).map((which) => <div key={which}><h3 className={which === 'yes' ? styles.yesText : styles.noText}>{which === 'yes' ? t('はい') : t('いいえ')}</h3>
                <ol>{(market.holders?.[which] ?? []).map((count, index) => <li key={index}><span>{t('{rank} 位', { rank: index + 1 })}</span><b>{t('{count} 口', { count })}</b></li>)}</ol></div>)}
            </div> : <p className={styles.quiet}>{t('まだ持っている人はいません。')}</p>}
          </div>
          <div role="tabpanel" id="noah-market-panel-positions" aria-labelledby="noah-market-tab-positions" hidden={social !== 'positions'}>
            {!view?.ownerScope ? <p className={styles.quiet}>{t('参加には利用権を確認できるeSIM接続が必要です。')}</p> : <>
              {view.availableMilli !== null && <p className={styles.quiet}>{t('使えるポイント {points}', { points: marketPointsText(view.availableMilli) })}</p>}
              {markets.some((item) => item.heldYes > 0 || item.heldNo > 0) ? <ul className={styles.list}>{markets.filter((item) => item.heldYes > 0 || item.heldNo > 0).map((item) =>
                <li key={item.month}><span>{rowName(item)}</span><span><span className={styles.yesText}>{t('はい')} {t('{count} 口', { count: item.heldYes })}</span> · <span className={styles.noText}>{t('いいえ')} {t('{count} 口', { count: item.heldNo })}</span></span></li>)}</ul>
                : <p className={styles.quiet}>{t('まだ持っていません。')}</p>}
            </>}
          </div>
          <div role="tabpanel" id="noah-market-panel-activity" aria-labelledby="noah-market-tab-activity" hidden={social !== 'activity'}>
            {market?.activity?.length ? <ul className={styles.list}>{market.activity.map((line, index) => <li key={`${line.placedAt}:${index}`}>
              <span>{line.quantity > 0 ? t('買い') : t('売り')} · <span className={line.side === 'yes' ? styles.yesText : styles.noText}>{line.side === 'yes' ? t('はい') : t('いいえ')}</span> · {t('{count} 口', { count: Math.abs(line.quantity) })} · {marketPointsText(Math.abs(line.costMilli))}</span>
              <time dateTime={new Date(line.placedAt).toISOString()}>{dateTime.format(line.placedAt)}</time>
            </li>)}</ul> : <p className={styles.quiet}>{t('まだ注文はありません。')}</p>}
          </div>
        </section>

        {!wide && related && <div className={styles.relatedNarrow}>{related}</div>}

        {children}

        <div className={styles.bar} data-noah-market-section="connect">
          {!wide && (!gated ? <button type="button" className={styles.barTrade} onClick={() => setSheet(true)}>{t('取引')}</button>
            : canRelease && <button type="button" className={styles.barTrade} onClick={() => { const item = markets.find(holding); if (item) release(item); }}>{t('手放す')}</button>)}
          {actionNote && <p className={styles.barNote}>{actionNote}</p>}
          <div data-eye-lock="connect" className={styles.barAction}>{connectAction}</div>
        </div>
      </div>

      {wide && <aside className={styles.aside} aria-label={t('売り買い')}>
        {!gated || canRelease ? <div className={styles.card}>{ticket}</div> : phaseLine}
        {disclaimer}
        {related}
      </aside>}
    </div>

    {!wide && sheet && (!gated || canRelease) && <>
      <button type="button" className={styles.backdrop} aria-label={t('閉じる')} onClick={() => setSheet(false)} />
      <dialog open className={styles.sheet} aria-modal="true" aria-label={t('売り買い')} ref={sheetRef} tabIndex={-1}>
        <button type="button" className={`${styles.iconButton} ${styles.hit} ${styles.sheetClose}`} aria-label={t('閉じる')} onClick={() => setSheet(false)}><X size={20} aria-hidden="true" /></button>
        {ticket}
        {disclaimer}
      </dialog>
    </>}
  </div>;
}
