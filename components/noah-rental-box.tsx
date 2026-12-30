'use client';
/**
 * Agent を、期間を決めて貸す・借りる箱（作業票 417 の E5）。詳細の「掲載情報」に置く。設定が閉じている時は、呼ぶ側が描かない。
 * - 貸すのは、使う権利だけ。お金の受け渡しは、まだここではできない（条件の控えだけ）。それを、いつも画面に書く。
 * - 開くまで、入口を読まない。合言葉は、作った時に 1 回だけ見せる。
 */
import { useRef, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import type { NoahRentalTerms, NoahRentalView } from '@/lib/noah-rental';
import { useNoahLocale } from './noah-locale';
import styles from './noah-akira-money.module.css';

const API = '/api/noah/rentals';
type Reply = { ownerScope?: string; view?: NoahRentalView; code?: string; terms?: NoahRentalTerms; error?: string };

export default function NoahRentalBox({ agentRef }: { agentRef: string }) {
  const { t, locale } = useNoahLocale();
  const [scope, setScope] = useState<string | null>(null), [view, setView] = useState<NoahRentalView | null>(null), [seen, setSeen] = useState<NoahRentalTerms | null>(null);
  const [pay, setPay] = useState<'monthly' | 'share'>('monthly'), [amount, setAmount] = useState(''), [days, setDays] = useState('30'), [code, setCode] = useState(''), [made, setMade] = useState('');
  const [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const lock = useRef(false), read = useRef(false);

  async function load() {
    if (read.current) return;
    read.current = true;
    try {
      const response = await fetch(`${API}?${new URLSearchParams({ agent: agentRef })}`, { cache: 'no-store' }), reply = await response.json() as Reply;
      if (response.ok && reply.view && reply.ownerScope) { setScope(reply.ownerScope); setView(reply.view); setNotice(''); }
      else { read.current = false; setNotice(reply.error ?? '貸し出しを確かめられません。もう一度お試しください。'); }
    } catch { read.current = false; setNotice('貸し出しを確かめられません。もう一度お試しください。'); }
  }
  async function send(body: Record<string, unknown>) {
    if (lock.current || !scope) return null;
    lock.current = true; setBusy(true); setNotice('');
    try {
      const response = await fetch(API, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify(body) });
      const reply = await response.json() as Reply;
      if (!response.ok) { setNotice(reply.error ?? '貸し出しを確かめられません。もう一度お試しください。'); return null; }
      if (reply.view) setView(reply.view);
      return reply;
    } catch { setNotice('貸し出しを確かめられません。もう一度お試しください。'); return null; } finally { lock.current = false; setBusy(false); }
  }
  /** 割合は % で入れ、1 万分率で送る。 */
  const value = () => { const n = Number(amount.trim()); return amount.trim() && Number.isFinite(n) ? pay === 'share' ? Math.round(n * 100) : n : Number.NaN; };
  async function offer() {
    if (!Number.isSafeInteger(value()) || value() < 1) { setNotice('額か割合を確かめてください。'); return; }
    const reply = await send({ action: 'offer', agentRef, pay, amount: value(), days: Number(days) });
    if (reply?.code) setMade(reply.code);
  }
  async function look() { const reply = await send({ action: 'look', agentRef, code }); if (reply?.terms) setSeen(reply.terms); }
  async function accept() { if (seen && await send({ action: 'accept', agentRef, code, ...seen })) { setSeen(null); setCode(''); } }

  const day = (at: number) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'Asia/Tokyo' }).format(at);
  const text = (terms: NoahRentalTerms) => terms.pay === 'monthly'
    ? t('月 {amount}・{days} 日', { amount: new Intl.NumberFormat(locale, { style: 'currency', currency: 'JPY', maximumFractionDigits: 0 }).format(terms.amount), days: terms.days })
    : t('借りた人の入金の {percent}%・{days} 日', { percent: terms.amount / 100, days: terms.days });
  const rental = view?.rental;
  return <details className={styles.box} data-noah-rental="" onToggle={(event) => { if (event.currentTarget.open) void load(); }}>
    <summary className={styles.secondary}>{t('期間を決めて貸す・借りる')}</summary>
    <div className={styles.inner}>
    <p>{t('渡るのは、使う権利だけです。持ち主と、直す人は変わりません。期限が来たら、使う権利は自動で戻ります。')}</p>
    <p className={styles.muted}>{t('お金の受け渡しは、まだ Noah の中ではできません。ここに残るのは、条件の記録だけです。')}</p>
    {rental && <div className={styles.statement}>
      <p>{t(rental.role === 'borrower' ? 'この Agent を借りています。' : 'この Agent を貸しています。')}</p>
      <p className={styles.figure}>{text(rental)}</p>
      <p>{t('{day} まで', { day: day(rental.endsAt) })}</p>
      {rental.notice ? <p className={styles.muted}>{t('途中で終わる事が決まっています。')}</p> : <>
        <p className={styles.muted}>{t('途中でやめる時は、押した日から 30 日後に終わります。元の期限の方が早い時は、元の期限で終わります。')}</p>
        <button type="button" className={styles.secondary} disabled={busy} onClick={() => void send({ action: 'end', id: rental.id })}>{t('30 日後に終わりにする')}</button>
      </>}
    </div>}
    {view?.offer && <div className={styles.statement}>
      <p className={styles.figure}>{text(view.offer)}</p>
      {made && <><p>{t('借りる人に、この合言葉を渡してください。見せるのは、この 1 回だけです。')}</p><label className={styles.field}><span>{t('合言葉')}</span><input readOnly value={made} onFocus={(event) => event.currentTarget.select()} /></label></>}
      <p className={styles.muted}>{t('合言葉が使えるのは、{day} までです。', { day: day(view.offer.codeUntil) })}</p>
      <button type="button" className={styles.secondary} disabled={busy} onClick={() => { setMade(''); void send({ action: 'withdraw', id: view.offer!.id }); }}>{t('取り下げる')}</button>
    </div>}
    {view?.lender && !view.offer && !rental && <>
      <label className={styles.field}><span>{t('払い方')}</span><select value={pay} onChange={(event) => { setPay(event.target.value === 'share' ? 'share' : 'monthly'); setAmount(''); }}>
        <option value="monthly">{t('月額')}</option><option value="share">{t('借りた人の入金の割合')}</option></select></label>
      <label className={styles.field}><span>{t(pay === 'monthly' ? '月額（円）' : '割合（%）')}</span><input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
      <label className={styles.field}><span>{t('期間（30〜365 日）')}</span><input inputMode="numeric" value={days} onChange={(event) => setDays(event.target.value)} /></label>
      <button type="button" className={styles.primary} disabled={busy} onClick={() => void offer()}>{t('合言葉を作る')}</button>
    </>}
    {view && !view.lender && !rental && <>
      <label className={styles.field}><span>{t('持ち主からもらった合言葉')}</span><input value={code} maxLength={60} autoComplete="off" autoCapitalize="characters" onChange={(event) => { setCode(event.target.value); setSeen(null); }} /></label>
      {seen ? <><p className={styles.figure}>{text(seen)}</p><button type="button" className={styles.primary} disabled={busy} onClick={() => void accept()}>{t('この条件で借りる')}</button></>
        : <button type="button" className={styles.secondary} disabled={busy || !code.trim()} onClick={() => void look()}>{t('条件を見る')}</button>}
    </>}
    {notice && <p role="alert" className={styles.alert}>{t(notice)}</p>}
    </div>
  </details>;
}
