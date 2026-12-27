'use client';
import { useEffect, useState, type ReactNode } from 'react';
import type { NoahAskItem } from '@/lib/noah-ask-view';
import { useNoahLocale } from './noah-locale';
import styles from './noah-run-line.module.css';

/** 0:07、12:30、1:02:05。どの言語でも同じ書き方なので、訳さない。 */
export function noahRunClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const seconds = String(total % 60).padStart(2, '0');
  const minutes = Math.floor(total / 60) % 60;
  const hours = Math.floor(total / 3600);
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}

/** 印の種類。応答が届いた時だけ「できた」。止めた・失敗・分からないは、どれも「できた」にしない。 */
export function noahRunTone(ask: Pick<NoahAskItem, 'state' | 'delivery'>): 'working' | 'waiting' | 'done' | 'ended' {
  if (ask.state === 'needs_user') return 'waiting';
  if (ask.state === 'queued' || ask.state === 'running') return 'working';
  return ask.state === 'succeeded' && !ask.delivery ? 'done' : 'ended';
}

/**
 * 頼んだ仕事 1 つの様子を、1 行で見せる: 印・今の状態・時間。動いている間は時計が進み、終わったら、かかった時間で止まる。
 * 印と時計の作りは affectUI の Tool Call Card（MIT。vendor/affectui）から。色・字・余白は Noah の物を使う。
 */
export default function NoahRunLine({ ask, children }: { ask: Pick<NoahAskItem, 'state' | 'delivery' | 'createdAt' | 'finishedAt'>; children: ReactNode }) {
  const { t } = useNoahLocale();
  const tone = noahRunTone(ask);
  const live = ask.finishedAt === undefined && (tone === 'working' || tone === 'waiting');
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!live) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [live]);
  const until = live ? now : ask.finishedAt ?? null;
  return (
    <div className={styles.line} data-tone={tone}>
      <svg className={styles.mark} viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r={tone === 'working' ? 6 : 7} />
        {tone === 'working' && <path d="M8 2a6 6 0 0 1 6 6" />}
        {tone === 'waiting' && <path d="M6.2 5.5v5M9.8 5.5v5" />}
        {tone === 'done' && <path d="M5.1 8.2 7.1 10.1 10.9 6" pathLength={1} />}
        {tone === 'ended' && <path d="M5 8h6" />}
      </svg>
      <output className={styles.state}>{children}</output>
      {until !== null && <span className={styles.time}><span>{t(live ? '頼んでから' : 'かかった時間')}</span> <span className={styles.clock}>{noahRunClock(until - ask.createdAt)}</span></span>}
    </div>
  );
}
