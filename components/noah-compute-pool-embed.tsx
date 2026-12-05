'use client';

import { useEffect, useRef, useState } from 'react';
import { createPoolEmbed, type EmbedState } from '@/lib/noah-compute-pool-embed';
import { useNoahLocale } from './noah-locale';

type Host = Window & {
  noahPoolEmbed?: ReturnType<typeof createPoolEmbed>;
  NoahPoolAndroid?: { postMessage(value: string): void };
  webkit?: { messageHandlers?: { noahPool?: { postMessage(value: string): void } } };
};

export default function NoahComputePoolEmbed() {
  const { t } = useNoahLocale();
  const translate = useRef(t);
  useEffect(() => { translate.current = t; }, [t]);
  const [message, setMessage] = useState('計算共有の準備中');
  useEffect(() => {
    const host = window as Host;
    const embed = createPoolEmbed((state: EmbedState) => {
      setMessage(state.message);
      const detail = { ...state, message: translate.current(state.message) };
      const json = JSON.stringify(detail);
      try { host.NoahPoolAndroid?.postMessage(json); }
      catch { /* Keep the other state transports available. */ }
      try { host.webkit?.messageHandlers?.noahPool?.postMessage(json); }
      catch { /* Keep the DOM event available. */ }
      host.dispatchEvent(new CustomEvent('noah-pool-embed', { detail }));
    });
    host.noahPoolEmbed = { ...embed, state: () => {
      const state = embed.state();
      return { ...state, message: translate.current(state.message) };
    } };
    void embed.refresh();
    return () => {
      embed.dispose();
      delete host.noahPoolEmbed;
    };
  }, []);
  return <output aria-live="polite">{t(message)}</output>;
}
