import NoahProfile from '@/components/noah-profile';
export const metadata={title:'登録情報と任せる範囲 — Noah'};
export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  return <NoahProfile fromCompanion={(await searchParams).from === 'companion'}/>;
}
