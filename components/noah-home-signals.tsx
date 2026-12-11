'use client';

/**
 * ホームの数を 2 つ数える（docs/noah/spec-250-first-look.md の 5 章）。人を見分けない数だけ。入れた言葉は送らない。
 * 形（名前と引数）は、呼ぶ側（components/noah-pin-home.tsx）との約束。変えない。
 * 決まり（1 回だけ・2 秒待つ・30 回まで・言葉の SHA-256 の先頭 12 文字）は lib/noah-home-signals.ts の createNoahHomeSignalClient。
 */
import { useEffect } from 'react';
import { NOAH_HOME_SIGNAL_PATH, createNoahHomeSignalClient } from '@/lib/noah-home-signals';

function send(body: string) {
  try {
    if (typeof navigator.sendBeacon === 'function' && navigator.sendBeacon(NOAH_HOME_SIGNAL_PATH, new Blob([body], { type: 'application/json' }))) return;
  } catch { /* 送れなければ fetch で送る。 */ }
  void fetch(NOAH_HOME_SIGNAL_PATH, { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true, credentials: 'omit' }).catch(() => undefined);
}

async function digest(text: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

let client: ReturnType<typeof createNoahHomeSignalClient> | null = null;
function signals() {
  if (typeof window === 'undefined') return null;
  client ??= createNoahHomeSignalClient({
    storage: () => window.sessionStorage ?? null,
    send, digest,
    setTimer: (run, ms) => window.setTimeout(run, ms),
    clearTimer: timer => window.clearTimeout(timer as number),
  });
  return client;
}

/** 何も描かない部品。出た時に home_open を、#noah-collection の中のリンクを押した時に home_card を、タブを開いている間に 1 回ずつ送る。 */
export function NoahHomeSignals(): null {
  useEffect(() => {
    const current = signals();
    if (!current) return;
    current.homeOpen();
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest('a[href]');
      if (link && link.closest('#noah-collection')) current.homeCard();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  return null;
}

/** 検索の結果（最初の頁）が来た時に呼ぶ。total は、その検索の全部の件数。 */
export function noahSearchSettled(query: string, total: number): void {
  signals()?.searchSettled(query, total);
}
