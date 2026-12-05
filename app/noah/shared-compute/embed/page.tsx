import NoahComputePoolEmbed from '@/components/noah-compute-pool-embed';

export const metadata = { title: '計算共有 — Noah', robots: { index: false, follow: false } };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ app?: string | string[]; v?: string | string[] }>;
}) {
  const params = await searchParams;
  return <NoahComputePoolEmbed
    app={Array.isArray(params.app) ? '' : params.app}
    version={typeof params.v === 'string' ? params.v : undefined}
  />;
}
