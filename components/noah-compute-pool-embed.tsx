'use client';

import { useEffect, useState } from 'react';
import { createPoolEmbed, type EmbedState } from '@/lib/noah-compute-pool-embed';

type Host = Window & {
  noahPoolEmbed?: ReturnType<typeof createPoolEmbed>;
  NoahPoolAndroid?: { postMessage(value: string): void };
  webkit?: { messageHandlers?: { noahPool?: { postMessage(value: string): void } } };
};

export default function NoahComputePoolEmbed() {
  const [message, setMessage] = useState('計算共有の準備中');
  useEffect(() => {
    const host = window as Host;
    const embed = createPoolEmbed((state: EmbedState) => {
      setMessage(state.message);
      const json = JSON.stringify(state);
      host.NoahPoolAndroid?.postMessage(json);
      host.webkit?.messageHandlers?.noahPool?.postMessage(json);
      host.dispatchEvent(new CustomEvent('noah-pool-embed', { detail: state }));
    });
    host.noahPoolEmbed = embed;
    void embed.refresh();
    return () => {
      embed.stop();
      delete host.noahPoolEmbed;
    };
  }, []);
  return <output aria-live="polite">{message}</output>;
}
