'use client';
/** 紹介の番号を止める・戻す（作業票 402）。運営の人でない時・紹介リンクが閉じている時は、何も出さない。番号がだれの物かは出さない。 */
import { useEffect, useState } from 'react';
import styles from '../eye.module.css';

const API = '/api/noah/referral/stop';
export default function EyeReferralStop() {
  const [open, setOpen] = useState(false), [code, setCode] = useState(''), [busy, setBusy] = useState(false), [said, setSaid] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void fetch(API, { cache: 'no-store', signal: controller.signal }).then(response => { if (!controller.signal.aborted) setOpen(response.ok); }).catch(() => undefined);
    return () => controller.abort();
  }, []);
  if (!open) return null;
  async function send(stop: boolean) {
    setBusy(true); setSaid('');
    try {
      const response = await fetch(API, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, stop }) });
      const reply = await response.json() as { stopped?: boolean; error?: string };
      setSaid(response.ok ? (reply.stopped ? 'この番号を止めました。' : 'この番号は、使えます。') : reply.error ?? '変えられませんでした。');
    } catch { setSaid('変えられませんでした。もう一度お試しください。'); } finally { setBusy(false); }
  }
  return <section className={`${styles.linkPages} ${styles.xDraft}`} aria-labelledby="eye-referral-stop">
    <h2 id="eye-referral-stop">紹介の番号を止める</h2>
    <p>止めた番号のリンクは、ふつうのリンクとして開きます。登録もできず、数えません。もう出したお礼は、変わりません。</p>
    <div>
      <input aria-label="紹介の番号" value={code} maxLength={40} autoComplete="off" onChange={event => setCode(event.target.value)} />
      <button type="button" disabled={busy || !code.trim()} onClick={() => void send(true)}>止める</button>
      <button type="button" disabled={busy || !code.trim()} onClick={() => void send(false)}>戻す</button>
    </div>
    <p aria-live="polite">{said}</p>
  </section>;
}
