'use client';
/* oxlint-disable next/no-img-element -- Apple・Google の公式のロゴのファイルを、大きさと余白を変えずに置く。 */
import { useEffect, useRef, useState } from 'react';
import { useNoahLocale } from './noah-locale';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import styles from './noah-identity-fill.module.css';

/**
 * 登録の 1 ボタン自動入力（指示書 160 の 4.14）。「Appleで続ける」「Google で続ける」で、名前とメールだけを入力欄に入れる。
 * ボタンは、サーバーに鍵（クライアント ID）がある提供元だけ出す。鍵が無い時は、何も出さない（手入力だけで続けられる）。
 * ログインには使わない。入った値は、本人が確かめてから保存・送信する。
 */
type Provider = 'apple' | 'google';
export type NoahIdentityFillValues = { name?: string; email?: string };
/** Agent ごとの登録画面（noah-registration.tsx）が、この部品を描く場所に渡す物。 */
export type NoahIdentityFillSlot = { ownerScope: string; returnTo: string; apply: (values: NoahIdentityFillValues) => void; disabled?: boolean };
type Result = { status: 'filled' | 'cancelled' | 'failed'; provider?: Provider; name?: string; email?: string; privateRelay?: boolean; emailUnverified?: boolean; nameMissing?: boolean };

const API = '/api/noah/identity-fill';
/** 戻った画面の URL に付く印（lib/noah-identity-fill.ts の IDENTITY_FILL_MARKER と同じ）。 */
const MARKER = 'noah-identity';
const NAMES: Record<Provider, string> = { apple: 'Apple', google: 'Google' };
const isProvider = (value: unknown): value is Provider => value === 'apple' || value === 'google';
const text = (value: unknown, max: number) => (typeof value === 'string' && value && value.length <= max ? value : undefined);
function parseResult(value: unknown): Result | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  if (item.status !== 'filled' && item.status !== 'cancelled' && item.status !== 'failed') return null;
  return {
    status: item.status, provider: isProvider(item.provider) ? item.provider : undefined,
    name: text(item.name, 120), email: text(item.email, 320),
    privateRelay: item.privateRelay === true, emailUnverified: item.emailUnverified === true, nameMissing: item.nameMissing === true,
  };
}
/** 印を URL から外す。印があった時だけ true（同じ結果を 2 回読まない）。 */
function takeMarker(): boolean {
  if (typeof window === 'undefined') return false;
  let url: URL;
  try { url = new URL(window.location.href); } catch { return false; }
  if (!url.searchParams.has(MARKER)) return false;
  url.searchParams.delete(MARKER);
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  return true;
}
async function readResult(ownerScope: string): Promise<Result> {
  try {
    const response = await fetch(API, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope }, body: JSON.stringify({ action: 'read' }) });
    const body = await response.json() as { result?: unknown };
    if (!response.ok) return { status: 'failed' };
    return parseResult(body.result) ?? { status: 'failed' };
  } catch { return { status: 'failed' }; }
}
function safeAuthorizationUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) ? url.href : null;
  } catch { return null; }
}
// 開発中の React は部品を 2 回つなぐので、戻りの結果を読む約束は、ページを開いた 1 回につき 1 つにする。
let pendingRead: Promise<Result> | null = null;

export default function NoahIdentityFill({ ownerScope, returnTo, onFill, disabled = false }: { ownerScope: string; returnTo: string; onFill: (values: NoahIdentityFillValues) => void; disabled?: boolean }) {
  const { t } = useNoahLocale();
  const [providers, setProviders] = useState<Provider[]>([]);
  const [busy, setBusy] = useState<Provider | 'reading' | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [startFailed, setStartFailed] = useState<Provider | null>(null);
  const latest = useRef(onFill);
  useEffect(() => { latest.current = onFill; });
  // Apple・Google の画面から「戻る」で帰った時（ページがそのまま戻る）も、ボタンを押せる状態に戻す。
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => { if (event.persisted) setBusy((current) => (current === 'reading' ? current : null)); };
    window.addEventListener('pageshow', shown);
    return () => window.removeEventListener('pageshow', shown);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(API, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => (response.ok ? await response.json() as { providers?: unknown } : null))
      // 並びは、いつも Apple → Google（サーバーの一覧の順に頼らない）。
      .then((body) => { if (!controller.signal.aborted && Array.isArray(body?.providers)) { const listed: unknown[] = body.providers; setProviders((['apple', 'google'] as const).filter((item) => listed.includes(item))); } })
      .catch(() => { /* 一覧が読めない時はボタンを出さない。手入力で続けられる。 */ });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!pendingRead && takeMarker()) pendingRead = readResult(ownerScope);
    const reading = pendingRead;
    if (!reading) return;
    let active = true;
    queueMicrotask(() => { if (active) setBusy((current) => current ?? 'reading'); });
    void reading.then((value) => {
      if (!active) return;
      pendingRead = null;
      setBusy(null);
      setResult(value);
      if (value.status === 'filled' && (value.name || value.email)) latest.current({ name: value.name, email: value.email });
    });
    return () => { active = false; };
  }, [ownerScope]);

  async function start(provider: Provider) {
    if (busy || disabled) return;
    setBusy(provider); setResult(null); setStartFailed(null);
    try {
      const response = await fetch(API, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope }, body: JSON.stringify({ action: 'start', provider, returnTo }) });
      const body = await response.json() as { authorizationUrl?: unknown };
      const url = response.ok ? safeAuthorizationUrl(body.authorizationUrl) : null;
      if (!url) throw Error('start');
      window.location.assign(url);
    } catch {
      setStartFailed(provider);
      setBusy(null);
    }
  }

  const provider = result?.provider ? NAMES[result.provider] : '';
  const lines: string[] = [];
  if (busy === 'reading') lines.push(t('受け取った内容を確かめています…'));
  else if (startFailed) lines.push(t('{provider}へ移動できませんでした。もう一度押すか、手で入力してください。', { provider: NAMES[startFailed] }));
  else if (result?.status === 'filled') {
    lines.push(result.name && result.email ? t('{provider}から氏名とメールを入れました。内容を確かめてから続けてください。', { provider })
      : result.email ? t('{provider}からメールを入れました。内容を確かめてから続けてください。', { provider })
        : result.name ? t('{provider}から氏名を入れました。内容を確かめてから続けてください。', { provider })
          : t('{provider}から入れられる情報がありませんでした。手で入力しても続けられます。', { provider }));
    if (result.nameMissing) lines.push(t('Appleは、2回目からは名前を送りません。氏名は手で入力してください。'));
    if (result.emailUnverified) lines.push(t('{provider}で確かめられていないメールなので、入れませんでした。', { provider }));
    if (result.privateRelay) lines.push(t('これはAppleの「メールを非公開」の中継の住所です。Appleに登録された送り手のメールだけが届くため、外部のサービスへの登録では、ふだんのメールに変える方が確実です。'));
  } else if (result?.status === 'cancelled') lines.push(t('{provider}での確認をやめました。手で入力しても続けられます。', { provider }));
  else if (result?.status === 'failed') lines.push(provider ? t('{provider}から受け取れませんでした。もう一度押すか、手で入力してください。', { provider }) : t('受け取れませんでした。もう一度押すか、手で入力してください。'));

  if (!providers.length && !lines.length) return null;
  return <section className={styles.root} aria-label={t('名前とメールを自動で入れる')}>
    {providers.length > 0 && <>
      <p className={styles.lead}>{t('名前とメールは、AppleかGoogleから入れられます。')}</p>
      <div className={styles.buttons}>
        {providers.map((item) => <button key={item} type="button" className={item === 'apple' ? styles.apple : styles.google} disabled={disabled || busy !== null} aria-busy={busy === item || undefined} onClick={() => { void start(item); }}>
          {item === 'apple'
            ? <><img className={styles.appleOnLight} src="/brand/sign-in/apple-siwa-left-white-medium.svg" alt="" width={31} height={44} draggable={false} /><img className={styles.appleOnDark} src="/brand/sign-in/apple-siwa-left-black-medium.svg" alt="" width={31} height={44} draggable={false} /></>
            : <img className={styles.googleMark} src="/brand/sign-in/google-g.svg" alt="" width={20} height={20} draggable={false} />}
          <span>{item === 'apple' ? t('Appleで続ける') : t('Google で続ける')}</span>
        </button>)}
      </div>
      <p className={styles.note}>{t('ログインには使いません。入った内容は、保存や送信の前に確かめられます。')}</p>
    </>}
    {lines.length > 0 && <div className={styles.message} role="status" aria-live="polite">{lines.map((line) => <p key={line}>{line}</p>)}</div>}
  </section>;
}

/** Agent ごとの登録画面に渡す描き方（noah-registration.tsx は、この部品を import しない）。 */
export function noahRegistrationIdentityFill(slot: NoahIdentityFillSlot) {
  return <NoahIdentityFill ownerScope={slot.ownerScope} returnTo={slot.returnTo} onFill={slot.apply} disabled={slot.disabled} />;
}
