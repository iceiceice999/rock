import { notFound, permanentRedirect } from 'next/navigation';
import { headers } from 'next/headers';
import { requestUser } from '@/lib/request-auth';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';
import { NOAH_LOCALES } from '@/lib/noah-i18n';
import { noahEngineeringSelection } from '@/lib/noah-engineering';
import { legacyConnectionsHref, legacyProfileCloudHref, legacyStoreManagementHref, legacyWorkManagementHref, noahOwnerManagementHref, noahOwnerManagementView, noahUsageHref } from '@/lib/noah-management-routes';
import type { NoahPageParams } from '@/lib/noah-page-routes';
import { noahCloudManagementItems, noahManagementGroups, type NoahManagementView } from '@/components/noah-management-groups';
import NoahManagementPage, { NoahManagementSignIn, NoahProfileOwnerNavigation } from '@/components/noah-management-page';
import NoahWorkPage from '@/components/noah-work-page';
import NoahSaved from '@/components/noah-saved';
import NoahLibrary from '@/components/noah-library';
import NoahEngineering from '@/components/noah-engineering';
import NoahOutbox from '@/components/noah-outbox';
import NoahFirstEarning from '@/components/noah-first-earning';
import { SkyPurchases } from '@/components/sky-commerce';
import NoahProfileUsage from '@/components/noah-profile-usage';
import NoahAllowanceOverview from '@/components/noah-allowance-overview';
import NoahPoolSummary from '@/components/noah-pool-summary';
import NoahUsageDashboard from '@/components/noah-usage-dashboard';
import SkyLinuxService from '@/components/sky-linux-service';
import FreeCloudSettings from '@/app/sky/free-cloud/page';
import EsimCatalogPage from '@/app/sky/esim/page';
import NoahCloudConnectionStatus from '@/components/noah-cloud-connection-status';
import NoahProfile from '@/components/noah-profile';
import NoahRevenuePack from '@/components/noah-revenue-pack';
import NoahAkiraMoney from '@/components/noah-akira-money';
import NoahWorkShare from '@/components/noah-work-share';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ group: string }>;
  searchParams: Promise<NoahPageParams>;
};

export async function generateMetadata({ params, searchParams }: Props) {
  const [{ group }, query] = await Promise.all([params, searchParams]);
  const title = group === 'cloud' && query.view === 'profile'
    ? 'プロフィール' : noahManagementGroups.find(item => item.id === group)?.label;
  return { title: title ? `${title} — Noah` : 'Noah', robots: { index: false, follow: false } };
}

function managementPanel(view: NoahManagementView, query: NoahPageParams) {
  const value = (key: string) => typeof query[key] === 'string' ? query[key] : undefined;
  switch (view) {
    case 'agents': return <NoahLibrary embedded />;
    case 'saved': return <NoahSaved params={query} management />;
    case 'revenue': return <NoahRevenuePack />;
    case 'money': return <NoahAkiraMoney />;
    case 'publish': {
      const { agent } = noahEngineeringSelection(query);
      return <NoahEngineering
        step="publish"
        agent={agent}
        management
        manageSales={query.manage === 'sales'}
        manageListings={query.manage === 'listings'}
        draftLocale={NOAH_LOCALES.find(locale => locale === query.lang)}
      />;
    }
    case 'outbox': return <NoahOutbox embedded />;
    case 'sales': return <NoahFirstEarning embedded />;
    case 'purchases': return <SkyPurchases embedded />;
    case 'usage': {
      const scope = query.scope === 'publisher' ? 'publisher' : 'personal';
      const agent = value('agent') ?? '';
      return <>
        <NoahAllowanceOverview />
        <NoahPoolSummary />
        <NoahWorkPage embedded management />
        <NoahProfileUsage />
        <NoahUsageDashboard key={`${scope}/${agent}`} initialScope={scope} agent={agent} management>
          <section id="cloud-results"><SkyLinuxService resultsOnly embedded /></section>
        </NoahUsageDashboard>
      </>;
    }
    case 'settings': return <FreeCloudSettings />;
    case 'esim': return <EsimCatalogPage />;
    case 'status': return <NoahCloudConnectionStatus />;
    case 'join':
    case 'phone':
    case 'ledger': return <NoahWorkShare key={view} view={view} />;
  }
}

export default async function Page({ params, searchParams }: Props) {
  const [{ group }, query] = await Promise.all([params, searchParams]);
  if (group === 'connections') permanentRedirect(legacyConnectionsHref(query));
  if (group === 'work') permanentRedirect(legacyWorkManagementHref(query));
  if (group === 'store') permanentRedirect(legacyStoreManagementHref(query));
  if (group === 'share') {
    const shareView = query.view === 'phone' || query.view === 'ledger' ? query.view : 'join';
    permanentRedirect(`/noah/shared-compute?view=${shareView}#work-share-content`);
  }
  const category = noahManagementGroups.find(item => item.id === group);
  if (!category) notFound();
  const ownerView = category.id === 'cloud' ? noahOwnerManagementView(query.view) : undefined;
  if (ownerView === 'profile') {
    const legacyView = noahCloudManagementItems.find(([key]) => key === query.cloud)?.[0];
    if (legacyView) permanentRedirect(legacyProfileCloudHref(legacyView, query));
  }
  const view = ownerView ?? category.items.find(([key]) => key === query.view)?.[0] ?? category.items[0][0];
  if (category.id === 'cloud' && view === 'usage' && query.view !== 'usage') {
    permanentRedirect(noahUsageHref(query));
  }
  // Read the verified owner from the request. The query only selects the panel.
  const owner = ownerView
    ? await requestUser(new Request(new URL('/noah/manage/cloud', NOAH_PUBLIC_ORIGIN), { headers: await headers() }))
        .catch(() => null)
    : null;
  if (view === 'profile') {
    return <NoahProfile ownerNavigation={owner ? <NoahProfileOwnerNavigation /> : undefined} />;
  }
  return <NoahManagementPage groupId={category.id} view={view} showOwnerNav={Boolean(owner)}>
    {ownerView && !owner
      ? <NoahManagementSignIn returnTo={noahOwnerManagementHref(ownerView, query)} />
      : managementPanel(view, query)}
  </NoahManagementPage>;
}
