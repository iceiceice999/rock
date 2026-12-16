import { NOAH_PUBLIC_ORIGIN } from './noah-public-origin';
import { profilePreview, type Preview } from './noah-social-preview';
import { noahExternalToolId } from './noah-page-routes';
import type { NoahProjectDetail } from './noah-project-view';
import type { ResearchSummary } from './noah-research-types';
import type { StoredSkyToolPackage } from './sky-tool-package-store';

// Page metadata and PNG requests independently resolve the current anonymous public view.
export async function publicPreview(kind: string, id: string): Promise<Preview | null> {
  if (!id || id.length > 400) return null;
  if (kind === 'profile' || kind === 'handle') {
    const { readNoahLinkPage, readNoahPublicProfile } = await import('./noah-profile-sharing-server');
    const profile = kind === 'profile' ? await readNoahPublicProfile(id) : await readNoahLinkPage(id);
    return profile ? profilePreview(profile) : null;
  }
  if (kind === 'package' && id.length <= 160) {
    const { GET } = await import('@/app/api/sky/tool-registry/route');
    const result = await GET(new Request(`${NOAH_PUBLIC_ORIGIN}/api/sky/tool-registry?${new URLSearchParams({ package: id })}`));
    if (!result.ok) return null;
    const { packages } = await result.json() as { packages: StoredSkyToolPackage[] };
    const item = packages.find(p => p.packageKey === id && p.installable && p.publishedAt != null);
    return item ? { name: item.manifest.name, summary: item.manifest.summary, provider: 'Noah', label: '作品' } : null;
  }
  if (kind === 'project') {
    const toolId = noahExternalToolId(id);
    if (toolId) {
      const tool = (await import('./catalog')).catalog.find(entry => entry.id === toolId);
      return tool ? { name: tool.name, summary: tool.description, provider: 'Noah', label: 'Tool' } : null;
    }
    if (!/^project-[a-f0-9]{64}$/.test(id)) return null;
    const { GET } = await import('@/app/api/noah/discover/project/route');
    const result = await GET(new Request(`${NOAH_PUBLIC_ORIGIN}/api/noah/discover/project?${new URLSearchParams({ id })}`));
    if (!result.ok) return null;
    const { card } = await result.json() as NoahProjectDetail;
    return card.id === id ? { name: card.name, summary: card.summary, provider: card.provider, label: 'Agent' } : null;
  }
  if (kind === 'catalog' && !/^[a-f0-9-]{36}$/.test(id)) {
    const { GET } = await import('@/app/api/noah/public-catalog/[id]/route');
    const result = await GET(new Request(`${NOAH_PUBLIC_ORIGIN}/api/noah/public-catalog/${encodeURIComponent(id)}`), { params: Promise.resolve({ id }) });
    if (!result.ok) return null;
    const { entry } = await result.json() as { entry?: ResearchSummary };
    return entry?.id === id ? { name: entry.name, summary: entry.summary, provider: entry.author, label: 'Agent' } : null;
  }
  return null;
}
