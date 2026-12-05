import { redirect } from 'next/navigation';
import NoahProfile from '@/components/noah-profile';
import { noahManagementHref } from '@/lib/noah-management-routes';
import type { NoahPageParams } from '@/lib/noah-page-routes';

export const metadata = { title: 'プロフィール — Noah' };

export default async function Page({ searchParams }: { searchParams: Promise<NoahPageParams> }) {
  const params = await searchParams;
  if (params.from === 'companion') return <NoahProfile fromCompanion />;

  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === 'view' || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, item);
  }
  redirect(noahManagementHref('cloud') + (query.size ? '?' + query : ''));
}
