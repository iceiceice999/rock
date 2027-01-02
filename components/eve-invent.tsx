'use client';
import { useState } from 'react';
import capabilities from '@/data/noah-business-capabilities.json';
import { INVENT_RUN_PROBLEM_MAX, INVENT_TERMS, inventIdeas, inventPick, inventRequest, inventRunnable, type InventIdea } from '@/lib/eve-invent';
import EveInventMedia from './eve-invent-media';
import type { MediaOutcome } from '@/lib/eve-invent-media';
import EveMarketSearch from './eve-market-search';
import styles from './eve-invent.module.css';

const VERIFIED = capabilities.verified as Parameters<typeof inventIdeas>[1];
const EVIDENCE = { paid: '払われた記録あり', request: '募集あり', hypothesis: 'まだ仮説' } as const;

/**
 * 新しい商売を考える（lib/eve-invent.ts）。困りごと 1 つから、払う人と渡す物が違う案を 3 つ出す。
 * 端末の中だけで考える。送らない・保存しない。選ぶと、Eve への頼みの文が入力欄に入る（送るのは本人）。
 * onRun がある時は、稼ぐ運転で今すぐ始められる案だけを出し、選んだ案の鍵を渡す（中身は、サーバーがもう一度作る）。
 */
type Props = { disabled?: boolean; results?: MediaOutcome[] } & ({ onUse: (text: string) => void; onRun?: undefined } | { onRun: (pick: { problem: string; quiet: boolean; key: string }) => void; onUse?: undefined });
export default function EveInvent({ disabled, onUse, onRun, results }: Props) {
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState('');
  const [quiet, setQuiet] = useState(true);
  const [ideas, setIdeas] = useState<InventIdea[] | null>(null);
  const [shown, setShown] = useState<string[]>([]);
  function think(again: boolean) {
    const before = again ? shown : [];
    const ideas = inventIdeas({ problem, avoid: quiet ? ['public-account', 'sns'] : [], dropped: before, now: Date.now() }, VERIFIED);
    // 今すぐ始められる案は形が少ないので、払う人だけが違う案も並べる。
    const picked = onRun ? ideas.filter(inventRunnable).slice(0, 3) : inventPick(ideas);
    setIdeas(picked); setShown([...before, ...picked.map(idea => idea.key)]);
  }
  return <section className={styles.invent} data-eve-invent="" aria-label="新しい商売を考える">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>新しい商売を考える</button>
    {open && <>
    <EveInventMedia disabled={disabled} quiet={quiet} results={results} onUse={onUse} onRun={onRun} />
    <label htmlFor="eve-invent-problem">だれが、何に困っていますか</label>
    <textarea id="eve-invent-problem" rows={2} maxLength={onRun ? INVENT_RUN_PROBLEM_MAX : 200} value={problem} disabled={disabled} placeholder="例：小さな店が、同じ質問に毎日答えている"
      onChange={event => { setProblem(event.target.value); setIdeas(null); }} />
    <label className={styles.check}><input type="checkbox" checked={quiet} disabled={disabled} onChange={event => { setQuiet(event.target.checked); setIdeas(null); }} />自分の名前やSNSを出さない方法だけ</label>
    <button type="button" disabled={disabled || !problem.trim()} onClick={() => think(false)}>案を出す</button>
    {ideas && !ideas.length && <output>新しい案は、もうありません。困りごとを書き直してください。</output>}
    {!!ideas?.length && <>
      <ol>{ideas.map(idea => <li key={idea.key}>
        <strong>{idea.title}</strong><span className={styles.level}>{EVIDENCE[idea.evidence]}</span>
        <p>{idea.offer}</p>
        <dl>
          <div><dt>払う時</dt><dd>{INVENT_TERMS[idea.term]}</dd></div>
          <div><dt>最初の見本</dt><dd>{idea.trial}</dd></div>
          <div><dt>やめる時</dt><dd>{idea.stop}</dd></div>
          <div><dt>まだ分からない事</dt><dd>{idea.unknowns.join('。')}。</dd></div>
        </dl>
        <button type="button" disabled={disabled} onClick={() => onRun ? onRun({ problem, quiet, key: idea.key }) : onUse(inventRequest(idea))}>{onRun ? 'この案を始める' : 'この案でAgentを作る'}</button>
      </li>)}</ol>
      <button type="button" disabled={disabled} onClick={() => think(true)}>ほかの案を見る</button>
      <EveMarketSearch text={problem} />
      <small>案は、この端末の中で作りました。売れるかは、まだ確かめていません。</small>
    </>}
    </>}
  </section>;
}
