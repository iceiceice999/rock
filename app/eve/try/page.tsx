import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import EvePublicTry from '@/components/eve-public-try';
import styles from '@/components/noah-engineering-eve.module.css';
import { evePublicTryFromSearch } from '@/lib/eve-public-try';

export const metadata: Metadata = {
  title: 'Eveの使い方を一例で見る',
  description: '固定した題材から、Eveへ渡す依頼文の一例を確認できます。',
};

type SearchParams = Record<string, string | string[] | undefined>;

function toSearch(params: SearchParams) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) value.forEach(item => search.append(key, item));
    else if (typeof value === 'string') search.set(key, value);
  }
  return search;
}

export default async function EvePublicTryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = toSearch(await searchParams);
  const tryKey = evePublicTryFromSearch(params.toString());
  if (!tryKey) notFound();

  return <main className={`${styles.consultation} ${styles.publicTryPage}`}>
    <EvePublicTry tryKey={tryKey} currentDraft="" draftWasEdited={false}
      entryHref={`/noah/engineering?try=${encodeURIComponent(tryKey)}`} />
  </main>;
}
