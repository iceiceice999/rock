'use client';
/**
 * 手入れの選び方（codex/tasks/223 の段 2。設計は docs/noah/agent-market.md の 6 章）。「お金」の画面の、名義の箱の下に置く。
 * - 持ち主だけが変えられる。既定は「自分でする」。「Eve に任せる」は、設定 careOpen が真の時だけ（入口が careOpen を返した時だけ、この箱を出す）。
 * - 任せた時に払う物は、Eve を使った分だけ。月の上限を超える手入れは、Eve が持ち主に聞く。
 * - Eve がした事は、全部ここに出す（いつ・何を・なぜ・いくら）。
 * - 出す額は、入口が返した実数だけ。率・上限の数を、この file に書かない。
 */
import { useEffect, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import styles from './noah-akira-money.module.css';

type Care = {
  agentRef: string; mode: 'self' | 'eve'; capMinor: number; capMaxMinor: number; usedMinor: number; careOpen: boolean; reconnect: boolean;
  log: { kind: 'mode' | 'reset' | 'charge' | 'ask'; mode: string | null; capMinor: number | null; amountMinor: number | null; note: string; at: number; byEve: boolean }[];
};

const KINDS: Record<Care['log'][number]['kind'], string> = {
  mode: '手入れの仕方を変えました', reset: '持ち主が替わったので、自分でするに戻しました', charge: 'Eve が手入れをしました', ask: 'Eve が、月の上限を超えるので、持ち主に聞きました',
};

function CareOne({ agentRef, ownerScope }: { agentRef: string; ownerScope: string }) {
  const { t, locale } = useNoahLocale();
  const yen = (value: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'JPY', maximumFractionDigits: 0 }).format(value);
  const [care, setCare] = useState<Care | null>(null);
  const [mode, setMode] = useState<'self' | 'eve'>('self');
  const [cap, setCap] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let live = true;
    fetch(`/api/noah/akira?care=${encodeURIComponent(agentRef)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!live || !response.ok) return;
        const body = (await response.json()) as Care;
        setCare(body); setMode(body.mode); setCap(String(body.capMinor));
      })
      .catch(() => undefined);
    return () => { live = false; };
  }, [agentRef]);
  async function save() {
    if (!/^\d{1,8}$/u.test(cap.trim())) { setNotice(t('月の上限を、円の数字で入れてください。')); return; }
    setBusy(true); setNotice('');
    try {
      const response = await fetch('/api/noah/akira', {
        method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope },
        body: JSON.stringify({ action: 'title.care', agentRef, mode, capMinor: Number(cap.trim()) }),
      });
      const result = (await response.json().catch(() => ({}))) as { care?: Care; error?: string };
      if (!response.ok || !result.care) { setNotice(result.error ? t(result.error) : t('うまくいきませんでした。')); return; }
      setCare(result.care); setNotice(t('保存しました。'));
    } finally {
      setBusy(false);
    }
  }
  if (!care) return null;
  return <div className={styles.statement} data-noah-title-care={care.mode}>
    <p className={styles.figure}>{agentRef}</p>
    {care.reconnect && <p className={styles.alertBox}>{t('前の持ち主のつなぎ先（外の道具との接続）は、引き継いでいません。使う前に、自分のつなぎ先を入れ直してください。入れ直すまで、その工程は止まります。')}</p>}
    <label className={styles.check}><input type="radio" name={`care-${agentRef}`} checked={mode === 'self'} onChange={() => setMode('self')} /><span>{t('自分で手入れする')}</span></label>
    <label className={styles.check}><input type="radio" name={`care-${agentRef}`} checked={mode === 'eve'} disabled={!care.careOpen} onChange={() => setMode('eve')} /><span>{t('Eve に手入れを任せる')}</span></label>
    {mode === 'eve' && <>
      <p className={styles.muted}>{t('払う物は、Eve を使った分だけです。月の上限を超える時・値段を変える時・公開をやめる時・売る時は、Eve が先に聞きます。')}</p>
      <label className={styles.field}><span>{t('月の上限（円。{max} まで）', { max: yen(care.capMaxMinor) })}</span>
        <input inputMode="numeric" value={cap} onChange={(event) => setCap(event.target.value)} /></label>
    </>}
    <p className={styles.muted}>{t('今月、Eve の手入れに使った額: {used}', { used: yen(care.usedMinor) })}</p>
    <button type="button" className={styles.primary} disabled={busy} onClick={() => void save()}>{t('手入れの仕方を保存する')}</button>
    {notice && <p role="alert" className={styles.muted}>{notice}</p>}
    {care.log.length > 0 && <ul className={styles.list} aria-label={t('手入れの記録')}>
      {care.log.map((row, index) => <li key={`${row.at}-${index}`}>
        <span>{new Date(row.at).toLocaleString(locale)}</span><span>{t(KINDS[row.kind])}</span>
        {row.note && <span className={styles.muted}>{row.note}</span>}
        {row.amountMinor !== null && <strong>{yen(row.amountMinor)}</strong>}
      </li>)}
    </ul>}
  </div>;
}

export default function NoahTitleCare({ titles, ownerScope }: { titles: string[]; ownerScope: string }) {
  const { t } = useNoahLocale();
  if (!titles.length) return null;
  return <section className={styles.box} aria-label={t('手入れの仕方')}>
    <h2>{t('手入れの仕方')}</h2>
    <p className={styles.muted}>{t('名義を持っている Agent の、手入れの仕方を選べます。変えられるのは、持ち主だけです。')}</p>
    {titles.map((agentRef) => <CareOne key={agentRef} agentRef={agentRef} ownerScope={ownerScope} />)}
  </section>;
}
