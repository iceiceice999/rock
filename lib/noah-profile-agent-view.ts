import { catalog } from './catalog.ts';
import { NOAH_EXTERNAL_TOOL_IDS, noahExternalToolHref } from './noah-page-routes.ts';
import { isNoahAgentPackage } from './noah-agent-package-view.ts';
import { noahReleaseCoverUrl } from './noah-cover.ts';
import { noahMarketplaceHref } from './noah-marketplace-view.ts';
import { noahAssignedPinVideos } from './noah-assigned-pin-videos.ts';
import { noahCharacterVideos } from './noah-character-videos.ts';
import type { NoahPinVideo } from './noah-pin-video.ts';
import type { StoredSkyToolPackage } from './sky-tool-package-store.ts';

export type ProfileAgent = {
  id: string; name: string; summary: string; href: string;
  cover?: { type: string; url: string }; published?: boolean; characterId?: string; catalogTool?: boolean;
};

export const profilePortfolioTools = NOAH_EXTERNAL_TOOL_IDS.flatMap(id => {
  const tool = catalog.find(entry => entry.id === id);
  const href = noahExternalToolHref(id);
  return tool && href ? [{ id, name: tool.name, summary: tool.description, href, catalogTool: true }] : [];
});

export function profileAgentCharacterId(agent: Pick<ProfileAgent, 'id' | 'characterId'>) {
  return agent.characterId ?? /^dev\.noah-[a-f0-9]{16}\.agent-([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.exec(agent.id)?.[1] ?? agent.id;
}

export function profileAgentCharacterVideo(agent: Pick<ProfileAgent, 'id' | 'characterId' | 'cover'>, library: ReadonlyMap<string, NoahPinVideo> = noahCharacterVideos) {
  if (agent.cover) return undefined;
  const characterId = profileAgentCharacterId(agent);
  return noahAssignedPinVideos.get(agent.id) ?? noahAssignedPinVideos.get(characterId) ?? library.get(agent.id) ?? library.get(characterId);
}

export function profilePublishedAgents(packages: readonly StoredSkyToolPackage[]): ProfileAgent[] {
  const seen = new Set<string>();
  return packages.flatMap(({ manifest, manifestSha256, packageKey, installable, publishedAt }) => {
    if (!installable || publishedAt == null || !isNoahAgentPackage(manifest) || seen.has(manifest.id)) return [];
    seen.add(manifest.id);
    return [{ id: manifest.id, name: manifest.name, summary: manifest.summary,
      href: noahMarketplaceHref({ package: packageKey }), published: true,
      cover: manifest.cover && { type: manifest.cover.type, url: noahReleaseCoverUrl(packageKey, manifestSha256, true) },
    }];
  });
}
