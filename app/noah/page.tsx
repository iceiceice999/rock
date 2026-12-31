import { previewMetadata } from '@/lib/noah-social-preview';
import { publicPreview } from '@/lib/noah-social-preview-server';
import PublicStats from './public-stats';
import NoahHome from '@/components/noah-home';
import SkyWorkspace from '@/components/sky-workspace';
import NoahTrialEntry from '@/components/noah-trial-entry';
import { noahShareMetadata } from '@/lib/noah-share-metadata';
import { noahProjectHref, noahSelectedProject, noahExternalToolId, type NoahPageParams } from '@/lib/noah-page-routes';
import type { NoahProjectDetail as Detail } from '@/lib/noah-project-view';
import { noahJsonLdScript, noahSoftwareJsonLd } from '@/lib/noah-structured-data';
import NoahProjectDetail from '@/components/noah-project-detail';
import NoahExternalToolDetail from '@/components/noah-external-tool-detail';
import { headers } from 'next/headers';
import { noahHomeFirstPage } from '@/lib/noah-home-first-page';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';
import { publicCombinations } from '@/lib/noah-combinations';
import { AKIRA_DEMO_PACKAGE } from '@/lib/sky-akira-demo';
import { eveShelfCurrent } from '@/lib/eve-shelf-current';
import { eveShelfMeasuredResults } from '@/lib/eve-shelf-results';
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

function metadataFor(title: string, description: string, canonical: string, robots?: { index: boolean; follow: boolean }) {
  return { ...noahShareMetadata('/noah', { title, description }), alternates: { canonical }, ...(robots ? { robots } : {}) };
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<NoahPageParams> }) {
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] ?? '' : value ?? '';
  const project = noahSelectedProject(params.project);
  if (project) {
    const card = await publicPreview('project', project).catch(() => null);
    return card ? previewMetadata('project', project, noahProjectHref(project), card.name, card.summary)
      : { title: 'Agent の詳細 — Noah', description: 'Noahで公開されているAgentを探せます。', robots: { index: false, follow: false } };
  }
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
    const item = await timed(publicPreview('package', packageKey), 800);
    if (item) return {
      ...previewMetadata('package', packageKey, `/noah?${new URLSearchParams({ package: packageKey })}`, item.name, item.summary),
      ...(packageKey === AKIRA_DEMO_PACKAGE ? { robots: { index: false, follow: false } } : {}),
    };
  }
  return noahShareMetadata('/noah');
}

async function ProjectSelection({ id, firstJob, lang }: { id: string; firstJob?: NoahPageParams['firstJob']; lang?: NoahPageParams['lang'] }) {
  const toolId = noahExternalToolId(id);
  if (toolId) return <NoahExternalToolDetail key={toolId} toolId={toolId} language={[lang].flat().includes('en') ? 'en' : 'ja'} />;
  const intent = firstJob === undefined ? undefined : typeof firstJob === 'string' && firstJob.length > 0 && firstJob.length <= 40 ? firstJob : 'invalid';
  const { GET } = await import('@/app/api/noah/discover/project/route');
  const query = new URLSearchParams(intent ? { id, firstJob: intent } : { id });
  const response = await GET(new Request(`${NOAH_PUBLIC_ORIGIN}/api/noah/discover/project?${query}`));
  const initialDetail = response.ok ? await response.json() as Detail : undefined;
  const structured = initialDetail && noahSoftwareJsonLd({
    name: initialDetail.card.name,
    description: initialDetail.card.summary,
    url: `${NOAH_PUBLIC_ORIGIN}${noahProjectHref(id)}`,
    provider: initialDetail.card.provider,
    topic: initialDetail.card.topic,
  });
  return <><NoahProjectDetail key={JSON.stringify([id, intent])} id={id} firstJob={intent} initialDetail={initialDetail} />{structured && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: noahJsonLdScript(structured) }}/>}</>;
}

export default async function Page({searchParams}:{searchParams:Promise<NoahPageParams>}) {
  const p = await searchParams;
  const project = noahSelectedProject(p.project);
  if (project) return <NoahHome mode="public" project={<ProjectSelection id={project} firstJob={p.firstJob} lang={p.lang} />} />;
  const excluded = ['package', 'model', 'pack', 'revenueAgent', 'wish', 'helper', 'q', 'collectionSource', 'collectionTopic'];
  const listHome = p.tab !== 'tools' && !excluded.some(key => Object.hasOwn(p, key));
  const requestHeaders = await headers();
  const cookie = requestHeaders.get('cookie');
  const initialPage = listHome ? await noahHomeFirstPage({ cookie, url: 'https://avoado.si/noah', discover: p.view === 'discover' }) : null;
  const initialHowto = !cookie?.split(';').some(part => part.trim().startsWith('noah_howto='));
  // LLM のタブ（Eve の相談から開いた時だけ出る）に、棚の例題の結果を渡す（測った物が 1 つも無い間は渡さず、一覧を出さない）。台帳そのものは画面へ渡さない。
  const shelf = p.evePick ? await eveShelfCurrent() : null;
  return <><NoahTrialEntry via={typeof p.via === 'string' ? p.via : ''}/>{p.stats === '1' && <PublicStats />}<NoahHome mode="public" initialPage={initialPage ?? undefined} initialHowto={initialHowto} shelfResults={shelf ? eveShelfMeasuredResults(shelf.ledger, shelf.onDate) : undefined} tools={p.tab === 'tools' ? <SkyWorkspace initialQuery={typeof p.q === 'string' ? p.q.slice(0, 200) : ''}/> : undefined}/></>;
}
