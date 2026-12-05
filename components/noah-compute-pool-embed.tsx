'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { createNoahPoolEmbed, type EmbedState, type NoahPoolEmbed } from '@/lib/noah-compute-pool-embed';
import { useNoahLocale } from './noah-locale';
import styles from './noah-unified.module.css';

type NativeReceiver = { postMessage: (message: string) => void };
type PoolWindow = Window & {
  noahPoolEmbed?: NoahPoolEmbed;
  webkit?: { messageHandlers?: { noahPool?: NativeReceiver } };
  NoahPoolAndroid?: NativeReceiver;
};

export function NoahPageFrame({ children, standard }: { children: ReactNode; standard: ReactNode }) {
  return usePathname()?.replace(/\/$/, '') === '/noah/shared-compute/embed' ? children : standard;
}

function broadcast(target: PoolWindow, state: EmbedState) {
  const message = JSON.stringify(state);
  for (const receiver of [target.webkit?.messageHandlers?.noahPool, target.NoahPoolAndroid]) {
    try { receiver?.postMessage(message); }
    catch { /* The native bridge may be removed as the app closes. */ }
  }
  target.dispatchEvent(new CustomEvent('noah-pool-embed', { detail: state }));
}

export default function NoahComputePoolEmbed({ app, version }: { app?: string; version?: string }) {
  const { t } = useNoahLocale();
  const translate = useRef(t);
  useEffect(() => { translate.current = t; }, [t]);
  const [state, setState] = useState<EmbedState | null>(null);

  useEffect(() => {
    const target = window as PoolWindow;
    const embed = createNoahPoolEmbed({
      app, version,
      t: (...args) => translate.current(...args),
      publish: next => { setState(next); broadcast(target, next); },
    });
    target.noahPoolEmbed = embed.bridge;
    void embed.refresh();
    const timer = target.setInterval(embed.tick, 5_000);
    const refresh = () => { void embed.refresh(); };
    const stop = () => { void embed.bridge.stop(); };
    target.addEventListener('online', refresh);
    target.addEventListener('focus', refresh);
    target.addEventListener('offline', stop);
    target.addEventListener('pagehide', stop);
    return () => {
      target.clearInterval(timer);
      target.removeEventListener('online', refresh);
      target.removeEventListener('focus', refresh);
      target.removeEventListener('offline', stop);
      target.removeEventListener('pagehide', stop);
      if (target.noahPoolEmbed === embed.bridge) delete target.noahPoolEmbed;
      embed.dispose();
    };
  }, [app, version]);

  return <main className={styles.page}>
    <output>{state?.message ?? t('参加の状態を確認しています…')}</output>
  </main>;
}
