'use client';
/** 共有の子画面の「紹介リンクにする」（作業票 402。設計 7.2・7.9）。開くたびに、切った状態で始まる。入れた時の番号を、親へ渡す。 */
import { useEffect, useRef, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import type { NoahReferralView } from '@/lib/noah-referral';
import { useNoahLocale } from './noah-locale';
import styles from './noah-referral-link.module.css';

/** 決まりの紙（設計 7.9）。文を変えたら、lib/noah-referral-link.ts の版も上げる（もう一度、同意をもらう）。 */
const RULES = [
  '紹介リンクを貼る時は、先頭の「PR」を消さないでください。',
  'お礼は、投稿した事には出ません。あなたのリンクから来た人が、条件を満たした時に出ます。',
  '自分で作った別のアカウントや、自分の回線を、紹介に使わないでください。',
  '使っていない物を、使ったように書かないでください。大げさな事を書かないでください。',
  '守られない時は、番号を止めます。出したお礼を取り消す事があります。',
];
type Open = Extract<NoahReferralView, { open: true }>;

export default function NoahReferralShare({ code, onChange }: { code: string | null; onChange: (code: string | null) => void }) {
  const { t } = useNoahLocale();
  const [view, setView] = useState<Open | null>(null), [paper, setPaper] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const lock = useRef(false);
  useEffect(() => {
    let live = true;
    void fetch('/api/noah/referral', { cache: 'no-store' }).then(async (response) => {
      const reply = await response.json() as NoahReferralView;
      if (live && response.ok && reply.open && reply.link && !reply.link.stopped) setView(reply);
    }).catch(() => { /* 読めない時は、ふつうの共有だけを出す。 */ });
    return () => { live = false; };
  }, []);
  if (!view) return null;
  function toggle() {
    if (code) { onChange(null); return; }
    if (view?.link?.consented && view.code) onChange(view.code);
    else setPaper(true);
  }
  async function agree() {
    if (lock.current || !view) return;
    lock.current = true; setBusy(true); setError('');
    try {
      const response = await fetch('/api/noah/referral', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: view.ownerScope }, body: JSON.stringify({ action: 'consent' }) });
      const reply = await response.json() as NoahReferralView & { error?: string };
      if (!response.ok || !reply.open || !reply.code) throw new Error(reply.error);
      setView(reply); setPaper(false); onChange(reply.code);
    } catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : '紹介を確かめられません。もう一度お試しください。'); } finally { lock.current = false; setBusy(false); }
  }
  return <div className={styles.share}>
    <label><input type="checkbox" checked={!!code} disabled={busy} onChange={toggle} /><span>{t('紹介リンクにする')}</span></label>
    {paper && !code && <section aria-label={t('紹介リンクの決まり')}>
      <ol>{RULES.map((rule) => <li key={rule}>{t(rule)}</li>)}</ol>
      <div>
        <button type="button" disabled={busy} onClick={() => void agree()}>{t('同意して作る')}</button>
        <button type="button" disabled={busy} onClick={() => setPaper(false)}>{t('やめる')}</button>
      </div>
      {error && <p role="alert">{t(error)}</p>}
    </section>}
  </div>;
}
