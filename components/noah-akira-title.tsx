'use client';
/**
 * 「お金」の画面の中の箱「名義の売り買い」（task 217 の手順 13・task 221 の 3.4 の 8）。設計: docs/noah/agent-market.md の 4 章。
 * - 代金は、買い手が売り手へ、銀行振込で直接払う。Noah は代金を預からない。口座の番号を入れる所を作らない（R19・R22）。
 * - 出す額は、入口（GET /api/noah/akira）が返した実数だけ。率と最低額は limits から読む。画面の file に決めた数を書かない（R29）。
 * - 収益の率・値の見立て・先の月の数は出さない（弁護士の答え Q35・Q48 を待つ決まり）。
 * - titleOpen が偽の時は、お金の画面がこの箱を出さない。
 */
import { useEffect, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import styles from './noah-akira-money.module.css';

type Tier = { upToMinor: number | null; bps: number };
export type AkiraTitleLimits = { brokerFeeTiers?: Tier[]; brokerFeeMinMinor: number; brokerFeePayer?: 'seller' | 'buyer' };
type TradeState = 'offered' | 'agreed' | 'deposit_sent' | 'deposit_received' | 'fee_paid' | 'balance_sent' | 'balance_received' | 'done' | 'cancelled' | 'frozen';
type Action = 'title.agree' | 'title.deposit.sent' | 'title.deposit.received' | 'title.balance.sent' | 'title.balance.received';
export type AkiraTradeItem = { id: string; agentRef: string; priceMinor: number; state: TradeState; role: 'seller' | 'buyer'; next: Action | null };
type Facts = {
  agentRef: string; months: { month: string; creatorShareMinor: number }[]; paidLines: number; refundedLines: number; disputes: number;
  ownerSince: number | null; feeMinor: number; feePayer: 'seller' | 'buyer'; sellerGetsMinor: number; buyerPaysMinor: number;
};
type Trade = {
  id: string; agentRef: string; priceMinor: number; depositMinor: number; feeMinor: number; feePayer: 'seller' | 'buyer'; state: TradeState;
  frozenFrom: TradeState | null; role: 'seller' | 'buyer' | 'operator' | null; facts: Facts | null; factsDigest: string; terms: string;
  feeState: string | null; feeStatementId: string | null; next: Action | null;
  /** 引き継ぎの紙（売り場から作った売り買いだけ。task 222 の 2.3）。 */
  handover?: { work: string; keys: string; weak: string; reason: string } | null;
};
const HANDOVER: ['work' | 'keys' | 'weak' | 'reason', string][] = [
  ['work', '月に何をしていたか（手入れの中身と、かかった時間）'], ['keys', '外の鍵や設定のうち、買い手が入れ直す物'],
  ['weak', '分かっている弱い所'], ['reason', '売る理由（書かなくてもよい）'],
];
type Quote = { agentRef: string; priceMinor: number; depositMinor: number; feeMinor: number; feePayer: 'seller' | 'buyer'; facts: Facts; terms: string };

const STATES: Record<TradeState, string> = {
  offered: '売りに出しています', agreed: '2 人が同意しました', deposit_sent: '手付を送りました', deposit_received: '手付を受け取りました',
  fee_paid: '手数料の支払いが済みました', balance_sent: '残金を送りました', balance_received: '残金を受け取りました', done: '終わりました',
  cancelled: '取りやめました', frozen: '止めています',
};
const ACTIONS: Record<Action, string> = {
  'title.agree': 'この内容で同意する', 'title.deposit.sent': '手付を送りました', 'title.deposit.received': '手付を受け取りました',
  'title.balance.sent': '残金を送りました', 'title.balance.received': '残金を受け取りました',
};
const SELLER_PAYS_STEPS: TradeState[] = ['offered', 'agreed', 'deposit_sent', 'deposit_received', 'fee_paid', 'balance_sent', 'done'];
const BUYER_PAYS_STEPS: TradeState[] = ['offered', 'agreed', 'deposit_sent', 'deposit_received', 'balance_sent', 'balance_received', 'done'];
const FREEZABLE: TradeState[] = ['agreed', 'deposit_sent', 'deposit_received', 'fee_paid', 'balance_sent', 'balance_received'];
const CANCELABLE: TradeState[] = ['offered', 'agreed', 'deposit_sent'];
const MONEY = '/noah/manage/cloud?view=money';

export default function NoahAkiraTitle({ limits, ownerScope, trades = [], titles = [], tradeId, embedded = false }: {
  limits?: AkiraTitleLimits; ownerScope: string; trades?: AkiraTradeItem[]; titles?: string[]; tradeId: string | null; embedded?: boolean;
}) {
  const { t, locale } = useNoahLocale();
  const yen = (value: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'JPY', maximumFractionDigits: 0 }).format(value);
  const [trade, setTrade] = useState<Trade | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [agentRef, setAgentRef] = useState(titles[0] ?? '');
  const [price, setPrice] = useState('');
  const [deposit, setDeposit] = useState('0');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [agreed, setAgreed] = useState(false);

  useEffect(() => {
    if (!tradeId) return undefined;
    let live = true;
    fetch(`/api/noah/akira?trade=${encodeURIComponent(tradeId)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!live) return;
        if (!response.ok) { setMissing(true); return; }
        setTrade((await response.json()) as Trade);
      })
      .catch(() => { if (live) setMissing(true); });
    return () => { live = false; };
  }, [tradeId]);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/noah/akira', {
        method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope }, body: JSON.stringify(body),
      });
      const reply = (await response.json()) as { trade?: Trade; error?: string };
      if (!response.ok) { setNotice(reply.error ?? t('読み込めませんでした。もう一度試してください。')); return null; }
      return reply.trade ?? null;
    } catch {
      setNotice(t('読み込めませんでした。もう一度試してください。'));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function readQuote() {
    setQuote(null);
    setAgreed(false);
    setNotice('');
    const query = new URLSearchParams({ titleQuote: agentRef, price, deposit });
    const response = await fetch(`/api/noah/akira?${query}`, { cache: 'no-store' });
    const body = (await response.json()) as { quote?: Quote; error?: string };
    if (!response.ok || !body.quote) { setNotice(body.error ?? t('読み込めませんでした。もう一度試してください。')); return; }
    setQuote(body.quote);
  }

  async function offer() {
    if (!quote) return;
    const made = await post({ action: 'title.offer', agentRef: quote.agentRef, priceMinor: quote.priceMinor, depositMinor: quote.depositMinor, terms: quote.terms });
    if (made) window.location.assign(`${MONEY}&trade=${encodeURIComponent(made.id)}`);
  }

  async function runAction(action: string, extra: Record<string, unknown> = {}) {
    if (!trade) return;
    const next = await post({ action, trade: trade.id, ...extra });
    if (next) { setTrade(next); setAgreed(false); }
  }

  const tiers = limits?.brokerFeeTiers ?? [];
  const rates = tiers.length <= 1
    ? t('代金の {rate}%', { rate: (tiers[0]?.bps ?? 0) / 100 })
    : tiers.map((tier) => (tier.upToMinor === null
      ? t('それを超えた分は {rate}%', { rate: tier.bps / 100 })
      : t('{upTo} までの分は {rate}%', { upTo: yen(tier.upToMinor), rate: tier.bps / 100 }))).join('、');
  const dayName = (at: number) => new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Tokyo' }).format(new Date(at));

  const always = (
    <ul className={styles.terms}>
      <li>{t('代金は、買い手が売り手へ、銀行振込で直接払います。Noah は代金を預かりません。振込先は、2 人で確かめてください。')}</li>
      <li>{t('Noah の画面に、口座の番号を入れないでください。')}</li>
    </ul>
  );

  const feeRule = (payer: 'seller' | 'buyer', feeMinor: number | null) => (
    <ul className={styles.terms}>
      {/* 最低額が 0（2026-12-11 に外した）の時は、「最低」を出さない。 */}
      <li>{(limits?.brokerFeeMinMinor ?? 0) > 0
        ? payer === 'seller'
          ? t('仲介の手数料（売り手が払います）: {rates}。最低 {min}。', { rates, min: yen(limits?.brokerFeeMinMinor ?? 0) })
          : t('仲介の手数料（買い手が払います）: {rates}。最低 {min}。', { rates, min: yen(limits?.brokerFeeMinMinor ?? 0) })
        : payer === 'seller'
          ? t('仲介の手数料（売り手が払います）: {rates}。', { rates })
          : t('仲介の手数料（買い手が払います）: {rates}。', { rates })}
      {feeMinor !== null && <> {t('この売り買いでは {fee}。', { fee: yen(feeMinor) })}</>}</li>
      {payer === 'seller' && <li>{t('手数料は、買い手が残金を送る前に、払います。')}</li>}
      {payer === 'seller' && <li>{t('手付は、手数料より多い額をおすすめします。')}</li>}
    </ul>
  );

  const factsSheet = (facts: Facts) => (
    <div className={styles.receipt} aria-label={t('重要な事の紙')}>
      <p className={styles.receiptTitle}>{t('重要な事の紙（帳簿の実数。終わった月だけ）')}</p>
      {facts.months.length === 0
        ? <p className={styles.muted}>{t('終わった月の記録は、まだありません。')}</p>
        : <dl>{facts.months.map((row) => (
          <div key={row.month} className={styles.receiptRow}><dt>{t('{month} の作者の分', { month: row.month })}</dt><dd>{yen(row.creatorShareMinor)}</dd></div>
        ))}</dl>}
      <p>{t('支払い {paid} 件・返金 {refunded} 件・不審な請求 {disputes} 件', { paid: facts.paidLines, refunded: facts.refundedLines, disputes: facts.disputes })}</p>
      {facts.ownerSince !== null && <p>{t('今の名義の持ち主になった日: {date}', { date: dayName(facts.ownerSince) })}</p>}
      <p className={styles.figure}>{facts.feePayer === 'seller'
        ? t('手数料: {fee}（売り手が払う）。売り手の手取り: {net}。', { fee: yen(facts.feeMinor), net: yen(facts.sellerGetsMinor) })
        : t('手数料: {fee}（買い手が払う）。買い手が払う合計: {total}。', { fee: yen(facts.feeMinor), total: yen(facts.buyerPaysMinor) })}</p>
    </div>
  );

  if (tradeId) {
    if (missing) return <section className={styles.box}><h2>{t('名義の売り買い')}</h2><p>{t('見つかりません。')}</p></section>;
    if (!trade) return <section className={styles.box}><p className={styles.muted}>{t('読み込んでいます…')}</p></section>;
    const steps = trade.feePayer === 'seller' ? SELLER_PAYS_STEPS : BUYER_PAYS_STEPS;
    const at = steps.indexOf(trade.state === 'frozen' && trade.frozenFrom ? trade.frozenFrom : trade.state);
    const sellerPays = trade.feePayer === 'seller';
    const buyer = trade.role === 'buyer';
    const seller = trade.role === 'seller';
    const feeDue = trade.feeStatementId !== null && trade.feeState !== 'paid' && trade.feeState !== 'refunded';
    return (
      <section data-eye-lock="money" className={styles.box} id="akira-trade">
        <h2>{t('名義の売り買い')}</h2>
        {notice && <p role="alert" className={styles.alert}>{notice}</p>}
        {trade.facts && factsSheet(trade.facts)}
        {trade.handover && (
          <dl className={styles.receipt}>
            <p className={styles.receiptTitle}>{t('引き継ぎの紙')}</p>
            {HANDOVER.map(([key, label]) => (
              <div key={key} className={styles.openedLine}><dt className={styles.muted}>{t(label)}</dt><dd>{trade.handover?.[key] || t('書いていません')}</dd></div>
            ))}
          </dl>
        )}
        <ul className={styles.list}>
          <li><span>{t('値段')}</span><strong>{yen(trade.priceMinor)}</strong></li>
          <li><span>{t('手付')}</span><strong>{yen(trade.depositMinor)}</strong></li>
          <li><span>{sellerPays ? t('手数料（売り手が払う）') : t('手数料（買い手が払う）')}</span><strong>{yen(trade.feeMinor)}</strong></li>
        </ul>
        <ol className={styles.terms} aria-label={t('今の状態')}>
          {steps.map((step, index) => (
            <li key={step} aria-current={index === at ? 'step' : undefined}>{index === at ? <strong>{t(STATES[step])}</strong> : t(STATES[step])}</li>
          ))}
        </ol>
        {trade.state === 'frozen' && <p className={styles.alertBox}>{t('運営が確かめるまで、止めています。')}</p>}
        {trade.state === 'cancelled' && <p className={styles.muted}>{t(STATES.cancelled)}</p>}
        {buyer && trade.state === 'done' && <p className={styles.alertBox}>{t('前の持ち主のつなぎ先（外の道具との接続）は、引き継いでいません。使う前に、自分のつなぎ先を入れ直してください。入れ直すまで、その工程は止まります。')}</p>}
        {buyer && sellerPays && trade.state === 'fee_paid' && <p className={styles.figure}>{t('売り手が、Noah の手数料を払いました。残金を送れます。')}</p>}
        {buyer && sellerPays && ['agreed', 'deposit_sent', 'deposit_received'].includes(trade.state) && <p className={styles.alertBox}>{t('売り手が Noah の手数料を払うまで、残金を送らないでください。')}</p>}
        {seller && sellerPays && feeDue && (
          <div className={styles.statement}>
            <p>{t('手数料 {fee} を、払ってください。', { fee: yen(trade.feeMinor) })}</p>
            <a className={styles.primary} href={`${MONEY}#akira-due`}>{t('今すぐ払う')}</a>
          </div>
        )}
        {always}
        {trade.next === 'title.agree' && (
          <>
            {feeRule(trade.feePayer, trade.feeMinor)}
            <label className={styles.check}>
              <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
              <span>{t('重要な事の紙と、上の条件を読みました')}</span>
            </label>
          </>
        )}
        {trade.next && (
          <button type="button" className={styles.primary} disabled={busy || (trade.next === 'title.agree' && !agreed)}
            onClick={() => void runAction(trade.next as string, trade.next === 'title.agree' ? { factsDigest: trade.factsDigest, terms: trade.terms } : {})}>{t(ACTIONS[trade.next])}</button>
        )}
        <div className={styles.row}>
          {(seller || buyer) && CANCELABLE.includes(trade.state) && (
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => void runAction('title.cancel')}>{t('取りやめる')}</button>
          )}
          {(seller || buyer) && FREEZABLE.includes(trade.state) && (
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => void runAction('title.freeze')}>{t('止めて、運営に相談する')}</button>
          )}
        </div>
        {!embedded && <a className={styles.secondary} href={MONEY}>{t('お金の画面へ戻る')}</a>}
      </section>
    );
  }

  return (
    <section data-eye-lock="money" className={styles.box} id="akira-titles">
      <h2>{t('名義の売り買い')}</h2>
      {notice && <p role="alert" className={styles.alert}>{notice}</p>}
      {always}
      {trades.length === 0 ? <p className={styles.muted}>{t('進行中の売り買いはありません。')}</p> : (
        <ul className={styles.list}>
          {trades.map((item) => (
            <li key={item.id}>
              <span>{item.agentRef}</span>
              <span className={styles.state}>{t(STATES[item.state])}</span>
              {item.next && <span>{t('次にする事: {action}', { action: t(ACTIONS[item.next]) })}</span>}
              <strong>{yen(item.priceMinor)}</strong>
              <a className={styles.secondary} href={`${MONEY}&trade=${encodeURIComponent(item.id)}`}>{t('開く')}</a>
            </li>
          ))}
        </ul>
      )}
      <h3>{t('売りに出す')}</h3>
      {titles.length === 0 ? <p className={styles.muted}>{t('名義を持っている Agent はありません。')}</p> : (
        <>
          <label className={styles.field}>
            <span>{t('Agent')}</span>
            <select value={agentRef} onChange={(event) => { setAgentRef(event.target.value); setQuote(null); }}>
              {titles.map((ref) => <option key={ref} value={ref}>{ref}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            <span>{t('値段（円）')}</span>
            <input inputMode="numeric" value={price} onChange={(event) => { setPrice(event.target.value.trim()); setQuote(null); }} />
          </label>
          <label className={styles.field}>
            <span>{t('手付（円）')}</span>
            <input inputMode="numeric" value={deposit} onChange={(event) => { setDeposit(event.target.value.trim()); setQuote(null); }} />
          </label>
          {feeRule(limits?.brokerFeePayer ?? 'seller', quote ? quote.feeMinor : null)}
          <button type="button" className={styles.secondary} disabled={busy || !agentRef || !/^\d+$/u.test(price) || !/^\d+$/u.test(deposit)}
            onClick={() => void readQuote()}>{t('手数料と重要な事の紙を確かめる')}</button>
          {quote && (
            <>
              {factsSheet(quote.facts)}
              <label className={styles.check}>
                <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
                <span>{t('重要な事の紙と、上の条件を読みました')}</span>
              </label>
              <button type="button" className={styles.primary} disabled={busy || !agreed} onClick={() => void offer()}>{t('売りに出す')}</button>
            </>
          )}
        </>
      )}
    </section>
  );
}
