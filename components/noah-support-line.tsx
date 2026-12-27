'use client';
/**
 * Agent の詳細に出す「応援する」の 1 行と、額を入れる小さい板（作業票 284 の 2.3）。
 * - 入口 GET /api/noah/akira?support=<Agent> が 200 の時だけ出す。設定（NOAH_SUPPORT・NOAH_AKIRA）が閉じている時は 404 なので、何も出さない。
 * - 額は 100 円・500 円・1,000 円・自由。後払いの明細に載り、寄港日にまとめて請求する。会社の取り分は 0 円。
 * - お礼はニューロン。お金は戻らない。値上がり・分け前の言葉は使わない。
 * - 決済の実費の上乗せ（W-noah-fees-5）: 既定は「入り」。押す前に「応援 ＋ 決済の実費 ＝ 合計」を見せる。切ると、作った人が受け取る額を見せる。
 *   額は、入口が返す率（feeBps）と、入口と同じ式（lib/noah-support.ts）で計算する。率が 0 の時は、上乗せを出さない。
 * - 番号: 押すたびに新しい番号を作らない。結果が分かるまで（通信が切れた・サーバーの都合で答えが無い間）は、同じ内容に同じ番号を使う。
 *   持っている番号の応援が、読んだ一覧にあれば、結果が分かったので、番号を手放す。
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useNoahLocale } from './noah-locale';
import NoahSupporterBox, { type NoahSupporterView } from './noah-supporter-box';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { NOAH_SUPPORT_PRESETS, noahSupportAmountOk, noahSupportQuote, noahSupportThanksNeurons } from '@/lib/noah-support';
import styles from './noah-akira-money.module.css';

type SupportItem = { id: string; amountMinor: number; state: 'pending' | 'charged' | 'cancelled'; feeMinor?: number; refunded?: boolean };
type Summary = {
  totalMinor: number; people: number; mineMinor: number; mine: SupportItem[]; canSupport: boolean;
  reason: 'no_creator' | 'own_agent' | null; maxMinor: number; ownerScope: string | null; feeBps?: number;
  supporter: NoahSupporterView | null;
};
/** 結果がまだ分からない応援の、内容の印と番号。同じ tab の中で、読み込み直しても残す。 */
type Pending = { key: string; id: string };
const PENDING = 'noah-support-pending:';

function readPending(agentRef: string): Pending | null {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(`${PENDING}${agentRef}`) ?? 'null') as Partial<Pending> | null;
    return saved && typeof saved.key === 'string' && typeof saved.id === 'string' ? { key: saved.key, id: saved.id } : null;
  } catch {
    return null;
  }
}

function writePending(agentRef: string, value: Pending | null) {
  try {
    if (value) window.sessionStorage.setItem(`${PENDING}${agentRef}`, JSON.stringify(value));
    else window.sessionStorage.removeItem(`${PENDING}${agentRef}`);
  } catch {
    // 保存できない所では、この画面を開いている間だけ覚える。
  }
}

/** 持っている番号の応援が、本人の一覧にある時（結果が分かった）は、番号を手放す。 */
function releaseListed(agentRef: string, pending: { current: Pending | null }, summary: Summary) {
  const held = pending.current ?? readPending(agentRef);
  if (!held || !Array.isArray(summary.mine) || !summary.mine.some(item => item.id === held.id)) return;
  pending.current = null;
  writePending(agentRef, null);
}

export default function NoahSupportLine({ agentRef }: { agentRef: string }) {
  const { t, locale } = useNoahLocale();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState<number | 'free'>(NOAH_SUPPORT_PRESETS[0]);
  const [free, setFree] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  // 決済の実費の上乗せ。既定は「入り」。
  const [surcharge, setSurcharge] = useState(true);
  const pending = useRef<Pending | null>(null);
  const fieldId = useId();

  useEffect(() => {
    let live = true;
    void fetch(`/api/noah/akira?${new URLSearchParams({ support: agentRef })}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!live || response.status !== 200) return;
        const body = await response.json() as Summary;
        if (!live || typeof body.totalMinor !== 'number') return;
        releaseListed(agentRef, pending, body);
        setSummary(body);
      })
      .catch(() => undefined);
    return () => { live = false; };
  }, [agentRef]);

  if (!summary) return null;
  const yen = (minor: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'JPY' }).format(minor);
  const amount = preset === 'free' ? Number(free) : preset;
  const valid = noahSupportAmountOk(amount) && amount <= summary.maxMinor;
  const signedIn = summary.ownerScope !== null;
  const feeBps = typeof summary.feeBps === 'number' && Number.isSafeInteger(summary.feeBps) && summary.feeBps > 0 && summary.feeBps < 10_000 ? summary.feeBps : 0;
  const quote = valid ? noahSupportQuote(amount, feeBps, surcharge) : null;

  /** 同じ内容には、結果が分かるまで、同じ番号を使う。 */
  function requestFor(key: string) {
    const held = pending.current ?? readPending(agentRef);
    pending.current = held?.key === key ? held : { key, id: crypto.randomUUID() };
    writePending(agentRef, pending.current);
    return pending.current.id;
  }

  async function send(body: Record<string, unknown>, done: string): Promise<boolean> {
    if (busy || !summary?.ownerScope) return false;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/noah/akira', {
        method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: summary.ownerScope },
        body: JSON.stringify(body),
      });
      // 入口が答えた（通った・断った）時は、結果が分かったので、番号を手放す。サーバーの都合（500 番台）と通信の失敗は、分からないままなので、持ち続ける。
      if (response.status < 500 && body.action === 'support.create') { pending.current = null; writePending(agentRef, null); }
      const result = await response.json() as { support?: SupportItem; summary?: Summary; error?: string };
      if (response.status === 200 && result.summary) {
        releaseListed(agentRef, pending, result.summary);
        setSummary(result.summary);
        // 番号の応援が、もう取り消してある時と、返金してある時は、「応援しました」と出さない。
        if (body.action === 'support.create' && result.support?.state === 'cancelled') {
          setMessage(t('この応援は、取り消してあります。もう一度応援する時は、新しく押してください。'));
          return false;
        }
        if (body.action === 'support.create' && result.support?.refunded === true) {
          setMessage(t('この応援は、返金してあります。もう一度応援する時は、新しく押してください。'));
          return false;
        }
        setMessage(t(done));
        setOpen(false);
        return true;
      } else setMessage(t(result.error ?? '応援できませんでした。少し待ってから、もう一度お試しください'));
    } catch {
      setMessage(t('応援できませんでした。少し待ってから、もう一度お試しください'));
    } finally { setBusy(false); }
    return false;
  }

  const blocked = summary.reason === 'own_agent' ? '自分の Agent は、応援できません'
    : summary.reason === 'no_creator' ? 'この Agent は、作った人がいないため、応援できません'
    : !signedIn ? 'サインインすると、応援できます' : null;

  return <section data-eye-lock="money" className={`${styles.box} ${styles.apart}`} aria-label={t('応援する')} data-noah-support>
    <div className={styles.row}>
      <p className={styles.figure}>{t('応援 {total}・{people} 人', { total: yen(summary.totalMinor), people: new Intl.NumberFormat(locale).format(summary.people) })}</p>
      {summary.canSupport && <button type="button" className={styles.primary} aria-expanded={open} onClick={() => { setOpen((v) => !v); setMessage(''); }}>
        {t(open ? '閉じる' : '応援する')}
      </button>}
    </div>
    {summary.mineMinor > 0 && <p className={styles.muted}>{t('あなたの応援 {amount}', { amount: yen(summary.mineMinor) })}</p>}
    {blocked && <p className={styles.muted}>{t(blocked)}</p>}
    {open && summary.canSupport && <form className={styles.opened} onSubmit={(event) => {
      event.preventDefault();
      if (!valid || !quote) return;
      const choice = quote.surcharge ? { surcharge: true, total: quote.totalMinor } : { surcharge: false, total: amount };
      void send({ action: 'support.create', request: requestFor(JSON.stringify([amount, quote.surcharge, quote.totalMinor])), agentRef, amount, ...choice }, '応援しました');
    }}>
      <fieldset className={styles.sortSet}><legend className={styles.muted}>{t('金額（円）')}</legend><div className={styles.row}>
        {NOAH_SUPPORT_PRESETS.map((value) => <button key={value} type="button" className={preset === value ? styles.primary : styles.secondary} aria-pressed={preset === value} onClick={() => setPreset(value)}>{yen(value)}</button>)}
        <button type="button" className={preset === 'free' ? styles.primary : styles.secondary} aria-pressed={preset === 'free'} onClick={() => setPreset('free')}>{t('自由')}</button>
      </div></fieldset>
      {preset === 'free' && <label className={styles.field} htmlFor={fieldId}>
        <span>{t('金額（円）')}</span>
        <input id={fieldId} type="number" inputMode="numeric" min={1} max={summary.maxMinor} step={1} value={free} onChange={(event) => setFree(event.target.value)} />
      </label>}
      {feeBps > 0 && <label className={styles.check}>
        <input type="checkbox" checked={surcharge} onChange={(event) => setSurcharge(event.target.checked)} />
        <span>{t('決済の実費を、上乗せで払う')}</span>
      </label>}
      {quote && feeBps > 0 && <div className={styles.receipt} data-noah-support-quote>
        {quote.surcharge
          ? <p className={styles.figure}>{t('応援 {amount} ＋ 決済の実費 {fee} ＝ 合計 {total}', { amount: yen(quote.amountMinor), fee: yen(quote.feeMinor), total: yen(quote.totalMinor) })}</p>
          : <p className={styles.figure}>{t('合計 {total}（決済の実費 {fee} は、作った人の受け取りから引きます）', { total: yen(quote.totalMinor), fee: yen(quote.feeMinor) })}</p>}
        <p>{t('作った人が受け取る額 {amount}', { amount: yen(quote.creatorMinor) })}</p>
      </div>}
      <ul className={styles.terms}>
        <li>{t('次の月の寄港日に、まとめて請求します。日は、近づいたら知らせます')}</li>
        {quote?.surcharge
          ? <>
            <li>{t('会社の取り分 0 円。決済の実費は、寄港日の請求に、まとめて 1 回だけ足します。この合計より多くは請求しません')}</li>
            <li>{t('受け取り残高だけで払えた時は、決済の実費を足しません')}</li>
          </>
          : <li>{t('会社の取り分 0 円。決済の会社の実費は、作った人の受け取りから引きます')}</li>}
        {feeBps > 0 && <li>{t('額は、今の率で計算した数です。決済の会社が実際に引く額で、少し変わる事があります')}</li>}
        {valid && <li>{t('お礼に、ニューロン {neurons} が届きます。お金は戻りません', { neurons: new Intl.NumberFormat(locale).format(noahSupportThanksNeurons(amount)) })}</li>}
        <li>{t('請求の前なら、取り消せます')}</li>
      </ul>
      <button type="submit" className={styles.primary} disabled={!valid || busy}>{valid ? t('{amount} を応援する', { amount: yen(amount) }) : t('応援する')}</button>
    </form>}
    {summary.mine.length > 0 && <ul className={styles.list}>
      {summary.mine.map((item) => <li key={item.id}>
        <span>{yen(item.amountMinor)}</span>
        {typeof item.feeMinor === 'number' && item.feeMinor > 0 && <span className={styles.muted}>{t('＋ 決済の実費 {fee}', { fee: yen(item.feeMinor) })}</span>}
        <span className={styles.state}>{t(item.state === 'pending' ? '請求待ち' : '請求済み')}</span>
        {item.state === 'pending' && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void send({ action: 'support.cancel', support: item.id }, '取り消しました')}>{t('応援を取り消す')}</button>}
      </li>)}
    </ul>}
    {summary.supporter && <NoahSupporterBox agentRef={agentRef} view={summary.supporter} busy={busy} send={send} />}
    {message && <output className={styles.muted}>{message}</output>}
  </section>;
}
