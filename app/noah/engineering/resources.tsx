import Link from 'next/link';
import { Suspense } from 'react';
import { env } from 'cloudflare:workers';
import { NoahText } from '@/components/noah-locale';
import NoahNeedTable from '@/components/noah-need-table';
import styles from '@/components/noah-engineering.module.css';
import { EVE_STATUS_LABEL, eveCombinationCatalog } from '@/lib/eve-combination-catalog';
import { eveEngineeringNavigation } from '@/lib/eve-engineering-navigation';
import { eveCellTable, EVE_CELL_ROLES } from '@/lib/eve-need-cells';
import { NOAH_NEED_DOMAIN_LABEL, NOAH_CARD_ROLE_LABEL, NOAH_NEED_DOMAINS } from '@/lib/noah-need-concepts';
import { noahCardProfiles } from '@/lib/noah-need-route';
import { loadNoahOpenPain } from '@/lib/noah-open-pain-view';
import type { NoahPartCard } from '@/lib/noah-part-cards';
import cardsFile from '@/data/noah-part-cards.json';
import OpenPain from './combinations/open-pain';

// Compute only the shared counts here. The personal waiting markers are fetched on expansion.
const counts = Object.fromEntries(eveCellTable(noahCardProfiles((cardsFile as { cards: NoahPartCard[] }).cards))
  .map(cell => [cell.key, cell.cards]));

async function OpenPainSection() {
  const view = await loadNoahOpenPain(env as unknown as { DB?: D1Database; NOAH_OPEN_DATA?: string });
  return view && <OpenPain view={view} />;
}

export default function EveResources({ step, language }: { step: string | null; language: unknown }) {
  const { search } = eveEngineeringNavigation(step, language);
  return <>
    <ul className={styles.examples}>
      {eveCombinationCatalog().map(item => (
        <li key={item.id}>
          <Link prefetch={false} href={`/noah/engineering/combinations/${encodeURIComponent(item.id)}${search}`}>
            <span>{item.title}</span>
            <small><NoahText text={EVE_STATUS_LABEL[item.status]} /></small>
          </Link>
        </li>
      ))}
    </ul>
    <NoahNeedTable counts={counts} roles={EVE_CELL_ROLES} domains={[...NOAH_NEED_DOMAINS, 'any']}
      roleLabels={NOAH_CARD_ROLE_LABEL} domainLabels={{ ...NOAH_NEED_DOMAIN_LABEL, any: '分野なし' }} />
    <Suspense fallback={null}><OpenPainSection /></Suspense>
  </>;
}
