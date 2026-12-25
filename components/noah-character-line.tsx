'use client';

import type { ReactNode } from 'react';
import { noahCharacter, type NoahCharacterId } from '@/lib/noah-companion';
import { noahWornCharacter } from '@/lib/noah-worn-character';
import NoahCompanionPortrait, { type NoahCompanionMood } from './noah-companion-portrait';
import { useNoahLocale } from './noah-locale';
import { useNoahWorn } from './use-noah-worn';
import styles from './noah-character-line.module.css';

export default function NoahCharacterLine({ characterId, slot, mood, children }: {
  characterId: NoahCharacterId;
  /** 着せる所。渡すと、本人が着せた姿と名前で出す（ほかの人には、決まった担当）。 */
  slot?: string;
  mood?: NoahCompanionMood;
  children?: ReactNode;
}) {
  const { t } = useNoahLocale();
  const view = useNoahWorn(Boolean(slot));
  const name = t(slot ? noahWornCharacter(slot, view, characterId).name : noahCharacter(characterId).name);
  return <div className={styles.line}>
    <NoahCompanionPortrait characterId={characterId} slot={slot} mood={mood} size={children ? 44 : 32} />
    <div>
      <strong>{children ? name : t('担当キャラクター · {name}', {name})}</strong>
      {children && <div>{children}</div>}
    </div>
  </div>;
}
