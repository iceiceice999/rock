'use client';
/**
 * 「みんなの表から外す」（W-noah-data-commons-2。決まり R-noah-data-commons-02「同意は、いつでも取り消せる」）。
 * 設定 NOAH_OPEN_DATA が閉じていても出す。閉じる前に同意した人も、いつでも外せるようにするため。
 * 開いただけでは通信しない。送るのは、本人が押した時だけ。何回押しても同じ結果になる。
 */
import { useState } from 'react';
import { noahBrowserStarted } from '@/lib/noah-browser-start';
import { useNoahBrowserReady } from './noah-browser-ready';
import { useNoahLocale } from './noah-locale';
import styles from './noah-unified.module.css';

type WithdrawState = { kind: 'idle' | 'sending' | 'done' | 'error'; text: string };

export default function NoahOpenConsentWithdraw() {
  const { t } = useNoahLocale();
  const browserReady = useNoahBrowserReady();
  const [state, setState] = useState<WithdrawState>({ kind: 'idle', text: '' });

  async function withdraw() {
    setState({ kind: 'sending', text: '外しています…' });
    try {
      if (!browserReady) await noahBrowserStarted();
      const profile = await fetch('/api/noah/profile', { headers: { Accept: 'application/json' } });
      const scope = profile.ok ? ((await profile.json()) as { ownerScope?: string | null }).ownerScope ?? null : null;
      if (!scope) { setState({ kind: 'error', text: '外すには、Noah を開き直してから、もう一度押してください。' }); return; }
      const response = await fetch('/api/noah/pain-ledger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Rock-Owner-Scope': scope },
        body: JSON.stringify({ action: 'withdraw-open-consent' }),
      });
      const body = (await response.json().catch(() => ({}))) as { withdrawn?: boolean; error?: string };
      // 済んだと言うのは、サーバーが取り消したと答えた時だけ。
      setState(response.ok && body.withdrawn === true
        ? { kind: 'done', text: 'みんなの表から外しました。次の集計から消えます（ふつう 10 分以内）。すでに人が写した表からは消せません。' }
        : { kind: 'error', text: body.error ?? '外せませんでした。少し待ってから、もう一度押してください。' });
    } catch {
      setState({ kind: 'error', text: '外せませんでした。通信を確かめてから、もう一度押してください。' });
    }
  }

  return <section className={styles.page} id="noah-open-consent" aria-labelledby="noah-open-consent-title">
    <div className={styles.task}>
      <h2 id="noah-open-consent-title">{t('みんなの表')}</h2>
      <p>{t('「困りごとから選ぶ」で、みんなの表に足した記録を、全部まとめて外します。あなたの記録そのものは残ります。すでに人が写した表からは消せません。')}</p>
      <div className={styles.actions}>
        <button type="button" className={styles.secondary} disabled={state.kind === 'sending'} onClick={() => void withdraw()}>{t('みんなの表から外す')}</button>
      </div>
      {state.kind === 'error' && <p role="alert" className={styles.error}>{t(state.text)}</p>}
      {(state.kind === 'sending' || state.kind === 'done') && <output>{t(state.text)}</output>}
    </div>
  </section>;
}
