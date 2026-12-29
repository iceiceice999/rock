import { readSkyEveSelection } from '@/lib/sky-eve-connections';
import { redirect } from 'next/navigation';
import { MiiSensorRequest } from '@/components/mii-sensor-workspace';
import { NOAH_LOCALES } from '@/lib/noah-i18n';
import NoahPersonalAgents from '@/components/noah-personal-agents';
import NoahEngineering from '@/components/noah-engineering';
import { noahEngineeringSelection } from '@/lib/noah-engineering';
import { eveHomeShelfWanted, eveShelfAgents } from '@/lib/eve-home';
import { eveHomeOpenFor } from '@/lib/eve-home-server';
import { noahHomeFirstPage } from '@/lib/noah-home-first-page';
import { headers } from 'next/headers';
import type { NoahPageParams } from '@/lib/noah-page-routes';
import EveResources from './resources';

import { eveShareMetadata } from '@/lib/noah-share-metadata';

export const metadata = eveShareMetadata('/noah/engineering');

export default async function Page({ searchParams }: { searchParams: Promise<NoahPageParams> }) {
  const params = await searchParams;
  if (params.mii === '1') return <MiiSensorRequest />;
  if (typeof params.personal === 'string') return <NoahPersonalAgents key={params.personal} id={params.personal === 'list' ? null : params.personal} />;
  if (params.mode === 'device') {
    const target = readSkyEveSelection(params);
    if (target.kind !== 'device' && target.kind !== 'runtime') redirect('/noah/devices');
    const { default: DeviceWorkspace } = await import('@/components/eve-sync-workspace');
    return <DeviceWorkspace key={JSON.stringify(target)} initialSelection={target} />;
  }
  const selection = noahEngineeringSelection(params);
  const starter = !selection.step && (params.starter === 'club-agenda' || params.starter === 'work-planner') ? params.starter : undefined;
  // Eve のチャットを最初の画面にしている人には、下に小さな棚を出す（作業票 418）。一覧が読めない時は、小さな Agent の段だけを出す。
  const requestHeaders = await headers();
  const shelf = eveHomeShelfWanted(params, await eveHomeOpenFor(new Request('https://avoado.si/noah/engineering', { headers: requestHeaders })))
    ? eveShelfAgents((await noahHomeFirstPage({ cookie: requestHeaders.get('cookie'), url: 'https://avoado.si/noah' }))?.page.items ?? []) : undefined;
  return <NoahEngineering shelf={shelf} manageListings={params.manage === 'listings'} manageSales={params.manage === 'sales'} {...selection} starter={starter} draftLocale={NOAH_LOCALES.find(value => value === params.lang)}
    examples={<EveResources step={selection.step} language={params.lang} />} />;
}
