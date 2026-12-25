import { readSkyEveSelection } from '@/lib/sky-eve-connections';
import { redirect } from 'next/navigation';
import { MiiSensorRequest } from '@/components/mii-sensor-workspace';
import { NOAH_LOCALES } from '@/lib/noah-i18n';
import NoahPersonalAgents from '@/components/noah-personal-agents';
import NoahEngineering from '@/components/noah-engineering';
import { noahEngineeringSelection } from '@/lib/noah-engineering';
import type { NoahPageParams } from '@/lib/noah-page-routes';

export const metadata = { title: 'Eve — Noah' };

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
  return <NoahEngineering manageListings={params.manage === 'listings'} manageSales={params.manage === 'sales'} {...selection} starter={starter} draftLocale={NOAH_LOCALES.find(value => value === params.lang)} />;
}
