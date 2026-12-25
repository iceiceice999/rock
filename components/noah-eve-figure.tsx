'use client';
/**
 * Eve の画面に立つ、止まった Eve（docs/precedents/rulings/eve-character.md の R-eve-character-02・03）。
 * 絵は、ホームを歩く Eve と同じ 1 つのファイル（16 コマ × 2 段）の、立っている 1 コマ。糸の形は線の絵で、画面の状態から決まる（lib/eve-figure.ts）。
 * 絵が読めない時は、何も出さず、場所も空けない。
 */
import { useState } from 'react';
import { EVE_THREADS, type EveMoment, type EveThread } from '@/lib/eve-figure';
import { noahAgentCharacter } from '@/lib/noah-agent-character';
import { noahSpeciesCharacterOf } from '@/lib/noah-species';
import { NoahDots } from './noah-character';
import styles from './noah-eve-figure.module.css';

const THREADS: Record<EveThread, string[]> = {
  ring: ['M24 8C34 8 40 15 40 24S34 40 24 40 8 33 8 24 14 8 24 8Z'],
  diamond: ['M4 24H12L24 9 36 24 24 39 12 24M36 24H44'],
  woven: ['M6 10 24 24 42 10M6 38 24 24 42 38M6 10V38M42 10V38', 'M6 24 24 10 42 24 24 38Z'],
  egg: ['M24 5C33 5 39 18 39 28S33 43 24 43 9 38 9 28 15 5 24 5Z', 'M10 24 16 29 21 23 27 29 32 23 38 27'],
};

export type EveMade = { id: string; name: string; summary: string };

/** できた Agent の顔。色は lib/noah-agent-character.ts の noahAgentCharacter、点の絵は、その分野の種族の顔。 */
function Hatched({ agent }: { agent: EveMade }) {
  const { topic, color } = noahAgentCharacter(agent);
  return <span className={styles.hatched} data-eve-hatched={color.id} style={{ background: color.hex }}>
    <NoahDots sprite={noahSpeciesCharacterOf(agent.id, topic).sprite} className={styles.face} />
  </span>;
}

/** label が無い時は飾り（読み上げない）。agent は、できた時だけ渡す。 */
export default function NoahEveFigure({ moment = 'wait', size = 'page', label, agent }: {
  moment?: EveMoment; size?: 'page' | 'band'; label?: string; agent?: EveMade;
}) {
  const [missing, setMissing] = useState(false);
  if (missing) return null;
  const thread = EVE_THREADS[moment];
  return <span className={styles.figure} data-size={size} data-eve-figure={moment} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <span className={styles.body}>
      {/* oxlint-disable-next-line next/no-img-element -- 1 枚の点の絵から 1 コマだけを見せる。読めない時は、部品ごと消す。 */}
      <img src="/noah/mascots/eve-walk.png" alt="" ref={image => { if (image?.complete && image.naturalWidth === 0) setMissing(true); }} onError={() => setMissing(true)} />
    </span>
    <span className={styles.thread} data-eve-thread={thread}>
      <svg key={moment} viewBox="0 0 48 48" data-loose={moment === 'failed' ? '' : undefined}>{THREADS[thread].map(d => <path key={d} d={d} />)}</svg>
      {moment === 'made' && agent && <Hatched key={agent.id} agent={agent} />}
    </span>
  </span>;
}
