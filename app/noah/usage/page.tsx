import SkyLinuxService from '@/components/sky-linux-service';
import NoahUsageDashboard from '@/components/noah-usage-dashboard';
import NoahAllowanceOverview from '@/components/noah-allowance-overview';
import NoahPoolSummary from '@/components/noah-pool-summary';

export const metadata = { title: '利用状況とクラウド明細 — Noah' };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string | string[]; agent?: string | string[] }>;
}) {
  const query = await searchParams;
  const initialScope = query.scope === 'publisher' ? 'publisher' : 'personal';
  const agent = typeof query.agent === 'string' ? query.agent : '';
  return <>
    <NoahAllowanceOverview />
    <NoahPoolSummary />
    <NoahUsageDashboard key={initialScope + '/' + agent} initialScope={initialScope} agent={agent}>
      <section id="cloud-results"><SkyLinuxService resultsOnly embedded /></section>
    </NoahUsageDashboard>
  </>;
}
