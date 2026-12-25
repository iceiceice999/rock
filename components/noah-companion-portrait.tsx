'use client';

import Image from 'next/image';
import type { NoahCharacterId } from '@/lib/noah-companion';
import { noahWornCharacter } from '@/lib/noah-worn-character';
import { noahWornImageFailed, useNoahWorn } from './use-noah-worn';
import styles from './noah-companion-portrait.module.css';

export type NoahCompanionMood = 'idle' | 'working' | 'ready' | 'celebrate';

export default function NoahCompanionPortrait({ characterId, slot, size = 72, mood = 'idle' }: {
  characterId: NoahCharacterId;
  /** 着せる所（companion か agent:…）。渡すと、本人が着せた姿で出す。 */
  slot?: string;
  size?: number;
  mood?: NoahCompanionMood;
}) {
  const view = useNoahWorn(Boolean(slot));
  const look = slot ? noahWornCharacter(slot, view, characterId) : null;
  if (look && look.characterId === null) return <span aria-hidden="true" className={styles.portrait} data-worn={look.worn ? "" : undefined} data-companion-mood={mood} style={{ width: size }}>
    <span className={styles.sprite}><Image unoptimized alt="" aria-hidden="true" src={look.image} width={size} height={size} className={`${styles.base} ${styles.worn}`} onError={() => noahWornImageFailed(look.image)}/></span>
  </span>;
  return <span aria-hidden="true" className={styles.portrait} data-character={characterId} data-companion-mood={mood} style={{ width: size }}>
    <span className={styles.sprite}>
      <Image unoptimized alt="" aria-hidden="true" src={`/brand/companions/${characterId}.png`} width={size} height={size} className={styles.base}/>
      {mood !== 'idle' && <>
        <i className={styles.leftEye}/><i className={styles.rightEye}/>
        {mood === 'working' ? <i className={styles.notebook}><i className={styles.pencil}/></i> : <>
          <i className={styles.rightPaw}/>
          {mood === 'celebrate' && <><i className={styles.leftPaw}/><i className={styles.smile}/></>}
        </>}
      </>}
    </span>
  </span>;
}
