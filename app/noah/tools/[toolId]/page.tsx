import type SkyToolPage from '@/app/sky/tools/[toolId]/page';
import { env } from 'cloudflare:workers';
import { permanentRedirect } from 'next/navigation';
import SkyToolWorkspace from '@/components/sky-tool-workspace';
import NoahPrintQueueDetail from '@/components/noah-print-queue-detail';
import NoahLettingGoDetail from '@/components/noah-letting-go-detail';
import { AGENT_ID as PRINT_QUEUE_AGENT_ID } from '@/toolkits/noah-print-queue/record.mjs';
import { AGENT_ID as LETTING_GO_AGENT_ID } from '@/toolkits/noah-letting-go/record.mjs';
import { lettingGoOpen } from '@/lib/noah-letting-go-switch.mjs';
import { noahExternalToolHref } from '@/lib/noah-page-routes';

export const metadata = { title: 'Toolの詳細 — Noah' };
type Props = Parameters<typeof SkyToolPage>[0];

export default async function NoahToolPage(props: Props) {
  const { toolId } = await props.params;
  if (toolId === PRINT_QUEUE_AGENT_ID) return <NoahPrintQueueDetail />;
  if (toolId === LETTING_GO_AGENT_ID && lettingGoOpen(env as unknown as Record<string, unknown>)) return <NoahLettingGoDetail />;
  const query = await props.searchParams;
  const target = noahExternalToolHref(toolId);
  if (target) {
    const url = new URL(target, 'https://avoado.si');
    for (const [key, value] of Object.entries(query ?? {})) {
      if (key === 'id') continue;
      for (const item of [value].flat()) if (item !== undefined) url.searchParams.append(key, item);
    }
    permanentRedirect(url.pathname + url.search);
  }

  const language = [query?.lang].flat().includes('en') ? 'en' : 'ja';
  const entry = [query?.entry].flat().includes('columbia-card') ? 'columbia-card' : undefined;
  return <SkyToolWorkspace toolId={toolId} language={language} entry={entry} noah />;
}
