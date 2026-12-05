import { isNoahAgentPackage } from './noah-agent-package-view.ts';
import { noahReleaseCoverUrl } from './noah-cover.ts';
import { noahMarketplaceHref } from './noah-marketplace-view.ts';
import type { StoredSkyToolPackage } from './sky-tool-package-store.ts';

export type ProfileAgent = {
  id: string; name: string; summary: string; href: string;
  cover?: { type: string; url: string }; published?: boolean;
};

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
