'use client';
/**
 * 売り買いのカードの中身（task 276。設計: docs/noah/spec-276-detail-as-prediction-market.md の 2.9 と 5.3）。
 * 幅 1024 px 以上は右の列のカード、狭い時は下から出る板。同じ部品を 2 つの入れ物で使う。状態は呼ぶ側（noah-market-detail）が持つ。
 */
import type { ReactNode } from 'react';
import { CircleCheck } from 'lucide-react';
import { useNoahLocale } from './noah-locale';
import { MARKET_MAX_UNITS, marketMaxUnits, marketPointsText, marketTicketAmounts, marketUnitPrice,
  type MarketAction, type MarketItem, type MarketSide, type MarketTicketState, type MarketView } from '@/lib/noah-market-view';
import styles from './noah-market-detail.module.css';

export type NoahMarketTicketProps = {
  icon: ReactNode; agentName: string; question: string | null; view: MarketView | null; market: MarketItem | null; state: MarketTicketState;
  side: MarketSide; action: MarketAction; units: number; busy: boolean; notice: string;
  onSide: (side: MarketSide) => void; onAction: (action: MarketAction) => void; onUnits: (units: number) => void; onTrade: () => void;
  /** 売り買いの第 1 段階（作業票 297）で、口を持つ人に「手放す」だけを出す。購入・売却のタブを描かない（呼ぶ側が action を sell にする）。 */
  sellOnly?: boolean;
};

export default function NoahMarketTicket(props: NoahMarketTicketProps) {
  const { t } = useNoahLocale();
  const { icon, agentName, question, view, market, state, side, action, units, busy, notice } = props;
  const sideLabel = side === 'yes' ? t('はい') : t('いいえ');
  const head = <div className={styles.ticketHead}>
    <span className={styles.ticketIcon} aria-hidden="true">{icon}</span>
    <p><span className={styles.ticketName}>{agentName}</span>
      {question && <span className={styles.ticketQuestion}>{question} · <span className={side === 'yes' ? styles.yesText : styles.noText}>{sideLabel}</span></span>}</p>
  </div>;
  const output = notice ? <output className={styles.notice}>{notice}</output> : null;

  if (state.kind === 'loading' || state.kind === 'empty') return <div className={styles.ticket}>
    {head}
    {state.kind === 'empty' && <p className={styles.note}>{t('このAgentで売買できる市場はまだありません。初回は、仕事を完了した利用者が1人以上いる掲載Agentに市場が開きます。')}</p>}
    <button type="button" className={styles.trade} disabled>{t(state.label)}</button>
    {output}
  </div>;

  if (state.kind === 'closed') return <div className={styles.ticket}>
    {head}
    <div className={styles.result}>
      <CircleCheck aria-hidden="true" />
      <strong>{t(state.label)}</strong>
      {question && <span>{question}</span>}
    </div>
    {output}
  </div>;

  const amounts = market ? marketTicketAmounts(market, side, action, units) : null;
  const price = (which: MarketSide) => market ? marketPointsText(marketUnitPrice(market, which, action)) : '';
  const max = market ? marketMaxUnits(market, side, action, view?.availableMilli ?? null) : 0;
  const locked = busy || state.kind === 'retry';
  const add = (n: number) => props.onUnits(Math.min(MARKET_MAX_UNITS, Math.max(0, (Number.isInteger(units) ? units : 0) + n)));
  return <div className={styles.ticket}>
    {head}
    {props.sellOnly ? <p className={styles.note}>{t('売り買いは、次の段階で始まります。持っている口は、今も手放せます。')}</p> : <div className={styles.actionTabs} role="tablist" aria-label={t('売り買い')}>
      {(['buy', 'sell'] as const).map((value) => <button key={value} type="button" role="tab" className={`${styles.actionTab} ${styles.hit}`} aria-selected={action === value}
        disabled={locked} onClick={() => props.onAction(value)}>{value === 'buy' ? t('購入') : t('売却')}</button>)}
    </div>}
    <fieldset className={styles.sides} aria-label={t('予測')}>
      {(['yes', 'no'] as const).map((value) => <button key={value} type="button" className={styles.ticketSide} data-side={value} aria-pressed={side === value}
        disabled={locked} onClick={() => props.onSide(value)}>{value === 'yes' ? t('はい') : t('いいえ')} <b>{price(value)}</b></button>)}
    </fieldset>
    <div className={styles.amount}>
      <label htmlFor="noah-market-units">{t('口数')}</label>
      <input id="noah-market-units" inputMode="numeric" autoComplete="off" placeholder="0" disabled={locked} value={units > 0 ? String(units) : ''}
        aria-describedby="noah-market-units-note"
        onChange={(event) => { const digits = event.target.value.replace(/\D/gu, '').slice(0, 4); props.onUnits(digits ? Number(digits) : 0); }} />
    </div>
    <div className={styles.quick}>
      {[1, 5, 10].map((n) => <button key={n} type="button" className={`${styles.quickButton} ${styles.hit}`} disabled={locked} onClick={() => add(n)}>+{n}</button>)}
      <button type="button" className={`${styles.quickButton} ${styles.hit}`} disabled={locked || max < 1} onClick={() => props.onUnits(max)}>{t('最大')}</button>
    </div>
    {amounts && <dl className={styles.totals}>
      {action === 'buy' ? <>
        <div><dt>{t('支払い')}</dt><dd>{marketPointsText(amounts.payMilli)}</dd></div>
        <div><dt>{t('当たった時の受け取り')}</dt><dd className={styles.payout}>{marketPointsText(amounts.payoutMilli)}</dd></div>
      </> : <div><dt>{t('受け取りの見込み')}</dt><dd>{marketPointsText(amounts.receiveMilli)}</dd></div>}
    </dl>}
    <p className={styles.note} id="noah-market-units-note">{t('1回に{max}口まで。当たった1口は1ポイントになります。', { max: MARKET_MAX_UNITS })}
      {view?.availableMilli !== null && view?.availableMilli !== undefined && <> {t('使えるポイント {points}', { points: marketPointsText(view.availableMilli) })}</>}</p>
    {state.kind === 'signin' && <p className={styles.note}>{t('参加には利用権を確認できるeSIM接続が必要です。')}</p>}
    {state.kind === 'related' && <p className={styles.note}>{t('このAgentの関係者は参加できません。')}</p>}
    <button type="button" className={`${styles.trade} ${styles.hit}`} disabled={!state.enabled || busy} onClick={props.onTrade}>{busy ? t('送っています…') : props.sellOnly && state.kind === 'ready' ? t('手放す') : t(state.label)}</button>
    {output}
  </div>;
}
