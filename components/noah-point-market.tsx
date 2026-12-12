'use client';

import { useEffect, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { POINT_MARKET_FIRST_COMPLETIONS, POINT_MARKET_MONTHLY_COMPLETIONS, POINT_MARKET_POSITION_LIMIT, pointMarketProbability, pointMarketQuote } from '@/lib/noah-point-market';
import styles from './noah-akira-money.module.css';
import marketStyles from './noah-point-market.module.css';

type Market = { month: string; opensAt?: number; volumeMilli?: number; closesAt: number; resolvesAt: number; outcome: 'yes' | 'no' | 'void' | null;
  open: boolean; pausedUntil?: number | null; yes: number; no: number; revision: number; heldYes: number; heldNo: number; threshold: number;
  history?: { day: string; probability: number }[]; participation?: { holders: number; concentrated: boolean } };
type View = { ownerScope: string | null; availableMilli: number | null; canTrade: boolean; markets: Market[] };
type Side = 'yes' | 'no';
const points = new Intl.NumberFormat('ja', { maximumFractionDigits: 3 });
const time = new Intl.DateTimeFormat('ja', { timeZone: 'Asia/Tokyo', dateStyle: 'medium', timeStyle: 'short' });

function MarketRules() {
  return <details className={marketStyles.rules}>
    <summary>市場が開く条件とルール</summary>
    <ol>
      <li>Noahで利用できる接続先を登録して公開します。初回は、このAgentで仕事を完了した利用者が{POINT_MARKET_FIRST_COMPLETIONS}人以上になると、翌月の市場を自動で開きます。</li>
      <li>2回目以降は、市場を開く月の月初前30日間に完了した利用者が{POINT_MARKET_MONTHLY_COMPLETIONS}人以上必要です。受付は対象月の開始前までです。</li>
      <li>対象月に仕事を完了した利用者が{POINT_MARKET_MONTHLY_COMPLETIONS}人以上かをNoahの実行記録で判定します。同じ利用者は1人として数えます。</li>
      <li>参加には利用権を確認できるeSIM接続が必要です。Agentの関係者は注文できません。無料ポイントで売買し、1人の保有上限は両側合計{POINT_MARKET_POSITION_LIMIT}口です。</li>
      <li>複数の参加者による同方向の注文で確率が急変する兆候を検知したときは、注文の受付を一時停止します。</li>
    </ol>
  </details>;
}

function ProbabilityChart({ history = [], empty = '最初の取引から確率が表示されます。' }: { history?: Market['history']; empty?: string }) {
  const [days, setDays] = useState(0);
  const [cursor, setCursor] = useState<number | null>(null);
  const dayNumber = (date: string) => Date.parse(date) / 86_400_000;
  const last = history.at(-1);
  const end = last ? dayNumber(last.day) : 0;
  const shown = days ? history.filter(({ day }) => dayNumber(day) >= end - days + 1) : history;
  const first = shown[0];
  const start = first ? dayNumber(first.day) : end;
  const coordinates = shown.map(({ day, probability }) => ({
    x: end === start ? 300 : 6 + 588 * (dayNumber(day) - start) / (end - start), y: 136 - 132 * probability,
  }));
  const sample = cursor === null ? undefined : shown[cursor];
  const selected = cursor === null ? undefined : coordinates[cursor];
  const activePoint = selected ?? coordinates.at(-1);
  const format = (value: number) => Math.round(value * 100);
  function chooseRange(range: number) {
    setDays(range);
    setCursor(null);
  }

  return <figure className={marketStyles.chart}>
    <div className={marketStyles.chartTop}>
      <figcaption>日別の市場確率 <span data-side="yes">はい</span> <span data-side="no">いいえ</span></figcaption>
      {sample && <span className={marketStyles.sample}>{sample.day}　はい {format(sample.probability)}% ／ いいえ {100 - format(sample.probability)}%</span>}
    </div>
    <div className={marketStyles.plot}>
      <div className={marketStyles.canvas}>
        {coordinates.length ? <svg viewBox="0 0 600 140" preserveAspectRatio="none" aria-hidden="true"
          onPointerMove={(event) => {
            const area = event.currentTarget.getBoundingClientRect();
            if (!area.width) return;
            const x = 600 * (event.clientX - area.left) / area.width;
            const nearest = coordinates.reduce((best, item, index) =>
              Math.abs(item.x - x) < Math.abs(coordinates[best].x - x) ? index : best, 0);
            setCursor(nearest);
          }} onPointerLeave={() => setCursor(null)}>
          <polyline data-side="yes" points={coordinates.map(({ x, y }) => `${x},${y}`).join(' ')}
            stroke="currentColor" vectorEffect="non-scaling-stroke" strokeWidth="3" fill="none" />
          <polyline data-side="no" points={coordinates.map(({ x, y }) => `${x},${140 - y}`).join(' ')}
            stroke="currentColor" vectorEffect="non-scaling-stroke" strokeWidth="2.5" fill="none" />
          {selected && <line x1={selected.x} x2={selected.x} y1="0" y2="140" className={marketStyles.cursor} vectorEffect="non-scaling-stroke" />}
          {activePoint && <g>
            <circle data-side="yes" cx={activePoint.x} cy={activePoint.y} r="4" fill="currentColor" />
            <circle data-side="no" cx={activePoint.x} cy={140 - activePoint.y} r="4" fill="currentColor" />
          </g>}
        </svg> : <p>{empty}</p>}
      </div>
      <div className={marketStyles.axis} aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div>
    </div>
    {first && last && <>
      <div className={marketStyles.dates}><time dateTime={first.day}>{first.day}</time>
        {first !== last && <time dateTime={last.day}>{last.day}</time>}</div>
      {history.length > 1 && <div className={marketStyles.range} aria-label="最終取引日を基準とする表示期間">
        <button type="button" className={marketStyles.choice} aria-pressed={days === 7} onClick={() => chooseRange(7)}>1週間</button>
        <button type="button" className={marketStyles.choice} aria-pressed={days === 30} onClick={() => chooseRange(30)}>1か月</button>
        <button type="button" className={marketStyles.choice} aria-pressed={!days} onClick={() => chooseRange(0)}>全期間</button>
      </div>}
      <details className={marketStyles.rules}><summary>日ごとの値</summary>
        <ul aria-label="取引があった日ごとの確率">{shown.map(({ day, probability }) =>
          <li key={day}><time dateTime={day}>{day}</time>　はい {format(probability)}% ／ いいえ {100 - format(probability)}%</li>)}</ul>
      </details>
    </>}
  </figure>;
}

function MarketSetupBody() {
  return <div className={marketStyles.layout}>
    <div className={marketStyles.data}>
      <h3>対象月にこのAgentで仕事を完了する利用者が{POINT_MARKET_MONTHLY_COMPLETIONS}人以上になる？</h3>
      <ProbabilityChart empty="市場が開くと確率が表示されます。" />
    </div>
    <aside className={marketStyles.ticket} aria-label="市場の準備状況">
      <h3>市場の準備中</h3>
      <ol><li>Noahで使える接続先を公開</li><li>最初の利用者が仕事を完了</li></ol>
    </aside>
  </div>;
}

export function NoahPointMarketSetup() {
  return <section className={marketStyles.market} aria-label="無料ポイントの予測市場">
    <h2>無料ポイントの予測市場</h2>
    <MarketSetupBody />
    <MarketRules />
  </section>;
}

async function readMarket(endpoint: string, signal?: AbortSignal): Promise<View> {
  const response = await fetch(endpoint, { cache: 'no-store', signal });
  const body = await response.json() as (View & { error?: string }) | null;
  if (response.status === 404 && body?.error === 'not_listed') {
    return { markets: [], ownerScope: null, availableMilli: null, canTrade: false };
  }
  if (!response.ok || !body || !Array.isArray(body.markets)) throw new Error('market');
  return body;
}

export default function NoahPointMarket({ agentRef, inline = false }: { agentRef: string; inline?: boolean }) {
  const endpoint = `/api/noah/point-market?agentRef=${encodeURIComponent(agentRef)}`;
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState<View | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(inline);
  const [month, setMonth] = useState<string | null>(null);
  const [side, setSide] = useState<Side>('yes');
  const [action, setAction] = useState<'buy' | 'sell'>('buy');
  const [units, setUnits] = useState(1);
  const [retry, setRetry] = useState<{ id: string; month: string; side: Side; quantity: number; revision: number; costMilli: number } | null>(null);

  useEffect(() => {
    if (!inline) return;
    const controller = new AbortController();
    void readMarket(endpoint, controller.signal).then(
      (result) => { if (!controller.signal.aborted) setView(result); },
      () => { if (!controller.signal.aborted) setNotice('市場を読み込めませんでした。'); },
    ).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [endpoint, inline]);

  async function load() {
    setView(await readMarket(endpoint));
  }

  async function refresh() {
    setBusy(true); setNotice('');
    try { await load(); } catch { setNotice('市場を読み込めませんでした。'); }
    finally { setBusy(false); }
  }

  const displayed = view?.markets.find((item) => item.month === (retry?.month ?? month))
    ?? view?.markets.find((item) => item.open || item.pausedUntil) ?? view?.markets[0];
  const market = displayed?.open ? displayed : undefined;
  const yesChance = displayed ? Math.round(100 * pointMarketProbability(displayed.yes, displayed.no)) : null;
  const quantity = action === 'buy' ? units : -units;
  const validQuantity = Number.isInteger(units) && units >= 1 && units <= 100;
  const quote = market && validQuantity ? pointMarketQuote(market.yes, market.no, side, quantity) : null;
  const held = side === 'yes' ? market?.heldYes : market?.heldNo;
  const aboveLimit = Boolean(market && quantity > 0 && market.heldYes + market.heldNo + quantity > POINT_MARKET_POSITION_LIMIT);

  async function trade() {
    if (!view?.ownerScope || busy || (!retry && (!market || quote === null))) return;
    const order = retry ?? (market && quote !== null ? { side, quantity, id: crypto.randomUUID(), month: market.month, revision: market.revision, costMilli: quote } : null);
    if (!order) return;
    setRetry(order); setBusy(true); setNotice('');
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: view.ownerScope }, body: JSON.stringify(order) });
      if (response.status >= 500) throw new Error('market');
      const result = await response.json() as { error?: string };
      setRetry(null);
      setNotice(response.ok ? '注文を記録しました。' : result.error === 'market_paused'
        ? '市場の受付を一時停止しました。この注文は成立していません。'
        : '注文は成立しませんでした。価格と残高を見直してください。');
      await load();
    } catch { setNotice('接続を確認できませんでした。表示を更新するか、同じ注文の結果を確認してください。'); }
    finally { setBusy(false); }
  }

  const content = <>
      {view && view.markets.length > 1 && <label className={marketStyles.field}>対象月
        <select disabled={busy || !!retry} value={displayed?.month ?? ''} onChange={(event) => setMonth(event.target.value)}>
          {view.markets.map(({ month }) => <option key={month} value={month}>{month}</option>)}
        </select>
      </label>}
      {displayed ? <div className={marketStyles.layout}>
        <div className={marketStyles.data}>
          <h3>{displayed.month}にこのAgentで仕事を完了する利用者が{displayed.threshold}人以上になる？</h3>
          {yesChance !== null && <div className={marketStyles.odds}>
            <span>はい <strong>{yesChance}%</strong></span><span>いいえ <strong>{100 - yesChance}%</strong></span>
          </div>}
          <p className={marketStyles.metadata}>
            {displayed.volumeMilli != null && <span>累計取引量 {points.format(displayed.volumeMilli / 1000)} ポイント</span>}
            {displayed.opensAt != null && <span>開設 {time.format(displayed.opensAt)}</span>}
            <span>締め切り {time.format(displayed.closesAt)}</span><span>精算 {time.format(displayed.resolvesAt)}</span>
          </p>
          {displayed.participation && <p className={marketStyles.muted}>
            保有者 {displayed.participation.holders}人
            {displayed.participation.holders < 5 && ' · 参考値'}
            {displayed.participation.concentrated && ' · 最大の保有者が全体の半分以上'}
          </p>}
          <ProbabilityChart key={displayed.month} history={displayed.history} />
        </div>
        <aside className={marketStyles.ticket} aria-label="無料ポイントの注文">
          <h3>注文</h3>
          {view?.availableMilli != null && <p className={marketStyles.balance}>残高 <strong>{points.format(view.availableMilli / 1000)} ポイント</strong></p>}
          {view?.ownerScope && <p>保有　はい {displayed.heldYes} ／ いいえ {displayed.heldNo}</p>}
          {displayed.outcome ? <p>{displayed.outcome === 'void' ? '無効・精算済み' : `結果 ${displayed.outcome === 'yes' ? 'はい' : 'いいえ'}・精算済み`}</p>
            : displayed.pausedUntil ? <output>注文受付を一時停止中。再開予定 {time.format(displayed.pausedUntil)}。時刻を過ぎたら「更新」で確認できます。</output>
              : !market ? <p>答え合わせを待っています。</p>
                : !view?.canTrade && <p>{view?.ownerScope ? 'このAgentの関係者は参加できません。' : '参加には利用権を確認できるeSIM接続が必要です。'}</p>}
          {market && view?.canTrade && !retry && <>
            <div className={marketStyles.actions} aria-label="売買の方法">
              <button type="button" className={marketStyles.choice} disabled={busy} aria-pressed={action === 'buy'} onClick={() => setAction('buy')}>買う</button>
              <button type="button" className={marketStyles.choice} disabled={busy} aria-pressed={action === 'sell'} onClick={() => setAction('sell')}>売る</button>
            </div>
            <div className={marketStyles.actions} aria-label="予測する結果">
              <button type="button" className={marketStyles.choice} disabled={busy} aria-pressed={side === 'yes'} onClick={() => setSide('yes')}>はい</button>
              <button type="button" className={marketStyles.choice} disabled={busy} aria-pressed={side === 'no'} onClick={() => setSide('no')}>いいえ</button>
            </div>
            <label className={marketStyles.field}>数量（口）<input disabled={busy} type="number" min={1} max={100} step={1} value={units} onChange={(event) => setUnits(Number(event.target.value))} /></label>
            {quote !== null && <p className={marketStyles.balance}>{quote >= 0 ? '支払い' : '受取見込み'} <strong>{points.format(Math.abs(quote) / 1000)} ポイント</strong></p>}
            {aboveLimit && <p>保有上限は「はい」「いいえ」の合計 {POINT_MARKET_POSITION_LIMIT} 口です。</p>}
          </>}
          {((market && view?.canTrade) || retry) && <button type="button" className={styles.primary}
            disabled={busy || (!retry && (quote === null || !validQuantity || aboveLimit || quantity < -(held ?? 0) || quote > (view?.availableMilli ?? 0)))}
            onClick={() => void trade()}>{retry ? '同じ注文の結果を確認' : action === 'sell' ? '売却を確定' : '購入を確定'}</button>}
          {notice && <output className={styles.alert}>{notice}</output>}
        </aside>
      </div> : view ? <MarketSetupBody /> : <div className={marketStyles.data}>
        <output>{busy ? '市場を読み込み中…' : notice || 'このAgentで売買できる市場はまだありません。'}</output>
        <ProbabilityChart empty="市場が開くと確率が表示されます。" />
      </div>}
      <MarketRules />
      <button type="button" className={styles.secondary} disabled={busy || !!retry} onClick={() => void refresh()}>更新</button>
  </>;

  if (inline) return <section className={marketStyles.market} aria-label="無料ポイントの予測市場">
    <h2>無料ポイントの予測市場</h2>
    {content}
  </section>;

  return <details className={marketStyles.market} onToggle={(event) => {
    const open = event.currentTarget.open;
    setExpanded(open);
    if (open && !view && !busy) void refresh();
  }}>
    <summary className={marketStyles.heading}>無料ポイントの予測市場</summary>
    {expanded && content}
  </details>;
}
