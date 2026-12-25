import { MiiSensorJob } from '@/components/mii-sensor-workspace';
import { miiSensorJobId } from '@/lib/mii-sensor-work';
import NoahMy from '@/components/noah-my';
import { noahPortDayNewsOpen } from '@/lib/noah-port-day-server';
import type { NoahPageParams } from '@/lib/noah-page-routes';

export const metadata = { title: '実行中のAgent — Noah' };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<NoahPageParams>;
}) {
  const params = await searchParams;
  const jobId = miiSensorJobId(params.miiJob);
  if (jobId) return <MiiSensorJob key={jobId} id={jobId} />;
  return <NoahMy params={params} legacy="activity" portDayNews={await noahPortDayNewsOpen('/noah/activity')} />;
}
