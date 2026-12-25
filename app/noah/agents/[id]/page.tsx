import { env } from 'cloudflare:workers';
import NoahHomePowerDetail from '@/components/noah-home-power-detail';
import { HOME_POWER_ID, homePowerOpen } from '@/lib/noah-home-power';
import { featuredCard, featuredMetadata } from '@/lib/noah-featured-cards';
import { previewMetadata } from '@/lib/noah-social-preview';
import { publicPreview } from '@/lib/noah-social-preview-server';
import NoahPublicDetail from '@/components/noah-public-detail';
import NoahAgentDetail from '@/components/noah-agent-detail';
export async function generateMetadata({ params, searchParams }: { searchParams: Promise<{ cover?: string | string[] }>; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const card = await publicPreview('catalog', id).catch(() => null);
  const example = featuredCard(id);
  if (card && example && example.name === card.name) return featuredMetadata(example, (await searchParams)?.cover);
  return card ? previewMetadata('catalog', id, '/noah/agents/' + encodeURIComponent(id), card.name, card.summary) : {};
}

export default async function Page({params}:{params:Promise<{id:string}>}){const {id}=await params;
  if (id === HOME_POWER_ID && homePowerOpen((env as unknown as Record<string, unknown>).NOAH_HOME_POWER)) return <NoahHomePowerDetail />;
  return /^[a-f0-9-]{36}$/.test(id)?<NoahAgentDetail id={id} remote/>:<NoahPublicDetail id={id}/>;}
