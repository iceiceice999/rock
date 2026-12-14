'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import NoahMacHandoff from './noah-mac-handoff';
import NoahNavigation from './noah-navigation';
import WorkspaceShell from './workspace-shell';
import SkyDeviceAgentConnections from './sky-device-agent-connections';
import styles from './sky-device-agent-connections.module.css';
import unified from './noah-unified.module.css';
import { useNoahLocale } from './noah-locale';
import { noahEsimAccessHref, noahStaffSignInHref } from '@/lib/noah-navigation';
import { noahManagementHref } from '@/lib/noah-management-routes';
export default function SkyConnectedRuntime({ initialAgent, embedded = false }: { initialAgent?: string; embedded?: boolean }) {
  const { t } = useNoahLocale();
  const devicesHref = embedded
    ? noahManagementHref('connections', 'devices', { agent: initialAgent })
    : (initialAgent ? `/noah/devices?agent=${encodeURIComponent(initialAgent)}` : '/noah/devices');
  const [owner, setOwner] = useState(''),
    [status, setStatus] = useState<
      'loading' | 'signed_out' | 'unavailable' | 'ready'
    >('loading');
  useEffect(() => {
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 12000);
    let live = true;
    void fetch('/api/eve/runtime', {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!live) return;
        if (response.status === 401) {
          setStatus('signed_out');
          return;
        }
        if (!response.ok) throw Error('unavailable');
        const data = (await response.json()) as { ownerUserId?: string };
        if (!live) return;
        if (!data.ownerUserId) throw Error('unavailable');
        setOwner(data.ownerUserId);
        setStatus('ready');
      })
      .catch(() => {
        if (live) setStatus('unavailable');
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, []);
  const content = (
    <>
      <section className={unified.page}>
        <header className={unified.heading}><h1>{t('端末・実行先')}</h1></header>
        <p>
          {t('同じアカウントの端末から、Eveで使う担当を選びます。基盤モデルと送信先を確認してから依頼できます。')}
        </p>
        <nav
          aria-label={t('接続した能力の操作')}
          className={styles.deviceActions}
        >
          <Link href={embedded ? noahManagementHref('connections', 'pair') : '/connect/device'}>{t('端末の追加・解除')}</Link>
          <Link href="#mac">{t('自分のMacでAgentを動かす')}</Link>
          <Link href="/noah/tools/noah-print-queue-recovery">{t('止まった印刷を直す')}</Link>
          <Link href="/leo">{t('自分のAgentを見る')}</Link>
        </nav>
        {status === 'loading' && <p>{t('接続した能力を確認しています…')}</p>}
        {status === 'signed_out' && (
          <p>
            <Link href={embedded ? noahEsimAccessHref(devicesHref) : noahStaffSignInHref(devicesHref)}>
              {t(embedded ? 'eSIMの利用案内' : 'サインインして自分の担当を見る')}
            </Link>
          </p>
        )}
        {status === 'unavailable' && (
          <p>
            {t('接続を確認できませんでした。通信を確認して再読み込みしてください。')}
          </p>
        )}
        {status === 'ready' && (
          <SkyDeviceAgentConnections key={owner} ownerUserId={owner} noah={embedded} />
        )}
      </section>
      <NoahMacHandoff initialAgent={initialAgent} />
    </>
  );
  return embedded ? content : (
    <WorkspaceShell title="Noah" hideTopActions contentClassName={styles.content}>
      <NoahNavigation active="devices" />
      {content}
    </WorkspaceShell>
  );
}
