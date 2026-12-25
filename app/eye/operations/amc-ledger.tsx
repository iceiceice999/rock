'use client';
import { useEffect, useState } from 'react';
import { AMC_LEDGER_URL, amcLastMove, amcStalled } from '@/lib/eye/amc-ledger';

const loading = 'AMC の巡回: 台帳を読んでいます。';
const unreadable = 'AMC の巡回: 台帳を読めません。動いているかは分かりません。';

export default function AmcLedger() {
  const [text, setText] = useState(loading);
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      try {
        const response = await fetch(AMC_LEDGER_URL, {
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: controller.signal,
        });
        const last = response.ok ? amcLastMove(await response.json()) : null;
        if (last === null) return setText(unreadable);
        const at = new Date(last).toLocaleString('ja-JP');
        setText(
          amcStalled(last, Date.now())
            ? `AMC の巡回: 止まっている（最後に動いた時刻 ${at}）`
            : `AMC の巡回: 最後に動いた時刻 ${at}`,
        );
      } catch {
        if (!controller.signal.aborted) setText(unreadable);
      }
    }
    void read();
    const timer = setInterval(() => void read(), 10 * 60_000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);
  return <p aria-live="polite">{text}</p>;
}
