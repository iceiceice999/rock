'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { OWNER_SCOPE_HEADER, readOwnerScope } from '@/lib/owner-intent';
import { noahStaffSignInHref } from '@/lib/noah-navigation';
import { useNoahLocale } from './noah-locale';
import EveTelegramDevice from './eve-telegram-device';
import EveTelegramPool from './eve-telegram-pool';
import type { useEveInBrowser } from './eve-in-browser';
import styles from './noah-engineering-eve.module.css';

type LinkState = 'none' | 'waiting' | 'confirm' | 'linked';
type LinkView = {
  available: boolean;
  ownerScope: string;
  state: LinkState;
  url?: string;
  label?: string;
  expiresAt?: number;
  version?: string;
};

const ENDPOINT = '/api/eve/telegram/link';
const LINK_STATES = new Set<LinkState>(['none', 'waiting', 'confirm', 'linked']);
const CONSENT = 'DM会話をEveのクラウドに送り、続き用に最長24時間記録。外部への送信・購入なし';
const CODE_WARNING = 'Telegram側だけに表示された6桁番号です。他人に教えないでください。';

function readLinkView(value: unknown): LinkView | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  const ownerScope = readOwnerScope(data.ownerScope);
  const state = data.state;
  if (!ownerScope || typeof data.available !== 'boolean' || typeof state !== 'string' || !LINK_STATES.has(state as LinkState)) return null;
  const view: LinkView = { available: data.available, ownerScope, state: state as LinkState };
  if (typeof data.label === 'string' && data.label.length <= 120) view.label = data.label;
  if (typeof data.version === 'string' && data.version.length > 0 && data.version.length <= 200) view.version = data.version;
  if (typeof data.expiresAt === 'number' && Number.isFinite(data.expiresAt)) view.expiresAt = data.expiresAt;
  if (typeof data.url === 'string') view.url = data.url;
  return view;
}

function readTelegramUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  const candidate = raw.startsWith('t.me/') ? `https://${raw}` : raw;
  try {
    const url = new URL(candidate);
    if (url.origin !== 'https://t.me' || url.username || url.password || !/^\/[A-Za-z][A-Za-z0-9_]*bot$/i.test(url.pathname) || !url.searchParams.get('start')) return '';
    return url.href;
  } catch {
    return '';
  }
}

function errorMessage(value: unknown, fallback: string) {
  if (value && typeof value === 'object' && typeof (value as { error?: unknown }).error === 'string') return (value as { error: string }).error;
  return fallback;
}

type EveTelegramLinkProps = {
  inside?: ReturnType<typeof useEveInBrowser>;
  pageBusy?: boolean;
  onBusy?: (busy: boolean) => void;
};

export default function EveTelegramLink({ inside, pageBusy = false, onBusy }: EveTelegramLinkProps) {
  const { t } = useNoahLocale();
  const [view, setView] = useState<LinkView | null>();
  const [telegramUrl, setTelegramUrl] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [targeted, setTargeted] = useState(false);
  const section = useRef<HTMLElement | null>(null);
  const [error, setError] = useState('');
  const viewRef = useRef<LinkView | null>(null);
  const mounted = useRef(true);
  const hiddenRef = useRef(false);
  const busyRef = useRef(false);
  const readId = useRef(0);
  const refreshRef = useRef<() => Promise<void>>(() => Promise.resolve());

  const applyView = useCallback((next: LinkView, suppliedUrl = '', clearCode = false) => {
    const previous = viewRef.current;
    viewRef.current = next;
    setView(next);
    if (clearCode || previous?.state !== next.state || previous?.version !== next.version) setCode('');
    const sameWaitingVersion = previous?.state === 'waiting' && next.state === 'waiting' && previous.version === next.version;
    if (suppliedUrl) {
      setTelegramUrl(suppliedUrl);
    } else if (!sameWaitingVersion) {
      setTelegramUrl('');
    }
  }, []);

  const refresh = useCallback(async (afterConflict = false) => {
    if (!mounted.current || hiddenRef.current || (busyRef.current && !afterConflict)) return;
    const currentRead = ++readId.current;
    try {
      const response = await fetch(ENDPOINT, { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!mounted.current || readId.current !== currentRead) return;
      if (response.status === 401) {
        setSignedOut(true);
        hiddenRef.current = true;
        setHidden(true);
        return;
      }
      if (!response.ok) {
        setError(errorMessage(data, t('Telegram連携の状態を取得できませんでした。')));
        return;
      }
      const next = readLinkView(data);
      if (!next) {
        hiddenRef.current = true;
        setHidden(true);
        return;
      }
      if (viewRef.current && next.ownerScope !== viewRef.current.ownerScope) {
        setCode('');
        setTelegramUrl('');
        setHidden(true);
        hiddenRef.current = true;
        return;
      }
      applyView(next, readTelegramUrl(next.url), afterConflict);
      setError(afterConflict ? t('状態が変わりました。最新の状態を表示しました。') : '');
    } catch {
      if (mounted.current && readId.current === currentRead) setError(t('Telegram連携の状態を取得できませんでした。'));
    }
  }, [applyView, t]);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    mounted.current = true;
    hiddenRef.current = false;
    let active = true;
    queueMicrotask(() => { if (active) void refreshRef.current(); });
    const onFocus = () => void refreshRef.current();
    const onVisibility = () => { if (!document.hidden) void refreshRef.current(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      mounted.current = false;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const mutate = useCallback(async (action: 'begin' | 'confirm' | 'revoke') => {
    if (busyRef.current || hiddenRef.current) return;
    const current = viewRef.current;
    const ownerScope = current?.ownerScope;
    const payload: Record<string, string> = { action };
    if (action !== 'begin') {
      if (!current?.version) {
        setError(t('状態を確認してから、もう一度お試しください。'));
        void refresh();
        return;
      }
      payload.version = current.version;
    }
    if (action === 'confirm') {
      if (!/^\d{6}$/.test(code)) {
        setError(t('Telegram側の6桁番号を入力してください。'));
        return;
      }
      payload.code = code;
      setCode('');
    }
    if (!ownerScope) {
      setError(t('本人確認の状態を取得してから、もう一度お試しください。'));
      void refresh();
      return;
    }
    readId.current += 1;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!mounted.current) return;
      if (response.status === 401) {
        setSignedOut(true);
        hiddenRef.current = true;
        setHidden(true);
        return;
      }
      if (!response.ok) {
        if (response.status === 409) {
          await refresh(true);
        } else setError(errorMessage(data, t('Telegram連携を更新できませんでした。')));
        return;
      }
      const next = readLinkView(data);
      if (!next) {
        hiddenRef.current = true;
        setHidden(true);
        return;
      }
      applyView(next, readTelegramUrl(next.url));
    } catch {
      if (mounted.current) setError(t('Telegram連携を更新できませんでした。'));
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }, [applyView, code, refresh, t]);

  // A fixed fragment carries no account, message or authorization data.
  // Navigation can only show the panel. It never starts a download or a claim.
  useEffect(() => {
    const locate = () => {
      const match = window.location.hash === '#eve-telegram';
      setTargeted(match);
      if (!match || !section.current) return;
      const details = section.current.closest('details');
      if (details) details.open = true;
      section.current.scrollIntoView({ block: 'nearest' });
    };
    locate();
    window.addEventListener('hashchange', locate);
    return () => window.removeEventListener('hashchange', locate);
  }, [signedOut, targeted, view?.state, view?.available]);

  if (signedOut && targeted) return <section id="eve-telegram" ref={section} className={styles.composer}>
    <h3>{t('TelegramでEveを使う')}</h3>
    <a className={styles.personalLink} href={noahStaffSignInHref('/noah/engineering#eve-telegram')}>{t('ChatGPTでログイン')}</a>
  </section>;
  if (hidden || view === undefined || view === null || (!view.available && view.state !== 'linked')) return null;

  return <section id="eve-telegram" ref={section} className={styles.composer} data-eve-telegram-link="">
    <h3>{t('TelegramでEveを使う')}</h3>
    {view.available && <p className={styles.note}>{t('通常の相談はWebと同じ無料クラウド枠を使います。自分の端末で答える /local と、公開資料を整理する /pool では、この枠を使いません。')}</p>}
    {view.state === 'none' && <>
      <p className={styles.note}>{t('Telegramの本人確認済みDMから、Eveとの相談を続けられます。')}</p>
      <button type="button" className={styles.primary} disabled={busy} onClick={() => void mutate('begin')}>{t('Telegramとの連携を始める')}</button>
    </>}
    {view.state === 'waiting' && <>
      <p className={styles.note}>{t('TelegramでEveを開いて本人確認をしてください。Webへ戻ると状態を更新します。')}</p>
      {telegramUrl && <a className={styles.personalLink} href={telegramUrl} target="_blank" rel="noreferrer">{t('Telegramで開く')}</a>}
      <button type="button" disabled={busy} onClick={() => void refresh()}>{t('状態を更新')}</button>
      <button type="button" disabled={busy} onClick={() => void mutate('begin')}>{t('最初からやり直す')}</button>
      <button type="button" disabled={busy} onClick={() => void mutate('revoke')}>{t('連携を中断')}</button>
    </>}
    {view.state === 'confirm' && <fieldset className={`${styles.confirm} ${styles.participantFields}`}>
      {view.label && <p className={styles.note}>{t('確認相手')}: {view.label}</p>}
      <p className={styles.note}>{CONSENT}</p>
      <p className={styles.note}>{CODE_WARNING}</p>
      <label>{t('Telegram側の6桁番号')}
        <input type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={code}
          onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} />
      </label>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={busy || !/^\d{6}$/.test(code)} onClick={() => void mutate('confirm')}>{t('同意して連携する')}</button>
        <button type="button" disabled={busy} onClick={() => void mutate('revoke')}>{t('連携を中断')}</button>
      </div>
    </fieldset>}
    {view.state === 'linked' && <div className={styles.confirm}>
      <p>{t('Telegramと連携しています。')}</p>
      {view.label && <p className={styles.note}>{t('確認相手')}: {view.label}</p>}
      {view.available && <p className={styles.note}>{t('DMで /batch を送ると、何通かまとめて相談できます。利用量は /usage、前の返事は /last で確認できます。')}</p>}
      {view.available && view.version && inside && <EveTelegramPool key={view.version}
        ownerScope={view.ownerScope}
        version={view.version}
      />}
      {view.available && view.version && inside && <EveTelegramDevice key={JSON.stringify([view.ownerScope, view.version])}
        ownerScope={view.ownerScope}
        version={view.version}
        inside={inside}
        pageBusy={pageBusy}
        onBusy={onBusy}
      />}
      <button type="button" disabled={busy} onClick={() => void mutate('revoke')}>{t('連携を解除')}</button>
    </div>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
  </section>;
}
