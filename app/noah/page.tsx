import NoahHome from '@/components/noah-home';
import SkyWorkspace from '@/components/sky-workspace';
import NoahTrialEntry from '@/components/noah-trial-entry';
import { noahShareMetadata } from '@/lib/noah-share-metadata';
import type { NoahPageParams } from '@/lib/noah-page-routes';
import { headers } from 'next/headers';
import { noahHomeFirstPage } from '@/lib/noah-home-first-page';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';
import { publicCombinations } from '@/lib/noah-combinations';
import { AKIRA_DEMO_PACKAGE } from '@/lib/sky-akira-demo';
import { NOAH_REVENUE_PACK_SUMMARY, NOAH_REVENUE_PACK_TITLE } from '@/lib/noah-revenue-pack-copy';

const timed = async <T,>(promise: Promise<T>, milliseconds: number): Promise<T | null> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), milliseconds); }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
};

async function packageForMetadata(key: string) {
  if (!key || key.length > 160) return null;
  try {
    const response = await timed(import('@/app/api/sky/tool-registry/route').then(({ GET }) => GET(new Request(`${NOAH_PUBLIC_ORIGIN}/api/sky/tool-registry?${new URLSearchParams({ package: key })}`))), 800);
    if (!response?.ok) return null;
    const body = await response.json() as { packages?: Array<{ packageKey?: string; manifest?: { name?: string; summary?: string } }> };
    const item = body.packages?.find(candidate => candidate.packageKey === key);
    return item?.manifest && typeof item.manifest.name === 'string' && typeof item.manifest.summary === 'string'
      ? { name: item.manifest.name, summary: item.manifest.summary }
      : null;
  } catch {
    return null;
  }
}

function metadataFor(title: string, description: string, canonical: string, robots?: { index: boolean; follow: boolean }) {
  return { ...noahShareMetadata('/noah', { title, description }), alternates: { canonical }, ...(robots ? { robots } : {}) };
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<NoahPageParams> }) {
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] ?? '' : value ?? '';
  const pack = first(params.pack);
  if (pack === 'revenue') {
    return metadataFor(`${NOAH_REVENUE_PACK_TITLE} — Noah`, NOAH_REVENUE_PACK_SUMMARY, `${NOAH_PUBLIC_ORIGIN}/noah?pack=revenue`);
  }
  const revenueAgent = first(params.revenueAgent);
  if (revenueAgent) {
    const item = (await timed(publicCombinations(), 800))?.find(candidate => candidate.id === revenueAgent);
    if (item) return metadataFor(`${item.title} — Noah`, item.summary, `${NOAH_PUBLIC_ORIGIN}/noah?${new URLSearchParams({ revenueAgent: item.id })}`);
  }
  const packageKey = first(params.package);
  if (packageKey) {
    const item = await packageForMetadata(packageKey);
    if (item) return metadataFor(`${item.name} — Noah`, item.summary, `${NOAH_PUBLIC_ORIGIN}/noah?${new URLSearchParams({ package: packageKey })}`, packageKey === AKIRA_DEMO_PACKAGE ? { index: false, follow: false } : undefined);
  }
  return noahShareMetadata('/noah');
}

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
