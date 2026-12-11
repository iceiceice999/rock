import NoahHome from '@/components/noah-home';
import SkyWorkspace from '@/components/sky-workspace';
import NoahTrialEntry from '@/components/noah-trial-entry';
import { noahShareMetadata } from '@/lib/noah-share-metadata';
import type { NoahPageParams } from '@/lib/noah-page-routes';
import { headers } from 'next/headers';
import { noahHomeFirstPage } from '@/lib/noah-home-first-page';
export const metadata = noahShareMetadata('/noah');
export default async function Page({searchParams}:{searchParams:Promise<NoahPageParams>}) {
  const p = await searchParams;
  const excluded = ['package', 'model', 'pack', 'revenueAgent', 'wish', 'helper', 'q', 'collectionSource', 'collectionTopic'];
  const listHome = p.tab !== 'tools' && !excluded.some(key => Object.hasOwn(p, key));
  const requestHeaders = await headers();
  const cookie = requestHeaders.get('cookie');
  const initialPage = listHome ? await noahHomeFirstPage({ cookie, url: 'https://avoado.si/noah' }) : null;
  const initialHowto = !cookie?.split(';').some(part => part.trim().startsWith('noah_howto='));
  return <><NoahTrialEntry via={typeof p.via === 'string' ? p.via : ''}/><NoahHome mode="public" initialPage={initialPage ?? undefined} initialHowto={initialHowto} tools={p.tab === 'tools' ? <SkyWorkspace initialQuery={typeof p.q === 'string' ? p.q.slice(0, 200) : ''}/> : undefined}/></>;
}
