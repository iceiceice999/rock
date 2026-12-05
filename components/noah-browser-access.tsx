'use client';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { startNoahBrowser } from '@/lib/noah-browser-start';
import { useNoahLocale } from './noah-locale';
import NoahLoading from './noah-loading';
import { NoahOfflineBar, NoahTigerOffline } from './noah-tiger-game';
import { noahCloudOffline } from './noah-cloud-offline';
import styles from './noah-unified.module.css';
import { usePathname } from 'next/navigation';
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
  const account = (pathname === '/noah/account' || pathname === '/noah/account/login');
  const publicDetail = pathname === '/noah/discover/agent' || pathname === '/noah/ready/agent';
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

  useTigerRewardSync(!offline);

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
    const timeout = window.setTimeout(() => { setFailed(true); controller.abort(); }, 15_000);
    void startNoahBrowser(fetch, controller.signal).then(() => {
      if (!controller.signal.aborted) setReady(true);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); }).finally(() => window.clearTimeout(timeout));
    return () => { controller.abort(); window.clearTimeout(timeout); };
  }, [account, attempt, offline, ready]);

  if (account) return children;
  if (ready || offline || publicDetail) {
    const content = ready || publicDetail;
    const playing = offline && !(returned && content);
    return <>
      {offline && !playing && <NoahOfflineBar onPlay={() => setReturned(false)} />}
      <NoahBrowserReady.Provider value={ready}>
        {content && <div style={{ display: playing ? 'none' : 'contents' }}>{children}</div>}
      </NoahBrowserReady.Provider>
      {publicDetail && failed && <div role="alert"><p>{t('保存先を開けませんでした。もう一度お試しください。')}</p><button type="button" onClick={() => { setFailed(false); retry(n => n + 1); }}>{t('再試行')}</button></div>}
      {playing && <NoahTigerOffline onReturn={content ? () => setReturned(true) : undefined} />}
    </>;
  }
  return <main className={styles.page}>
    {failed ? <div role="alert"><p>{t('保存先を開けませんでした。もう一度お試しください。')}</p>
      <button type="button" onClick={() => { setFailed(false); retry(n => n + 1); }}>{t('再試行')}</button>
    </div> : <NoahLoading label={t('保存先を準備しています…')} variant="page" />}
  </main>;
}
