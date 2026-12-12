'use client';

import { useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { POINT_MARKET_POSITION_LIMIT, pointMarketProbability, pointMarketQuote } from '@/lib/noah-point-market';
import styles from './noah-akira-money.module.css';
import chartStyles from './noah-agent-market-chart.module.css';

type Market = { month: string; closesAt: number; resolvesAt: number; outcome: 'yes' | 'no' | 'void' | null;
  open: boolean; yes: number; no: number; revision: number; heldYes: number; heldNo: number; threshold: number;
  history?: { day: string; probability: number }[]; participation?: { holders: number; concentrated: boolean } };
type View = { ownerScope: string | null; availableMilli: number | null; canTrade: boolean; markets: Market[] };
type Side = 'yes' | 'no';
const points = new Intl.NumberFormat('ja', { maximumFractionDigits: 3 });
const time = new Intl.DateTimeFormat('ja', { timeZone: 'Asia/Tokyo', dateStyle: 'medium', timeStyle: 'short' });

export default function NoahPointMarket({ agentRef }: { agentRef: string }) {
  const endpoint = `/api/noah/point-market?agentRef=${encodeURIComponent(agentRef)}`;
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState<View | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [side, setSide] = useState<Side>('yes');
  const [action, setAction] = useState<'buy' | 'sell'>('buy');
  const [units, setUnits] = useState(1);
  const [retry, setRetry] = useState<{ id: string; month: string; side: Side; quantity: number; revision: number; costMilli: number } | null>(null);

  async function load() {
    const result = await fetch(endpoint, { cache: 'no-store' });
    if (!result.ok) throw new Error('market');
    setView((await result.json()) as View);
  }

  async function refresh() {
    setBusy(true); setNotice('');
    try { await load(); } catch { setNotice('市場を読み込めませんでした。'); }
    finally { setBusy(false); }
  }

  const market = view?.markets.find((item) => item.open);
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
      setRetry(null);
      setNotice(response.ok ? '注文を記録しました。' : '注文は成立しませんでした。価格と残高を見直してください。');
      await load();
    } catch { setNotice('接続を確認できませんでした。表示を更新するか、同じ注文の結果を確認してください。'); }
    finally { setBusy(false); }
  }

  return <details className={styles.box} onToggle={(event) => {
    const open = event.currentTarget.open;
    setExpanded(open);
    if (open && !view && !busy) void refresh();
  }}>
    <summary className={styles.secondary}>無料ポイントの予測市場</summary>
    {expanded && <>
      <p className={styles.muted}>無料ポイントで参加できます。ポイントの購入・換金・譲渡はできません。</p>
      {view && view.availableMilli !== null && <p>使えるポイント {points.format(view.availableMilli / 1000)}</p>}
      {view && view.markets.length === 0 && <p>このAgentで売買できる市場はまだありません。初回は、仕事を完了した利用者が1人以上いる掲載Agentに市場が開きます。</p>}
      {view?.markets.map((item) => <section className={styles.statement} key={item.month}>
        <h3>{item.month}にこのAgentで仕事を完了する利用者が{item.threshold}人以上になる？</h3>
        <p>はい {Math.round(100 * pointMarketProbability(item.yes, item.no))}%</p>
        {item.participation && <p className={styles.muted}>
          保有者 {item.participation.holders}人
          {item.participation.holders < 5 && ' · 参加者が少ないため参考値'}
          {item.participation.concentrated && ' · 最大の保有者が全体の半分以上'}
        </p>}
        {item.history && item.history.length > 0 && <figure className={chartStyles.probability}>
          <figcaption>「はい」の日別確率</figcaption>
          <ol aria-label="取引があった日ごとの確率">
            {item.history.map(({ day, probability }) => <li key={day} aria-label={`${day} ${Math.round(100 * probability)}%`}>
              <div className={chartStyles.probabilityTrack} aria-hidden="true" title={`${day} ${Math.round(100 * probability)}%`}>
                <span style={{ height: `${100 * probability}%` }} />
              </div>
              <time dateTime={day}>{Number(day.slice(8))}日</time>
            </li>)}
          </ol>
        </figure>}
        <p>締め切り {time.format(item.closesAt)} · 答え合わせ {time.format(item.resolvesAt)}</p>
        <p>保有数　はい {item.heldYes} ／ いいえ {item.heldNo}</p>
        <p>{item.outcome === 'void' ? '無効・精算済み' : item.outcome ? `結果 ${item.outcome === 'yes' ? 'はい' : 'いいえ'}・精算済み` : item.open ? '受付中' : '答え合わせを待っています'}</p>
      </section>)}
      {((market && view?.canTrade) || retry) && <div className={styles.row}>
        <label className={styles.field}><span>予測</span><select disabled={busy || !!retry} value={side} onChange={(e) => setSide(e.target.value === 'yes' ? 'yes' : 'no')}>
          <option value="yes">はい</option><option value="no">いいえ</option>
        </select></label>
        <label className={styles.field}><span>売買</span><select disabled={busy || !!retry} value={action} onChange={(e) => setAction(e.target.value === 'sell' ? 'sell' : 'buy')}><option value="buy">購入</option><option value="sell">売却</option></select></label>
        <label className={styles.field}><span>数量</span><input disabled={busy || !!retry} type="number" min={1} max={100} step={1} value={units} onChange={(e) => setUnits(Number(e.target.value))} /></label>
        {quote !== null && <p>{quote >= 0 ? '支払い' : '受取見込み'} {points.format(Math.abs(quote) / 1000)} ポイント</p>}
        {aboveLimit && !retry && <p>保有上限は「はい」「いいえ」の合計 {POINT_MARKET_POSITION_LIMIT} 口です。</p>}
        <button type="button" className={styles.primary} disabled={busy || (!retry && (quote === null || !validQuantity || aboveLimit || quantity < -(held ?? 0) || quote > (view?.availableMilli ?? 0)))}
          onClick={() => void trade()}>{retry ? '同じ注文の結果を確認' : action === 'sell' ? '売る' : '買う'}</button>
      </div>}
      {market && view && !view.canTrade && <p className={styles.muted}>{view.ownerScope ? 'このAgentの関係者は参加できません。' : '参加には利用権を確認できるeSIM接続が必要です。'}</p>}
      <button type="button" className={styles.secondary} disabled={busy} onClick={() => void refresh()}>更新</button>
      {notice && <output className={styles.alert}>{notice}</output>}
    </>}
  </details>;
}
