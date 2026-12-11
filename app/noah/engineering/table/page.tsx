import Link from 'next/link';
import cardsFile from '@/data/noah-part-cards.json';
import { eveCellTable, EVE_CELL_ROLES } from '@/lib/eve-need-cells';
import { NOAH_NEED_DOMAIN_LABEL, NOAH_CARD_ROLE_LABEL, NOAH_NEED_DOMAINS } from '@/lib/noah-need-concepts';
import { noahCardProfiles } from '@/lib/noah-need-route';
import type { NoahPartCard } from '@/lib/noah-part-cards';
import NoahNeedTable from '@/components/noah-need-table';
import styles from './table.module.css';

export const metadata = { title: '負の周期表 — Noah' };

export default function Page() {
  const profiles = noahCardProfiles((cardsFile as { cards: NoahPartCard[] }).cards);
  const cells = eveCellTable(profiles);
  const domains = [...NOAH_NEED_DOMAINS, 'any' as const];
  return <main className={styles.page}>
    <Link href="/noah/engineering" className={styles.back}>Agentエンジニアリングへ戻る</Link>
    <h1>負の周期表</h1>
    <p>今ある読み取り専用の道具を、役割 × 分野で数えています。空欄は、Eveが試運転まで作る候補です。本人の言葉や個人の印はここへ入りません。</p>
    <NoahNeedTable
      cells={cells.map(cell => ({ key: cell.key, role: cell.role, domain: cell.domain, count: cell.cards }))}
      roles={EVE_CELL_ROLES}
      domains={domains}
      roleLabels={NOAH_CARD_ROLE_LABEL}
      domainLabels={{ ...NOAH_NEED_DOMAIN_LABEL, any: '分野なし' }}
    />
  </main>;
}
