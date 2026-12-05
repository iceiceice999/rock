import { redirect } from 'next/navigation';
import NoahProfile from '@/components/noah-profile';
import { noahOwnerManagementHref } from '@/lib/noah-management-routes';
import type { NoahPageParams } from '@/lib/noah-page-routes';

export const metadata = { title: 'プロフィール — Noah' };

export default async function Page({ searchParams }: { searchParams: Promise<NoahPageParams> }) {
  const params = await searchParams;
  if (params.from === 'companion') return <NoahProfile fromCompanion />;

  redirect(noahOwnerManagementHref('profile', params));
}
