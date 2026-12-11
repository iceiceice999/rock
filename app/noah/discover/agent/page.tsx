import NoahProjectDetail from '@/components/noah-project-detail';
import NoahExternalToolDetail from '@/components/noah-external-tool-detail';
import { catalog } from '@/lib/catalog';
import { noahExternalToolId, noahProjectHref } from '@/lib/noah-page-routes';
import { GET } from '@/app/api/noah/discover/project/route';
import type { NoahProjectDetail as Detail } from '@/lib/noah-project-view';
import type { Metadata } from 'next';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';
import { noahJsonLdScript, noahSoftwareJsonLd } from '@/lib/noah-structured-data';
const projectDetail = async (id: string, firstJob?: string) => {
  const response = await GET(new Request(`https://avoado.si/api/noah/discover/project?${new URLSearchParams(firstJob ? { id, firstJob } : { id })}`));
  return response.ok ? await response.json() as Detail : undefined;
};
// 検索の結果と SNS で、Agent ごとに違う題と説明が出るようにする（前は、全部の Agent が「Noah — Agentストア」だった）。
export async function generateMetadata({ searchParams }: { searchParams: Promise<{ id?: string }> }): Promise<Metadata> {
  const { id = '' } = await searchParams;
  const toolId = typeof id === 'string' ? noahExternalToolId(id) : null;
  const tool = toolId ? catalog.find(item => item.id === toolId) : undefined;
  const card = tool ? { name: tool.name, summary: tool.description }
    : /^project-[a-f0-9]{64}$/.test(id) ? (await projectDetail(id).catch(() => undefined))?.card : undefined;
  if (!card) return { title: 'Agent の詳細 — Noah', description: 'Noahで公開されているAgentを探せます。', robots: { index: false, follow: false } };
  const title = `${card.name} — Noah`, description = (card.summary || 'Noahで詳細を確認できます。').slice(0, 300);
  const url = `${NOAH_PUBLIC_ORIGIN}${noahProjectHref(id)}`;
  return { title, description, metadataBase: new URL(NOAH_PUBLIC_ORIGIN), alternates: { canonical: url },
    openGraph: { type: 'website', locale: 'ja_JP', siteName: 'Noah', title, description, url }, twitter: { card: 'summary', title, description } };
}
export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string; firstJob?: string | string[]; lang?: string | string[] }> }) {
  const { id = '', firstJob, lang } = await searchParams;
  const toolId = typeof id === 'string' ? noahExternalToolId(id) : null;
  if (toolId) return <NoahExternalToolDetail key={toolId} toolId={toolId} language={[lang].flat().includes('en') ? 'en' : 'ja'} />;
  const intent = firstJob === undefined ? undefined : typeof firstJob === 'string' && firstJob.length > 0 && firstJob.length <= 40 ? firstJob : 'invalid';
  const initialDetail = await projectDetail(id, intent);
  const structured = initialDetail && noahSoftwareJsonLd({
    name: initialDetail.card.name,
    description: initialDetail.card.summary,
    url: `${NOAH_PUBLIC_ORIGIN}${noahProjectHref(id)}`,
    provider: initialDetail.card.provider,
    topic: initialDetail.card.topic,
  });
  return <><NoahProjectDetail key={JSON.stringify([id, intent])} id={id} firstJob={intent} initialDetail={initialDetail} />{structured && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: noahJsonLdScript(structured) }}/>}</>;
}
