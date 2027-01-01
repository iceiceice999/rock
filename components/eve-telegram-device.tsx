'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { useEveInBrowser } from './eve-in-browser';
import { EVE_BROWSER_MB } from '@/lib/eve-in-browser';
import { createEveTelegramDeviceClient } from '@/lib/eve-telegram-device-client';
import { useNoahLocale } from './noah-locale';
import styles from './noah-engineering-eve.module.css';

type EveTelegramDeviceProps = {
  ownerScope: string;
  version: string;
  inside: ReturnType<typeof useEveInBrowser>;
  pageBusy?: boolean;
  onBusy?: (busy: boolean) => void;
};

export default function EveTelegramDevice({ ownerScope, version, inside, pageBusy = false, onBusy }: EveTelegramDeviceProps) {
  const { t } = useNoahLocale();
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState('');
  const client = useRef<ReturnType<typeof createEveTelegramDeviceClient> | null>(null);
  const identity = useRef<{ ownerScope: string; version: string } | null>(null);
  const insideRef = useRef(inside);
  const pageBusyRef = useRef(pageBusy);
  const onBusyRef = useRef(onBusy);

  const stop = useCallback(() => {
    client.current?.stop();
    client.current = null;
    identity.current = null;
  }, []);

  useEffect(() => {
    insideRef.current = inside;
    pageBusyRef.current = pageBusy;
    onBusyRef.current = onBusy;
  }, [inside, onBusy, pageBusy]);

  useEffect(() => {
    if (!enabled || inside.state !== 'on') {
      stop();
      return;
    }
    const sameIdentity = identity.current?.ownerScope === ownerScope && identity.current.version === version;
    if (client.current && sameIdentity) return;
    stop();
    identity.current = { ownerScope, version };
    client.current = createEveTelegramDeviceClient({
      ownerScope,
      version,
      isReady: () => insideRef.current.state === 'on',
      canClaim: () => !pageBusyRef.current,
      talk: (messages, options) => insideRef.current.eve().talk(messages, options),
      onBusy: busy => onBusyRef.current?.(busy),
      onError: () => setError(t('この端末のTelegram相談を受け取れませんでした。もう一度確認してください。')),
    });
  }, [enabled, inside.state, ownerScope, stop, t, version]);

  useEffect(() => () => stop(), [stop]);

  const toggle = () => {
    setError('');
    if (enabled) {
      setEnabled(false);
      return;
    }
    if (inside.state === 'on') {
      setEnabled(true);
      return;
    }
    if (inside.state === 'off') {
      inside.toggle();
      return;
    }
    if (inside.state === 'missing') inside.retry();
  };

  const localReady = inside.state === 'on';
  const preparing = inside.state === 'getting' || inside.state === 'checking';
  return <section className={styles.confirm} data-eve-telegram-device="">
    <h4>{t('この端末でTelegramの相談に答える')}</h4>
    <p className={styles.note}>{t('本人がTelegramで /local と指定した相談だけを、このブラウザーの端末内モデルで答えます。無料クラウド枠や共有端末には送りません。')}</p>
    {localReady ? <button type="button" role="switch" aria-checked={enabled} disabled={!enabled && pageBusy} onClick={toggle}>
      {enabled ? t('この端末でTelegramの相談への応答をオフにする') : t('この端末でTelegramの相談への応答をオンにする')}
    </button> : <>
      <p className={styles.note}>{t('Telegramの相談を端末内で答えるには、先に「この端末の中だけで使う（お試し）」をオンにしてください。')}</p>
      {inside.state === 'getting' ? <>
        <output>{t('端末内モデルを準備しています。準備が終わったら、この設定をオンにできます。')}</output>
        <progress max={1} value={inside.progress} aria-label={t('エヴァの準備')} />
      </> : <>
        <p className={styles.note}>{t('最初の1回だけ受け取ります。Wi-Fiがおすすめです。')} {EVE_BROWSER_MB} MB</p>
        {inside.error && <p role="alert">{t(inside.error)}</p>}
        <button type="button" disabled={preparing || pageBusy} onClick={toggle}>{t('端末内モデルを準備する')}</button>
      </>}
    </>}
    {enabled && localReady && <p className={styles.note} aria-live="polite">{t('この端末でTelegramの相談への応答をオンにしています。')}</p>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
  </section>;
}
