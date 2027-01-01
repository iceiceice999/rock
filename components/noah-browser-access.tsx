'use client';
import { startTransition, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { markNoahBrowserStarted, startNoahBrowser } from '@/lib/noah-browser-start';
import { noahOpensBeforeSession } from '@/lib/noah-open-pages';
import { useNoahLocale } from './noah-locale';
import NoahLoading from './noah-loading';
import { NoahOfflineBar, NoahTigerOffline } from './noah-tiger-game';
import { noahCloudOffline } from './noah-cloud-offline';
import styles from './noah-unified.module.css';
import { usePathname, useSearchParams } from 'next/navigation';
import { useTigerRewardSync } from './noah-tiger-reward';
import { NoahBrowserReady } from './noah-browser-ready';

function subscribeToConnection(update: () => void) {
  window.addEventListener('offline', update);
  window.addEventListener('online', update);
  return () => {
    window.removeEventListener('offline', update);
    window.removeEventListener('online', update);
  };
}

export default function NoahBrowserAccess({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const search = useSearchParams();
  // Eye の住所（/eye/noah/account。作業票 304）でも、同じ頁として見分ける。
  const account = pathname === '/noah/account' || pathname === '/eye/noah/account';
  // 読むだけの頁は、保存先を待たずに子を描く（docs/noah/spec-251-first-result.md の 2.1・2.2）。保存先を作る通信は、裏で同時に進める。
  // 子の中の、本人が要る読み込みは useNoahBrowserReady() が true になってから始め、本人が要る操作は noahBrowserStarted() を待ってから送る。
  const open = !account && noahOpensBeforeSession(pathname, new URLSearchParams(search?.toString() ?? ''));
  const { t } = useNoahLocale();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  // オフラインの間に「Noahの画面に戻る」を押した。圏外でも依頼を書けて、送信待ちとして端末に残せる（つながると、ふつうの画面に戻る）。
  const [returned, setReturned] = useState(false);
  const offline = useSyncExternalStore(
    subscribeToConnection,
    () => navigator.onLine === false,
    () => false,
  );

  // トラのごほうびの札は本人の物なので、保存先ができてから読む（登録なしで読むと、札を消してしまう。2.3 の調べ）。/noah/account は、今のとおり。
  useTigerRewardSync(!offline && (ready || account));

  // 門が待たない頁（/noah/account）では、保存先を待つ操作が終わらないままにならないよう、待ちを解く（2.2）。
  useEffect(() => { if (account) markNoahBrowserStarted(); }, [account]);

  useEffect(() => {
    void navigator.serviceWorker?.register('/noah-sw.js', { scope: '/noah', updateViaCache: 'none' }).catch(() => {});
  }, []);

  useEffect(() => {
    const online = () => setReturned(false);
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, []);

  // つながった時（開いた時を含む）と画面に戻った時に、圏外で書いた依頼を同じ依頼 ID で送る（Noah のどの画面でも）。送信待ちが無ければ、何も通信しない。
  useEffect(() => {
    if (offline) return;
    const send = () => { if (!document.hidden) void noahCloudOffline().flush().catch(() => {}); };
    send();
    document.addEventListener('visibilitychange', send);
    return () => document.removeEventListener('visibilitychange', send);
  }, [offline]);

  useEffect(() => {
    if (account || ready || offline || navigator.onLine === false) return;
    const controller = new AbortController();
    const fail = () => startTransition(() => setFailed(true));
    const timeout = window.setTimeout(() => { fail(); controller.abort(); }, 15_000);
    void startNoahBrowser(fetch, controller.signal).then(() => {
      markNoahBrowserStarted();
      // Keep the server-rendered feed visible while React attaches its
      // handlers. The session promise above still releases actions immediately.
      if (!controller.signal.aborted) startTransition(() => setReady(true));
    }).catch(() => { if (!controller.signal.aborted) fail(); }).finally(() => window.clearTimeout(timeout));
    return () => { controller.abort(); window.clearTimeout(timeout); };
  }, [account, attempt, offline, ready]);

  if (account) return children;
  if (ready || offline || open) {
    const content = ready || open;
    const playing = offline && !(returned && content);
    return <>
      {offline && !playing && <NoahOfflineBar onPlay={() => setReturned(false)} />}
      <NoahBrowserReady.Provider value={ready}>
        {content && <div style={{ display: playing ? 'none' : 'contents' }}>{children}</div>}
      </NoahBrowserReady.Provider>
      {open && !ready && failed && <div role="alert" className={styles.gateFailed}><p>{t('保存先を開けませんでした。もう一度お試しください。')}</p><button type="button" className={styles.secondary} onClick={() => { setFailed(false); retry(n => n + 1); }}>{t('再試行')}</button></div>}
      {playing && <NoahTigerOffline onReturn={content ? () => setReturned(true) : undefined} />}
    </>;
  }
  return <main className={styles.page}>
    {failed ? <div role="alert" className={styles.gateFailed}><p>{t('保存先を開けませんでした。もう一度お試しください。')}</p>
      <button type="button" className={styles.secondary} onClick={() => { setFailed(false); retry(n => n + 1); }}>{t('再試行')}</button>
    </div> : <NoahLoading label={t('保存先を準備しています…')} variant="page" />}
  </main>;
}
