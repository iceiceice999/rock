import type { EveThreadShape } from '@/lib/eve-thread';
import { noahAgentLook } from '@/lib/noah-agent-character';
import styles from './eve-thread.module.css';

const PATHS: Record<EveThreadShape, string> = {
  ring: 'M24 8C34 8 40 15 40 24S34 40 24 40 8 33 8 24 14 8 24 8Z',
  diamond: 'M4 24H12L24 9 36 24 24 39 12 24M36 24H44',
  woven: 'M6 10 24 24 42 10M6 38 24 24 42 38M6 10V38M42 10V38M6 24 24 10 42 24 24 38Z',
  egg: 'M24 5C33 5 40 18 40 28S33 43 24 43 8 38 8 28 15 5 24 5Z',
};

/**
 * Eve の朱色の糸。形は lib/eve-thread.ts が決める。飾りなので読み上げない（進み具合は、そばの文が伝える）。
 * agent は、試験に通ってできた Agent。渡した時だけ、たまごが割れて、その Agent の姿が 1 回出る。
 */
export default function EveThread({ shape, agent, moving = false }: { shape: EveThreadShape; agent?: { id: string; name: string }; moving?: boolean }) {
  const look = shape === 'egg' && agent ? noahAgentLook(agent) : null;
  return <svg className={styles.thread} data-eve-thread={shape} data-moving={moving || undefined} viewBox="0 0 48 48" aria-hidden="true">
    {look && <g className={styles.born} data-eve-born="">
      <path d="M12 44c0-9 5-13 12-13s12 4 12 13Z" fill={look.hex} />
      <ellipse cx="24" cy="21" rx={look.head === 'slim' ? 9 : look.head === 'sturdy' ? 13 : 11} ry="11" fill={look.hex} />
      <g className={styles.eyes}>
        <circle cx="20" cy="21" r="1.8" />
        {look.eyes === 'wink' ? <path d="M26 21h4" /> : <circle cx="28" cy="21" r="1.8" />}
        <path d="M21 26c2 2 4 2 6 0" />
      </g>
    </g>}
    <path key={shape} className={styles.line} data-open={look ? '' : undefined} d={PATHS[shape]} pathLength="1" />
  </svg>;
}
