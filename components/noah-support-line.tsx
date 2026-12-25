'use client';
/**
 * Agent の詳細に出す「応援する」の 1 行と、額を入れる小さい板（作業票 284 の 2.3）。
 * - 入口 GET /api/noah/akira?support=<Agent> が 200 の時だけ出す。設定（NOAH_SUPPORT・NOAH_AKIRA）が閉じている時は 404 なので、何も出さない。
 * - 額は 100 円・500 円・1,000 円・自由。後払いの明細に載り、寄港日にまとめて請求する。会社の取り分は 0 円。
 * - 公益の印が付いた Agent（publicGood）だけに、「決済の実費も自分が払う」の切り替えを出す（既定は切り。R-noah-payments-04）。税の扱いは書かない。
 * - お礼はニューロン。お金は戻らない。値上がり・分け前の言葉は使わない。
 */
import { useEffect, useId, useState } from 'react';
import { useNoahLocale } from './noah-locale';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { NOAH_SUPPORT_PRESETS, noahSupportAmountOk, noahSupportChargeMinor, noahSupportThanksNeurons } from '@/lib/noah-support';
import styles from './noah-akira-money.module.css';

type SupportItem = { id: string; amountMinor: number; chargedMinor: number; state: 'pending' | 'charged' | 'cancelled' };
type Summary = {
  totalMinor: number; people: number; mineMinor: number; mine: SupportItem[]; canSupport: boolean;
  reason: 'no_creator' | 'own_agent' | null; maxMinor: number; publicGood: boolean; ownerScope: string | null;
};

export default function NoahSupportLine({ agentRef }: { agentRef: string }) {
  const { t, locale } = useNoahLocale();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState<number | 'free'>(NOAH_SUPPORT_PRESETS[0]);
  const [free, setFree] = useState('');
  const [cover, setCover] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const fieldId = useId();

  useEffect(() => {
    let live = true;
    void fetch(`/api/noah/akira?${new URLSearchParams({ support: agentRef })}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!live || response.status !== 200) return;
        const body = await response.json() as Summary;
        if (live && typeof body.totalMinor === 'number') setSummary(body);
      })
      .catch(() => undefined);
    return () => { live = false; };
  }, [agentRef]);

  if (!summary) return null;
  const yen = (minor: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'JPY' }).format(minor);
  const amount = preset === 'free' ? Number(free) : preset;
  const valid = noahSupportAmountOk(amount) && amount <= summary.maxMinor;
  // 印が外れたら、切り替えも効かない。
  const coverFee = cover && summary.publicGood;
  const charge = valid ? noahSupportChargeMinor(amount, coverFee) : 0;
  const signedIn = summary.ownerScope !== null;

  async function send(body: Record<string, unknown>, done: string) {
    if (busy || !summary?.ownerScope) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/noah/akira', {
        method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: summary.ownerScope },
        body: JSON.stringify(body),
      });
      const result = await response.json() as { summary?: Summary; error?: string };
      if (response.status === 200 && result.summary) {
        setSummary(result.summary);
        setMessage(t(done));
        setOpen(false);
        setCover(false);
      } else setMessage(result.error ?? t('応援できませんでした。少し待ってから、もう一度お試しください'));
    } catch {
      setMessage(t('応援できませんでした。少し待ってから、もう一度お試しください'));
    } finally { setBusy(false); }
  }

  const blocked = summary.reason === 'own_agent' ? '自分の Agent は、応援できません'
    : summary.reason === 'no_creator' ? 'この Agent は、作った人がいないため、応援できません'
    : !signedIn ? 'サインインすると、応援できます' : null;

  return <section className={styles.box} aria-label={t('応援する')} data-noah-support>
    <div className={styles.row}>
      <p className={styles.figure}>{t('応援 {total}・{people} 人', { total: yen(summary.totalMinor), people: new Intl.NumberFormat(locale).format(summary.people) })}</p>
      {summary.canSupport && <button type="button" className={styles.primary} aria-expanded={open} onClick={() => { setOpen((v) => !v); setMessage(''); }}>
        {t(open ? '閉じる' : '応援する')}
      </button>}
    </div>
    {summary.publicGood && <p className={styles.muted}>{t('公益の Agent')}</p>}
    {summary.mineMinor > 0 && <p className={styles.muted}>{t('あなたの応援 {amount}', { amount: yen(summary.mineMinor) })}</p>}
    {blocked && <p className={styles.muted}>{t(blocked)}</p>}
    {open && summary.canSupport && <form className={styles.opened} onSubmit={(event) => {
      event.preventDefault();
      if (valid) void send({ action: 'support.create', request: crypto.randomUUID(), agentRef, amount, ...(coverFee ? { coverFee: true } : {}) }, '応援しました');
    }}>
      <fieldset className={styles.sortSet}><legend className={styles.muted}>{t('金額（円）')}</legend><div className={styles.row}>
        {NOAH_SUPPORT_PRESETS.map((value) => <button key={value} type="button" className={preset === value ? styles.primary : styles.secondary} aria-pressed={preset === value} onClick={() => setPreset(value)}>{yen(value)}</button>)}
        <button type="button" className={preset === 'free' ? styles.primary : styles.secondary} aria-pressed={preset === 'free'} onClick={() => setPreset('free')}>{t('自由')}</button>
      </div></fieldset>
      {preset === 'free' && <label className={styles.field} htmlFor={fieldId}>
        <span>{t('金額（円）')}</span>
        <input id={fieldId} type="number" inputMode="numeric" min={1} max={summary.maxMinor} step={1} value={free} onChange={(event) => setFree(event.target.value)} />
      </label>}
      {summary.publicGood && <label className={styles.row}>
        <input type="checkbox" checked={coverFee} onChange={(event) => setCover(event.target.checked)} />
        <span>{t('決済の実費も自分が払う（作った人に全部届く）')}</span>
      </label>}
      <ul className={styles.terms}>
        {valid && coverFee && <li>{t('請求額は {total} です（応援 {amount}・決済の実費の見込み {fee}）', { total: yen(charge), amount: yen(amount), fee: yen(charge - amount) })}</li>}
        <li>{t('次の月の寄港日に、まとめて請求します。日は、近づいたら知らせます')}</li>
        <li>{t(coverFee ? '会社の取り分 0 円。応援の額は、全部、作った人の残高に入ります' : '会社の取り分 0 円。決済の会社の実費は、作った人の受け取りから引きます')}</li>
        {valid && <li>{t('お礼に、ニューロン {neurons} が届きます。お金は戻りません', { neurons: new Intl.NumberFormat(locale).format(noahSupportThanksNeurons(amount)) })}</li>}
        <li>{t('請求の前なら、取り消せます')}</li>
      </ul>
      <button type="submit" className={styles.primary} disabled={!valid || busy}>{valid ? t('{amount} を応援する', { amount: yen(amount) }) : t('応援する')}</button>
    </form>}
    {summary.mine.length > 0 && <ul className={styles.list}>
      {summary.mine.map((item) => <li key={item.id}>
        <span>{yen(item.amountMinor)}</span>
        {item.chargedMinor > item.amountMinor && <span className={styles.muted}>{t('請求額 {total}', { total: yen(item.chargedMinor) })}</span>}
        <span className={styles.state}>{t(item.state === 'pending' ? '請求待ち' : '請求済み')}</span>
        {item.state === 'pending' && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void send({ action: 'support.cancel', support: item.id }, '取り消しました')}>{t('応援を取り消す')}</button>}
      </li>)}
    </ul>}
    {message && <output className={styles.muted}>{message}</output>}
  </section>;
}
