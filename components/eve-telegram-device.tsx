'use client';

import { useEffect, useRef, useState } from 'react';
import type { useEveInBrowser } from './eve-in-browser';
import { createEveTalkEngine, EVE_BROWSER_BASE, EVE_TALK_MB, eveTalkReady, prepareEveTalk } from '@/lib/eve-in-browser';
import { answerEveConsent, EVE_CONSENT_KEY, eveConsent } from '@/lib/eve-unfiltered-consent';
import { NOAH_UNFILTERED_NOTICE } from '@/lib/noah-model-catalog.mjs';
import { createEveTelegramDeviceClient, type EveTelegramDeviceStatus } from '@/lib/eve-telegram-device-client';
import { useNoahLocale } from './noah-locale';
import styles from './noah-engineering-eve.module.css';

type EveTelegramDeviceProps = {
  ownerScope: string;
  version: string;
  inside: ReturnType<typeof useEveInBrowser>;
  pageBusy?: boolean;
  onBusy?: (busy: boolean) => void;
};

const agreed = () => eveConsent(EVE_BROWSER_BASE.digest)?.answer === 'agreed';

type Stage = 'checking' | 'off' | 'notice' | 'getting' | 'on';

export default function EveTelegramDevice({ ownerScope, version, inside, pageBusy = false, onBusy }: EveTelegramDeviceProps) {
  const { t } = useNoahLocale();
  const [stage, setStage] = useState<Stage>('checking');
  const [cached, setCached] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<EveTelegramDeviceStatus>('waiting');
  const [error, setError] = useState('');
  const download = useRef<AbortController | null>(null);
  const engine = useRef<ReturnType<typeof createEveTalkEngine> | null>(null);
  const live = useRef({ inside, pageBusy, onBusy });
  const webLocal = inside.state === 'on';
  const enabled = stage === 'on';

  useEffect(() => {
    live.current = { inside, pageBusy, onBusy };
  }, [inside, pageBusy, onBusy]);

  // Web and Telegram share verified files, never the user's choice of where Web replies run.
  useEffect(() => {
    let current = true;
    void eveTalkReady().then(ready => {
      if (!current) return;
      setCached(ready);
      setStage(previous => previous === 'checking' ? 'off' : previous);
    });
    return () => { current = false; };
  }, [webLocal]);

  useEffect(() => {
    if (!enabled || webLocal) {
      void engine.current?.close();
      engine.current = null;
    }
  }, [enabled, webLocal]);

  useEffect(() => {
    function invalidate(event: StorageEvent) {
      if ((event.key === EVE_CONSENT_KEY || event.key === null) && !agreed()) {
        download.current?.abort();
        setStage('off');
      }
    }
    window.addEventListener('storage', invalidate);
    return () => {
      window.removeEventListener('storage', invalidate);
      download.current?.abort();
      void engine.current?.close();
      engine.current = null;
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const client = createEveTelegramDeviceClient({
      ownerScope, version,
      isReady: () => active && agreed(),
      canClaim: () => !live.current.pageBusy,
      talk: (messages, options) => {
        const web = live.current.inside;
        const model = web.state === 'on' ? web.eve() : (engine.current ??= createEveTalkEngine());
        return model.talk(messages, options);
      },
      onBusy: busy => { if (active) live.current.onBusy?.(busy); },
      onStatus: next => {
        if (!active) return;
        setStatus(next);
        if (next === 'disconnected') setStage('off');
      },
    });
    return () => {
      active = false;
      client.stop();
      live.current.onBusy?.(false);
    };
  }, [enabled, ownerScope, version]);

  async function enable() {
    if (pageBusy || download.current) return;
    setStatus('waiting');
    setError('');
    if (!agreed()) { setStage('notice'); return; }
    const controller = download.current = new AbortController();
    const { signal } = controller;
    try {
      setStage('getting');
      setProgress(0);
      if (!await eveTalkReady()) {
        signal.throwIfAborted();
        await prepareEveTalk({ signal, progress: value => { if (!signal.aborted) setProgress(value); } });
      }
      if (signal.aborted) return;
      setCached(true);
      setStage(agreed() ? 'on' : 'off');
    } catch (reason) {
      if (signal.aborted) return;
      setError(reason instanceof Error && reason.name === 'QuotaExceededError'
        ? t('端末の空きが足りません。1GB以上あけてから、もう一度押してください。')
        : t('モデルを準備できませんでした。接続を確認し、もう一度お試しください。'));
      setCached(false);
      setStage('off');
    } finally {
      if (download.current === controller) download.current = null;
    }
  }

  const message = {
    waiting: t('待機中。このタブを開いたまま、Telegramで /local に続けて質問を送ってください。'),
    generating: t('この端末で回答を作っています。'),
    saved: t('回答を保存しました。Telegramで届かないときは /last で確認できます。'),
    retrying: t('接続を確認しています。自動で受け取りを再開します。'),
    failed: t('端末で回答できませんでした。クラウドには送りません。'),
    unconfirmed: t('回答の保存を確認できません。再送せず、Telegramで /last を確認してください。'),
    disconnected: t('ログインまたは連携が変わったため停止しました。ページを更新してください。'),
  }[status];

  return <section className={styles.participant} data-eve-telegram-device="">
    <h4>{t('この端末でTelegramの相談に答える')}</h4>
    <p className={styles.note}>{t('無料クラウド枠は使いません。Web版の回答先は変わりません。質問と回答はTelegramとEveのサーバーを経由します。')}</p>
    {stage === 'notice' ? <div className={styles.participantFields} data-eye-lock="consent">
      <strong>{cached ? t('使う前に、読んでください') : t('受け取る前に、読んでください')}</strong>
      <ul>{NOAH_UNFILTERED_NOTICE.map(line => <li key={line}>{t(line)}</li>)}</ul>
      <p><strong>{t('18歳以上の方だけが使えます。')}</strong>{!cached && <> {EVE_TALK_MB} MB · {t('Wi-Fiがおすすめです。')}</>}</p>
      <button type="button" className={styles.primary} disabled={pageBusy} onClick={() => {
        answerEveConsent(EVE_BROWSER_BASE.digest, true);
        void enable();
      }}>{cached ? t('18歳以上です。同意して使う') : t('18歳以上です。同意して受け取る')}</button>
      <button type="button" onClick={() => {
        answerEveConsent(EVE_BROWSER_BASE.digest, false);
        setStage('off');
      }}>{t('端末での応答をオフのままにする')}</button>
    </div> : stage === 'getting' ? <>
      <output>{t('端末内モデルを準備しています。')} {Math.floor(progress * 100)}%</output>
      <progress max={1} value={progress} aria-label={t('エヴァの準備')} />
      <button type="button" onClick={() => { download.current?.abort(); download.current = null; setStage('off'); }}>{t('準備を中断')}</button>
    </> : <>
      {stage === 'off' && !cached && <p className={styles.note}>{t('初回は相談用モデルだけを受け取ります。')} {EVE_TALK_MB} MB · {t('Wi-Fiがおすすめです。')}</p>}
      <button type="button" role="switch" aria-checked={enabled} disabled={!enabled && (pageBusy || stage === 'checking')}
        onClick={() => enabled ? setStage('off') : void enable()}>
        {enabled ? t('このタブの応答をオフにする') : t('このタブで応答をオンにする')}
      </button>
      {(enabled || status === 'disconnected') && <output aria-live="polite">{message}</output>}
      {enabled && <p className={styles.note}>{t('タブを閉じるか、ページを更新すると停止します。受け取り期限は最長10分です。')}</p>}
    </>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
  </section>;
}
