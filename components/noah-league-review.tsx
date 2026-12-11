'use client';
/**
 * 審査者の画面（/noah/review/fund）の箱「予測リーグの、みんなの見込み」（codex/tasks/224 の 4.2・4.3）。審査者だけ。日本語だけ。
 * - みんなの見込みは、ここにだけ出す。一般の画面・/noah/league・審査者でない人への返事には出さない。
 * - 値の式（設計書の 3 章）には入れない。設計書の 8.5 の条件（6 か月以上・30 体以上で、みんなの見込みの誤差が、式より小さい）を満たしたかを出すだけ。
 * - 画面を開いた時には読まない。押した時だけ読む（入口が開いていない時は 404 で「開いていません」）。
 */
import { useState } from 'react';
import styles from './noah-fund-review.module.css';

type Crowd = {
  items: { agentRef: string; month: string; crowdYen: number | null; forecasts: number; counted: number; actualYen: number | null }[];
  gate: { months: number; agents: number; crowdErrorYen: number | null; formulaErrorYen: number | null; met: boolean };
};

const yen = (value: number) => new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY', maximumFractionDigits: 0 }).format(value);

export default function NoahLeagueReview() {
  const [crowd, setCrowd] = useState<Crowd | null>(null);
  const [state, setState] = useState<'idle' | 'closed'>('idle');
  async function read() {
    const response = await fetch('/api/noah/league?crowd=1', { cache: 'no-store' }).catch(() => null);
    if (!response?.ok) { setState('closed'); return; }
    setCrowd((await response.json()) as Crowd);
  }
  return (
    <section className={styles.section} aria-labelledby="fund-league">
      <h2 id="fund-league">予測リーグの、みんなの見込み（審査者だけ）</h2>
      <p className={styles.help}>お金を賭けない予測の、数える人だけの真ん中の数（10 人から）。値の式には入れません。</p>
      <button type="button" onClick={() => void read()}>みんなの見込みを読む</button>
      {state === 'closed' && <p className={styles.help}>予測リーグは、開いていません。</p>}
      {crowd && (
        <>
          <p className={styles.help}>
            答え合わせの済んだ月 {crowd.gate.months}・Agent {crowd.gate.agents} 体。誤差（みんな / 式）: {crowd.gate.crowdErrorYen === null ? '—' : yen(crowd.gate.crowdErrorYen)} / {crowd.gate.formulaErrorYen === null ? '—' : yen(crowd.gate.formulaErrorYen)}。
            設計書の 8.5 の条件: {crowd.gate.met ? '満たした' : 'まだ'}
          </p>
          <ul className={styles.forecasts}>
            {crowd.items.map((item) => (
              <li key={`${item.agentRef}-${item.month}`}>
                {item.agentRef} · {item.month} · 予測 {item.forecasts} 件（数える {item.counted} 件）· みんなの見込み {item.crowdYen === null ? '人数が足りない' : yen(item.crowdYen)}
                {item.actualYen !== null && ` · 答え ${yen(item.actualYen)}`}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
