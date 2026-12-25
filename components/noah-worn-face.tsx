'use client';

import Image from 'next/image';
import { noahAgentSlot } from '@/lib/noah-worn-character';
import { useNoahLocale } from './noah-locale';
import { noahWornImageFailed, useNoahWorn } from './use-noah-worn';
import styles from './noah-companion-portrait.module.css';

/** 家系図の種族の顔の隣に出す、本人が着せた姿。種族の顔は親子を見分ける絵なので、替えない。着せていない時は何も出さない。 */
export default function NoahWornFace({ agentKey }: { agentKey: string }) {
  const { t } = useNoahLocale();
  const view = useNoahWorn(), slot = noahAgentSlot(agentKey);
  const look = view && Object.hasOwn(view.worn, slot) ? view.worn[slot] : null;
  if (!look) return null;
  return <span className={styles.wornNote} data-noah-worn={look.id}>
    <Image unoptimized alt="" aria-hidden="true" src={look.image} width={28} height={28} className={styles.wornMini} onError={() => noahWornImageFailed(look.image)}/>
    <small>{t('着せた姿：{name}（あなたにだけ見えます）', { name: t(look.name) })}</small>
  </span>;
}
